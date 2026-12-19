// Cuánto cuesta pintar las ondas de Escuchando, cuadro a cuadro (scripts/medir-onda.mjs). Onda inventada de 6 min, 100 puntos por segundo.
import { dibujarZoom, dibujarBajo } from '../../apps/paila/ui/src/ondaCanvas'
const porSeg = 100, seg = 360, n = porSeg * seg
const banda = (f: number) => { const a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = Math.min(255, Math.abs(Math.sin(i / f)) * 200 + (i % 47)); return a }
const tres = { porSeg, total: banda(13), graves: banda(29), medios: banda(7), agudos: banda(3) }
const una = { porSeg, total: banda(13), graves: banda(29) }
const gs = Array.from({ length: seg * 2 }, (_, i) => ({ t: i * 0.5, n: i % 4 === 0 ? 1 : 2, compas: Math.floor(i / 4) + 1 })) as never[]
const p = { acento: [255, 154, 60] as [number, number, number], crema: [246, 234, 211] as [number, number, number], fondo: '#0e1013' }
function lienzo(w: number, h: number) { const c = document.createElement('canvas'); c.style.width = w + 'px'; c.style.height = h + 'px'; document.body.appendChild(c); return c }
async function medir(nombre: string, f: (i: number) => void, _cv: HTMLCanvasElement) {
  // cuadros de verdad: cuánto tarda el JS de cada cuadro y cada cuánto llega el siguiente
  const N = 240, js: number[] = [], marcas: number[] = []
  await new Promise<void>((fin) => {
    let i = 0
    const cuadro = (ts: number) => { marcas.push(ts); const a = performance.now(); f(i); js.push(performance.now() - a); if (++i < N) requestAnimationFrame(cuadro); else fin() }
    requestAnimationFrame(cuadro)
  })
  const gaps = marcas.slice(11).map((m, k) => m - marcas[k + 10]).sort((a, b) => a - b)
  const prom = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
  return [nombre, { jsMs: +prom(js.slice(10)).toFixed(2), fps: +(1000 / prom(gaps)).toFixed(1), peorCuadroMs: +gaps[gaps.length - 1].toFixed(1), lentos: gaps.filter((g) => g > 20).length }]
}
;(window as any).correr = async () => {
  const z = lienzo(1600, 150), b = lienzo(1600, 48)
  const out: unknown[] = []
  let cache: any
  out.push(await medir('zoom 3 bandas', (i) => { cache = (dibujarZoom as any)(z, { t: 60 + i / 60, ventana: 8, onda: tres, gs, cues: [], p, tira: cache }) }, z))
  cache = undefined
  out.push(await medir('zoom 1 banda', (i) => { cache = (dibujarZoom as any)(z, { t: 60 + i / 60, ventana: 8, onda: una, gs, cues: [], p, tira: cache }) }, z))
  let cols: any
  out.push(await medir('abajo', (i) => { cols = dibujarBajo(b, { t: 60 + i / 60, total: seg, onda: una, gs, cues: [{ t: 30, nombre: 'A' }], p, cols }) }, b))
  const z2 = lienzo(2000, 190), b2 = lienzo(2000, 60)
  let c2: any, k2: any
  out.push(await medir('las dos juntas, 2000 px (1600 al 125 %), 3 bandas', (i) => { c2 = (dibujarZoom as any)(z2, { t: 60 + i / 60, ventana: 8, onda: tres, gs, cues: [], p, tira: c2 }); k2 = dibujarBajo(b2, { t: 60 + i / 60, total: seg, onda: tres, gs, cues: [], p, cols: k2 }) }, z2))
  return out
}
