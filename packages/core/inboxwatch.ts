// Vigila la carpeta de la Bandeja desde el proceso principal (anda en cualquier pantalla y con la ventana minimizada):
// fs.watch recursivo, espera a que cada archivo termine de bajarse, junta los avisos repetidos, hace una revisión
// completa al arrancar y cada pocos minutos, y procesa los archivos en una cola, de a uno.
import fs from 'node:fs'
import path from 'node:path'
import { ListaIncompleta } from './inbox'
import { laMira } from './llegada'
import { fraseDe } from './causas'
import { sigueIgual, versionDeStat } from './fecha-archivo'
import { textos } from '@paila/shared/idioma'

/** Lo que se ve si la vigilancia se corta (en la pantalla de la Bandeja). */
const T = textos({
  dejo: { es: (m: string) => `Se dejó de vigilar la carpeta: ${m}`, en: (m: string) => `Stopped watching the folder: ${m}` },
  noPuede: { es: (m: string) => `No se puede vigilar la carpeta: ${m}`, en: (m: string) => `Can't watch the folder: ${m}` },
  noEsta: { es: 'La carpeta de la Bandeja no está (¿el disco está desconectado?)', en: "The Inbox folder isn't there (is the drive disconnected?)" },
})

export interface WatchOptions {
  /** Cuánto tiempo sin cambiar de tamaño ni de fecha para darlo por bajado (ms). */
  stableMs?: number
  /** Cada cuánto se mira de nuevo un archivo que todavía cambia (ms). */
  pollMs?: number
  /** Revisión completa cada tanto (ms), por si se perdió algún aviso. */
  rescanMs?: number
  /** Cuánto se espera para juntar los avisos repetidos de un mismo archivo (ms). */
  debounceMs?: number
  /** Cada cuánto se mira si la carpeta sigue estando (ms). */
  presenteMs?: number
}

export interface WatchDeps {
  /** Procesa un archivo (emparejar, verificar…). Nunca dos a la vez. */
  handle: (file: string) => Promise<void>
  /** Los audios de una carpeta o ZIP (Inbox.expand). */
  list: (paths: string[]) => Promise<string[]>
  /** ¿Se puede trabajar ahora? (el candado de operaciones libre: no se revisa mientras se escanea o se mueven archivos). */
  canWork: () => boolean
  /** Algo cambió (cola, archivo actual, error): para avisarle a la interfaz. */
  onState?: () => void
}

/** ¿Es un archivo que la Bandeja toma? La misma regla que usa el escaneo para dejárselo (core/llegada.ts): audio o ZIP, sin descargas a medias, carpetas de PAILA ni lo que descartó NAPIA. */
export const watchable = (folder: string, file: string): boolean => laMira(folder, file)

/** ¿Se puede abrir? Si el programa que lo baja todavía lo tiene tomado, Windows no deja abrirlo para escribir. */
function canOpen(file: string): boolean {
  try { fs.closeSync(fs.openSync(file, 'r+')); return true } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    if (code === 'EPERM' || code === 'EACCES') { // archivo de solo lectura: alcanza con poder leerlo
      try { if (!(fs.statSync(file).mode & 0o200)) { fs.closeSync(fs.openSync(file, 'r')); return true } } catch { /* no */ }
    }
    return false
  }
}

/** Cuántos archivos se miran sin ceder el paso (unos 40 ms). */
const TANDA = 50

export class InboxWatcher {
  private folder: string | null = null
  private watcher: fs.FSWatcher | null = null
  private rescanTimer: ReturnType<typeof setInterval> | null = null
  private presenteTimer: ReturnType<typeof setInterval> | null = null
  /** La carpeta no está (el disco se expulsó): no se vigila hasta que vuelva. */
  private falta = false
  private debounce = new Map<string, ReturnType<typeof setTimeout>>()
  /** Archivos esperando a que terminen de bajarse: último tamaño y fecha, y desde cuándo no cambian. */
  private settling = new Map<string, { size: number; mtime: number; since: number; timer: ReturnType<typeof setTimeout> }>()
  private queue: string[] = []
  private queued = new Set<string>()
  private running = false
  current: string | null = null
  lastFullScan: string | null = null
  error: string | null = null
  /** Lo de `error` es un ZIP que PAILA ya no prueba cada rato: la pantalla ofrece probar de nuevo. */
  dejado = false
  private o: Required<WatchOptions>

  constructor(private deps: WatchDeps, opts: WatchOptions = {}) {
    this.o = { stableMs: 4000, pollMs: 1000, rescanMs: 3 * 60_000, debounceMs: 800, presenteMs: 5000, ...opts }
  }

