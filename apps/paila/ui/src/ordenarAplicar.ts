// Qué aplica el botón «Aplicar N cambios» de Ordenar: lo que está tildado y sin error en sus grupos, nada más. Lo que está en la
// barra de arriba y no es de Ordenar (volumen parejo, recortes, copias mejores de Sonido) queda ahí, para aplicarlo desde ahí.
// Y al revés: mientras estás en Ordenar, la barra de arriba muestra solo eso otro (`aparteDeOrdenar`), sin botón verde.
import { vaEnOrdenar, type ApplyOptions, type ApplyResult, type FilaRevision, type PendingChange, type RevisionOrdenar, type Visto } from '@paila/shared/types'
import { avisosDeAplicar, vistosDe } from './aplicarOpciones'
import { T } from './Ordenar.textos'

/** Lo que Ordenar muestra tildado y sin error: lo que cuenta y aplica su botón. */
export const tildadas = (r: RevisionOrdenar): FilaRevision[] => Object.values(r.grupos).flat().filter((f) => f.on && !f.error)
/** Los números de la lista única (core/aplicar.ts) de lo que Ordenar muestra tildado: los mismos que cuenta el botón. */
export const idsDeOrdenar = (r: RevisionOrdenar): number[] => tildadas(r).map((f) => f.id)
/** Lo que manda el botón de Ordenar: esos mismos renglones, cada uno con su huella (si la lista cambió por atrás, ese no se aplica). */
export const vistosDeOrdenar = (r: RevisionOrdenar): Visto[] => vistosDe(tildadas(r))
/** Con qué llama a Aplicar el botón de Ordenar: lo tildado, y «borrar» solo si la casilla «Borrar definitivo» está tildada. */
export const pedidoDeOrdenar = (r: RevisionOrdenar, borrar: boolean): [Visto[], ApplyOptions | undefined] => [vistosDeOrdenar(r), borrar ? { borrar: true } : undefined]
/**
 * De lo que ese botón va a aplicar, cuánto va a la papelera (lo que cuenta la casilla «Borrar definitivo») y cuánto de eso no deja
 * otra copia igual en tu música. Lo que falló no cuenta: no se aplica (antes la casilla lo contaba igual y decía de más).
 */
export function aLaPapeleraDeOrdenar(r: RevisionOrdenar): { aPapelera: number; sinCopia: number } {
  const van = tildadas(r).filter((f) => f.campo === 'papelera')
  return { aPapelera: van.length, sinCopia: van.filter((f) => f.sinOtraCopia).length }
}
/**
 * Qué dice Ordenar después de su Aplicar. `msg`: lo que no se pudo (queda marcado en la lista con su motivo) o el error entero.
 * `carteles`: los mismos de la barra de arriba (aplicarOpciones.ts): cuánto se borró para siempre, que no se borró nada si se canceló
 * con «Borrar definitivo» tildado, lo que no se tocó porque la lista cambió (eso no queda marcado: la lista ya está al día) y, si
 * hace falta, cómo terminó cada cambio.
 */
export function trasAplicarOrdenar(r: ApplyResult | string | null): { msg: string | null; carteles: { texto: string; tipo: 'ok' | 'info' }[] } {
  if (r == null || typeof r === 'string') return { msg: r, carteles: [] }
  // en cambios, como lo dice el texto, y solo los que de verdad quedaron marcados: dos cambios de un tema que falla son dos
  // (`failed` trae uno por tema), y el mover que ya no va salió de la lista (lo dice la cuenta entera, igual que en la barra)
  const a = avisosDeAplicar(r), marcados = r.cuenta ? r.cuenta.fallaron : r.failed.length - (r.cambiaron ?? 0)
  const carteles = [{ texto: a.borrados, tipo: 'ok' as const }, { texto: a.sinBorrar, tipo: 'info' as const }, { texto: a.cambiaron, tipo: 'info' as const }, { texto: a.cuenta, tipo: 'info' as const }].filter((c) => c.texto)
  return { msg: marcados > 0 ? T.noSePudieron(marcados) : null, carteles }
}

/**
 * De lo tildado en Ordenar, cuánto elegiste vos en otra pantalla (Duplicados, Organizar, la ficha…). La página lo dice aparte de lo
 * que propone PAILA: así «PAILA propone N» es el mismo N que lleva «Ordenar» en la barra del costado y que dice «Ordenar propone»
 * en la de arriba, y lo tuyo es lo que esa barra llama «Para aplicar». Antes la página sumaba todo junto (523 contra 516, 23/12).
 */
export const elegidosEnOrdenar = (r: RevisionOrdenar): number => Object.values(r.grupos).flat().filter((f) => f.on && !f.error && f.aMano).length

/**
 * Lo que la barra de arriba muestra mientras estás en Ordenar: solo lo que esa pantalla NO muestra (lo que elegiste en otra y no
 * es de Ordenar: volumen parejo, recortes, BPM, copias mejores). Lo de Ordenar ya está en la pantalla, con su número y su Aplicar:
 * antes la barra lo contaba de nuevo, con otro Aplicar verde y a veces otro número (25 arriba y 512 abajo, auditoría de diseño del 11/12).
 */
export const aparteDeOrdenar = (pendientes: PendingChange[]): PendingChange[] => pendientes.filter((p) => !vaEnOrdenar(p))
