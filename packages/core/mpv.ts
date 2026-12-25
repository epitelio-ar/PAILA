// Salida "bit perfect" (apagada de fábrica): mpv toca el archivo con la salida exclusiva de Windows (WASAPI exclusivo) o
// de Mac (CoreAudio exclusivo: toma el aparato para él solo y le pone la frecuencia del archivo), así el sonido le llega a
// la placa o al DAC tal como está grabado, sin el mezclador del sistema. Acá está lo que no depende
// de Electron: con qué opciones se abre mpv, leer su lista de salidas y hablarle por su canal de control (JSON por un
// "named pipe"), y juntar los saltos de la barra (`Saltos`). Lo maneja electron/bitperfect.ts; mpv viaja en el instalador
// (apps/paila/recursos/mpv, ver su AVISO.txt).
import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { textos } from '@paila/shared/idioma'

// Los errores de mpv que pueden llegar a la pantalla (la salida bit perfect avisa y vuelve a la normal).
const T = textos({
  noArranco: { es: (l: string) => `mpv no arrancó: ${l}`, en: (l: string) => `mpv didn't start: ${l}` },
  sinCanal: { es: 'mpv no abrió su canal de control', en: "mpv didn't open its control channel" },
  cerrado: { es: 'mpv se cerró', en: 'mpv closed' },
  noCorre: { es: 'mpv no está corriendo', en: "mpv isn't running" },
  noContesto: { es: 'mpv no contestó', en: "mpv didn't answer" },
  noMiro: { es: (l: string) => `mpv no pudo mirar los aparatos de sonido: ${l}`, en: (l: string) => `mpv couldn't check the audio devices: ${l}` },
})

export interface MpvDevice { id: string; label: string }

/** La salida exclusiva de cada sistema: WASAPI en Windows, CoreAudio exclusivo ("hog mode") en Mac. */
export const EXCLUSIVE_AO = process.platform === 'darwin' ? 'coreaudio_exclusive' : 'wasapi'

/**
 * Las opciones para tocar sin retoques: salida exclusiva en el aparato elegido, volumen al 100 % sin poder subirlo (el
 * volumen se maneja desde el equipo), sin ReplayGain, sin corrección de tono ni mezcla de canales, sin ventana ni consola.
 * Si el aparato no está o no se puede abrir, mpv no cae a otra salida en silencio: avisa, y PAILA vuelve a la normal.
 */
export function mpvArgs(o: { device: string; pipe: string; ao?: string }): string[] {
  return [
    '--no-config', '--no-terminal', '--idle=yes', '--no-video', '--force-window=no', '--audio-display=no', '--keep-open=no',
    `--ao=${o.ao ?? EXCLUSIVE_AO}`, '--audio-exclusive=yes', `--audio-device=${o.device}`, '--audio-fallback-to-null=no',
    '--volume=100', '--volume-max=100', '--replaygain=no', '--audio-pitch-correction=no', '--audio-normalize-downmix=no',
    '--audio-channels=auto', '--af=', '--gapless-audio=no', `--input-ipc-server=${o.pipe}`,
  ]
}

/**
 * Las líneas de "mpv --audio-device=help": "  'wasapi/{…}' (Parlantes (Realtek Audio))" o, en Mac,
 * "  'coreaudio/AppleUSBAudioEngine:…' (DAC USB)". En Mac mpv los lista solo por la salida compartida (medido el 25/12), pero son los
 * mismos aparatos: acá quedan nombrados por la exclusiva. Con el nombre de la compartida, mpv abriría sin avisar el de fábrica.
 * Sin la "automática" ni las otras salidas.
 */
export function parseDevices(out: string): MpvDevice[] {
  const r: MpvDevice[] = []
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^\s*'([^']+)'\s+\((.*)\)\s*$/)
    if (!m || !/^(wasapi|coreaudio|coreaudio_exclusive)\//.test(m[1])) continue
    const id = m[1].replace(/^coreaudio\//, 'coreaudio_exclusive/')
    if (!r.some((d) => d.id === id)) r.push({ id, label: m[2] })
  }
  return r
}

