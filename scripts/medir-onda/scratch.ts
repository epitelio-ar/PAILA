// Lo que comparten las pruebas del scratch en la app compilada (probar-scratch-app.ts y medir-scratch-app.ts): un ayudante que se
// instala en la ventana y anota lo que hace el plato, la mano, el reproductor y los cuadros, y cómo mover el mouse a una velocidad dada.
//
// Por la placa no sale nada: la salida del plato es una sin aparato y el reproductor está con el volumen en cero (las dos cosas las
// deja scripts/medir-onda/preparar.ts). Lo que «suena» se mira adentro del plato, antes del volumen.
import type { App } from '../conducir'
import type { mouse } from './preparar'

type Mouse = Awaited<ReturnType<typeof mouse>>

/** Se instala en la ventana con la onda de cerca a la vista (después de `mostrar`, que ya dejó la salida sin aparato). */
export const AYUDANTE = `(() => {
  if (!window.__salida) throw new Error('La salida del plato no quedó sin aparato: no sigo')
  const s = window.__s = { ...window.__salida, med: [], mano: [], cuadros: [], audio: [], on: true }
  const hora = () => performance.timeOrigin + performance.now(), reloj = () => s.ctxs[0]?.currentTime ?? -1
  // «reloj» avanza a los saltos (de a una tanda de bloques, ~10 ms): alcanza para ubicar, no para decir qué pasó primero. «fino» es el
  // lugar del reloj del sonido que está SALIENDO en este instante (getOutputTimestamp), sin saltos: con él se compara al milisegundo.
  const fino = () => { const o = s.ctxs[0]?.getOutputTimestamp?.(); return o && o.performanceTime > 0 ? o.contextTime + (performance.now() - o.performanceTime) / 1000 : -1 }
  s.marca = (nombre) => s.audio.push([hora(), nombre, 0, reloj(), fino()])
  const caja = document.querySelector('.grilla-zoom')
  let f = caja[Object.keys(caja).find((k) => k.startsWith('__reactFiber'))]
  while (f && !f.memoizedProps?.freno) f = f.return
  s.freno = f.memoizedProps.freno; s.plato = s.freno.plato
  s.plato.medir((m) => { if (s.on) s.med.push([hora(), m.t, m.lugar, m.velocidad, m.volumen, m.pico, m.salto, m.avisos, m.edadMs, m.sono, m.sinHora]) })
  // después de la app (que escucha en la caja y en la raíz): el freno ya tiene el lugar nuevo
  const mano = (e) => { if (s.on && s.freno.frenado()) s.mano.push([performance.timeOrigin + e.timeStamp, s.freno.currentTime, reloj(), e.type === 'pointermove' ? 0 : 1]) }
  window.addEventListener('pointerrawupdate', mano); window.addEventListener('pointermove', mano)
  window.addEventListener('pointerup', () => s.marca('suelta'), true)
  const a = document.querySelector('.player audio')
  for (const n of ['play', 'playing', 'pause', 'seeking', 'seeked']) a?.addEventListener(n, () => s.audio.push([hora(), n, a.currentTime, reloj(), fino()]))
  // «playing» es que el reproductor dice que sigue; «avanza», el momento en que su reloj empieza a correr de verdad (se mira sin esperar al cuadro)
  a?.addEventListener('playing', () => {
    const c0 = a.currentTime, t0 = performance.now(), canal = new MessageChannel()
    canal.port1.onmessage = () => { if (a.currentTime > c0) s.audio.push([hora(), 'avanza', a.currentTime, reloj(), fino()]); else if (performance.now() - t0 < 500 && !a.paused) canal.port2.postMessage(0) }
    canal.port2.postMessage(0)
  })
  const cuadro = () => { if (s.on) s.cuadros.push(performance.now()); requestAnimationFrame(cuadro) }
  requestAnimationFrame(cuadro)
  s.boton = document.querySelector('.player-der [aria-pressed=true]')
  const r = caja.getBoundingClientRect()
  return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), ancho: r.width, volumen: a ? a.volume : null }
})()`

/** [hora en que llegó a la pantalla, reloj del sonido, lugar, velocidad (×), volumen del plato, pico, salto, avisos, edad en ms, reloj del último sonido, avisos sin hora] */
export type Med = [number, number, number, number, number, number, number, number, number, number, number]
/** Un aviso del mouse: [su hora, dónde quedó la mano, reloj del sonido al atenderlo, 1 si es de los que no esperan al cuadro] */
export type Mano = [number, number, number, number]
/** Algo que pasó (lo que avisa el reproductor, o una marca: 'suelta', 'cambio'…): [hora, qué, por dónde iba el reproductor, reloj del sonido, reloj del sonido sin saltos] */
export type Hecho = [number, string, number, number, number]
export interface Anotado { med: Med[]; mano: Mano[]; cuadros: number[]; audio: Hecho[] }
export interface Estado {
  ctxs: number; estado: string | null; hz: number; base: number; salidaMs: number; pedidas: { latencyHint?: string; sinkId?: string }[]; salidas: string[]
  puesto: { id: number; desde: number; hasta: number; final: boolean } | null; pedido: { id: number; desde: number } | null; agarrado: number | null
  ganancia: number | null; conPlato: boolean; cortes: { underrunEvents?: number; underrunDuration?: number } | null
}

/** Lo anotado desde la última vez (y lo borra). */
export const tomar = (app: App) => app.js<Anotado>('(() => { const s = window.__s, r = { med: s.med, mano: s.mano, cuadros: s.cuadros, audio: s.audio }; s.med = []; s.mano = []; s.cuadros = []; s.audio = []; return r })()')

