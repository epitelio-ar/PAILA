// En qué grupo va cada tema de la lista que baja (Bajando). El autor, 14/12: «los truchos o demás quedan en curso y hacen bulto»;
// 15/12: «bajando ya no muestra como antes, solo desplegables que son feos». Cada tema va a un grupo (en curso, por bajar, llegó, no
// se consiguió) y cada grupo es una cifra que se toca para ver esos (Temas.tsx); «Todos», en el orden de la lista. Puro: lo prueba
// tests/napia-menu-secciones.test.tsx.
import type { TrackProgress } from '@paila/shared/napia'

/** Llegó, pero solo en calidad falsa (o no apareció una copia mejor que la tuya): va con lo que no se bajó. */
export const falsa = (t: TrackProgress) => t.calidad?.estado === 'soloFalsa' || t.calidad?.estado === 'sinMejor'
/** Se está revisando o la está bajando de otra fuente: todavía puede servir. */
export const enRevision = (t: TrackProgress) => t.calidad?.estado === 'revisando' || t.calidad?.estado === 'otraFuente'
/** Llegó trucha y espera otra fuente al final: no baja ahora, así que no va con lo que está bajando. */
export const truchoEsperando = (t: TrackProgress) => t.calidad?.estado === 'trucho'

export type Grupo = 'curso' | 'espera' | 'listo' | 'falta'

export function grupoDe(t: TrackProgress): Grupo {
  if (falsa(t) || t.state === 'noEncontrado' || t.state === 'fallo' || truchoEsperando(t)) return 'falta'
  if (t.state === 'buscando' || t.state === 'bajando' || enRevision(t)) return 'curso'
  if (t.state === 'bajado' || t.state === 'yaEstaba') return 'listo'
  return 'espera' // en espera, o parado (sigue la próxima vez)
}

/** Las cifras de arriba (sin lo trucho que todavía espera otra fuente: eso no terminó). */
export const FILTRO = {
  faltan: (t: TrackProgress) => t.state === 'noEncontrado' || t.state === 'fallo' || falsa(t),
  listos: (t: TrackProgress) => (t.state === 'bajado' || t.state === 'yaEstaba') && !falsa(t) && grupoDe(t) === 'listo',
}

/** Qué temas muestra la lista de Bajando: todos (en el orden de la lista) o los de un grupo. */
export type Filtro = 'todos' | Grupo
export const filtrar = (ts: TrackProgress[], f: Filtro) => (f === 'todos' ? ts : ts.filter((t) => grupoDe(t) === f))

/** Cuántos hay en cada grupo. */
export function contar(ts: TrackProgress[]): Record<Grupo, number> {
  const c: Record<Grupo, number> = { curso: 0, espera: 0, listo: 0, falta: 0 }
  for (const t of ts) c[grupoDe(t)]++
  return c
}

/**
 * Qué parte de una lista larga se dibuja (una lista de mejorar calidad tiene 800 temas): hasta `max` filas alrededor de la primera
 * en curso, para que lo que está pasando siempre esté en la caja (antes se cortaba en las primeras 400 y lo que bajaba quedaba
 * afuera). `desde`: el número de la primera fila dibujada; `foco`: la primera en curso dentro de lo dibujado (-1: ninguna).
 */
export function ventana(ts: TrackProgress[], max: number): { desde: number; filas: TrackProgress[]; foco: number } {
  const primera = ts.findIndex((t) => grupoDe(t) === 'curso')
  if (ts.length <= max) return { desde: 0, filas: ts, foco: primera }
  const desde = primera < 0 ? 0 : Math.max(0, Math.min(ts.length - max, primera - Math.floor(max / 3)))
  return { desde, filas: ts.slice(desde, desde + max), foco: primera < 0 ? -1 : primera - desde }
}
