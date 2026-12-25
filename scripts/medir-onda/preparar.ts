// Prepara la app compilada para mirar la onda de Escuchando desde afuera (la usan medir-onda-app.ts, probar-freno-app.ts y
// probar-scratch-app.ts): datos y música inventados en una carpeta temporal, dos temas con su grilla (o los que se pidan), el volumen en
// cero y mpv con la salida nula (PAILA_MPV_AO=null: no suena ni toma la placa). La ventana va fuera de los monitores y sin foco (afuera.cjs).
// El plato del scratch (ui/src/platoSonido.ts) abre su propia salida al acercar el mouse a la onda: acá se la cambia por una sin aparato.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { findFfmpeg } from '@paila/core/probe'
import { abrirApp, puertoLibre, type App } from '../conducir'

export const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Un tema inventado: un golpe de tono cada medio segundo. `archivo` con su extensión; `opc`: cómo lo codifica ffmpeg (FLAC si falta). */
export interface TemaDePrueba { nombre: string; hz: number; seg: number; archivo?: string; opc?: string[] }
const DOS_TEMAS: TemaDePrueba[] = [{ nombre: 'Uno', hz: 220, seg: 240 }, { nombre: 'Dos', hz: 330, seg: 240 }]

/** El mouse de Chromium por el puerto de depuración: pasa por la captura del puntero, a diferencia de un evento armado a mano. */
export async function mouse(puerto: number) {
  const p = (await (await fetch(`http://127.0.0.1:${puerto}/json/list`)).json() as { type: string; url: string; webSocketDebuggerUrl: string }[]).find((x) => x.type === 'page' && /index\.html/.test(x.url))!
  const ws = new WebSocket(p.webSocketDebuggerUrl), pend = new Map<number, () => void>()
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
  ws.onmessage = (e) => { const { id } = JSON.parse(String(e.data)); pend.get(id)?.(); pend.delete(id) }
  let n = 0
  const ev = (type: string, x: number, y: number, buttons: number) => new Promise<void>((ok) => { pend.set(++n, ok); ws.send(JSON.stringify({ id: n, method: 'Input.dispatchMouseEvent', params: { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: 1 } })) })
  return { aprieta: (x: number, y: number) => ev('mousePressed', x, y, 1), mueve: (x: number, y: number) => ev('mouseMoved', x, y, 1), pasa: (x: number, y: number) => ev('mouseMoved', x, y, 0), suelta: (x: number, y: number) => ev('mouseReleased', x, y, 0), cerrar: () => ws.close() }
}

/**
 * Se corre en la ventana apenas carga: toda salida de sonido que abra la pantalla (la del plato del scratch) queda sin aparato
 * (`sinkId: { type: 'none' }`): anda igual, pero por la placa no sale nada. Dice ser la salida que le pidieron y anota cada cambio en
 * `window.__salida`: así se ve si sigue a la del reproductor sin tocar ningún aparato.
 */
export const SIN_APARATO = `(() => {
  if (window.__salida) return 0
  const s = window.__salida = { ctxs: [], pedidas: [], salidas: [] }, Real = window.AudioContext
  window.AudioContext = class extends Real {
    constructor(o = {}) { super({ ...o, sinkId: { type: 'none' } }); this.__dice = o.sinkId ?? ''; s.ctxs.push(this); s.pedidas.push({ ...o }) }
    get sinkId() { return this.__dice }
    setSinkId(id) { s.salidas.push(id); this.__dice = id; return Promise.resolve() }
  }
  return 0
})()`

/** El mpv de la app, por su canal: lo que suena de verdad en cada momento. */
export async function oirMpv(pid: number) {
  // PAILA abre mpv al cargar el primer tema: se espera a que aparezca su canal
  const donde = process.platform === 'win32' ? '\\\\.\\pipe\\' : `${process.env.TMPDIR ?? '/tmp'}/` // como lo nombra packages/core/mpv.ts
  const canal = () => fs.readdirSync(donde).find((x) => x.startsWith(`paila-mpv-${pid}-`))
  let nombre = canal()
  for (let i = 0; !nombre && i < 60; i++) { await espera(250); nombre = canal() }
  if (!nombre) throw new Error('No encontré el canal del mpv de la app: en 15 s no abrió')
  const s = net.connect(donde + nombre), pend = new Map<number, (x: unknown) => void>(), eventos: string[] = []
  await new Promise((ok, no) => { s.once('connect', ok); s.once('error', no) })
  let buf = '', id = 1000
  s.setEncoding('utf8').on('data', (d: string) => { buf += d; for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) { const j = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); if ('request_id' in j) { pend.get(j.request_id)?.(j.data); pend.delete(j.request_id) } else if (j.event) eventos.push(j.event) } })
  const pedir = (prop: string) => new Promise<unknown>((ok) => { const n = ++id; pend.set(n, ok); s.write(JSON.stringify({ command: ['get_property', prop], request_id: n }) + '\n') })
  return { pedir, eventos, lugar: async () => { const a = performance.now(), v = await pedir('audio-pts'), b = performance.now(); return { at: performance.timeOrigin + (a + b) / 2, s: typeof v === 'number' ? v : null } }, cerrar: () => s.destroy() }
}

