// PAILA mira en qué anda NAPIA (core/sockseek/enlace.ts), cada 3 s: la bajada se ve en la barra de trabajos (tocarla trae
// NAPIA adelante), la Bandeja sigue la carpeta de NAPIA aunque la cambies (también si está adentro de tu música), y cuando termina
// una lista avisa y anota en «Mejorar calidad» lo que no se consiguió. El aviso dice dónde quedó lo bajado y el clic lleva ahí: en
// la Bandeja, sumándose a Tu música (ahí PAILA escanea) o en su carpeta (core/llegada.ts). Cada programa sigue en su ventana (el autor, 1/11).
import path from 'node:path'
import { BrowserWindow, Notification, shell } from 'electron'
import type { DatabaseSync } from 'node:sqlite'
import type { Jobs } from '@paila/core/jobs'
import { nadieLosTenia, leerEnlace, vigente, type EnlaceNapia, type FinLista } from '@paila/core/sockseek/enlace'
import { contarFines, todosLosFines } from '@paila/core/sockseek/fines'
import { historialNapia } from '@paila/core/rastro-napia'
import { bandejaCubre, bandejaTapaRaiz } from '@paila/core/sockseek/paila'
import { quedoFin, quedoFinGuardado, type EscaneoVisto, type QuedoFin } from '@paila/core/llegada-fin'
import type { Vista } from '@paila/core/llegada'
import { marcarNoConseguidos } from '@paila/core/wanted-napia'
import { fraseDeAntes, fraseEscuchar } from '@paila/shared/napia-en-curso'
import { cant, num, textos } from '@paila/shared/idioma'
import { fechaLocal } from '@paila/core/notasdeuso'
import { transaction } from '@paila/core/db'
import { anotarFalla } from '@paila/core/fallas'

