// NAPIA, «Elegir cuál» (E185): un tema que alguien tiene, pero no como se pidió. Qué versiones hay en la red, en qué se diferencia cada una
// de lo pedido, y las palabras para decirlo. Las arma core/sockseek/versiones.ts con lo que contestó la búsqueda; las muestra
// apps/napia/ui/src/ElegirCual.tsx. Tests: tests/napia-versiones.test.ts.
import type { RespuestaRed } from './buscar'
import type { TandaEstado } from './napia-tanda'
import { textos } from './idioma'

/** Una versión: la misma calidad y la misma duración, la tenga una persona o veinte. */
export interface Version {
  /** El archivo que se bajaría (de quien tiene lugar libre, si hay). */
  id: string
  /** «FLAC», «MP3»… y los kbps si es con pérdida y se saben. */
  formato: string
  kbps: number | null
  /** En segundos; null: quien lo tiene no lo dice. */
  duracion: number | null
  /** Cuántos segundos más (o menos, con signo) que lo pedido. 0: la misma. null: no se puede comparar. */
  segundos: number | null
  /** Es menos que la calidad que se pidió. */
  menosCalidad: boolean
  /** El nombre del archivo dice que es otra («remix», «en vivo»). */
  otra: string | null
  personas: number
  conLugar: boolean
}

/** El archivo elegido, guardado con el tema en la tanda: si NAPIA se cierra antes de bajarlo, se sigue sabiendo cuál era. */
export interface Elegido { usuario: string; archivo: string; /** «MP3 192», para decirlo. */ dice: string }

export type RespuestaVersiones = { versiones: Version[]; cuando: number } | Extract<RespuestaRed, { error: string }>

export interface ElegirApi {
  /** Qué versiones hay de ese tema ahora (una búsqueda, con el ritmo de siempre; lo mirado hace menos de 10 minutos no se vuelve a buscar). */
  versiones: (tema: { artist: string; title: string; duration: number | null }, deNuevo?: boolean) => Promise<RespuestaVersiones>
  /** Baja esa versión de ese tema de la lista (`lista`: su identificador en la tanda, `raizDe`): va primera en la fila, apenas termine lo que baja. */
  elegirVersion: (lista: string, tema: { artist: string; title: string; renglones?: number[] }, id: string) => Promise<TandaEstado>
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`

const T = textos({
  igual: { es: 'es la duración que pediste, con menos calidad', en: "it's the length you asked for, in lower quality" },
  ahoraSi: { es: 'es como lo pediste: apareció ahora', en: "it's what you asked for: it turned up now" },
  mas: { es: (s: string) => `dura ${s} más: puede ser otra versión`, en: (s: string) => `${s} longer: it may be another version` },
  menos: { es: (s: string) => `dura ${s} menos: puede ser otra versión`, en: (s: string) => `${s} shorter: it may be another version` },
  otra: { es: (w: string) => `dice «${w}»: es otra versión`, en: (w: string) => `it says “${w}”: it's another version` },
  conMenos: { es: 'con menos calidad que la que pediste', en: 'lower quality than you asked for' },
  conPedida: { es: 'con la calidad que pediste', en: 'in the quality you asked for' },
  yMenos: { es: ', y con menos calidad', en: ', and in lower quality' },
})

/** «MP3 192», «FLAC». */
export const formatoDe = (v: Pick<Version, 'formato' | 'kbps'>) => (v.kbps ? `${v.formato} ${v.kbps}` : v.formato)
/** En qué se diferencia de lo pedido, en una frase. */
export function enQueDifiere(v: Pick<Version, 'segundos' | 'menosCalidad' | 'otra'>): string {
  const cola = v.menosCalidad ? T.yMenos : ''
  if (v.otra) return T.otra(v.otra) + cola
  if (v.segundos == null) return v.menosCalidad ? T.conMenos : T.conPedida
  if (v.segundos === 0) return v.menosCalidad ? T.igual : T.ahoraSi
  return (v.segundos > 0 ? T.mas : T.menos)(mmss(Math.abs(v.segundos))) + cola
}
export const duracionDe = (v: Pick<Version, 'duracion'>) => (v.duracion == null ? null : mmss(v.duracion))
