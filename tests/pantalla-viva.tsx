// Ayuda de tests: una pantalla dibujada de verdad, sin ventana, que se puede seguir usando (tests/numeros-mejorar.test.tsx,
// tests/numeros-pantallas.test.tsx). Lo que recuerda (useState, useRef, useMemo) se guarda acá, por orden de pedido; los efectos corren a
// mano después de cada dibujo; y los botones (Boton) quedan anotados con lo que harían, para apretarlos.
import { vi } from 'vitest'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const m = vi.hoisted(() => ({ celdas: [] as unknown[], i: 0, refs: [] as { current: unknown }[], r: 0, efectos: [] as { deps?: unknown[]; sacar?: unknown }[], e: 0, correr: [] as (() => void)[], memos: [] as { deps: unknown[]; v: unknown }[], k: 0 }))
vi.mock('react', async (orig) => {
  const R = await orig<typeof import('react')>()
  const useState = (inicial: unknown) => {
    const c = m.celdas, k = m.i++
    if (!(k in c)) c[k] = typeof inicial === 'function' ? (inicial as () => unknown)() : inicial
    return [c[k], (v: unknown) => { c[k] = typeof v === 'function' ? (v as (a: unknown) => unknown)(c[k]) : v }]
  }
  const useRef = (v: unknown) => (m.refs[m.r++] ??= { current: v })
  const useEffect = (f: () => unknown, deps?: unknown[]) => {
    const k = m.e++, antes = m.efectos[k]
    if (antes && deps && deps.every((d, j) => d === antes.deps?.[j])) return
    m.correr.push(() => { if (typeof antes?.sacar === 'function') antes.sacar(); m.efectos[k] = { deps, sacar: f() } })
  }
  const useMemo = (f: () => unknown, deps: unknown[]) => {
    const k = m.k++, antes = m.memos[k]
    if (!antes || deps.some((d, j) => d !== antes.deps[j])) m.memos[k] = { deps, v: f() }
    return m.memos[k].v
  }
  return { ...R, useState, useRef, useEffect, useMemo, useCallback: (f: unknown, deps: unknown[]) => useMemo(() => f, deps) }
})
const visto = vi.hoisted(() => ({ botones: [] as { texto: string; apretar: () => unknown; disabled?: boolean }[], ayudas: [] as string[] }))
const plano = (x: unknown): string => (Array.isArray(x) ? x.map(plano).join('') : x == null || typeof x === 'boolean' ? '' : typeof x === 'object' ? plano((x as { props?: { children?: unknown } }).props?.children) : String(x))
vi.mock('@paila/diseno', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  Info: (p: { tip: string }) => { visto.ayudas.push(p.tip); return null }, Nota: () => null,
  Boton: (p: { children: unknown; onClick?: () => unknown; disabled?: boolean }) => { visto.botones.push({ texto: plano(p.children), apretar: p.onClick ?? (() => {}), disabled: p.disabled }); return plano(p.children) },
}))

/** Deja contestar a lo que está en camino (promesas ya resueltas). */
export const respirar = async () => { for (let k = 0; k < 12; k++) await Promise.resolve() }
/** Dibuja, corre los efectos nuevos y espera; unas vueltas alcanzan para que lo pedido llegue. Devuelve lo que se lee, sin etiquetas. */
export async function dibujar(que: ReactElement): Promise<string> {
  let html = ''
  for (let v = 0; v < 4; v++) {
    alEmpezar()
    html = renderToStaticMarkup(que)
    for (const f of m.correr) f()
    await respirar()
  }
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
}
/** Antes de llamar a la pantalla como función (para mirar lo que devuelve): vuelve al primer useState. */
export function alEmpezar() { m.i = m.r = m.e = m.k = 0; m.correr = []; visto.botones = []; visto.ayudas = [] }
/** Irse de la pantalla: olvida todo lo que recordaba. */
export function cerrar() {
  for (const x of m.efectos) if (typeof x.sacar === 'function') x.sacar()
  m.celdas = []; m.refs = []; m.efectos = []; m.memos = []
}
/** Para poner en lugar de MenuMas: el menú «⋯» siempre abierto, y cada opción anotada como un botón más. */
export function menuAbierto(p: { children: (cerrar: () => void) => ReactElement }): ReactElement {
  const anotar = (x: unknown): void => {
    if (Array.isArray(x)) { x.forEach(anotar); return }
    const e = x as { type?: unknown; props?: { children?: unknown; onClick?: () => unknown } } | null
    if (!e || typeof e !== 'object') return
    if (e.type === 'button') visto.botones.push({ texto: plano(e.props?.children), apretar: e.props?.onClick ?? (() => {}) }); else anotar(e.props?.children)
  }
  const dentro = p.children(() => {}); anotar(dentro)
  return dentro
}
/** El botón que dice eso, del último dibujo. */
export const boton = (dice: RegExp) => visto.botones.find((b) => dice.test(b.texto))
/** Las ayudas (ⓘ) del último dibujo. */
export const ayudas = () => visto.ayudas.join('\n')
/** Una promesa que se contesta cuando el test quiere. */
export const aMano = <T,>() => { let listo!: (v: T) => void, falla!: (e: Error) => void; const p = new Promise<T>((a, b) => { listo = a; falla = b }); return { p, listo, falla } }
