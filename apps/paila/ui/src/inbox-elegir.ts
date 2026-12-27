// Elegir la carpeta de la Bandeja desde la pantalla (Inbox.tsx). Si PAILA no la toma (es la carpeta de tu música o la contiene,
// o es de afuera en una PAILA de prueba) lo dice: antes el motivo existía y no llegaba a la pantalla; el botón parecía no hacer
// nada (prueba en la Mac, 26/12). Y cuándo la pantalla puede decir «No hay archivos nuevos en la carpeta» (`sinNadaNuevo`).
// Tests: tests/bandeja-por-enlace.test.ts, tests/bandeja-disco-afuera.test.ts.
import { avisarError } from './toast'

/** Abre el diálogo y, si se eligió una carpeta y PAILA la tomó, llama a `alCambiar`. Un rechazo se muestra con su motivo. */
export async function elegirBandeja(alCambiar: () => void | Promise<void>): Promise<void> {
  try { if (await window.paila.pickInboxFolder()) await alCambiar() } catch (e) { avisarError(e) }
}

/**
 * ¿Se puede decir «No hay archivos nuevos en la carpeta»? Solo si la carpeta se pudo mirar: con un aviso de que no está (el disco
 * se expulsó) o de que no se puede vigilar, eso no se sabe, y decirlo debajo del aviso lo contradecía. Un solo mensaje, el verdadero.
 */
export function sinNadaNuevo(st: { folder: string | null; error?: string | null } | null | undefined, aLaVista: number): boolean {
  return !!st?.folder && !st.error && aLaVista === 0
}