/**
 * En Mac se espera a mpv mientras siga vivo; esto es solo para uno colgado. La primera vez que se abre una copia, macOS la prepara antes
 * de dejarla correr. Medido el 25/12 hasta con `mpv --version`: 0,8 s contra 0,1 las siguientes, y 20 s el de Intel en una Mac con
 * procesador de Apple (la traducción). En la app esa primera vez es siempre la lista de aparatos, que se rendía a los 15 s y quedaba
 * vacía. En una Mac Intel de GitHub el canal no apareció en 8 s: es compatible con esto, pero ahí la causa está sin confirmar.
 */
const TOPE_MAC = 60_000
const topeAparatos = () => (process.platform === 'darwin' ? TOPE_MAC : 15_000)

/** Las salidas que ve mpv por la salida exclusiva (tarda menos de un segundo). Vacío si mpv no está o no anda. */
export function listDevices(exe: string): MpvDevice[] {
  if (!fs.existsSync(exe)) return []
  const r = spawnSync(exe, ['--no-config', `--ao=${EXCLUSIVE_AO}`, '--audio-device=help'], { encoding: 'utf8', timeout: topeAparatos(), windowsHide: true })
  return parseDevices(`${r.stdout ?? ''}\n${r.stderr ?? ''}`)
}

/**
 * Lo mismo sin trabar el proceso principal mientras mpv mira los aparatos (spawnSync lo dejaba parado 0,5 s con cada pedido; 14/12).
 * Si mpv no pudo (no abrió, se cerró con un error o se cumplió el tope), falla con el motivo: antes daba vacío, y PAILA entendía que el
 * aparato elegido no estaba y apagaba la alta fidelidad. Vacío es solo que contestó y no hay ninguno (o que mpv no está).
 */
export function listDevicesLuego(exe: string): Promise<MpvDevice[]> {
  if (!fs.existsSync(exe)) return Promise.resolve([])
  return new Promise((ok, fail) => execFile(exe, ['--no-config', `--ao=${EXCLUSIVE_AO}`, '--audio-device=help'], { encoding: 'utf8', timeout: topeAparatos(), windowsHide: true }, (e, out, err) => {
    const dijo = `${out ?? ''}\n${err ?? ''}`, aparatos = parseDevices(dijo)
    if (!e || (aparatos.length && !e.killed && !e.signal)) return ok(aparatos) // con la lista entera, el código con que se cierra no importa
    fail(new Error(e.killed ? T.noContesto : T.noMiro(dijo.trim().split(/\r?\n/).pop() || String(e.signal ?? e.code ?? e.message))))
  }))
}

/** Lo que mpv dice que entra y sale: frecuencia, formato y canales (para mostrar que sale igual a como está grabado). */
export interface AudioParams { samplerate: number; format: string; channels: string }
/** ¿Sale tal cual? Misma frecuencia y mismos bits (mpv puede mandar 24 bits dentro de 32 "con relleno": sigue intacto). */
export function sameOut(inp: AudioParams | null, out: AudioParams | null): boolean | null {
  if (!inp || !out) return null
  const bits = (f: string) => (/^(u8)/.test(f) ? 8 : /^s16/.test(f) ? 16 : /^s24/.test(f) ? 24 : /^(s32|float)/.test(f) ? 32 : /^double/.test(f) ? 64 : 0)
  return inp.samplerate === out.samplerate && (bits(out.format) >= bits(inp.format) || /^float/.test(inp.format))
}

export type MpvEvent = { event: string; name?: string; data?: unknown; reason?: string; file_error?: string; id?: number; playlist_entry_id?: number }

/**
 * Un tema que terminó con error (`end-file`): ¿falló la salida de sonido y no el archivo? Cuando el aparato desaparece o no se puede
 * abrir, mpv no se cierra: corta el tema con este error y queda esperando, y cada tema que se le cargue después falla igual. Tomarlo
 * por una falla del archivo hacía que PAILA los fuera salteando uno por uno. El texto es el de mpv (`MPV_ERROR_AO_INIT_FAILED`): lo
 * controla tests/bitperfect-mpv.test.ts con mpv de verdad.
 */
