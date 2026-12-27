// EL NÚMERO de lo que vas a aplicar, en un solo lugar: cuenta CAMBIOS (un tema puede tener varios) y, al lado, en cuántos temas. La
// línea de arriba, la ventana, su botón, el avance que manda el motor (core/aplicar-avance.ts) y el resultado (core/aplicar-recibo.ts)
// usan esta cuenta y estos tipos: así no pueden decir números distintos (el autor, 24/12: «dice una cantidad y después aparece otra
// más grande»). Test: tests/aplicar-un-numero.test.tsx.
import type { PendingChange, ResultadoDeAplicar } from './types'

/** Los renglones de la ventana, en el orden en que se aplican (core/aplicar.ts). `otros`: solo si no se sabe qué era (ver `tipoDe`). */
export const TIPOS_DE_APLICAR = ['papelera', 'datos', 'volumen', 'recortes', 'dj', 'mover', 'tapas', 'reemplazos', 'otros'] as const
export type TipoAplicar = (typeof TIPOS_DE_APLICAR)[number]

const TIPO: Partial<Record<PendingChange['field'], TipoAplicar>> = {
  papelera: 'papelera', limpieza: 'papelera', comprimido: 'papelera', mover: 'mover', cover: 'tapas', folderCover: 'tapas',
  reemplazo: 'reemplazos', replaygain: 'volumen', trim: 'recortes', bpm: 'dj', key: 'dj', serato: 'dj',
}
/** En qué renglón va un cambio. Nombres, tags y comentarios son «datos»; sin campo (una pantalla que no lo mandó), «otros». */
export const tipoDe = (field: string | undefined): TipoAplicar => (field == null ? 'otros' : TIPO[field as PendingChange['field']] ?? 'datos')

export interface CuentaDeCambios {
  /** El número: cuántos cambios. */
  cambios: number
  /** En cuántos temas, y cuántos archivos que no son temas (lo de Espacio y los ZIP/RAR no tienen ficha: `fileId` 0). */
  temas: number; otros: number
  /** Por tipo, solo los que hay, en orden. Suman `cambios`. */
  tipos: { tipo: TipoAplicar; total: number }[]
}
export function contarCambios(filas: { field?: string; fileId: number }[]): CuentaDeCambios {
  const por = new Map<TipoAplicar, number>(), temas = new Set<number>()
  let otros = 0
  for (const f of filas) {
    const t = tipoDe(f.field)
    por.set(t, (por.get(t) ?? 0) + 1)
    if (f.fileId > 0) temas.add(f.fileId); else otros++
  }
  return { cambios: filas.length, temas: temas.size, otros, tipos: TIPOS_DE_APLICAR.filter((t) => por.has(t)).map((tipo) => ({ tipo, total: por.get(tipo)! })) }
}

/** Cómo va un tipo mientras se aplica: hechos, y los que terminaron sin aplicarse (no se pudo, cambió, ya no hacía falta). */
export interface AvanceTipo { tipo: TipoAplicar; total: number; hechos: number; no: number }
/** Cómo empieza: todo en cero. Lo usan el motor, la app mientras espera para arrancar y la ventana apenas se aprieta. */
export const avanceEnCero = (filas: { field?: string; fileId: number }[]): AvanceTipo[] => contarCambios(filas).tipos.map((t) => ({ ...t, hechos: 0, no: 0 }))
/** Lo que el motor cuenta de un Aplicar en marcha, y cómo terminó (va en el JobState del proceso `apply`). */
export interface AvanceAplicar {
  /** `preparando`: espera a que nada más esté leyendo los archivos; todavía no tocó ninguno. */
  etapa: 'preparando' | 'aplicando'
  tipos: AvanceTipo[]
  /** Se pidió borrar para siempre lo que va a la papelera. */
  borrar: boolean
  recibo?: ReciboAplicar
}

/** Por qué unos cambios no se aplicaron: los que terminaron igual y por lo mismo, juntos. `cuantos` son cambios; `temas`, en cuántos temas o archivos; `rels`: hasta 200 de sus nombres, para mostrarlos; `ids`: sus números en la lista (para «Probar de nuevo»). */
export interface NoAplicados { resultado: ResultadoDeAplicar; motivo: string | null; cuantos: number; temas: number; rels: string[]; ids: number[] }
/** El comprobante de un Aplicar: `aplicados` de `pedidos`, por tipo, y qué pasó con cada uno que no. Todo suma. */
export interface ReciboAplicar {
  /** El número de este Aplicar en el Historial (null si no se aplicó nada). */
  tanda: number | null
  pedidos: number; aplicados: number
  tipos: { tipo: TipoAplicar; total: number; hechos: number; no: NoAplicados[] }[]
  /** Se canceló y quedó algo sin hacer. */
  cancelado: boolean
  borrado?: { deleted: number; bytes: number }
  /** Lo que fue a la papelera, se pidió borrar y no se pudo: sigue ahí. */
  sinPoderBorrar?: { rel: string; error: string }[]
  /** Se canceló con «Borrar para siempre» tildado: no se borró nada, y estos siguen en la papelera. */
  sinBorrar?: number
  /** Al mover quedaron archivos sueltos en las carpetas viejas: no eran de este Aplicar y van en una lista nueva (cuántos). */
  quedan?: number
}
