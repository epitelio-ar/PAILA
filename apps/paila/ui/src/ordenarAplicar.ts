// Qué aplica el botón «Aplicar N cambios» de Ordenar: lo que está tildado y sin error en sus grupos, nada más. Lo que está en la
// barra de arriba y no es de Ordenar (volumen parejo, recortes, copias mejores de Sonido) queda ahí, para aplicarlo desde ahí.
import type { RevisionOrdenar } from '@paila/shared/types'

/** Los números de la lista única (core/aplicar.ts) de lo que Ordenar muestra tildado: los mismos que cuenta el botón. */
export const idsDeOrdenar = (r: RevisionOrdenar): number[] => Object.values(r.grupos).flat().filter((f) => f.on && !f.error).map((f) => f.id)