export const falloLaSalida = (e: MpvEvent): boolean => e.event === 'end-file' && e.reason === 'error' && e.file_error === 'audio output initialization failed'

/** Una línea JSON del canal de control de mpv: o la respuesta a un pedido o un aviso (evento). */
export function parseLine(line: string): { reply?: { id: number; error: string; data: unknown }; event?: MpvEvent } | null {
  try {
    const j = JSON.parse(line) as Record<string, unknown>
    if (typeof j.request_id === 'number' && 'error' in j) return { reply: { id: j.request_id, error: String(j.error), data: j.data } }
    if (typeof j.event === 'string') return { event: j as unknown as MpvEvent }
    return null
  } catch { return null }
}

/**
 * mpv corriendo por detrás, con su canal de control. `onEvent` recibe los avisos (property-change, end-file…); `onExit`,
 * si mpv se cierra solo (si el aparato se desconecta no se cierra: avisa un error, ver `falloLaSalida`).
 */
export class Mpv {
  private proc: ChildProcess | null = null
  private sock: net.Socket | null = null
  private next = 1
  private waiting = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>()
  private buf = ''
  private yendose: Promise<void> = Promise.resolve()
  log = ''

  constructor(private exe: string, private onEvent: (e: MpvEvent) => void, private onExit: (code: number | null) => void) {}

  get running() { return !!this.proc && this.proc.exitCode == null && !!this.sock }

  async start(device: string, opts: { ao?: string; pipe?: string; registro?: string } = {}): Promise<void> { // registro: dónde escribe mpv lo que hace (pruebas)
    await this.stop()
    const pipe = opts.pipe ?? (process.platform === 'win32' ? `\\\\.\\pipe\\paila-mpv-${process.pid}-${Date.now()}` : path.join(process.env.TMPDIR ?? '/tmp', `paila-mpv-${process.pid}-${Date.now()}.sock`))
    const p = spawn(this.exe, [...mpvArgs({ device, pipe, ao: opts.ao }), ...(opts.registro ? [`--log-file=${opts.registro}`] : [])], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    this.proc = p
    this.log = ''
    const keep = (d: string) => { this.log = (this.log + d).slice(-4000) }
    p.stdout?.setEncoding('utf8').on('data', keep); p.stderr?.setEncoding('utf8').on('data', keep)
    // en Mac y Linux el canal es un archivo, y mpv no lo borra al cerrarse: quedaba uno en temporales por cada vez. Se borra solo el que
    // se nombró acá arriba para este mpv, nunca una ruta que venga de afuera
    if (process.platform !== 'win32' && !opts.pipe) p.on('exit', () => fs.rmSync(pipe, { force: true }))
    p.on('exit', (code) => { if (this.proc === p) { this.proc = null; this.sock?.destroy(); this.sock = null; this.failAll(T.cerrado); this.onExit(code) } })
    // el canal de control aparece unos milisegundos después de arrancar
    const desde = Date.now(), espera = (i: number) => (process.platform === 'darwin' ? Date.now() - desde < TOPE_MAC : i < 100)
    let sock: net.Socket | null = null
    for (let i = 0; espera(i) && !sock; i++) {
      // cerrado (o cortado desde afuera, que no deja código): no hay a quién esperar
      if (p.exitCode != null || p.signalCode != null) throw new Error(T.noArranco(this.log.trim().split(/\r?\n/).pop() ?? ''))
      try { sock = await connect(pipe) } catch { await new Promise((r) => setTimeout(r, 50)) }
    }
    // colgado: se cierra como con stop(), así su salida no se avisa además como un corte y el que sigue lo espera
    if (!sock) { if (this.proc === p) void this.stop(); throw new Error(T.sinCanal) }
    // lo cerraron justo mientras se conectaba: ese canal ya no lleva a ningún lado (quedaba puesto y el pedido siguiente esperaba 5 s)
    if (this.proc !== p) { sock.destroy(); throw new Error(T.noArranco('')) }
    this.sock = sock
    this.sock.setEncoding('utf8').on('data', (d: string) => this.read(d))
    this.sock.on('error', () => {})
  }

  private read(s: string) {
    this.buf += s
    for (let i = this.buf.indexOf('\n'); i >= 0; i = this.buf.indexOf('\n')) {
      const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1)
      const m = parseLine(line)
      if (m?.reply) { const w = this.waiting.get(m.reply.id); this.waiting.delete(m.reply.id); if (w) m.reply.error === 'success' ? w.ok(m.reply.data) : w.fail(new Error(m.reply.error)) }
      else if (m?.event) this.onEvent(m.event)
    }
  }