/** Cómo está el plato por dentro (son campos privados: desde afuera se leen igual). */
export const estado = (app: App) => app.js<Estado>(`(() => {
  const s = window.__s, c = s.ctxs[0], p = s.plato, st = c?.playbackStats
  return { ctxs: s.ctxs.length, estado: c ? c.state : null, hz: c ? c.sampleRate : 0, base: c ? c.baseLatency * 1000 : 0, salidaMs: c ? c.outputLatency * 1000 : 0, pedidas: s.pedidas, salidas: s.salidas,
    puesto: p.puesto, pedido: p.pedido, agarrado: p.agarrado, ganancia: p.gan ? p.gan.gain.value : null, conPlato: s.freno.plato === p,
    cortes: st ? { underrunEvents: st.underrunEvents, underrunDuration: st.underrunDuration } : null }
})()`)

/** Espera a que se cumpla algo; devuelve cuánto tardó (ms) o -1 si no pasó. */
export async function hasta(que: () => Promise<boolean>, ms: number) {
  const t0 = performance.now()
  while (performance.now() - t0 < ms) { if (await que()) return Math.round(performance.now() - t0); await new Promise((r) => setTimeout(r, 30)) }
  return -1
}

/**
 * Mueve el mouse apretado durante `ms`, por donde diga `donde` (píxeles, según los ms que pasaron), avisando cada 8 ms como un mouse
 * común (125 avisos por segundo) y en píxeles enteros. No usa `setTimeout`: en Windows salta de a 15 ms y sería un mouse a los tirones.
 */
export async function manejar(m: Mouse, y: number, ms: number, donde: (t: number) => number) {
  const t0 = performance.now()
  let ultimo = NaN, enviado: Promise<void> = Promise.resolve()
  for (let n = 1; ; n++) {
    while (performance.now() - t0 < n * 8) await new Promise((r) => setImmediate(r))
    const t = Math.min(ms, performance.now() - t0), x = Math.round(donde(t))
    // sin esperar la respuesta: Chromium la da recién con el cuadro, y esperándola el mouse quedaría en 60 avisos por segundo
    if (x !== ultimo) { enviado = m.mueve(x, y); ultimo = x }
    if (t >= ms) { await enviado; return x }
  }
}

const orden = (xs: number[]) => [...xs].sort((a, b) => a - b)
export const mediana = (xs: number[]) => (xs.length ? orden(xs)[Math.floor(xs.length / 2)] : NaN)
export const p95 = (xs: number[]) => (xs.length ? orden(xs)[Math.min(xs.length - 1, Math.floor(xs.length * 0.95))] : NaN)

/** Dónde estaba la mano a una hora (entre los dos avisos de al lado). */
export function lugarDeLaMano(mano: Mano[], hora: number) {
  let i = mano.findIndex((x) => x[0] > hora)
  if (i < 0) return mano.at(-1)?.[1] ?? NaN
  if (i === 0) i = 1
  const [h0, l0] = mano[i - 1], [h1, l1] = mano[i] ?? mano[i - 1]
  return h1 > h0 ? l0 + ((l1 - l0) * (hora - h0)) / (h1 - h0) : l0
}

/**
 * Lo que hizo el plato en un rato de movimiento. `tono`: los Hz del tema de prueba, para saber cuánto puede cambiar el sonido de una
 * muestra a la otra a cada velocidad: un escalón mayor es un corte. `corte` es el peor escalón dividido por ese máximo (más de ~1,5 = corte).
 */
export function resumen(a: Anotado, hz: number, tono: number, amplitud = 0.5) {
  const m = a.med, v = m.map((x) => x[3]), bloque = (4 * 128) / hz
  const pendiente = (amplitud * 2 * Math.PI * tono) / hz
  let corte = 0, huecos = 0
  m.forEach((x, i) => {
    const vel = Math.max(Math.abs(v[i - 1] ?? 0), Math.abs(v[i]), Math.abs(v[i + 1] ?? 0))
    corte = Math.max(corte, x[6] / (pendiente * (Math.min(vel, 12) + 0.5) + 0.005))
    if (i && Math.abs(x[1] - m[i - 1][1] - bloque) > 1e-6) huecos++
  })
  // el atraso: cuánto antes estuvo la mano donde ahora está el plato (solo cuando va derecho, a velocidad pareja)
  const atrasos = m.filter((x) => Math.abs(x[3]) > 0.5).map((x) => ((lugarDeLaMano(a.mano, x[0]) - x[2]) / x[3]) * 1000).filter(Number.isFinite)
  const r = (n: number, d = 2) => +n.toFixed(d)
  return {
    avisos: m.length, velocidad: r(mediana(v)), velMax: r(Math.max(...v.map(Math.abs))), picoMax: r(Math.max(...m.map((x) => x[5])), 3), conSonido: r(m.filter((x) => x[5] > 0.002).length / (m.length || 1)),
    corte: r(corte), huecos, atrasoMs: r(mediana(atrasos), 1), atrasoP95: r(p95(atrasos), 1), edadMs: r(mediana(m.filter((x) => x[7]).map((x) => x[8])), 1), edadMax: r(Math.max(0, ...m.map((x) => x[8])), 1), sinHora: m.reduce((n, x) => n + (x[10] ?? 0), 0),
    crudosPorSeg: a.mano.length > 1 ? Math.round(a.mano.filter((x) => x[3]).length / ((a.mano.at(-1)![0] - a.mano[0][0]) / 1000)) : 0, porCuadroPorSeg: a.mano.length > 1 ? Math.round(a.mano.filter((x) => !x[3]).length / ((a.mano.at(-1)![0] - a.mano[0][0]) / 1000)) : 0, alPlatoPorSeg: m.length ? Math.round(m.reduce((s, x) => s + x[7], 0) / (m.length * bloque)) : 0,
  }
}
