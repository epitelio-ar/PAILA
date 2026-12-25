// Prueba en la app compilada que arrastrar la onda de cerca SUENA siguiendo la mano (E98: shared/plato.ts, ui/src/platoSonido.ts), con
// el mouse de verdad de Chromium: sonido al mover, silencio al parar y al soltar, sin cortes, el reproductor frenado mientras tanto y de vuelta al soltar, el volumen y la
// salida del reproductor, cambiar de tema o cerrar Escuchando con la onda apretada, y que con «Alta fidelidad» no haga nada.
// Antes: `npm run build`.
//
//   node scripts/run-ts.mjs scripts/probar-scratch-app.ts [--guardar] [--json salida.json]
//
// No molesta y no suena: ventana fuera de los monitores, música inventada, el reproductor con el volumen en cero y el plato con una
// salida sin aparato (scripts/medir-onda/scratch.ts). Sale con 1 si algo falla.
import fs from 'node:fs'
import { puertoLibre, type App } from './conducir'
import { espera, mouse, oirMpv, preparar } from './medir-onda/preparar'
import { AYUDANTE, estado, hasta, manejar, resumen, tomar, type Anotado } from './medir-onda/scratch'

const TONO = 220
const fallas: string[] = [], medido: Record<string, unknown> = {}
const ver = (que: string, ok: boolean, dato: unknown = '') => { console.log(`${ok ? 'bien ' : 'FALLA'} ${que} ${JSON.stringify(dato)}`); if (!ok) fallas.push(que) }
/** Cada aviso del plato cuenta 4 bloques de 128 muestras: lo que dice empezó este rato antes de su reloj (a 48.000). */
const GRUPO = (3 * 128) / 48000
/** ¿Todo callado desde ese momento del reloj del sonido (y `ms` más)? Callado es cero exacto. */
const callado = (a: Anotado, reloj = -1, ms = 0) => a.med.filter((x) => x[1] - GRUPO > reloj + ms / 1000).every((x) => x[5] === 0)
/** El reloj del sonido cuando pasó algo ('suelta', 'cambio'…). */
const cuando = (a: Anotado, que: string) => a.audio.find((q) => q[1] === que)?.[3] ?? NaN
/** Cuántos ms después de ese momento se oyó el plato por última vez (se oye: más de −60 dB). */
const seOyoHasta = (a: Anotado, reloj: number) => Math.round(((a.med.at(-1)?.[9] ?? NaN) - reloj) * 1000)
const audio = (app: App, que: string) => app.js<number | boolean>(`document.querySelector('.player audio').${que}`)

