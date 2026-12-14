// Qué aplica el botón «Aplicar N cambios» de Ordenar: lo que está tildado y sin error en sus grupos, nada más. Lo que está en la
// barra de arriba y no es de Ordenar (volumen parejo, recortes, copias mejores de Sonido) queda ahí, para aplicarlo desde ahí.
// Y al revés: mientras estás en Ordenar, la barra de arriba muestra solo eso otro (`aparteDeOrdenar`), sin botón verde.
import { esDeOrdenar, type PendingChange, type RevisionOrdenar } from '@paila/shared/types'

/** Los números de la lista única (core/aplicar.ts) de lo que Ordenar muestra tildado: los mismos que cuenta el botón. */
export const idsDeOrdenar = (r: RevisionOrdenar): number[] => Object.values(r.grupos).flat().filter((f) => f.on && !f.error).map((f) => f.id)

/**
 * Lo que la barra de arriba muestra mientras estás en Ordenar: solo lo que NO es de Ordenar (volumen parejo, recortes, BPM,
 * copias mejores). Lo de Ordenar ya está en la pantalla, con su número y su Aplicar: antes la barra lo contaba de nuevo, con otro
 * Aplicar verde y a veces otro número (25 arriba y 512 abajo, auditoría de diseño del 11/12).
 */
export const aparteDeOrdenar = (pendientes: PendingChange[]): PendingChange[] => pendientes.filter((p) => !esDeOrdenar(p.field))
