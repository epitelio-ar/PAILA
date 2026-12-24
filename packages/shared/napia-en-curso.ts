// NAPIA, la lista de la bajada: lo que ya terminó mal (nadie lo tiene, no se pudo conectar, quedó en una cola ajena, solo había
// copias falsas o una versión peor) no se mezcla con lo que está bajando o por bajar (el autor, 14/12: «los truchos o demás quedan en
// curso y hacen bulto»). `separarEnCurso` los aparta y los agrupa por motivo para mostrarlos plegados abajo («N no se consiguieron ·
// ver por qué · reintentar»). Sin interfaz: la usa apps/napia/ui/src/Bajada.tsx. Tests: tests/napia-en-curso.test.ts.
import type { TrackProgress } from './napia'
import { textos } from './idioma'

const T = textos({
  soloFalsa: { es: 'Solo había copias falsas (FLAC trucho): se descartaron', en: 'Only fake copies were found (bogus FLAC): discarded' },
  sinMejor: { es: 'No apareció una copia mejor que la tuya', en: "No copy better than yours turned up" },
  nadie: { es: 'Nadie lo tiene compartido (o con otro nombre)', en: 'Nobody shares it (or under another name)' },
  otro: { es: 'No se pudo bajar', en: "Couldn't be downloaded" },
})

/** Llegó, pero solo en calidad falsa, o no apareció una copia mejor que la tuya. */
export const sinValor = (t: Pick<TrackProgress, 'calidad'>) => t.calidad?.estado === 'soloFalsa' || t.calidad?.estado === 'sinMejor'
/** Todavía no se sabe si sirve: se está revisando, llegó trucho y espera otra fuente. */
const revisando = (t: Pick<TrackProgress, 'calidad'>) => t.calidad?.estado === 'revisando' || t.calidad?.estado === 'trucho' || t.calidad?.estado === 'otraFuente'

/** ¿Terminó mal, sin remedio por ahora? Lo que se está revisando o espera otra fuente sigue en curso. */
export function terminoMal(t: Pick<TrackProgress, 'state' | 'calidad'>): boolean {
  if (revisando(t)) return false
  return t.state === 'noEncontrado' || t.state === 'fallo' || sinValor(t)
}

/** El motivo, en palabras (el mismo texto agrupa): el detalle del propio tema, o uno de los de siempre. */
export function motivoDe(t: Pick<TrackProgress, 'state' | 'detail' | 'calidad'>): string {
  if (t.calidad?.estado === 'soloFalsa') return T.soloFalsa
  if (t.calidad?.estado === 'sinMejor') return T.sinMejor
  return t.detail?.trim() || (t.state === 'noEncontrado' ? T.nadie : T.otro)
}

export interface GrupoMal { motivo: string; temas: TrackProgress[] }

/** Lo que sigue en curso (en el orden de siempre) y lo que terminó mal, agrupado por motivo (el grupo más grande primero). */
export function separarEnCurso(tracks: TrackProgress[]): { siguen: TrackProgress[]; mal: GrupoMal[]; nMal: number } {
  const siguen: TrackProgress[] = [], por = new Map<string, TrackProgress[]>()
  for (const t of tracks) {
    if (!terminoMal(t)) { siguen.push(t); continue }
    const m = motivoDe(t)
    por.set(m, [...(por.get(m) ?? []), t])
  }
  const mal = [...por].map(([motivo, temas]) => ({ motivo, temas })).sort((a, b) => b.temas.length - a.temas.length)
  return { siguen, mal, nMal: mal.reduce((n, g) => n + g.temas.length, 0) }
}

/** El motivo de un tema que no se pudo buscar de verdad: no es «nadie lo tiene», se vuelve a buscar (core/sockseek/busqueda-valida.ts). */
export const NO_SE_PUDO_BUSCAR = 'NoSePudoBuscar'
export const noSePudoBuscar = (t: Pick<TrackProgress, 'state' | 'motivo'>) => t.state === 'fallo' && t.motivo === NO_SE_PUDO_BUSCAR