/** Arma todo y devuelve cómo abrir la app con la onda de cerca a la vista. Hay que llamar a `borrar` al final. */
export async function preparar(temas: TemaDePrueba[] = DOS_TEMAS) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-medir-onda-app-')), datos = path.join(tmp, 'datos'), musica = path.join(tmp, 'musica')
  fs.mkdirSync(datos, { recursive: true }); fs.mkdirSync(musica, { recursive: true })
  for (const { nombre: n, hz, seg, archivo, opc } of temas) execFileSync(findFfmpeg()!, ['-v', 'error', '-f', 'lavfi', '-i', `aevalsrc='0.5*sin(2*PI*${hz}*t)*exp(-8*mod(t,0.5))|0.5*sin(2*PI*${hz}*t)*exp(-8*mod(t,0.5))':s=44100:d=${seg}`, '-metadata', `title=${n}`, '-metadata', 'artist=Prueba', ...(opc ?? []), path.join(musica, archivo ?? `Prueba - ${n}.flac`)])
  const env = { PAILA_MPV_AO: 'null', NODE_OPTIONS: `--require ${JSON.stringify(path.resolve('scripts/medir-onda/afuera.cjs').replace(/\\/g, '/'))}`, NAPIA_USER_DATA: path.join(tmp, 'napia-vacia') }
  const abrir = async (puerto?: number) => abrirApp(datos, { puerto: puerto ?? await puertoLibre(), tamano: '1600x1000', argumentos: ['--disable-features=CalculateNativeWinOcclusion'], env, log: path.join(tmp, 'app.log') })
  const borrar = () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { /* queda en temporales */ } }
  // se corta en vez de cerrarse: son datos inventados, y cerrar espera a que termine el análisis que PAILA empieza sola
  const app = await abrir()
  let ids: number[] = [], aparato = ''
  try {
    await app.js(`window.paila.addRoot(${JSON.stringify(musica)}, [])`)
    await app.js('window.paila.setDjTools(true)')
    await app.js('window.paila.scanStart()')
    for (let i = 0; i < 360 && ids.length < temas.length; i++) { await espera(500); const db = new DatabaseSync(path.join(datos, 'paila.db'), { readOnly: true }); ids = (db.prepare('SELECT id FROM files ORDER BY rel_path').all() as { id: number }[]).map((x) => x.id); db.close() }
    if (ids.length < temas.length) throw new Error('La app no terminó de escanear en 3 minutos: ¿la PC está muy cargada?')
    await espera(3000)
    const disp = await app.js<{ devices: { id: string }[] }>('window.paila.bitPerfectInfo()')
    if (!disp.devices.length) throw new Error('mpv no ve ningún aparato')
    aparato = disp.devices[0].id
  } finally { app.matar() }
  await app.terminado; await espera(1000)
  const db = new DatabaseSync(path.join(datos, 'paila.db'))
  for (const id of ids) db.prepare("INSERT OR REPLACE INTO dj_grid (file_id, method, bpm, segments, error_ms, variable, bar_energy, src_size, made_at) VALUES (?, 'paila', 120, ?, 1, 0, NULL, NULL, ?)").run(id, JSON.stringify([{ start: 0, bpm: 120, beat: 1 }]), new Date().toISOString())
  db.close()
  /** Escuchando con el primer tema, por la salida normal o con «Alta fidelidad». */
  const mostrar = async (app: App, alta: boolean) => {
    await app.js(`localStorage.setItem('paila.volume', '0'); localStorage.setItem('paila.bitperfect', ${JSON.stringify(JSON.stringify({ on: alta, device: aparato }))}); location.reload(); 0`).catch(() => {})
    await espera(4000)
    await app.js(SIN_APARATO)
    // con la PC cargada el primer pedido puede caer antes de que la app esté lista: se insiste (si el tema ya está, no cambia nada)
    for (let i = 0; i < 80; i++) {
      if (await app.js<boolean>("!!document.querySelector('.grilla-zoom canvas') && !document.querySelector('.gz-aviso')")) break
      if (i % 8 === 0) await app.js(`window.dispatchEvent(new CustomEvent('paila:ver-grilla', { detail: { id: ${ids[0]}, desde: 0 } })); 0`)
      await espera(500)
    }
    await app.tecla(' ') // «Ver la grilla en grande» deja el tema en pausa, por las dos salidas
  }
  return { tmp, abrir, mostrar, borrar, ids }
}