  get watching() { return !!this.watcher }
  /**
   * Los archivos que todavía no se revisaron (el que se revisa, los que esperan turno y los que se están bajando), como mucho
   * `tope`: la Bandeja los muestra aparte, con su avance, y deja usar lo ya revisado (el autor, 14/12: «hace esperar hasta que se
   * escanean todos»).
   */
  porRevisar(tope = 300): string[] {
    const out: string[] = []
    for (const f of this.queued) { if (out.length >= tope) return out; out.push(f) }
    for (const f of this.settling.keys()) { if (out.length >= tope) return out; if (!this.queued.has(f)) out.push(f) }
    return out
  }

  /**
   * Cuántos archivos faltan revisar, para la pantalla: el que se revisa, los que esperan turno y los que se están bajando, cada uno
   * una sola vez. Los avisos del sistema recién llegados (`debounce`) no cuentan: pueden ser de un archivo que se fue, y al pasar
   * dos temas a tu Música quedaba «2 en espera» hasta el aviso siguiente (26/12).
   */
  get enEspera() { let n = this.queued.size; for (const f of this.settling.keys()) if (!this.queued.has(f)) n++; return n }

  /** Todo lo que falta, también los avisos sin mirar: para esperar a que quede quieta (`idle`). */
  get pending() { return this.queue.length + this.settling.size + this.debounce.size + (this.running ? 1 : 0) }

  /** Empieza a vigilar `folder` (deja de vigilar la anterior). Hace una revisión completa enseguida. */
  start(folder: string) {
    this.stop()
    this.folder = folder
    this.decir(null)
    try {
      this.watcher = fs.watch(folder, { recursive: true }, (_ev, name) => {
        if (!this.folder) return
        if (!name) { void this.rescan(); return } // el sistema no dijo qué cambió: se mira todo
        this.poke(path.join(this.folder, name.toString()))
      })
      this.watcher.on('error', (e) => { this.decir(fs.existsSync(folder) ? T.dejo(fraseDe(e)) : T.noEsta); this.watcher?.close(); this.watcher = null; this.deps.onState?.() })
    } catch (e) { this.decir(fs.existsSync(folder) ? T.noPuede(fraseDe(e)) : T.noEsta) }
    this.rescanTimer = setInterval(() => void this.rescan(), this.o.rescanMs)
    this.falta = !fs.existsSync(folder)
    this.presenteTimer = setInterval(() => this.mirarSiEsta(), this.o.presenteMs)
    this.presenteTimer.unref?.()
    void this.rescan()
    this.deps.onState?.()
  }

  stop() {
    this.watcher?.close(); this.watcher = null
    if (this.rescanTimer) clearInterval(this.rescanTimer)
    this.rescanTimer = null
    if (this.presenteTimer) clearInterval(this.presenteTimer)
    this.presenteTimer = null
    for (const t of this.debounce.values()) clearTimeout(t)
    for (const s of this.settling.values()) clearTimeout(s.timer)
    this.debounce.clear(); this.settling.clear(); this.queue = []; this.queued.clear()
    this.folder = null
  }

  /**
   * Lo que dice la pantalla sale de si la carpeta está, no de un error del sistema: en Mac, al expulsar el disco de la Bandeja el
   * vigilante no avisa nada y seguía diciendo «Vigilando» hasta la revisión de los 3 minutos (prueba en la Mac, 26/12). Si no
   * está, se deja de vigilar y se dice; cuando vuelve, se vigila de nuevo con una revisión completa.
   */
  private mirarSiEsta() {
    const folder = this.folder
    if (!folder) return
    const esta = fs.existsSync(folder)
    if (esta && this.falta) { this.start(folder); return }
    if (esta || this.falta) return
    this.falta = true
    this.watcher?.close(); this.watcher = null
    this.decir(T.noEsta)
    this.deps.onState?.()
  }

  /** Un aviso del sistema: se juntan los repetidos del mismo archivo y recién después se mira. */
  private poke(file: string) {
    const prev = this.debounce.get(file)
    if (prev) clearTimeout(prev)
    this.debounce.set(file, setTimeout(() => { this.debounce.delete(file); void this.consider(file) }, this.o.debounceMs))
    this.deps.onState?.()
  }

  private decir(error: string | null, dejado = false) { this.error = error; this.dejado = dejado }

  /** Los audios de `p`. Un ZIP que no se pudo abrir no frena a los demás: queda dicho en `error`. */
  private async listar(p: string): Promise<{ archivos: string[]; error: string | null; dejado: boolean }> {
    try { return { archivos: await this.deps.list([p]), error: null, dejado: false } } catch (e) {
      if (!(e instanceof ListaIncompleta)) throw e
      const dejado = e.zips.some((z) => z.dejado)
      this.decir(e.message, dejado)
      this.deps.onState?.()
      return { archivos: e.archivos, error: e.message, dejado }
    }
  }