async function normal(app: App, puerto: number, ids: number[]) {
  const m = await mouse(puerto)
  const { x, y, volumen } = await app.js<{ x: number; y: number; volumen: number }>(AYUDANTE)
  if (volumen !== 0) throw new Error(`El reproductor no está con el volumen en cero (${volumen}): no sigo, sonaría por la placa`)
  await espera(1500)
  ver('de entrada suena el tema, y sin acercar el mouse no hay ninguna salida abierta', !(await audio(app, 'paused')) && (await estado(app)).ctxs === 0)

  // el mouse llega a la onda: abre la salida y trae el audio de alrededor
  await m.pasa(x, y)
  const llego = await hasta(async () => !!(await estado(app)).puesto, 10_000), e1 = await estado(app), va = await audio(app, 'currentTime') as number
  ver('al pasar el mouse abre la salida (de poca demora, andando) y trae el audio de alrededor', llego >= 0 && e1.ctxs === 1 && e1.estado === 'running' && e1.pedidas[0]?.latencyHint === 'interactive' && e1.puesto?.id === ids[0] && e1.puesto.desde <= Math.max(0, va - 8) && e1.puesto.hasta >= va + 8,
    { ms: llego, hz: e1.hz, demoraBaseMs: +e1.base.toFixed(1), puesto: e1.puesto, va: +va.toFixed(1) })
  medido.abrirYTraerMs = llego; medido.hz = e1.hz; medido.demoraBaseMs = +e1.base.toFixed(1)
  const hz = e1.hz, cortes0 = e1.cortes?.underrunEvents ?? null

  // apretar: frena, y quieta es silencio
  await tomar(app); await m.aprieta(x, y); await espera(600)
  let a = await tomar(app)
  ver('apretada y quieta: el tema frena y hay silencio exacto', await audio(app, 'paused') === true && a.med.length > 20 && callado(a) && (await estado(app)).agarrado === ids[0], { avisos: a.med.length })

  // cuánto vale un píxel, y de ahí a cuántos píxeles por segundo es «a velocidad normal»
  const l0 = await app.js<number>('window.__s.freno.currentTime')
  let px = await manejar(m, y, 300, (t) => x - (100 * t) / 300)
  const spp = (await app.js<number>('window.__s.freno.currentTime') - l0) / 100
  await espera(400); await tomar(app)
  medido.segundosPorPixel = +spp.toFixed(5)

  // para adelante a velocidad normal
  px = await manejar(m, y, 2500, (t) => x - 100 - t / 1000 / spp)
  a = await tomar(app)
  const adelante = resumen({ ...a, med: a.med.filter((q) => q[0] > a.mano[0][0] + 300) }, hz, TONO)
  ver('mover para adelante a velocidad normal: suena, a 1×, sin cortes', Math.abs(adelante.velocidad - 1) < 0.08 && adelante.picoMax > 0.3 && adelante.conSonido > 0.9 && adelante.corte < 1.5 && adelante.huecos === 0, adelante)
  ver('el sonido va detrás de la mano lo pedido (25 ms, más lo que tarda el aviso en llegar a la pantalla)', adelante.atrasoMs > 20 && adelante.atrasoMs < 40 && adelante.edadMax < 25 && adelante.sinHora === 0 && adelante.alPlatoPorSeg > 80, { atrasoMs: adelante.atrasoMs, avisosSinHora: adelante.sinHora, p95: adelante.atrasoP95, edadDelAvisoMs: adelante.edadMs, edadMax: adelante.edadMax, avisosDelMousePorSeg: adelante.crudosPorSeg, lleganAlPlatoPorSeg: adelante.alPlatoPorSeg })
  medido.adelante = adelante

  // la mano se queda quieta: silencio
  const paro = a.mano.at(-1)![2]
  await espera(700)
  a = await tomar(app)
  ver('la mano se para: deja de oírse en menos de 100 ms, y a los 150 es silencio exacto', seOyoHasta(a, paro) < 100 && callado(a, paro, 150) && a.med.some((q) => q[1] > paro + 0.4), { seOyeHastaMs: seOyoHasta(a, paro) })
  medido.alPararSeOyeHastaMs = seOyoHasta(a, paro)

  // para atrás
  px = await manejar(m, y, 1500, (t) => px + t / 1000 / spp)
  a = await tomar(app)
  const atras = resumen({ ...a, med: a.med.filter((q) => q[0] > a.mano[0][0] + 300) }, hz, TONO)
  ver('para atrás: suena al revés, a −1×, sin cortes', Math.abs(atras.velocidad + 1) < 0.08 && atras.picoMax > 0.3 && atras.corte < 1.5 && atras.huecos === 0, atras)
  medido.atras = atras

  // de acá para allá, rápido (un cuarto de segundo de audio para cada lado, dos idas y vueltas por segundo: hasta 3×)
  const centro = px
  px = await manejar(m, y, 3000, (t) => centro + (0.25 / spp) * Math.sin(2 * Math.PI * 2 * (t / 1000)))
  a = await tomar(app)
  const vaiven = resumen(a, hz, TONO)
  ver('de acá para allá rápido: suena para los dos lados y no hay un solo corte', vaiven.velMax > 2 && vaiven.picoMax > 0.3 && vaiven.corte < 1.5 && vaiven.huecos === 0 && a.med.some((q) => q[3] < -1) && a.med.some((q) => q[3] > 1), vaiven)
  medido.vaiven = vaiven

  // soltar en movimiento: el plato calla y recién después sigue el reproductor, desde donde quedó la mano
  px = await manejar(m, y, 800, (t) => px - t / 1000 / spp)
  await m.suelta(px, y)
  const mano = await app.js<number>('window.__s.freno.ahora()')
  await espera(1200)
  a = await tomar(app)
  const suelta = cuando(a, 'suelta'), sigue = a.audio.find((q) => q[1] === 'playing' && q[3] >= suelta), seOye = seOyoHasta(a, suelta), sigueMs = sigue ? Math.round((sigue[3] - suelta) * 1000) : null
  // Cuándo SALE lo último del plato y cuándo vuelve el reproductor, contados desde que suelta con el reloj del sonido sin saltos (el
  // otro avanza de a ~10 ms: no sirve para decir qué pasó primero). Nadie los ordena: el plato calla 3 ms después de enterarse y el
  // reproductor vuelve cuando puede; cuánto se pisan depende además de la demora de cada salida. Queda anotado, no se exige.
  const sueltaQ = a.audio.find((q) => q[1] === 'suelta')!, avanza = a.audio.find((q) => q[1] === 'avanza' && q[0] >= sueltaQ[0]), ms = (x: number) => +(x * 1000).toFixed(1)
  const fino = { platoSaleHastaMs: ms((a.med.at(-1)?.[9] ?? NaN) - sueltaQ[4]), reproductorSigueALosMs: sigue ? +(sigue[0] - sueltaQ[0]).toFixed(1) : null, suRelojCorreALosMs: avanza ? +(avanza[0] - sueltaQ[0]).toFixed(1) : null }
  ver('al soltar el plato deja de oírse en menos de 25 ms, a los 60 es silencio exacto y no vuelve a sonar', seOye < 25 && callado(a, suelta, 60) && a.med.some((q) => q[1] > suelta + 0.5) && (await estado(app)).agarrado === null, { seOyeHastaMs: seOye })
  ver('al soltar el reproductor sigue solo, desde donde quedó la mano', sigueMs != null && Math.abs(sigue![2] - mano) < 0.3 && await audio(app, 'paused') === false, { ...fino, mano: +mano.toFixed(2), sigueEn: sigue?.[2] })
  medido.alSoltar = { platoSeOyeHastaMs: seOye, ...fino }

  // en pausa: mover suena igual; al soltar queda en pausa y callado
  await app.tecla(' '); await espera(500)
  await m.aprieta(x, y)
  px = await manejar(m, y, 1000, (t) => x - t / 1000 / spp)
  a = await tomar(app)
  const enPausa = resumen({ ...a, med: a.med.filter((q) => q[0] > (a.mano[0]?.[0] ?? 0) + 300) }, hz, TONO)
  await m.suelta(px, y); await espera(700)
  const despues = await tomar(app)
  ver('en pausa: mover suena, y al soltar queda en pausa y callado', enPausa.picoMax > 0.3 && Math.abs(enPausa.velocidad - 1) < 0.08 && await audio(app, 'paused') === true && callado(despues, cuando(despues, 'suelta'), 60) && !despues.audio.some((q) => q[1] === 'playing'), { suena: enPausa.picoMax, velocidad: enPausa.velocidad, seOyeHastaMs: seOyoHasta(despues, cuando(despues, 'suelta')) })

  // el volumen y la salida son los del reproductor (en pausa: el reproductor no suena aunque se le suba el volumen un momento)
  const ganancia = async (js: string) => { await app.js(`(() => { const a = document.querySelector('.player audio'); ${js}; return 0 })()`); await espera(250); return +((await estado(app)).ganancia ?? NaN).toFixed(3) }
  const g = [await ganancia(''), await ganancia('a.volume = 0.3'), await ganancia('a.muted = true'), await ganancia('a.muted = false; a.volume = 0')]
  ver('el scratch suena con el volumen del reproductor, y lo sigue', g[0] === 0 && g[1] === 0.3 && g[2] === 0 && g[3] === 0, g)
  if (await audio(app, 'volume') !== 0) throw new Error('El volumen del reproductor no volvió a cero: no sigo')
  const acercar = async () => { await m.pasa(x, y - 500); await espera(100); await m.pasa(x, y); await espera(300) }
  await app.js("Object.defineProperty(document.querySelector('.player audio'), 'sinkId', { get: () => 'aparato-de-prueba', configurable: true }); 0"); await acercar()
  const s1 = (await estado(app)).salidas.slice()
  await app.js("delete document.querySelector('.player audio').sinkId; 0"); await acercar()
  const s2 = (await estado(app)).salidas.slice()
  ver('y sale por la salida elegida para el reproductor, y la sigue si se cambia', s1.at(-1) === 'aparato-de-prueba' && s2.at(-1) === '' && s2.length === s1.length + 1, s2)

  // cambiar de tema con la onda apretada y sonando: calla, y nunca suena el audio del tema anterior
  await app.tecla(' '); await espera(600)
  await m.aprieta(x, y)
  px = await manejar(m, y, 800, (t) => x - t / 1000 / spp)
  await app.js(`window.__s.marca('cambio'); window.dispatchEvent(new CustomEvent('paila:ver-grilla', { detail: { id: ${ids[1]}, desde: 0 } })); 0`)
  px = await manejar(m, y, 800, (t) => px - t / 1000 / spp)
  a = await tomar(app)
  const cambio = cuando(a, 'cambio'), e2 = await estado(app)
  ver('cambiar de tema con la onda apretada y la mano moviéndose: el plato calla y no suena más', a.med.some((q) => q[1] < cambio && q[5] > 0.1) && seOyoHasta(a, cambio) < 60 && callado(a, cambio, 100) && e2.agarrado === null, { sonabaAntes: a.med.some((q) => q[1] < cambio && q[5] > 0.1), seOyeHastaMs: seOyoHasta(a, cambio), puesto: e2.puesto })
  await m.suelta(px, y); await acercar()
  const otro = await hasta(async () => (await estado(app)).puesto?.id === ids[1], 10_000)
  await m.aprieta(x, y); px = await manejar(m, y, 600, (t) => x - t / 1000 / spp); await m.suelta(px, y)
  a = await tomar(app)
  ver('con el tema nuevo trae su audio y suena el suyo', otro >= 0 && a.med.some((q) => q[5] > 0.1), { ms: otro, puesto: (await estado(app)).puesto })

  // cambiar de tema con el mouse quieto sobre la onda, sin apretar. La onda se arma de nuevo y a un mouse quieto el navegador a veces no
  // le avisa «entró» (acá se le tapan esos avisos, para que sea siempre): igual tiene que traer el audio del tema nuevo
  await app.js(`(() => { const f = window.__s.sinEntrar = (e) => e.stopPropagation(); for (const n of ['pointerover', 'pointerout', 'mouseover', 'mouseout']) document.addEventListener(n, f, true)
    window.dispatchEvent(new CustomEvent('paila:ver-grilla', { detail: { id: ${ids[0]}, desde: 0 } })); return 0 })()`)
  const solo = await hasta(async () => (await estado(app)).puesto?.id === ids[0], 6000)
  await tomar(app)
  await m.aprieta(x, y); px = await manejar(m, y, 600, (t) => x - t / 1000 / spp); await m.suelta(px, y)
  a = await tomar(app)
  const primero = a.med.find((q) => q[5] > 0.01), mudoMs = primero && a.mano[0] ? Math.round(primero[0] - a.mano[0][0]) : -1
  await app.js("for (const n of ['pointerover', 'pointerout', 'mouseover', 'mouseout']) document.removeEventListener(n, window.__s.sinEntrar, true); 0")
  ver('cambiar de tema con el mouse quieto sobre la onda: trae solo el audio del tema nuevo, y al apretar suena enseguida', solo >= 0 && mudoMs >= 0 && mudoMs < 120, { audioDelNuevoALosMs: solo, primerSonidoALosMs: mudoMs })

  // cerrar Escuchando con la onda apretada y sonando: calla y la salida se duerme
  await app.tecla(' '); await espera(600)
  await m.aprieta(x, y); px = await manejar(m, y, 600, (t) => x - t / 1000 / spp)
  await app.js("window.__s.marca('cierre'); window.__s.boton.click(); 0")
  px = await manejar(m, y, 300, (t) => px - t / 1000 / spp); await espera(700)
  a = await tomar(app)
  const cierre = cuando(a, 'cierre'), e3 = await estado(app)
  ver('cerrar Escuchando con la onda apretada: calla, suelta el audio, la salida se duerme y el tema sigue', a.med.some((q) => q[1] < cierre && q[5] > 0.1) && seOyoHasta(a, cierre) < 60 && callado(a, cierre, 100) && e3.estado === 'suspended' && e3.puesto === null && !e3.conPlato && await audio(app, 'paused') === false && await app.js<boolean>("!document.querySelector('.grilla-zoom')"), { estado: e3.estado, seOyeHastaMs: seOyoHasta(a, cierre) })
  await m.suelta(px, y)

  // volver a abrirla: la misma salida despierta
  await app.js("(window.__s.boton.isConnected ? window.__s.boton : document.querySelector('.player-der [aria-pressed]')).click(); 0")
  await hasta(() => app.js<boolean>("!!document.querySelector('.grilla-zoom canvas')"), 8000)
  await espera(500); await acercar()
  const otraVez = await hasta(async () => !!(await estado(app)).puesto, 10_000), e4 = await estado(app)
  ver('al volver a abrir Escuchando, la misma salida despierta y trae el audio de nuevo', otraVez >= 0 && e4.ctxs === 1 && e4.estado === 'running' && e4.conPlato, { ms: otraVez, salidasAbiertas: e4.ctxs })
  // y enseguida se aprieta y se mueve: el reloj del plato tiene que servir desde el primer aviso (dormida, el reloj del sonido se paró)
  await tomar(app)
  await m.aprieta(x, y); px = await manejar(m, y, 600, (t) => x - t / 1000 / spp); await m.suelta(px, y)
  a = await tomar(app)
  const despierta = resumen(a, hz, TONO)
  ver('recién despierta la salida, los avisos de la mano se ubican por su hora desde el primero', despierta.avisos > 20 && despierta.sinHora === 0 && despierta.picoMax > 0.3, { avisosSinHora: despierta.sinHora, avisos: despierta.avisos, atrasoMs: despierta.atrasoMs })
  if (cortes0 != null) ver('la salida no contó ningún corte en toda la prueba', (e4.cortes?.underrunEvents ?? 0) === cortes0, e4.cortes)
  medido.cortesDeLaSalida = e4.cortes

  // PAILA va a escribir o mover archivos con un tramo a medio sacar (acá: vaciar la papelera sin elegir nada, que pasa por el mismo
  // lugar y no toca nada): lo corta en vez de esperarlo, y cuando termina se puede sacar otro. El mouse afuera, para que el plato no pida.
  await m.pasa(x, y - 500); await espera(300)
  const corte = await app.js<{ cortado: boolean; despues: number | null; ms: number }>(`(async () => {
    const t0 = performance.now(), largo = window.paila.tramo(${ids[0]}, 0, 60, 192000)
    await new Promise((r) => setTimeout(r, 40))
    await window.paila.purgeTrash([])
    const r = await largo, ms = Math.round(performance.now() - t0), d = await window.paila.tramo(${ids[0]}, 0, 2, 48000)
    if (d) await window.paila.tramoSoltar(d.llave)
    return { cortado: r === null, despues: d ? d.numeros : null, ms }
  })()`)
  ver('con un tramo a medio sacar, PAILA va a tocar archivos: lo corta, y después se puede sacar otro', corte.cortado && corte.despues === 2 * 48000 * 2, corte)
  await acercar()

  // prender «Alta fidelidad» con la onda apretada y sonando (mpv con salida nula): el plato calla y su salida se duerme en el momento
  await m.aprieta(x, y); px = await manejar(m, y, 600, (t) => x - t / 1000 / spp)
  const aparato = (await app.js<{ devices: { id: string }[] }>('window.paila.bitPerfectInfo()')).devices[0].id
  await app.js(`window.__s.marca('alta'); localStorage.setItem('paila.bitperfect', ${JSON.stringify(JSON.stringify({ on: true, device: aparato }))}); window.dispatchEvent(new Event('paila:bitperfect')); 0`)
  const durmio = await hasta(async () => (await estado(app)).estado === 'suspended', 3000)
  px = await manejar(m, y, 300, (t) => px - t / 1000 / spp); await espera(300)
  a = await tomar(app)
  const alta0 = cuando(a, 'alta'), e5 = await estado(app)
  ver('prender «Alta fidelidad» con la onda apretada y sonando: el plato calla y su salida se duerme en el momento, no a los 30 s', a.med.some((q) => q[1] < alta0 && q[5] > 0.1) && durmio >= 0 && durmio < 300 && e5.estado === 'suspended' && e5.puesto === null && e5.pedido === null && e5.agarrado === null,
    { sonabaAntes: a.med.some((q) => q[1] < alta0 && q[5] > 0.1), seDuermeALosMs: durmio, estado: e5.estado, puesto: e5.puesto })
  await m.suelta(px, y)
  m.cerrar()
}

