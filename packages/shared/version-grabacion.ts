// Qué versión de un tema es una grabación, en palabras, para decir cuándo dos fuentes no coinciden («El código dice en vivo y el
// sonido dice de estudio»: Disco, año y pista, D227). La decide core/version-grabacion.ts; acá, solo cómo se guarda y cómo se dice.
import { textos } from './idioma'

/** `clase`: de estudio (nada dice otra cosa), en vivo, un remix u otra toma (demo, acústico, regrabación). `canal`: mono o estéreo, si se sabe. */
export interface VersionGrabacion { clase: 'estudio' | 'vivo' | 'mezcla' | 'otra'; canal?: 'mono' | 'stereo' }
/** Lo que dice una fuente: la versión, si se reconoce y alcanza para explicar; si no, la grabación tal cual («Tema (BBC session)»). */
export interface Dice { v?: VersionGrabacion; crudo?: string }
/** El código y la otra fuente (el sonido, o lo encontrado por el nombre) no son la misma grabación ni, con claridad, la misma versión. */
export interface Desacuerdo { codigo: Dice; otro: Dice; fuente: 'sonido' | 'nombre' }

const T = textos({
  estudio: { es: 'de estudio', en: 'studio' },
  vivo: { es: 'en vivo', en: 'live' },
  mezcla: { es: 'remix', en: 'remix' },
  otra: { es: 'otra toma', en: 'another take' },
  mono: { es: 'mono', en: 'mono' },
  stereo: { es: 'estéreo', en: 'stereo' },
  sonido: { es: (c: string, o: string) => `El código dice ${c} y el sonido dice ${o}`, en: (c: string, o: string) => `The code says ${c} and the sound says ${o}` },
  nombre: { es: (c: string, o: string) => `El código dice ${c} y por el nombre se encontró ${o}`, en: (c: string, o: string) => `The code says ${c} and the name search found ${o}` },
})

/** «en vivo», «de estudio, mono». Si solo cambia el canal, alcanza con el canal («mono»). */
export function versionTexto(v: VersionGrabacion, soloCanal = false): string {
  const canal = v.canal ? T[v.canal] : ''
  return soloCanal && canal ? canal : canal ? `${T[v.clase]}, ${canal}` : T[v.clase]
}

/** «El código dice en vivo y el sonido dice de estudio». */
export function desacuerdoTexto(d: Desacuerdo): string {
  const soloCanal = !!d.codigo.v && d.codigo.v.clase === d.otro.v?.clase
  const dice = (x: Dice) => (x.v ? versionTexto(x.v, soloCanal) : `«${x.crudo ?? '?'}»`)
  return T[d.fuente](dice(d.codigo), dice(d.otro))
}
