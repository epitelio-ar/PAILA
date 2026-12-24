// Prueba en la app compilada que arrastrar la onda de cerca frena el tema (ui/src/freno.ts), con el mouse de verdad de Chromium y las dos
// salidas. Mira lo que suena (el <audio>, o mpv por su canal), el botón y cuántos saltos se pidieron. Antes: `npm run build`.
//
//   node scripts/run-ts.mjs scripts/probar-freno-app.ts [--guardar]
//
// No molesta: ventana fuera de los monitores, música inventada y sin sonido (scripts/medir-onda/preparar.ts). Sale con 1 si algo falla.
import path from 'node:path'
import { puertoLibre, type App } from './conducir'
import { espera, oirMpv, preparar } from './medir-onda/preparar'

/** El mouse de Chromium por el puerto de depuración: pasa por la captura del puntero, a diferencia de un evento armado a mano. */
async function mouse(puerto: number) {
  const p = (await (await fetch(`http://127.0.0.1:${puerto}/json/list`)).json() as { type: string; url: string; webSocketDebuggerUrl: string }[]).find((x) => x.type === 'page' && /index\.html/.test(x.url))!
  const ws = new WebSocket(p.webSocketDebuggerUrl), pend = new Map<number, () => void>()
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
  ws.onmessage = (e) => { const { id } = JSON.parse(String(e.data)); pend.get(id)?.(); pend.delete(id) }
  let n = 0
  const ev = (type: string, x: number, y: number, buttons: number) => new Promise<void>((ok) => { pend.set(++n, ok); ws.send(JSON.stringify({ id: n, method: 'Input.dispatchMouseEvent', params: { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: 1 } })) })
  return { aprieta: (x: number, y: number) => ev('mousePressed', x, y, 1), mueve: (x: number, y: number) => ev('mouseMoved', x, y, 1), suelta: (x: number, y: number) => ev('mouseReleased', x, y, 0), cerrar: () => ws.close() }
}

const AYUDANTE = `(() => {
  let f = document.querySelector('.grilla-zoom canvas'); f = f[Object.keys(f).find((k) => k.startsWith('__reactFiber'))]
  while (f && !f.memoizedProps?.ahora) f = f.return
  const a = document.querySelector('.player audio'); window.__p = { ahora: f.memoizedProps.ahora, saltos: 0 }
  a.addEventListener('seeking', () => { window.__p.saltos++ })
  const r = document.querySelector('.grilla-zoom').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
})()`

