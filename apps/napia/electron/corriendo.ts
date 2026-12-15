// NAPIA: ¿hay una lista en marcha? Desde que empieza (aunque sockseek todavía no arrancó) para que la pantalla muestre ya el panel de la
// bajada, con cada tema «Preparando…». Antes valía «hay una corrida de sockseek» y el panel esperaba su primer aviso (14/12: el autor
// veía «Bajando» arriba y el recuadro de los temas recién al reabrir NAPIA).
import type { TrackState } from '@paila/shared/napia'

/** La lista actual empezó y no terminó. `finished` es null mientras corre. */
export const enMarcha = (c: { id: string | null; finished: unknown }) => c.id !== null && !c.finished

/** Está en marcha pero sockseek todavía no hizo nada: no hay corrida y ningún tema se movió de «en espera». */
export const preparando = (c: { id: string | null; finished: unknown }, lista: { actual: unknown; tracks: { state: TrackState }[] } | null) =>
  enMarcha(c) && !!lista && !lista.actual && lista.tracks.every((t) => t.state === 'espera')