  private failAll(why: string) { for (const w of this.waiting.values()) w.fail(new Error(why)); this.waiting.clear() }

  /** Un pedido a mpv ("loadfile", "seek", "set_property"…); devuelve lo que contesta. */
  command(...args: unknown[]): Promise<unknown> {
    const sock = this.sock
    if (!sock) return Promise.reject(new Error(T.noCorre))
    const id = this.next++
    return new Promise((ok, fail) => {
      const t = setTimeout(() => { if (this.waiting.delete(id)) fail(new Error(T.noContesto)) }, 5000)
      this.waiting.set(id, { ok: (v) => { clearTimeout(t); ok(v) }, fail: (e) => { clearTimeout(t); fail(e) } })
      sock.write(JSON.stringify({ command: args, request_id: id }) + '\n')
    })
  }

  async stop(): Promise<void> {
    const p = this.proc, sock = this.sock
    this.proc = null; this.sock = null
    this.failAll(T.cerrado)
    if (process.platform === 'darwin' && sock && p && vivo(p)) this.yendose = despedir(p, sock)
    else {
      sock?.destroy()
      if (p && vivo(p)) this.yendose = new Promise<void>((r) => { const t = setTimeout(() => { p.kill('SIGKILL'); r() }, 1500); p.once('exit', () => { clearTimeout(t); r() }); try { p.kill() } catch { r() } })
    }
    await this.yendose // también el que se está yendo de antes: el siguiente no se abre mientras ese tenga tomado el aparato
  }
}

const vivo = (p: ChildProcess) => p.exitCode == null && p.signalCode == null

/**
 * En Mac, cerrar mpv pidiéndoselo: así devuelve el aparato con la frecuencia que tenía. Cortado de golpe lo suelta igual, pero la Mac queda
 * en la del último tema (medido el 25/12: 96 kHz en vez de 48). Si en 1,5 s no se cerró, se lo corta. Si PAILA termina antes, le deja 0,2 s
 * (tarda menos de 0,1) y lo corta: nunca queda un mpv suelto. Termina cuando mpv ya no está.
 */
function despedir(p: ChildProcess, sock: net.Socket): Promise<void> {
  return new Promise((listo) => {
    const cortar = () => { if (vivo(p)) p.kill('SIGKILL') }
    const alTerminar = () => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200) } finally { cortar() } }
    const t = setTimeout(() => { cortar(); setTimeout(fin, 1000) }, 1500)
    const fin = () => { clearTimeout(t); process.off('exit', alTerminar); sock.destroy(); listo() }
    p.once('exit', fin)
    process.once('exit', alTerminar)
    sock.removeAllListeners('data'); sock.resume() // lo que diga al irse ya no le interesa a nadie
    sock.write('{"command":["quit"]}\n')
  })
}

const connect = (pipe: string) => new Promise<net.Socket>((ok, fail) => {
  const s = net.connect(pipe)
  s.once('connect', () => { s.removeAllListeners('error'); ok(s) })
  s.once('error', fail)
})

