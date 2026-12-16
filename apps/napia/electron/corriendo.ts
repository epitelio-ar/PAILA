// NAPIA: ¿hay una lista en marcha? Desde que empieza (aunque sockseek todavía no arrancó) para que la pantalla muestre ya el panel de la
// bajada, con cada tema «Preparando…». Antes valía «hay una corrida de sockseek» y el panel esperaba su primer aviso (14/12: el autor
// veía «Bajando» arriba y el recuadro de los temas recién al reabrir NAPIA).
import type { RunStatus, TrackProgress, TrackState } from '@paila/shared/napia'

/** Cada estado en 0 (antes de que sockseek diga nada). */
export const cero = (): Record<TrackState, number> => ({ espera: 0, buscando: 0, bajando: 0, bajado: 0, yaEstaba: 0, noEncontrado: 0, fallo: 0, cancelado: 0 })

/**
 * El problema de la lista, con nombre y solución: el que dijo sockseek o, si no, el router trabado (visto en vivo) o «no se conecta
 * con nadie» (el patrón del registro).
 */
export function problemaVivo(dicho: RunStatus['problem'] | undefined, nadie: boolean, trabado: boolean, textos: { routerTrabado: () => string; noConecta: () => string }): RunStatus['problem'] {
  return dicho ?? (trabado ? { kind: 'routerTrabado', text: textos.routerTrabado() } : nadie ? { kind: 'noConecta', text: textos.noConecta() } : null)
}

/** La lista actual empezó y no terminó. `finished` es null mientras corre. */
export const enMarcha = (c: { id: string | null; finished: unknown }) => c.id !== null && !c.finished

/** Está en marcha pero sockseek todavía no hizo nada: no hay corrida y ningún tema se movió de «en espera». */
export const preparando = (c: { id: string | null; finished: unknown }, lista: { actual: unknown; tracks: { state: TrackState }[] } | null) =>
  enMarcha(c) && !!lista && !lista.actual && lista.tracks.every((t) => t.state === 'espera')

/**
 * Mientras se prueba la carpeta entera de un disco (disco.ts), la lista ya está en marcha: Bajando muestra «Cortar» y sus temas (los
 * que llegaron con la carpeta, como bajados; el resto, en espera). Hasta el 15/12 (1.1.6) esa etapa no contaba como en marcha: la
 * pantalla seguía mostrando la lista anterior, con «Volver a bajar», y el panel recién aparecía al reabrir NAPIA (nota del autor).
 */
export function enCarpeta(v: { id: string; nombre: string; folder: string; temas: { artist: string; title: string }[]; llegaron?: string[]; log: string[]; fama?: RunStatus['fama'] }): RunStatus {
  const llego = new Set(v.llegaron ?? [])
  const tracks: TrackProgress[] = v.temas.map((r) => ({ artist: r.artist, title: r.title, state: llego.has(`${r.artist}|${r.title}`.toLowerCase()) ? 'bajado' : 'espera', percent: null, detail: null, path: null, format: null }))
  const counts = cero()
  for (const t of tracks) counts[t.state]++
  return { running: true, preparando: false, tandaId: v.id, listName: v.nombre, folder: v.folder, tracks, counts, peerErrors: 0, problem: null, puerto: null, finished: null, log: v.log.slice(-200), calidad: null, fama: v.fama ?? null, sacar: false }
}
