// Copiar temas a un pendrive, a una carpeta o al celular, sin pantalla: qué se manda según lo elegido, y la vista previa de las dos maneras de
// copiar (core/export.ts, para un equipo o el auto; core/carry.ts, para un celular) dicha igual. Prueba: tests/pendrive-y-celular.test.ts.
import { TODA_LA_MUSICA, type CarrySource, type CarpetasResumen, type ExportOptions, type ExportPlan, type PhoneOptions, type PhonePlan, type PhoneTarget } from '@paila/shared/types'
import type { Fuente } from './hooks/useElegidor'

/** Adónde: un pendrive, una carpeta que se eligió o un celular conectado con el cable. */
export type Donde = { tipo: 'pendrive' | 'carpeta'; ruta: string; nombre: string } | { tipo: 'celular'; nombre: string; celu: PhoneTarget }
/** Cómo se preparan en un pendrive o una carpeta: para un equipo, el auto o la compu, o para un celular (ocupan menos). */
export type Para = 'equipo' | 'celular'

/**
 * Lo que se manda a copiar. Una playlist (o toda tu música) entera va por su número, y así sale en su orden; con algo destildado o
 * sumado van los temas, primero los suyos en su orden. `lista`: los elegidos, en el orden en que se ven.
 */
export function queSeCopia(f: Fuente, ids: ReadonlySet<number>, lista: number[], nombre: string): CarrySource {
  if (!('ids' in f)) return { ids: lista, name: nombre }
  const suyos = f.ids.filter((id) => ids.has(id))
  if ((f.tipo === 'playlist' || f.tipo === 'toda') && suyos.length === f.ids.length && ids.size === new Set(f.ids).size) return { playlistId: f.tipo === 'toda' ? TODA_LA_MUSICA : f.id }
  const estan = new Set(suyos)
  return { ids: [...suyos, ...lista.filter((id) => !estan.has(id))], name: nombre }
}

/** Lo de fábrica. Toda tu música va en carpetas por artista y disco: miles de temas en una sola no se pueden recorrer. */
export const deFabrica = (toda: boolean): { equipo: Omit<ExportOptions, 'dest'>; celular: Omit<PhoneOptions, 'dest' | 'device'> } => ({
  equipo: { keepFlac: false, convert: true, numbered: true, subfolder: true, fat32: true, carpetas: toda, auto: toda },
  celular: { format: 'aac', quality: 'normal', layout: toda ? 'discos' : 'lista', numbered: true },
})

/** Cómo queda un tema: cómo se llama hoy y cómo se va a llamar allá. */
export interface Renglon { id: number; de: string; a: string; convierte: boolean; porque: string }
/** Lo que va a pasar, antes de copiar nada. */
export interface Cuenta {
  temas: number; bytes: number; /** null: no se sabe. */ libre: number | null; convierten: number
  /** Los que no van, con su motivo. */ saltean: string[]; avisos: string[]; /** No se deja: la carpeta está adentro de tu música. */ impide: boolean
  ejemplos: Renglon[]; carpetas?: CarpetasResumen
}
const MUESTRA = 12
const base = (rel: string) => rel.split('/').pop() ?? rel

/** Cuánto sobra: lo que no entra (0: entra, o no se sabe el lugar). */
export const sobra = (c: { bytes: number; libre: number | null }) => (c.libre != null && c.bytes > c.libre ? c.bytes - c.libre : 0)

// que no alcanza el lugar lo dice la barra: ese aviso va primero, o segundo si la carpeta está adentro de tu música
const avisos = (p: { warnings: string[]; totalBytes: number; freeBytes: number | null; insideLibrary?: boolean }) => {
  const i = p.insideLibrary ? 1 : 0
  return sobra({ bytes: p.totalBytes, libre: p.freeBytes }) ? p.warnings.filter((_w, k) => k !== i) : p.warnings
}

const saltean = (p: { skipped: { rel: string; reason: string }[] }) => p.skipped.map((s) => `${base(s.rel)}: ${s.reason}`)

export const cuentaEquipo = (p: ExportPlan): Cuenta => ({
  temas: p.items.length, bytes: p.totalBytes, libre: p.freeBytes, convierten: p.convertCount, saltean: saltean(p), avisos: avisos(p), impide: false, carpetas: p.carpetas,
  ejemplos: p.items.slice(0, MUESTRA).map((i) => ({ id: i.fileId, de: base(i.rel), a: i.outName, convierte: i.action === 'convert', porque: i.why ?? '' })),
})
export const cuentaCelular = (p: PhonePlan): Cuenta => ({
  temas: p.items.length, bytes: p.totalBytes, libre: p.freeBytes, convierten: p.convertCount, saltean: saltean(p), avisos: avisos(p), impide: !!p.insideLibrary,
  ejemplos: p.items.slice(0, MUESTRA).map((i) => ({ id: i.fileId, de: base(i.rel), a: i.outRel, convierte: i.action === 'convert', porque: i.why })),
})