/**
 * Los saltos de la barra (el «seek» de mpv). Antes se mandaban tal cual y, arrastrando la barra o saltando antes de que
 * cargara el tema, mpv los rechazaba («error running command»): 26 errores en ráfaga en el registro del 05/12
 * (docs/pruebas/2026-12-14-notas-y-tropiezos.md). Ahora:
 * - mientras mpv carga un tema, los saltos esperan (`cargando` → `cargado`); los que quedaron del tema anterior se tiran;
 * - al arrastrar se junta todo: se manda solo el último, después de un respiro, y nunca dos a la vez;
 * - si mpv igual rechaza uno, se reintenta una sola vez un rato después (o apenas avisa que cargó); si vuelve a fallar se
 *   deja pasar en silencio: un salto perdido no es una falla, no va al registro ni a la pantalla.
 */
export class Saltos {
  private listo = false
  private pendiente: number | null = null
  private esReintento = false
  private enVuelo = false
  private timer: ReturnType<typeof setTimeout> | null = null
  /** Cuántos saltos se dejaron pasar porque mpv los rechazó dos veces (para las pruebas). */
  descartados = 0

  constructor(private mandar: (s: number) => Promise<unknown>, private o: { respiroMs?: number; reintentoMs?: number } = {}) {}

  /** La pantalla pide ir a `s` segundos: queda el último pedido; sale cuando mpv está listo, después del respiro. */
  pedir(s: number) {
    if (!Number.isFinite(s) || s < 0) return
    if (this.esReintento) this.cancelar() // el nuevo no espera lo que esperaba el reintento
    this.pendiente = s; this.esReintento = false
    this.programar(this.o.respiroMs ?? 60)
  }
  /** Lo pedido sale ahora, sin el respiro (si mpv puede saltar). */
  ya() { if (!this.esReintento) { this.cancelar(); void this.disparar() } }
  /** Empieza a cargar otro tema, se paró o se cerró mpv: los saltos esperan y los del tema anterior no van. */
  cargando() { this.listo = false; this.pendiente = null; this.esReintento = false; this.cancelar() }
  /** mpv no puede saltar por ahora (empezó o terminó un archivo): lo pedido espera, no se tira. */
  esperar() { this.listo = false; this.cancelar() }
  /**
   * Lo pedido que todavía no salió, para quien vuelve a cargar el mismo tema y puede arrancarlo derecho ahí (PAILA lo soltó para
   * cambiarle el archivo: antes ese salto se tiraba y el tema seguía desde el lugar viejo). Queda sin nada pendiente.
   */
  tomar(): number | null { const s = this.pendiente; this.pendiente = null; this.esReintento = false; this.cancelar(); return s }
  /** mpv cargó el tema (o volvió a sonar después de un salto): sale lo que esperaba. */
  cargado() {
    this.listo = true
    // un reintento que esperaba que el tema terminara de cargar no espera más
    if (this.esReintento) this.cancelar()
    this.programar(this.o.respiroMs ?? 60)
  }

  private cancelar() { if (this.timer) { clearTimeout(this.timer); this.timer = null } }
  private programar(ms: number) {
    if (!this.listo || this.pendiente == null || this.enVuelo || this.timer) return
    this.timer = setTimeout(() => { this.timer = null; void this.disparar() }, ms)
  }
  private async disparar() {
    if (!this.listo || this.pendiente == null || this.enVuelo) return
    const s = this.pendiente, reintento = this.esReintento
    this.pendiente = null; this.esReintento = false; this.enVuelo = true
    let fallo = false
    try { await this.mandar(s) } catch { fallo = true }
    this.enVuelo = false
    if (fallo) {
      // mpv no lo aceptó: una vez más, salvo que en el medio se haya pedido otro (que es el que vale) o cambiado el tema
      if (!reintento && this.pendiente == null && this.listo) { this.pendiente = s; this.esReintento = true; this.programar(this.o.reintentoMs ?? 300); return }
      if (reintento) this.descartados++
    }
    this.programar(this.o.respiroMs ?? 60)
  }
}
