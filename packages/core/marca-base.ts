// La marca de la base y lo que se guarda mientras no cambia (banco de velocidad del 14/12): varios pedidos de la ventana recalculaban lo
// mismo cada vez que se entraba a una pantalla (Ordenar armaba de nuevo 6 s, «lo que falta» revisaba lo que llegó y los discos cada vez),
// sin que nada hubiera cambiado. La marca cambia con cada escritura en la base, de esta conexión (`total_changes`) o de otra (`data_version`),
// así que lo guardado vale exactamente mientras la base es la misma. Tests: tests/velocidad-14-12.test.ts.
import type { Db } from './db'

/** Cambia con cada escritura en la base, de esta conexión o de otra (el análisis, otro hilo, otra PAILA). */
export function marcaBase(db: Db): string {
  const { t } = db.prepare('SELECT total_changes() AS t').get() as { t: number }
  const { v } = db.prepare('SELECT data_version AS v FROM pragma_data_version').get() as { v: number }
  return `${t}|${v}`
}

export interface Guardado<T> {
  /** Lo guardado si la base no cambió (ni `extra`) y no venció; si no, lo calcula de nuevo. */
  (): T
  /** Que lo próximo se calcule de nuevo. */
  olvidar(): void
}

/**
 * Guarda lo que devuelve `calcular` mientras la base no cambie. La marca se toma DESPUÉS de calcular: si el cálculo escribe (revisar lo
 * que llegó anota lo encontrado), lo suyo no cuenta como un cambio. `extra`: lo de afuera de la base que también cuenta (las carpetas
 * conectadas, el idioma). `vigencia`: a lo sumo cuántos ms (por lo que la base no ve, como un archivo tocado desde afuera).
 */
export function guardarPorMarca<T>(db: Db, calcular: () => T, o: { extra?: () => string; vigencia?: number; ahora?: () => number } = {}): Guardado<T> {
  const ahora = o.ahora ?? Date.now
  let g: { marca: string; at: number; valor: T } | null = null
  const marca = () => `${marcaBase(db)}|${o.extra?.() ?? ''}`
  const f = (() => {
    if (g && g.marca === marca() && (o.vigencia == null || ahora() - g.at < o.vigencia)) return g.valor
    const valor = calcular()
    g = { marca: marca(), at: ahora(), valor }
    return valor
  }) as Guardado<T>
  f.olvidar = () => { g = null }
  return f
}

export interface GuardadoLuego<T> {
  /** Lo guardado si la base no cambió (ni `extra`) y no venció; si no, lo calcula de nuevo, sin dejar parada la ventana. Dos pedidos a la vez esperan el mismo cálculo. */
  (): Promise<T>
  olvidar(): void
}

/**
 * Lo mismo que `guardarPorMarca` para un cálculo que se hace de a poco (soltando el proceso entre pasos): la marca se toma ANTES de
 * calcular, porque mientras tanto la base puede cambiar, y entonces lo calculado ya no vale para la marca de después.
 */
export function guardarPorMarcaLuego<T>(db: Db, calcular: () => Promise<T>, o: { extra?: () => string; vigencia?: number; ahora?: () => number } = {}): GuardadoLuego<T> {
  const ahora = o.ahora ?? Date.now
  let g: { marca: string; at: number; valor: T } | null = null
  let enCurso: Promise<T> | null = null
  const marca = () => `${marcaBase(db)}|${o.extra?.() ?? ''}`
  const f = (() => {
    if (g && g.marca === marca() && (o.vigencia == null || ahora() - g.at < o.vigencia)) return Promise.resolve(g.valor)
    const m = marca()
    enCurso ??= calcular().then((valor) => { g = { marca: m, at: ahora(), valor }; return valor }).finally(() => { enCurso = null })
    return enCurso
  }) as GuardadoLuego<T>
  f.olvidar = () => { g = null }
  return f
}
