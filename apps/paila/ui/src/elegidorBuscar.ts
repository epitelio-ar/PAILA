// Buscar una playlist o un disco por su nombre en la lista que se abre para elegirlo (Elegidor.tsx). Sin pantalla: tests/elegir-temas.test.ts.
import { plano } from '@paila/shared/tableview'

export interface Nombrado { id: number; nombre: string; /** El artista de un disco. */ sub?: string | null; n: number }
/** Cuántos se dibujan de una vez: con miles de discos, lo demás se encuentra escribiendo. */
const TOPE = 80

/** Los que tienen todas las palabras, sin tildes ni mayúsculas (primero los que empiezan así), y cuántos quedaron sin mostrar. */
export function buscarNombre<C extends Nombrado>(cosas: C[], q: string, tope = TOPE): { ver: C[]; faltan: number } {
  const qp = plano(q).trim(), palabras = qp.split(/\s+/).filter(Boolean)
  const van = palabras.length ? cosas.filter((c) => { const h = plano(`${c.nombre} ${c.sub ?? ''}`); return palabras.every((p) => h.includes(p)) }) : cosas
  const orden = qp ? [...van.filter((c) => plano(c.nombre).startsWith(qp)), ...van.filter((c) => !plano(c.nombre).startsWith(qp))] : van
  return { ver: orden.slice(0, tope), faltan: Math.max(0, orden.length - tope) }
}