const T = textos({
  bajando: { es: (l: string) => `NAPIA bajando «${l}»`, en: (l: string) => `NAPIA downloading «${l}»` },
  bajados: { es: (n: number) => cant(n, 'bajado', 'bajados'), en: (n: number) => `${num(n)} downloaded` },
  sinRevisar: { es: (n: number) => (n === 1 ? '1 bajado, falta revisarlo' : `${num(n)} bajados, falta revisarlos`), en: (n: number) => `${num(n)} downloaded, not checked yet` },
  termino: { es: (l: string) => `NAPIA terminó «${l}»`, en: (l: string) => `NAPIA finished «${l}»` },
  terminoVarias: { es: (n: number) => `NAPIA terminó ${num(n)} listas`, en: (n: number) => `NAPIA finished ${num(n)} lists` },
  resumen: {
    // `m`: de los que no se consiguieron, los que nadie tenía. Solo esos quedan marcados: lo que llegó trucho o falló al bajar sí está en Soulseek
    es: (b: number, f: number, e: number, m: number, a = '') => `${cant(b, 'bajado', 'bajados')}${a}${e ? `, ${fraseEscuchar(e)}` : ''}${f ? `, ${cant(f, 'no se consiguió', 'no se consiguieron')}${m ? ` (${m === f ? (m === 1 ? 'queda marcado' : 'quedan marcados') : cant(m, 'queda marcado', 'quedan marcados')} como «No está en Soulseek»)` : ''}` : ''}.`,
    en: (b: number, f: number, e: number, m: number, a = '') => `${b} downloaded${a}${e ? `, ${fraseEscuchar(e)}` : ''}${f ? `, ${f} couldn't be obtained${m ? ` (${m === f ? '' : `${m} `}marked «Not on Soulseek»)` : ''}` : ''}.`,
  },
  // dónde quedó lo bajado: los tres casos (core/llegada.ts, `destinoDe`)
  enBandeja: { es: ' Lo bajado está en la Bandeja.', en: ' What was downloaded is in the Inbox.' },
  enMusica: { es: ' PAILA lo está sumando a Tu música.', en: ' PAILA is adding it to Your music.' },
  discoAfuera: { es: ' Quedó en un disco de tu música que ahora no está conectado: aparece cuando lo conectes.', en: " It's on a drive of your music that isn't connected now: it shows up when you connect it." },
  bandejaAfuera: { es: ' Quedó en la Bandeja, en un disco que ahora no está conectado: la ves ahí cuando lo conectes.', en: " It's in the Inbox, on a drive that isn't connected now: you'll see it there when you connect it." },
  yaEnMusica: { es: ' Lo bajado ya está en Tu música.', en: " What was downloaded is in Your music now." },
  enCarpeta: { es: (c: string) => ` Lo bajado quedó en ${c}.`, en: (c: string) => ` What was downloaded is in ${c}.` },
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
  /** Las carpetas de música: la Bandeja sigue a NAPIA también adentro de una; la única que no vigila es una de estas mismas, o una que la contenga. */
  raices: () => string[]
  /** Dónde quedó lo que bajó esa lista, por sus archivos (`quedoDe`). Sin esto, el aviso no dice dónde. */
  quedo?: (fin: FinLista, carpetaNapia: string | null) => QuedoFin
  /** La carpeta donde baja NAPIA: PAILA la anota como carpeta de llegada (sus `descartados` no entran como música). */
  conocer?: (carpeta: string) => void
  /** Lo bajado quedó adentro de tu música y nadie lo vigila: escanear, ya o apenas se pueda. */
  pedirEscaneo?: (carpeta: string | null) => void
  /** El clic en el aviso lleva a la Bandeja (`''`) o a Tu música (`'?'`), como `inbox:ir`; si quedó afuera, abre la carpeta. */
  ir?: (pantalla: string) => void
  cambiarBandeja: (dir: string) => void
  /** Avisa a la pantalla que cambió la lista (para recargar «Mejorar calidad»). */
  cambioLista: () => void
  /** Lo que dijo NAPIA cada vez que se mira (Sonido lo muestra arriba: ipc/sonido.ts). */
  alMirar?: (e: EnlaceNapia | null) => void
}

/** La carpeta donde bajaba NAPIA cuando PAILA anotó el último fin (`{ hora, carpeta }`): la de ahora puede ser otra. */
const FIN_CARPETA = 'napia_fin_carpeta'
/** Dónde quedó lo que bajó una lista (core/llegada-fin.ts), con lo de esta PAILA: la base, la Bandeja de ahora y el escaneo pedido. */
export function quedoDe(o: { db: DatabaseSync; vista: () => Vista; setting: (k: string) => string | null; escaneo: () => EscaneoVisto }) {
  const mirar = quedoFinGuardado(quedoFin)
  return (fin: FinLista, carpetaNapia: string | null): QuedoFin => {
    const de = ((): { hora?: number; carpeta?: string | null } | null => { try { return JSON.parse(o.setting(FIN_CARPETA) ?? 'null') as { hora?: number; carpeta?: string | null } | null } catch { return null } })()
    return mirar(o.db, o.vista(), fin, de?.hora === fin.hora && de.carpeta ? de.carpeta : carpetaNapia, o.escaneo())
  }
}

export function vigilarNapia(o: EnlaceOpts): () => void {
  let desde: number | null = null
  // Los que todavía no se pudieron anotar (la base ocupada). Si PAILA se cierra no se pierden: NAPIA guarda los últimos 30 (fines.json,
  // core/sockseek/fines.ts) y `FIN_VISTO` avanza recién con cada uno anotado. Esperan acá por una NAPIA de antes de la 1.1.14, que deja solo el último
  const porAnotar: FinLista[] = []
  let conocida: string | null = null
  const mirar = () => {
    const carpetas = o.carpetasNapia(), e = leerEnlace(carpetas)
    o.alMirar?.(e)
    // 1) la bajada, en la barra de trabajos
    if (vigente(e)) {
      desde ??= Date.now()
      o.jobs.externo('napia', T.bajando(e!.lista ?? 'NAPIA'), { done: e!.bajados, total: e!.total, current: e!.sinRevisar ? T.sinRevisar(e!.sinRevisar) : T.bajados(e!.bajados), found: e!.bajados, startedAt: desde })
    } else { desde = null; o.jobs.externo('napia', '', null) }
    // 2) la Bandeja sigue la carpeta de NAPIA (si la puso NAPIA: una elegida a mano no se toca)
    const bandeja = o.setting('inbox_dir')
    if (e?.carpeta && e.carpeta !== conocida) { try { o.conocer?.(e.carpeta); conocida = e.carpeta } catch (x) { anotarFalla('anotar la carpeta donde baja NAPIA', x) } }
    if (e?.carpeta && o.setting(SIGUE_NAPIA) === '1' && !bandejaCubre(bandeja, e.carpeta) && !bandejaTapaRaiz(e.carpeta, o.raices())) o.cambiarBandeja(e.carpeta)
    // 3) terminó una lista: se anota lo que no se consiguió y se avisa, una vez. Si con PAILA cerrada terminaron varias, un aviso por
    // todas: de a uno eran hasta 30 seguidos, cada 3 s (24/12). Los fines salen de donde NAPIA los guarda, no de lo que anda haciendo
    // ahora: llegan aunque ese archivo no se haya podido escribir (E211). Si ahora no se dejan leer, a la vuelta siguiente
    for (const f of todosLosFines(carpetas, e) ?? []) if (f.hora > Math.max(Number(o.setting(FIN_VISTO) ?? 0), porAnotar.at(-1)?.hora ?? 0)) porAnotar.push(f)
    const listos: FinLista[] = []
    while (porAnotar.length && anotarFin(porAnotar[0], e?.carpeta ?? null)) listos.push(porAnotar.shift()!)
    if (listos.length) { avisar(listos, e?.carpeta ?? null); o.alMirar?.(e) } // y Sonido de nuevo: ahora hay un escaneo pedido
  }
  /** Anota un fin de lista. false: no se pudo, queda para la vuelta siguiente. */
  const anotarFin = (f: FinLista, carpeta: string | null): boolean => {
    // visto y anotado van juntos: si la base está ocupada no queda ninguno de los dos, y en la próxima vuelta se prueba de nuevo.
    // El aviso sale recién con todo anotado: ni antes de tiempo ni dos veces
    let marcados = 0
    try {
      marcados = transaction(o.db, () => {
        const n = marcarNoConseguidos(o.db, nadieLosTenia(f), fechaLocal(new Date(f.hora)))
        o.setSetting(FIN_VISTO, String(f.hora))
        o.setSetting(FIN_CARPETA, JSON.stringify({ hora: f.hora, carpeta })) // dónde bajaba NAPIA cuando terminó: después puede cambiar
        return n
      })
    } catch (e) { anotarFalla('anotar lo que NAPIA no consiguió (se vuelve a probar)', e); return false }
    if (marcados) o.cambioLista()
    return true
  }
  const avisar = (fines: FinLista[], carpeta: string | null) => {
    const listas = new Set(fines.map((f) => f.lista)).size // la vuelta automática es otra pasada de la misma lista
    const cuenta = contarFines(fines, () => historialNapia(o.carpetasNapia())), conAlgo = fines.filter((f) => f.bajados > 0 || (f.paraEscuchar ?? 0) > 0), qs = conAlgo.map((f) => o.quedo?.(f, carpeta))
    const q = qs.at(-1), donde = q?.donde, lugar = q?.carpeta ?? carpeta
    // adentro de tu música, sin Bandeja que lo vigile y todavía sin escanear: aparece solo, escaneando (si hay un análisis corriendo, al liberarse)
    // (si el disco de esa carpeta no está, queda pedido igual, con la carpeta que mandó NAPIA: se escanea cuando vuelve)
    const i = qs.findIndex((x) => x?.donde === 'musica' && x.sumando !== false)
    if (i >= 0) o.pedirEscaneo?.(qs[i]!.carpeta ?? conAlgo[i].carpeta ?? carpeta)
    if (!Notification.isSupported()) return
    const quedo = donde === 'bandeja' ? (q?.discoAfuera ? T.bandejaAfuera : T.enBandeja) : donde === 'musica' ? (q?.sumando === false ? T.yaEnMusica : q?.discoAfuera ? T.discoAfuera : T.enMusica) : donde === 'afuera' && lugar ? T.enCarpeta(lugar) : ''
    const n = new Notification({ title: listas > 1 ? T.terminoVarias(listas) : T.termino(fines[0].lista), body: T.resumen(cuenta.bajados, cuenta.sinConseguir, cuenta.paraEscuchar, cuenta.nadie, cuenta.deAntes ? ` ${fraseDeAntes(cuenta.deAntes, cuenta.bajados, cuenta.porCorte)}` : '') + quedo })
    n.on('click', () => {
      const w = BrowserWindow.getAllWindows()[0]
      if (donde === 'afuera' && lugar) { void shell.openPath(lugar); return } // no está en PAILA: se abre la carpeta, no la ventana
      w?.show(); w?.focus() // también si quedó afuera y no se sabe dónde: el clic no puede no hacer nada
      if (donde && donde !== 'afuera') o.ir?.(donde === 'musica' ? '?' : '')
    })
    n.show()
  }
  // el primer fin que se ve al abrir PAILA cuenta (NAPIA pudo terminar con PAILA cerrada); el primer mirar, apenas abre
  const t = setInterval(mirar, 3000)
  setTimeout(mirar, 1500)
  return () => clearInterval(t)
}

/** Las carpetas de datos de NAPIA, a partir de dónde puede estar su napia.json. */
export const carpetasDe = (jsons: string[]) => jsons.map((f) => path.dirname(f))
