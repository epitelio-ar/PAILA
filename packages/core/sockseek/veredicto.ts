// NAPIA, el control de calidad: qué se decide de un archivo que llegó, sin moverlo (lo mueve quien pregunta). Lo usan control.ts, apenas
// termina de bajar, y mirar-de-nuevo.ts, al final de la lista, con lo que la primera vez estaba en uso: la misma vara en las dos.
// - `motivo`: por qué no sirve (null con `r`: sirve; null sin `r`: no se pudo revisar, y `fallo` dice por qué).
// - `ahora`: no se pudo mirar AHORA (en uso, el programa no contestó: noesmusica.ts, `queFallo`). No dice nada de lo que hay adentro, y
//   después puede servir. Sin `ahora`, está dañado o a medio bajar: mirarlo otra vez da lo mismo.
// Tests: tests/napia-calidad.test.ts, napia-no-es-musica.test.ts y napia-apartadas.test.ts.
import type { CopiaTuya, MotivoTrucho, TrackProgress } from '@paila/shared/napia'
import { fraseMezcla, type OtraMezcla } from '@paila/shared/canales'
import type { ControlOpciones } from './control-opciones'
import { esMejor, type Revision } from './calidad'
import { otraVersion } from './otraversion'
import { compararHuellas } from './huella'
import { porMezcla, porSonido } from './control-partes'
import { cumplio } from './anuncio'
import { mirar, queFallo } from './noesmusica'
import { T } from './control.textos'

export interface Veredicto {
  r: Revision | null
  fallo: string | null
  ahora: boolean
  motivo: MotivoTrucho | null
  /** Lo que se dice y se anota de la copia si se aparta. */
  como: { nota: string | null; es: string | null; motivo: MotivoTrucho | null; otra?: string; mezcla?: OtraMezcla }
}

/** Revisa el archivo de `archivo` (la fila de sockseek: de quién vino y qué anunciaba) para el tema `fila`, contra tu copia. */
export async function veredicto(o: ControlOpciones, fila: TrackProgress, archivo: TrackProgress, tuya: CopiaTuya | null | undefined): Promise<Veredicto> {
  const file = archivo.path!
  // si no se llegó al archivo se vuelve a mirar; lo que por dentro no es música no trae revisión (noesmusica.ts)
  const { noEsMusica, fallo, error, ...visto } = await mirar(() => o.revisar!(file, o.calidad), o.esperaMirar)
  let r = visto.r
  // lo anunciado contra lo medido, para la ficha de ese usuario (antes de mirar tu copia: que no sea mejor no es culpa suya)
  if (r && archivo.fuente) {
    const entrega = cumplio(archivo.notaAnticipada, r)
    o.fama?.(archivo.fuente, entrega === 'buena' ? { tipo: 'buena', bytes: archivo.total, ms: archivo.msBajada } : { tipo: entrega, archivo: archivo.archivo }, archivo, r.nota ?? null)
  }
  // mandó algo que no se puede usar: pesa como uno dañado (puede no ser a propósito: un formato que PAILA no abre)
  if (noEsMusica && archivo.fuente) o.fama?.(archivo.fuente, { tipo: 'danada', archivo: archivo.archivo }, archivo, null)
  // cómo suena al lado de tu copia (huella.ts; undefined: no hay con qué comparar): si es el mismo audio, unos segundos de
  // diferencia no la descartan (esMejor, la misma vara que la Bandeja)
  const huellaTuya = r?.huella && tuya?.id != null ? o.huellaTuya?.(tuya.id) ?? null : null
  const parecido = r?.huella && huellaTuya ? compararHuellas(r.huella, r.duracion, huellaTuya, tuya!.duracion ?? null) : undefined
  // viene a reemplazar tu copia: si no es claramente mejor, no sirve (aunque sea buena)
  if (r && !r.motivo && tuya && !esMejor(r, tuya, parecido === 'mismo')) r = { ...r, motivo: 'noEsMejor' }
  // otra versión que no pediste (la acapella en vez del tema): no sirve, aunque la calidad esté bien
  // (lo que se eligió a mano sabiendo que era otra, no: ya se eligió; que no sea trucho se mira igual)
  const otra = noEsMusica || fila.elegido ? null : otraVersion(fila, file, archivo.archivo) ?? (r && !r.motivo ? await porSonido(o, fila, r, { tuya }, parecido, archivo.fuente) : null)
  // mejor que la tuya, pero otra mezcla: se aparta (medido en los dos archivos; antes de bajar no se sabe)
  const mezcla = r && !r.motivo && !otra ? porMezcla(o, fila, r, tuya) : null
  const motivo = noEsMusica ? 'noEsMusica' as const : otra ? 'otraVersion' as const : mezcla ? 'otraMezcla' as const : r?.motivo ?? null
  return {
    r, fallo, motivo, ahora: !!fallo && queFallo(error, file) === 'ahora',
    como: { nota: r?.nota ?? null, es: noEsMusica ? T.noEsMusica : otra ? T.esOtra(otra) : mezcla ? fraseMezcla(mezcla) : r?.es ?? null, motivo, otra: otra ?? undefined, mezcla: mezcla ?? undefined },
  }
}