  /** Revisión completa de la carpeta (al arrancar, cada pocos minutos y cuando el sistema no dice qué cambió). */
  async rescan() {
    const folder = this.folder
    if (!folder) return
    try {
      if (!fs.existsSync(folder)) { this.decir(T.noEsta); this.deps.onState?.(); return }
      const { archivos, error, dejado } = await this.listar(folder)
      if (!await this.considerar(archivos, folder)) return // dejó de vigilarse esta carpeta mientras tanto
      this.lastFullScan = new Date().toISOString()
      if (this.watcher) this.decir(error, dejado)
    } catch (e) { this.decir(fs.existsSync(folder) ? fraseDe(e) : T.noEsta) }
    this.deps.onState?.()
  }

  /**
   * Mira cada archivo de una lista, por tandas: de cada uno se le pregunta al disco si terminó de bajarse (0,7 ms), y con miles
   * de llegadas de una vez PAILA quedaba 2 s sin contestar. La lista no se corta: las tandas siguen hasta el final. false: se dejó
   * de vigilar `folder` antes de terminar.
   */
  private async considerar(archivos: string[], folder: string): Promise<boolean> {
    for (let i = 0; i < archivos.length; i++) {
      if (i && i % TANDA === 0) await new Promise((r) => setImmediate(r))
      if (this.folder !== folder) return false
      void this.consider(archivos[i])
    }
    return true
  }

  /** Un archivo (o carpeta) que apareció o cambió: espera a que termine de bajarse y lo pone en la cola. */
  private async consider(file: string) {
    if (!this.folder) return
    let st: fs.Stats
    try { st = fs.statSync(file) } catch { return } // se borró o se renombró (el .part que pasó a .mp3 llega por su lado)
    if (st.isDirectory()) { // una carpeta que se movió adentro entera
      if (watchable(this.folder, path.join(file, 'x.mp3'))) await this.considerar((await this.listar(file)).archivos, this.folder)
      return
    }
    // lo de un ZIP abierto en la carpeta de trabajo ya terminó de bajarse
    const inside = !path.relative(this.folder, file).startsWith('..')
    if (inside && !watchable(this.folder, file)) return
    if (!inside) { this.enqueue(file); return }
    if (this.queued.has(file) || this.settling.has(file)) { this.touch(file, st); return }
    // si hace rato que no cambia, no hace falta esperar
    if (Date.now() - st.mtimeMs >= this.o.stableMs && canOpen(file)) { await this.ready(file); return }
    this.touch(file, st)
  }

  /** Ya terminó de bajarse: a la cola (un ZIP, cada tema de adentro). */
  private async ready(file: string) {
    if (path.extname(file).toLowerCase() !== '.zip') { this.enqueue(file); return }
    try { for (const f of (await this.listar(file)).archivos) this.enqueue(f) } catch (e) { this.decir(fraseDe(e)); this.deps.onState?.() }
  }

  /** Anota tamaño y fecha; si no cambian durante `stableMs` y se puede abrir, va a la cola. */
  private touch(file: string, st: fs.Stats) {
    if (this.queued.has(file)) return
    const s = this.settling.get(file)
    if (s) { if (!sigueIgual(st, s)) { Object.assign(s, versionDeStat(st)); s.since = Date.now() } return }
    const check = () => {
      const cur = this.settling.get(file)
      if (!cur) return
      let now: fs.Stats
      try { now = fs.statSync(file) } catch { this.settling.delete(file); this.deps.onState?.(); return }
      if (!sigueIgual(now, cur)) { Object.assign(cur, versionDeStat(now)); cur.since = Date.now() }
      if (Date.now() - cur.since >= this.o.stableMs && now.size > 0 && canOpen(file)) {
        this.settling.delete(file)
        void this.ready(file)
        return
      }
      cur.timer = setTimeout(check, this.o.pollMs)
    }
    this.settling.set(file, { ...versionDeStat(st), since: Date.now(), timer: setTimeout(check, this.o.pollMs) })
    this.deps.onState?.()
  }

  private enqueue(file: string) {
    if (this.queued.has(file)) return
    this.queued.add(file)
    this.queue.push(file)
    this.deps.onState?.()
    void this.pump()
  }

  /** La cola: de a uno, y solo cuando el candado de operaciones está libre. */
  private async pump() {
    if (this.running) return
    this.running = true
    try {
      while (this.queue.length) {
        if (!this.deps.canWork()) { await new Promise((r) => setTimeout(r, this.o.pollMs * 2)); continue }
        const file = this.queue.shift()!
        this.current = path.basename(file)
        this.deps.onState?.()
        try { if (fs.existsSync(file)) await this.deps.handle(file) } catch (e) { this.decir(`${path.basename(file)}: ${fraseDe(e)}`) }
        this.queued.delete(file)
      }
    } finally {
      this.running = false
      this.current = null
      this.deps.onState?.()
    }
  }

  /** Espera a que la cola quede vacía (para los tests y la corrida supervisada). */
  async idle(timeoutMs = 60_000) {
    const end = Date.now() + timeoutMs
    while (this.pending > 0 && Date.now() < end) await new Promise((r) => setTimeout(r, 50))
  }
}
