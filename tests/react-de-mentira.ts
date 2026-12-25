// Un React de mentira para probar ganchos (hooks) sin página: guarda lo de cada gancho entre una pasada y la otra, como React, y corre
// los efectos después de dibujar, no en el medio (con su limpieza cuando cambia de qué dependen o al desmontar). Alcanza para ver qué
// hace un gancho cuando cambia lo que recibe, y qué pasa con lo que cambia entre el dibujo y sus efectos. Se usa así:
//   vi.mock('react', async (real) => ({ ...(await real<typeof import('react')>()), ...(await import('./react-de-mentira')).ganchos }))
//   const r = pasada(() => useAlgo(a, b))   // cada llamada es un render del mismo componente; `desmontar()` lo saca
type Efecto = { deps?: unknown[]; fin?: void | (() => void) }
// en `globalThis`: un test que carga la pantalla de cero (vi.resetModules) carga también este archivo de nuevo, y tiene que ser el mismo componente
const e = ((globalThis as { reactDeMentira?: { cajas: unknown[]; n: number; efectos: (() => void)[] } }).reactDeMentira ??= { cajas: [], n: 0, efectos: [] })

/** Un render del componente: corre `f` con los ganchos en su lugar y, cuando termina, los efectos que tocan. */
export function pasada<T>(f: () => T): T {
  e.n = 0; e.efectos = []
  const r = f()
  for (const efecto of e.efectos.splice(0)) efecto()
  return r
}
/** Saca el componente (corre las limpiezas) y deja todo como al empezar. */
export function desmontar() { for (const c of e.cajas) (c as Efecto | undefined)?.fin?.(); e.cajas = []; e.n = 0 }

export const ganchos = {
  useRef: (v: unknown) => { const k = e.n++; return (e.cajas[k] ??= { current: v }) },
  useState: (v: unknown) => {
    const k = e.n++
    if (!(k in e.cajas)) e.cajas[k] = typeof v === 'function' ? (v as () => unknown)() : v
    return [e.cajas[k], (x: unknown) => { e.cajas[k] = typeof x === 'function' ? (x as (a: unknown) => unknown)(e.cajas[k]) : x }]
  },
  useEffect: (f: () => void | (() => void), deps?: unknown[]) => {
    const k = e.n++, antes = e.cajas[k] as Efecto | undefined
    if (antes && deps && antes.deps && deps.length === antes.deps.length && deps.every((d, i) => Object.is(d, antes.deps![i]))) return
    e.efectos.push(() => { antes?.fin?.(); e.cajas[k] = { deps, fin: f() } })
  },
  useCallback: <F>(f: F) => f,
}
