// En qué grupo va cada tema de la lista que baja (Bajando). El autor, 14/12: «los truchos o demás quedan en curso y hacen bulto»;
// 15/12: «bajando ya no muestra como antes, solo desplegables que son feos». Cada tema va a un grupo (en curso, por bajar, llegó, no
// se consiguió) y cada grupo es una cifra que se toca para ver esos (Temas.tsx); «Todos», en el orden de la lista. Puro: lo prueba
// tests/napia-menu-secciones.test.tsx. Mientras baja la carpeta entera de un disco hay un grupo más, «bajados sin revisar» (E177,
// 22/12): lo que ya bajó con la carpeta pero todavía no se revisó ni pasó a la lista. No es «llegó» ni cuenta como tal.
// Y otro, «para que escuches», si algo quedó en la Bandeja porque puede ser otra mezcla que la tuya: terminó, y no es «llegó» ni una falta.
// Tampoco lo que bajó, sirve y todavía no se pudo pasar a tu carpeta (`sinPasar`, E211): sigue «en curso» hasta que pasa.
import type { TrackProgress } from '@paila/shared/napia'
import { faltaPasar, noSePudoBuscar, paraEscuchar } from '@paila/shared/napia-en-curso'

/** Llegó, pero solo en calidad falsa (o no apareció una copia mejor que la tuya): va con lo que no se bajó. */
export const falsa = (t: TrackProgress) => t.calidad?.estado === 'soloFalsa' || t.calidad?.estado === 'sinMejor'
/** Se está revisando o la está bajando de otra fuente: todavía puede servir. */
export const enRevision = (t: TrackProgress) => t.calidad?.estado === 'revisando' || t.calidad?.estado === 'otraFuente'
/** Llegó trucha y espera otra fuente al final: no baja ahora, así que no va con lo que está bajando. */
export const truchoEsperando = (t: TrackProgress) => t.calidad?.estado === 'trucho'

/**
 * Todavía no terminó: espera, baja, falta revisarlo, llegó trucho y se vuelve a buscar, o no se pudo buscar por un corte de conexión (se
 * busca de nuevo en la misma lista, continua.ts, o la próxima vez). Lo que se buscó bien y no se consiguió ya terminó.
 */
export const sinTerminar = (t: TrackProgress) => grupoDe(t) !== 'listo' && grupoDe(t) !== 'escuchar' && (grupoDe(t) !== 'falta' || truchoEsperando(t) || noSePudoBuscar(t))

export type Grupo = 'curso' | 'espera' | 'revisar' | 'listo' | 'escuchar' | 'falta'

export function grupoDe(t: TrackProgress): Grupo {
  if (t.faltaRevisar) return enRevision(t) ? 'curso' : 'revisar'
  if (faltaPasar(t)) return 'curso'
  if (paraEscuchar(t)) return 'escuchar'
  if (falsa(t) || t.state === 'noEncontrado' || t.state === 'fallo' || truchoEsperando(t)) return 'falta'
  if (t.state === 'buscando' || t.state === 'bajando' || enRevision(t)) return 'curso'
  if (t.state === 'bajado' || t.state === 'yaEstaba') return 'listo'
  return 'espera' // en espera, o parado (sigue la próxima vez)
}

/** Bajó ahora y ya está en la carpeta de la lista: no falta revisarlo (la carpeta entera de un disco) ni pasarlo (`sinPasar`). Una copia reemplazada también es «bajado». */
export const enLaCarpeta = (t: TrackProgress) => t.state === 'bajado' && !t.faltaRevisar && !t.sinPasar

/** Las cifras de arriba (sin lo trucho que todavía espera otra fuente: eso no terminó). */
export const FILTRO = {
  faltan: (t: TrackProgress) => t.state === 'noEncontrado' || t.state === 'fallo' || falsa(t),
  listos: (t: TrackProgress) => !falsa(t) && grupoDe(t) === 'listo',
}

/** Qué temas muestra la lista de Bajando: todos (en el orden de la lista) o los de un grupo. */
export type Filtro = 'todos' | Grupo
export const filtrar = (ts: TrackProgress[], f: Filtro) => (f === 'todos' ? ts : ts.filter((t) => grupoDe(t) === f))

/** Cuántos hay en cada grupo. */
export function contar(ts: TrackProgress[]): Record<Grupo, number> {
  const c: Record<Grupo, number> = { curso: 0, espera: 0, revisar: 0, listo: 0, escuchar: 0, falta: 0 }
  for (const t of ts) c[grupoDe(t)]++
  return c
}

/** Sockseek ya lo pidió y todavía no llegó ni un byte: espera en la cola de quien lo tiene. */
export const enCola = (t: TrackProgress) => t.state === 'bajando' && !t.bytes && !t.percent

export type Haciendo = 'bajando' | 'cola' | 'buscando' | 'revisando' | 'pasando'
/** Qué está pasando con cada uno de los que están «en curso» (E208, 23/12: con cientos de temas, el número solo no decía nada). */
export function haciendo(ts: TrackProgress[]): Record<Haciendo, number> {
  const c: Record<Haciendo, number> = { bajando: 0, cola: 0, buscando: 0, revisando: 0, pasando: 0 }
  for (const t of ts) if (grupoDe(t) === 'curso') c[faltaPasar(t) ? 'pasando' : t.calidad?.estado === 'revisando' ? 'revisando' : t.calidad?.estado === 'otraFuente' || t.state === 'buscando' ? 'buscando' : enCola(t) ? 'cola' : 'bajando']++
  return c
}

/**
 * Qué parte de una lista larga se dibuja (una lista de mejorar calidad tiene 800 temas): hasta `max` filas alrededor de la primera
 * en curso (antes que una que solo espera en la cola del otro), para que lo que está pasando siempre esté en la caja (antes se cortaba en las primeras 400 y lo que bajaba quedaba
 * afuera). `desde`: el número de la primera fila dibujada; `foco`: la primera en curso dentro de lo dibujado (-1: ninguna).
 */
export function ventana(ts: TrackProgress[], max: number): { desde: number; filas: TrackProgress[]; foco: number } {
  const curso = (t: TrackProgress) => grupoDe(t) === 'curso', activa = ts.findIndex((t) => curso(t) && !enCola(t)), primera = activa < 0 ? ts.findIndex(curso) : activa
  if (ts.length <= max) return { desde: 0, filas: ts, foco: primera }
  const desde = primera < 0 ? 0 : Math.max(0, Math.min(ts.length - max, primera - Math.floor(max / 3)))
  return { desde, filas: ts.slice(desde, desde + max), foco: primera < 0 ? -1 : primera - desde }
}
