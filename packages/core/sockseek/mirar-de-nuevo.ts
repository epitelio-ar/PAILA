// NAPIA: la copia que llegó cuando ya había una buena de otra mezcla, y justo no se pudo mirar (el antivirus la tenía tomada, el programa no
// contestó). No es lo mismo que una dañada: puede ser la que se buscaba. Hasta el 26/12 se trataban igual: iba a «descartados» (o quedaba
// en la carpeta de trabajo) y nadie se enteraba, y al pedir la lista otra vez el tema figuraba «ya estaba». Ahora queda anotada como sin
// mirar (apartadas.ts, `ahora`) y, al terminar la lista y antes de elegir cuál es para escuchar (para-escuchar.ts), se mira de nuevo:
// - sirve: es la que se buscaba, y llega como cualquier otra;
// - es otra mezcla: entra en la elección con las demás;  - no sirve: queda apartada, con su motivo;
// - sigue sin dejarse mirar: se dice (`otraSinMirar`), sigue anotada y el tema no entra al índice: pedida de nuevo, se vuelve a mirar.
// Tests: tests/napia-apartadas.test.ts.
import path from 'node:path'
import type { TrackProgress } from '@paila/shared/napia'
import { sinValor } from '@paila/shared/napia-en-curso'
import type { Apartada, Apartadas } from './apartadas'
import { DESCARTADOS, entregar } from './carpetas'
import { paciencia } from './control-partes'
import type { Veredicto } from './veredicto'

type Arreglar = (fila: { artist: string; title: string }, archivo: string) => Promise<string | null>
/** Mueve sin apuro: null si el archivo sigue tomado. */
export async function moverCon(archivo: string, carpeta: string, nombre?: string | null): Promise<string | null> {
  let quedo: string | null = null
  await paciencia(() => { try { quedo = entregar(archivo, carpeta, nombre); return true } catch { return false } })
  return quedo
}

/** Mira de nuevo lo que no se había podido mirar de los temas que terminaron sin una copia que sirva. Devuelve los que al final llegaron. */
export async function mirarDeNuevo(filas: TrackProgress[], apartadas: Apartadas, carpeta: string, juzgar: (f: TrackProgress, archivo: TrackProgress) => Promise<Veredicto>, arreglar?: Arreglar): Promise<TrackProgress[]> {
  const dados: TrackProgress[] = []
  for (const f of filas) {
    const c = f.calidad
    if (!c || !sinValor(f) || f.sacado) continue
    for (const a of apartadas.sinMirar(f)) {
      const v = await juzgar(f, { ...f, path: a.esta, format: a.format, fuente: a.fuente, archivo: a.remoto ?? null, notaAnticipada: a.anunciada })
      if (v.r && !v.motivo) {
        let nombre: string | null = null
        try { nombre = (await arreglar?.(f, a.esta)) ?? null } catch { nombre = null }
        const llego = await moverCon(a.esta, carpeta, nombre)
        if (!llego) { c.otraSinMirar = v.fallo ?? ''; continue } // se leyó, pero no se deja mover: sigue pendiente
        Object.assign(f, { state: 'bajado', percent: 100, detail: null, path: llego, format: a.format, fuente: a.fuente })
        const descartadas = Math.max(0, c.descartadas - 1)
        Object.assign(c, { estado: descartadas || c.enMuestra ? 'reemplazado' : 'buena', nota: v.r.nota, es: v.r.es, noRevisado: undefined, otraSinMirar: undefined, muestra: false, descartadas })
        apartadas.olvidar([f]); dados.push(f)
        break
      }
      if (v.ahora) { c.otraSinMirar = v.fallo ?? ''; continue }
      // se supo qué es: queda en «descartados» como cualquiera (y si es otra mezcla, entra en la elección)
      const donde = a.esta === a.archivo ? a.archivo : await moverCon(a.esta, path.join(carpeta, DESCARTADOS))
      const { esta: _, ahora: _a, ...resto } = a
      apartadas.quitar(a); apartadas.anotar({ ...resto, archivo: donde ?? a.archivo, ...v.como, ...(v.r ? { medido: { nota: v.r.nota, effKbps: v.r.effKbps, marcas: v.r.marcas } } : {}) } satisfies Apartada)
    }
  }
  return dados
}
