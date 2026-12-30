// Los discos que no se mudan porque a alguno de sus temas le falta una respuesta (core/organizer-espera.ts): en qué puerta se dicen, cuántos
// temas esperan y dónde está la pregunta. Puro. Tests: tests/arreglar-avisos.test.tsx.
import { estaEnRecibidos, parteDeCarta, type ParteConCambios } from '@paila/shared/arreglar-partes'
import type { CartaRevision, DiscoEnEspera, RevisionOrdenar } from '@paila/shared/types'

export type Pregunta = { tipo: CartaRevision['tipo']; parte: ParteConCambios }
const dir = (rel: string) => rel.slice(0, Math.max(0, rel.lastIndexOf('/')))
const donde = (c: CartaRevision) => (c.tipo === 'par' ? c.items.map((i) => i.rel) : c.tipo === 'choque' ? [c.rel, c.con] : [c.rel]).map(dir)

/** Los que se dicen en cada puerta: lo que llegó o las carpetas. */
export const discosDe = (r: Pick<RevisionOrdenar, 'esperan'>, parte: string): DiscoEnEspera[] =>
  (r.esperan?.discos ?? []).filter((d) => parte === (estaEnRecibidos(`${d.carpeta}/`) ? 'llego' : 'carpetas'))
export const temasDe = (ds: DiscoEnEspera[]): number => ds.reduce((n, d) => n + d.ids.length, 0)

/** Qué hay que contestar para que ese disco se mude, y en qué puerta. Vacío: no se sabe cuál de las preguntas es (en pantalla van las primeras). */
export function preguntasDe(d: DiscoEnEspera, r: Pick<RevisionOrdenar, 'decidir' | 'decidirN'>): Pregunta[] {
  const sirve = (t: CartaRevision['tipo']) => !d.porChoque || t === 'choque', out = new Map<string, Pregunta>()
  for (const c of r.decidir) if (sirve(c.tipo) && donde(c).includes(d.carpeta)) out.set(`${c.tipo}|${parteDeCarta(c)}`, { tipo: c.tipo, parte: parteDeCarta(c) })
  if (out.size) return [...out.values()]
  const hay = (['par', 'quien', 'choque'] as const).filter((t) => sirve(t) && (r.decidirN?.[t] ?? 0) > 0)
  const parte = estaEnRecibidos(`${d.carpeta}/`) ? 'llego' as const : 'carpetas' as const
  return hay.length === 1 ? [{ tipo: hay[0], parte: hay[0] === 'par' ? 'repetidos' : hay[0] === 'quien' ? 'nombres' : parte }] : []
}

/** De los renglones que esperan, los de un disco al que le falta aplicar los repetidos ya elegidos (`LecturaArreglar.esperanRepetidos`), qué discos son y cuántas copias se van. */
export function deDiscoConRepetidos<F extends { fileId: number }>(esperan: F[], discos: DiscoEnEspera[] = []): { filas: F[]; discos: string[]; copias: number } {
  const ids = new Set(esperan.map((f) => f.fileId)), suyos = discos.filter((d) => d.ids.some((id) => ids.has(id))), de = new Set(suyos.flatMap((d) => d.ids))
  return { filas: esperan.filter((f) => de.has(f.fileId)), discos: suyos.map((d) => d.disco), copias: suyos.reduce((n, d) => n + d.faltan, 0) }
}