/** Con «Alta fidelidad» (mpv) el scratch no existe: ni abre salida ni pide audio, y arrastrar frena mudo como en la 1.1.14. */
async function alta(app: App, puerto: number) {
  const m = await mouse(puerto), mpv = await oirMpv(app.pid)
  const { x, y } = await app.js<{ x: number; y: number }>(AYUDANTE)
  await espera(2500)
  await m.pasa(x, y); await espera(1500)
  await m.aprieta(x, y); await espera(300)
  const frenado = await mpv.pedir('pause') as boolean
  const px = await manejar(m, y, 1200, (t) => x - t / 5)
  const e = await estado(app), a = await tomar(app)
  await m.suelta(px, y); await espera(600)
  ver('alta fidelidad: arrastrar frena mudo como antes; no se abre ninguna salida ni se pide audio', frenado && e.ctxs === 0 && e.puesto === null && e.pedido === null && e.agarrado === null && a.med.length === 0 && !(await mpv.pedir('pause')), { salidas: e.ctxs, pedido: e.pedido })
  mpv.cerrar(); m.cerrar()
}

const { tmp, abrir, mostrar, borrar, ids } = await preparar([{ nombre: 'Uno', hz: TONO, seg: 300 }, { nombre: 'Dos', hz: TONO, seg: 240 }])
let app: App | null = null
try {
  for (const conAlta of [false, true]) {
    const puerto = await puertoLibre()
    app = await abrir(puerto)
    await mostrar(app, conAlta)
    console.log(conAlta ? '— alta fidelidad —' : '— salida normal —')
    await (conAlta ? alta(app, puerto) : normal(app, puerto, ids))
    const errores = app.consola.filter((l) => /^ERROR|^error:/.test(l))
    ver('la ventana no tiró ningún error', errores.length === 0, errores.slice(0, 5))
    app.matar(); await app.terminado; app = null
  }
} finally { app?.matar(); if (process.argv.includes('--guardar')) console.log(tmp); else process.on('exit', borrar) }
const json = process.argv.indexOf('--json')
if (json > 0) fs.writeFileSync(process.argv[json + 1], JSON.stringify({ medido, fallas }, null, 1))
console.log(fallas.length ? `${fallas.length} fallas` : 'Todo bien')
if (fallas.length) process.exitCode = 1
