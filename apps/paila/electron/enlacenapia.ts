// PAILA mira en qué anda NAPIA (core/sockseek/enlace.ts), cada 3 s: la bajada se ve en la barra de trabajos (tocarla trae
// NAPIA adelante), la Bandeja sigue la carpeta de NAPIA aunque la cambies, y cuando termina una lista avisa y anota en
// «Mejorar calidad» lo que no se consiguió. Cada programa sigue en su ventana (el autor, 1/11).
import path from 'node:path'
import { BrowserWindow, Notification } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import type { Jobs } from '@paila/core/jobs'
import { leerEnlace, vigente, type EnlaceNapia, type FinLista } from '@paila/core/sockseek/enlace'
import { bandejaCubre } from '@paila/core/sockseek/paila'
import { marcarNoConseguidos } from '@paila/core/wanted-napia'
import { cant, num, textos } from '@paila/shared/idioma'
import { fechaLocal } from '@paila/core/notasdeuso'
import { transaction } from '@paila/core/db'
import { anotarFalla } from '@paila/core/fallas'

const T = textos({
  bajando: { es: (l: string) => `NAPIA bajando «${l}»`, en: (l: string) => `NAPIA downloading «${l}»` },
  bajados: { es: (n: number) => cant(n, 'bajado', 'bajados'), en: (n: number) => `${num(n)} downloaded` },
  sinRevisar: { es: (n: number) => (n === 1 ? '1 bajado, falta revisarlo' : `${num(n)} bajados, falta revisarlos`), en: (n: number) => `${num(n)} downloaded, not checked yet` },
  termino: { es: (l: string) => `NAPIA terminó «${l}»`, en: (l: string) => `NAPIA finished «${l}»` },
  resumen: {
    es: (b: number, f: number) => `${cant(b, 'bajado', 'bajados')}${f ? `, ${cant(f, 'no se consiguió (queda marcado', 'no se consiguieron (quedan marcados')} como «No está en Soulseek»)` : ''}. Lo bajado está en la Bandeja.`,
    en: (b: number, f: number) => `${b} downloaded${f ? `, ${f} couldn't be found (marked «Not on Soulseek»)` : ''}. What was downloaded is in the Inbox.`,
  },
})

export const SIGUE_NAPIA = 'inbox_sigue_napia'
const FIN_VISTO = 'napia_fin_visto'

export interface EnlaceOpts {
  jobs: Jobs
  db: DatabaseSync
  /** Las carpetas de datos de NAPIA (la portable primero). */
  carpetasNapia: () => string[]
  setting: (k: string) => string | null
  setSetting: (k: string, v: string) => void
  /** Las carpetas de música: si NAPIA guarda adentro de una, la Bandeja no la vigila (lo bajado ya está en tu Música). */
  raices: () => string[]
  cambiarBandeja: (dir: string) => void
  /** Avisa a la pantalla que cambió la lista (para recargar «Mejorar calidad»). */
  cambioLista: () => void
  /** Lo que dijo NAPIA cada vez que se mira (Sonido lo muestra arriba: ipc/sonido.ts). */
  alMirar?: (e: EnlaceNapia | null) => void
}

export function vigilarNapia(o: EnlaceOpts): () => void {
  let desde: number | null = null
  // NAPIA deja solo el último fin: los que todavía no se pudieron anotar esperan acá, en orden, aunque termine otra lista
  const porAnotar: FinLista[] = []
  const mirar = () => {
    const e = leerEnlace(o.carpetasNapia(), Number(o.setting(FIN_VISTO) ?? 0)) // si terminaron varias con PAILA cerrada, una por vuelta
    o.alMirar?.(e)
    // 1) la bajada, en la barra de trabajos
    if (vigente(e)) {
      desde ??= Date.now()
      o.jobs.externo('napia', T.bajando(e!.lista ?? 'NAPIA'), { done: e!.hechos, total: e!.total, current: e!.sinRevisar ? T.sinRevisar(e!.sinRevisar) : T.bajados(e!.bajados), found: e!.bajados, startedAt: desde })
    } else { desde = null; o.jobs.externo('napia', '', null) }
    if (!e) return
    // 2) la Bandeja sigue la carpeta de NAPIA (si la puso NAPIA: una elegida a mano no se toca)
    const bandeja = o.setting('inbox_dir')
    if (e.carpeta && o.setting(SIGUE_NAPIA) === '1' && !bandejaCubre(bandeja, e.carpeta) && !o.raices().some((r) => bandejaCubre(r, e.carpeta!))) o.cambiarBandeja(e.carpeta)
    // 3) terminó una lista: se anota lo que no se consiguió y se avisa (una vez por cada fin)
    const f = e.fin
    if (f && f.hora > Math.max(Number(o.setting(FIN_VISTO) ?? 0), porAnotar.at(-1)?.hora ?? 0)) porAnotar.push(f)
    while (porAnotar.length && anotarFin(porAnotar[0])) porAnotar.shift()
  }
  /** Anota y avisa un fin de lista. false: no se pudo anotar, queda para la vuelta siguiente. */
  const anotarFin = (f: FinLista): boolean => {
    // un renglón mal escrito no frena a los demás ni se reintenta para siempre
    const pares = (Array.isArray(f.noConseguidos) ? f.noConseguidos : []).filter((p) => typeof p?.artist === 'string' && typeof p.title === 'string')
    // visto y anotado van juntos: si la base está ocupada no queda ninguno de los dos, y en la próxima vuelta se prueba de nuevo.
    // El aviso sale recién con todo anotado: ni antes de tiempo ni dos veces
    let marcados = 0
    try {
      marcados = transaction(o.db, () => {
        const n = marcarNoConseguidos(o.db, pares, fechaLocal(new Date(f.hora)))
        o.setSetting(FIN_VISTO, String(f.hora))
        return n
      })
    } catch (e) { anotarFalla('anotar lo que NAPIA no consiguió (se vuelve a probar)', e); return false }
    if (marcados) o.cambioLista()
    if (!Notification.isSupported()) return true
    const n = new Notification({ title: T.termino(f.lista), body: T.resumen(f.bajados, pares.length) })
    n.on('click', () => { const w = BrowserWindow.getAllWindows()[0]; w?.show(); w?.focus() })
    n.show()
    return true
  }
  // el primer fin que se ve al abrir PAILA cuenta (NAPIA pudo terminar con PAILA cerrada); el primer mirar, apenas abre
  const t = setInterval(mirar, 3000)
  setTimeout(mirar, 1500)
  return () => clearInterval(t)
}

/** Las carpetas de datos de NAPIA, a partir de dónde puede estar su napia.json. */
export const carpetasDe = (jsons: string[]) => jsons.map((f) => path.dirname(f))
