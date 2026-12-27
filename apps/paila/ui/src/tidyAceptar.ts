// «Para mirar a mano» (Tidy.tsx): qué temas entran cuando se aceptan varios de un clic («Aceptar los N», «Aceptar estos K»).
// Quedan afuera, para aceptar de a uno con el motivo a la vista: el nombre de archivo que chocaría con otro (es un duplicado) y
// lo que sacaría lo que distingue a un tema de otro que está con él (core/tidy-distingue.ts). El número del botón es el de acá.
import type { TidyReview } from '@paila/shared/types'

/** `grupos`: los renglones de cada tema. Devuelve los temas que se pueden aceptar en tanda. */
export const enTanda = (grupos: TidyReview[][]): TidyReview[][] => grupos.filter((xs) => !xs.some((x) => (x.field === 'filename' && x.blocked) || x.frena))