const fallas: string[] = []
async function probar(app: App, alta: boolean, puerto: number) {
  const { x, y } = await app.js<{ x: number; y: number }>(AYUDANTE), m = await mouse(puerto), mpv = alta ? await oirMpv(app.pid) : null
  const ver = (que: string, ok: boolean, dato: unknown = '') => { console.log(`${ok ? 'bien ' : 'FALLA'} ${alta ? 'alta  ' : 'normal'} ${que} ${JSON.stringify(dato)}`); if (!ok) fallas.push(`${alta ? 'alta' : 'normal'}: ${que}`) }
  const pausado = async () => (mpv ? await mpv.pedir('pause') as boolean : app.js<boolean>("document.querySelector('.player audio').paused"))
  const suenaEn = async () => (mpv ? (await mpv.lugar()).s ?? NaN : app.js<number>("document.querySelector('.player audio').currentTime"))
  const saltos = async () => (mpv ? mpv.eventos.filter((e) => e === 'seek').length : app.js<number>('window.__p.saltos'))
  const onda = () => app.js<number>('window.__p.ahora()'), boton = () => app.js<string>("document.querySelector('.esc-ctl .play').innerHTML")
  const arrastra = async (de: number, a: number) => { for (let i = 1; i <= 20; i++) { await m.mueve(x + de + ((a - de) * i) / 20, y); await espera(15) } }
  await espera(2500)
  ver('de entrada suena', !(await pausado()))
  const conPausa = await boton() // el dibujo del botón mientras suena

  let n0 = await saltos()
  await m.aprieta(x, y); await espera(400)
  const q0 = await suenaEn(), o0 = await onda(); await espera(1000)
  const q1 = await suenaEn(), o1 = await onda()
  ver('apretada y quieta: no suena ni avanza', await pausado() && Math.abs(q1 - q0) < 0.05 && o1 === o0, { sonido: +(q1 - q0).toFixed(3), onda: o1 - o0 })
  ver('el botón no cambia', await boton() === conPausa)
  await arrastra(0, -300); const adelante = await onda()
  await arrastra(-300, -100); const atras = await onda()
  ver('la onda sigue la mano para los dos lados', adelante > o1 + 1 && atras < adelante - 1 && atras > o1, { o1, adelante, atras })
  ver('sin saltos mientras se arrastra', await saltos() === n0, await saltos() - n0)
  await m.suelta(x - 100, y)
  const t0 = performance.now(), oidos: number[] = []
  while (performance.now() - t0 < 500) { if (!(await pausado())) oidos.push(await suenaEn()) }
  ver('al soltar salta una vez y sigue desde ahí', await saltos() === n0 + 1 && !(await pausado()) && Math.abs(await suenaEn() - atras) < 1, { saltos: await saltos() - n0, pedido: atras, suena: await suenaEn() })
  ver('no se oye el lugar viejo al soltar', oidos.length > 0 && Math.min(...oidos) > atras - 0.1, { pedido: atras, desde: Math.min(...oidos), hasta: Math.max(...oidos) })

  await app.tecla(' '); await espera(500)
  const conPlay = await boton()
  ver('la barra espaciadora pausa', await pausado() && conPlay !== conPausa)
  await m.aprieta(x, y); await arrastra(0, -200); const enPausa = await onda(); await m.suelta(x - 200, y); await espera(700)
  ver('en pausa queda en pausa, en el lugar nuevo, y el botón también', await pausado() && Math.abs(await onda() - enPausa) < 0.001 && await boton() === conPlay, { pedido: enPausa, onda: await onda(), suena: await suenaEn(), timePos: mpv && await mpv.pedir('time-pos') })
  await app.tecla(' ')
  // con mpv, dónde arranca de verdad se sabe recién al seguir (en pausa, después de un salto, sus números se corren)
  const t1 = performance.now(), sigue: number[] = []
  while (performance.now() - t1 < 500) { if (!(await pausado())) sigue.push(await suenaEn()) }
  ver('al seguir suena desde el lugar nuevo, y la onda coincide', Math.min(...sigue) > enPausa - 0.1 && Math.min(...sigue) < enPausa + 0.3 && Math.abs(await onda() - await suenaEn()) < 0.08, { pedido: enPausa, primeras: sigue.filter((s, i) => s !== sigue[i - 1]).slice(0, 6), onda: await onda(), suena: await suenaEn() })
  ver('una sola vez la barra espaciadora y suena', !(await pausado()) && await boton() === conPausa)

  n0 = await saltos()
  await m.aprieta(x, y); await m.suelta(x, y); await espera(500)
  ver('clic sin mover: sigue, sin saltar', !(await pausado()) && await saltos() === n0 && await boton() === conPausa)
  await m.aprieta(x, y); await arrastra(0, -50); await m.mueve(-300, -300); await m.suelta(-300, -300); await espera(500)
  ver('soltar fuera de la ventana: sigue', !(await pausado()))
  await m.aprieta(x, y); await app.tecla(' '); await espera(200)
  ver('espacio con la mano puesta: no suena y el botón pasa a play', await pausado() && await boton() === conPlay)
  await m.suelta(x, y); await espera(500)
  ver('... y al soltar queda en pausa', await pausado() && await boton() === conPlay)
  await app.tecla(' '); await espera(500)
  await m.aprieta(x, y); await app.js("window.dispatchEvent(new Event('blur')); 0"); await espera(500)
  ver('perder el foco: sigue', !(await pausado())); await m.suelta(x, y)
  await m.aprieta(x, y); await espera(200)
  const frenado = await pausado()
  await app.js("document.querySelector('.player-der [aria-pressed=true]').click(); 0"); await espera(700)
  ver('cerrar Escuchando con el clic apretado: sigue', frenado && !(await pausado()) && await app.js<boolean>("!document.querySelector('.grilla-zoom')"))
  await m.suelta(x, y)
  mpv?.cerrar(); m.cerrar()
}

const { tmp, abrir, mostrar, borrar } = await preparar()
let app: App | null = null
try {
  for (const alta of [false, true]) {
    const puerto = await puertoLibre()
    app = await abrir(puerto)
    await mostrar(app, alta)
    await probar(app, alta, puerto)
    await app.captura(path.join(tmp, `${alta ? 'alta' : 'normal'}.png`)).catch(() => {})
    app.matar(); await app.terminado; app = null
  }
} finally { app?.matar(); if (process.argv.includes('--guardar')) console.log(tmp); else process.on('exit', borrar) }
console.log(fallas.length ? `${fallas.length} fallas` : 'Todo bien')
if (fallas.length) process.exitCode = 1
