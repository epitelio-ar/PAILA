// NAPIA, el control de calidad (control.ts): las piezas que no guardan nada entre un tema y otro.
// - `cuentaCalidad`: cuántos temas llegaron truchos, se reemplazaron, solo se encontraron así o llegaron sin revisar. Una sola cuenta,
//   para la pantalla mientras baja (control.ts, `cuenta`) y para el resumen y el Historial al terminar (tanda.ts, `resumir`): hasta el
//   25/12 eran dos y no decían lo mismo (E211).
// - `porSonido`: si lo que llegó es otra versión u otro tema, por cómo suena (huella.ts).
// - `porMezcla`: si es otra mezcla que tu copia (mono, estéreo), por lo medido en las dos.
// - `paciencia`: mover un archivo que el antivirus o sockseek todavía tienen tomado.
// Tests: tests/napia-calidad.test.ts y napia-cuentas.test.ts.
import type { CopiaTuya, CuentaCalidad, RevisionCalidad, TrackProgress } from '@paila/shared/napia'
import type { Revision } from './calidad'
import type { Parecido } from './huella'
import { canalesDe, otraMezcla } from '../identidad/mezcla'
import type { OtraMezcla } from '@paila/shared/canales'
import { T } from './control.textos'

/** Un tema de la lista, para reconocerlo en otra corrida. */
export const clave = (t: { artist: string; title: string }) => `${t.artist}\u0000${t.title}`.toLowerCase().replace(/\s+/g, ' ').trim()
/** La revisión de un tema que recién llega. */
export const nueva = (tuya: CopiaTuya | null): RevisionCalidad => ({ estado: 'revisando', nota: null, es: null, motivo: null, descartadas: 0, intentos: 0, tuya })

/**
 * La cuenta de la revisión de una lista. Todo son TEMAS, no archivos. «Descartados»: los temas con al menos una copia que no sirvió,
 * haya llegado entera (cada una quedó en la carpeta «descartados», que puede tener varias del mismo tema) o se haya cortado mientras
 * bajaba porque el pedazo ya sonaba trucho (muestra.ts: esa no deja archivo). Por eso el número no es el de archivos de esa carpeta.
 * «Reemplazados» y «sin revisar» son de los que llegaron: lo que no se pudo pasar a tu carpeta no cuenta (hasta el 25/12 un reemplazado
 * que terminaba «no se pudo» figuraba en las dos cuentas: E211).
 */
const llego = (t: Pick<TrackProgress, 'state' | 'sinPasar'>) => (t.state === 'bajado' || t.state === 'yaEstaba') && !t.sinPasar

export function cuentaCalidad(filas: Pick<TrackProgress, 'state' | 'calidad' | 'sinPasar'>[]): Omit<CuentaCalidad, 'activa' | 'buscandoOtra'> & { paraEscuchar: number; noEsMusica: number; otraVersion: number; sinRevisar: number } {
  const n = (fn: (c: NonNullable<TrackProgress['calidad']>, t: Pick<TrackProgress, 'state' | 'sinPasar'>) => boolean) => filas.filter((f) => f.calidad && fn(f.calidad, f)).length
  return {
    revisando: n((c) => c.estado === 'revisando'), descartados: n((c) => c.descartadas > 0 || !!c.enMuestra), reemplazados: n((c, t) => c.estado === 'reemplazado' && llego(t)),
    soloFalsa: n((c) => c.estado === 'soloFalsa'), noEsMusica: n((c) => c.estado === 'soloFalsa' && c.motivo === 'noEsMusica'), otraVersion: n((c) => c.estado === 'soloFalsa' && c.motivo === 'otraVersion'), paraEscuchar: n((c) => c.estado === 'paraEscuchar'), sinMejor: n((c) => c.estado === 'sinMejor'),
    sinRevisar: n((c, t) => c.estado === 'sinRevisar' && llego(t)),
  }
}

/** Lo que el control le pasa a `porSonido` (control.ts, ControlOpciones). */
export interface OpcionesSonido {
  reconocer?: (huella: string, duracion: number, fila: { artist: string; title: string; fuente?: string | null }) => Promise<boolean | null>
  buscaEstudio?: (fila: { artist: string; title: string }) => boolean
}

/**
 * ¿Es otra versión u otro tema, por cómo suena? (huella.ts) Con copia tuya, su huella contra la tuya; sin copia, AcoustID.
 * Devuelve el porqué (va como "otra versión": a descartados y otra fuente) o null si sirve o no se puede saber. `fuente`: de quién
 * vino el archivo, para quien anote lo que contestó AcoustID (no cambia nada de lo que se decide).
 */
export async function porSonido(o: OpcionesSonido, fila: TrackProgress, r: Revision, c: { tuya?: CopiaTuya | null }, p: Parecido | null | undefined, fuente?: string | null): Promise<string | null> {
  if (!r.huella) return null
  if (p !== undefined) return p === 'version' && !o.buscaEstudio?.(fila) ? T.suenaOtra : p === 'otro' ? T.esOtroTema : null
  if (c.tuya || !o.reconocer || !r.duracion) return null
  let ok: boolean | null = null
  try { ok = await o.reconocer(r.huella, r.duracion, { artist: fila.artist, title: fila.title, fuente }) } catch { ok = null }
  return ok === false ? T.esOtroTema : null
}

/**
 * ¿Lo que llegó es otra mezcla que tu copia? La misma regla que la Bandeja (identidad/mezcla.ts), con lo medido en los dos archivos: si la
 * tuya no se midió, null. No se puede preguntar antes de bajar (Soulseek no dice los canales), y el nombre no alcanza: «Pet Sounds» es
 * mono y no lo dice. Con `buscaEstudio` la tuya es en vivo o rara: que la de estudio sea otra mezcla es lo esperado.
 */
export const porMezcla = (o: OpcionesSonido, fila: TrackProgress, r: Pick<Revision, 'canales' | 'parecido'>, tuya: CopiaTuya | null | undefined): OtraMezcla | null =>
  !tuya || o.buscaEstudio?.(fila) ? null : otraMezcla(canalesDe(tuya.canales, tuya.parecido), canalesDe(r.canales, r.parecido))

/** Mover un archivo que el antivirus o sockseek todavía tienen tomado: unos intentos cortos. */
export async function paciencia(fn: () => boolean) {
  for (let i = 0; i < 5 && !fn(); i++) await new Promise((r) => setTimeout(r, 400))
}
