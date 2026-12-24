// Mide la onda de Escuchando en la app compilada, con la salida normal y con «Alta fidelidad»: cuántas veces por segundo se pinta en un
// lugar nuevo, el paso más grande, si retrocede y cuánto se separa de lo que mpv dice que suena (se le pregunta aparte, por su mismo
// canal). El dibujo solo lo mide scripts/medir-onda.mjs. Antes: `npm run build`.
//
//   node scripts/run-ts.mjs scripts/medir-onda-app.ts [--segundos 20] [--json salida.json]
//
// No molesta: ventana fuera de los monitores, música inventada y sin sonido (scripts/medir-onda/preparar.ts). Lo que tarda la placa de
// verdad no entra en esta medición.
import fs from 'node:fs'
import path from 'node:path'
import type { App } from './conducir'
import { espera, oirMpv, preparar } from './medir-onda/preparar'

const arg = (n: string, x: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : x }
const SEG = Number(arg('--segundos', '20')), JSON_ = arg('--json', '')
const est = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y), q = (p: number) => +a[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(2); return a.length ? { n: a.length, min: q(0), mediana: q(0.5), p95: q(0.95), max: q(1) } : null }

/** Se instala en la ventana: anota cada pintada de la onda de cerca (cuándo y en qué segundo del tema). */
const AYUDANTE = `(() => {
  const cv = document.querySelector('.grilla-zoom canvas'); if (!cv) return 'sin onda de cerca'
  let f = cv[Object.keys(cv).find((k) => k.startsWith('__reactFiber'))]
  while (f && !f.memoizedProps?.ahora) f = f.return
  const m = window.__m = { ahora: f.memoizedProps.ahora, on: false, pintadas: [], cuadros: 0, lecturas: [] }
  const c = cv.getContext('2d'), orig = c.drawImage.bind(c)
  let ult = null
  c.drawImage = (...a) => { if (m.on) { const t = m.ahora(); m.pintadas.push([performance.now(), t, a[1]]) } return orig(...a) }
  const cuadro = () => { if (m.on) { m.cuadros++; m.lecturas.push([performance.timeOrigin + performance.now(), m.ahora()]) } requestAnimationFrame(cuadro) }
  requestAnimationFrame(cuadro)
  return ''
})()`

interface Crudo { pintadas: [number, number, number][]; cuadros: number; lecturas: [number, number][] }
async function medir(app: App, mpv: Awaited<ReturnType<typeof oirMpv>> | null, seg = SEG) {
  await app.js('Object.assign(window.__m, { on: true, pintadas: [], cuadros: 0, lecturas: [] }); 0')
  const real: { at: number; s: number }[] = [], t0 = performance.now()
  while (performance.now() - t0 < seg * 1000) { if (mpv) { const x = await mpv.lugar(); if (x.s != null) real.push(x as { at: number; s: number }) } await espera(20) }
  const r = await app.js<Crudo>('(() => { const m = window.__m; m.on = false; return { pintadas: m.pintadas, cuadros: m.cuadros, lecturas: m.lecturas } })()')
  const nuevas = r.pintadas.filter((p, i) => i === 0 || p[1] !== r.pintadas[i - 1][1]), dt = (r.pintadas.at(-1)![0] - r.pintadas[0][0]) / 1000
  const pasos = nuevas.slice(1).map((p, i) => (p[1] - nuevas[i][1]) * 1000)
  // cada lugar que dijo mpv contra lo que se veía en ese momento (entre las dos lecturas de al lado)
  const dif: number[] = []
  let k = 0
  for (const x of real) { while (k < r.lecturas.length - 1 && r.lecturas[k + 1][0] <= x.at) k++; if (k < r.lecturas.length - 1 && r.lecturas[k][0] <= x.at) dif.push((r.lecturas[k][1] - x.s) * 1000 + Math.min(16.7, x.at - r.lecturas[k][0])) }
  return { cuadrosPorSegundo: +(r.cuadros / dt).toFixed(1), lugaresNuevosPorSegundo: +(nuevas.length / dt).toFixed(1), pasoMs: est(pasos), retrocesos: pasos.filter((p) => p < 0).length, contraMpvMs: est(dif) }
}

const { tmp, abrir, mostrar, borrar } = await preparar()
let app: App | null = null
const res: Record<string, unknown> = {}
try {
  for (const alta of [false, true]) {
    app = await abrir()
    await mostrar(app, alta)
    const falta = await app.js<string>(AYUDANTE)
    if (falta) { await app.captura(path.join(tmp, 'falla.png')); throw new Error(`${falta} (${tmp})`) }
    await espera(1500)
    const mpv = alta ? await oirMpv(app.pid) : null
    const n = alta ? 'alta fidelidad' : 'salida normal'
    res[n] = await medir(app, mpv)
    if (mpv) {
      // en pausa tiene que quedar en el lugar exacto; después de un salto, volver a coincidir
      await app.tecla(' '); await espera(700)
      // en pausa, con la salida nula, `audio-pts` es lo exacto; `time-pos` puede ser de un rato antes
      const p = await mpv.lugar(), v = await app.js<number>('window.__m.ahora()')
      res['en pausa, contra mpv (ms)'] = +((v - p.s!) * 1000).toFixed(2)
      await app.tecla(' '); await espera(300)
      await app.js("(() => { const i = document.querySelector('.onda-grande .onda-input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '120'); i.dispatchEvent(new Event('input', { bubbles: true })) })()")
      await espera(300) // mientras mpv salta, él sigue diciendo el lugar viejo
      res['alta fidelidad, desde un salto a 2:00'] = await medir(app, mpv, 5)
      mpv.cerrar()
    }
    await app.captura(path.join(tmp, `${alta ? 'alta' : 'normal'}.png`)).catch(() => {})
    app.matar(); await app.terminado; app = null
  }
} finally { app?.matar(); if (!process.argv.includes('--guardar')) process.on('exit', borrar) }
for (const [k, v] of Object.entries(res)) console.log(k, JSON.stringify(v))
if (JSON_) fs.writeFileSync(JSON_, JSON.stringify(res, null, 1))
if (process.argv.includes('--guardar')) console.log(tmp)
