// NAPIA, una sola conexión a Soulseek (G10; docs/pruebas/2026-12-13-conexion-unica.md): deja prendido `sockseek daemon` y le
// manda cada lista y cada consulta con `--remote`, así entra una sola vez con la cuenta y se reconecta solo. Cada trabajo lleva
// su número (--workflow-id) y se cancela pidiéndoselo al servidor: cortar el sockseek de afuera no frena nada adentro.
// La red de seguridad: si no arranca, no contesta, se cae dos veces o lo echan (otro programa entró con la misma cuenta), queda
// apagado por la sesión y `url()` devuelve null: NAPIA abre un sockseek por corrida, como siempre. Solo con el sockseek de
// NAPIA 3.1.0-napia.6 o más nuevo (aceptaConexion en config.ts). Lo que toca la máquina (abrir, la red, matar) se puede cambiar
// para los tests (tests/napia-servidor.test.ts).
// Revisión del 13/12 (M1, M5): una clave por sesión (la inventa NAPIA al prenderlo; el servidor rechaza todo pedido sin ella:
// clave.patch) y el servidor nunca corre comandos (SOCKSEEK_DAEMON_NO_ACTIONS). Un sockseek que no pide la clave no se usa.
// «Lo echaron» o «la cuenta no sirve» se deciden solo con renglones del servidor con su forma («fecha [nivel] [soulseek] …») y
// confirmados con la API: un nombre de archivo o de usuario no puede apagar la conexión.
import { spawn as spawnReal, spawnSync, type ChildProcess } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import readline from 'node:readline'
import { killTree } from './run'
import { adentroDe, hechoDe, type EstadoApi } from './servidor-estado'
import { actuarSobreTema, type AccionTema } from './servidor-temas'

export { adentroDe, hechoDe }

export type EstadoServidor = 'apagado' | 'arrancando' | 'listo' | 'echado' | 'roto'

/** Lo que el servidor fija al arrancar (en `--remote`, sockseek no le hace caso por trabajo): cambia solo con el servidor quieto. */
export interface Motor {
  exe: string
  listenPort?: number | null
  /** Cuántos temas baja a la vez (--concurrent-jobs) y cuántas búsquedas a la vez (--concurrent-searches). */
  descargas?: number
  busquedas?: number
  /** Para probar (NAPIA_EXTRA_ARGS, --mock-files-dir): van al servidor, no a cada trabajo. */
  extra?: string[]
  /** Cuándo cambió la config de sockseek (la cuenta): si cambia, el servidor se rearma. */
  config?: number | null
  fuera?: string | null // la huella de lo privado (compartir-fuera.txt): sockseek lo lee solo al prender; si cambia, se rearma (D215)
  cuenta?: { marca: string; ambiente: Record<string, string> } | null // la cuenta que guarda NAPIA (cuenta.ts): va por el ambiente; si cambia la marca, se rearma
}

export interface ServidorDeps {
  /** Los datos de NAPIA: ahí van el número del proceso (para cerrar uno que quedó de antes) y su registro. */
  carpeta: string
  spawn?: typeof spawnReal
  fetch?: typeof fetch
  /** ¿Ese número de proceso es un sockseek? (antes de cerrar uno que quedó de una vez anterior). */
  esSockseek?: (pid: number) => boolean
  matar?: (pid: number) => void
  avisar?: (estado: EstadoServidor, renglon?: string) => void // `renglon`: por qué quedó «roto» (la contraseña mal); el cliente `--remote` no se entera
  /** Cuánto se espera a que conteste al arrancar, y cuánto quieto antes de apagarlo (ms). */
  esperaArranque?: number
  quieto?: number
  /**
   * Cuánto espera un pedido que necesita otro puerto o velocidad a que termine lo que está andando (una consulta de «Ver qué hay en la
   * red», que no pide puerto) antes de usar el servidor como está (ms). Revisión del 13/12, m3.
   */
  esperaLibre?: number
  /** ¿Se queda prendido aunque no haya trabajos? (compartir sin la ventana: el reloj de «quieto» no lo apaga). */
  fijo?: () => boolean
}

/** Los argumentos del servidor (sin el puerto de la API). */
export const argsMotor = (m: Motor): string[] => [
  ...(m.listenPort ? ['--listen-port', String(m.listenPort)] : []),
  ...(m.descargas ? ['--concurrent-jobs', String(m.descargas)] : []),
  ...(m.busquedas ? ['--concurrent-searches', String(m.busquedas)] : []),
  ...(m.extra ?? []),
]

/** El encabezado de la clave, y las variables con las que la reciben el servidor y cada `sockseek --remote` (clave.patch). */
export const ENCABEZADO_CLAVE = 'X-Sockseek-Key'
/**
 * El ambiente del servidor: solo atiende pedidos de esta PC y con la clave de esta sesión, nunca corre comandos (--on-complete), no
 * vuelve a entrar si lo echan y espera hasta 5 min entre intentos. La clave va por el ambiente, no en la línea de comandos (que
 * cualquier programa de la PC puede leer).
 */
export const ambiente = (base: NodeJS.ProcessEnv, clave: string): NodeJS.ProcessEnv => ({
  ...base, AllowedHosts: '127.0.0.1', SOCKSEEK_DAEMON_API_KEY: clave, SOCKSEEK_DAEMON_NO_ACTIONS: '1', SOCKSEEK_DAEMON_KICKED_STAY_OUT: '1', SOCKSEEK_RECONNECT_MAX_SECONDS: '300',
})

/** Una clave nueva para cada vez que se prende el servidor (192 bits al azar). */
export const claveNueva = () => randomBytes(24).toString('base64url')

/**
 * Los argumentos de un trabajo para el servidor, sin las opciones que corren comandos (--on-complete y su acción): NAPIA no se las
 * manda nunca (el servidor igual no las corre: SOCKSEEK_DAEMON_NO_ACTIONS).
 */
export function sinComandos(args: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--on-complete' || args[i] === '--oc') { i++; continue }
    if (/^--(on-complete|oc)=/.test(args[i])) continue
    out.push(args[i])
  }
  return out
}

/** ¿El servidor prendido con `actual` sirve para lo que se pide? El mismo sockseek, la misma config, la misma cuenta, lo de prueba y
 *  lo privado; el puerto y cuánto a la vez, solo si se piden (una carpeta entera no pide nada: usa el que esté). */
export const sirve = (actual: Motor, m: Motor) => actual.exe === m.exe && (actual.config ?? null) === (m.config ?? null)
  && (actual.cuenta?.marca ?? null) === (m.cuenta?.marca ?? null) && (actual.fuera ?? null) === (m.fuera ?? null)
  && JSON.stringify(actual.extra ?? []) === JSON.stringify(m.extra ?? []) // compartir y lo de prueba también se fijan al prender
  && (['listenPort', 'descargas', 'busquedas'] as const).every((k) => m[k] == null || m[k] === actual[k])

export function puertoLibre(): Promise<number> {
  return new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => res(p)) }); s.on('error', rej) })
}

function esSockseekReal(pid: number): boolean {
  if (process.platform !== 'win32') {
    const r = spawnSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8', timeout: 10_000 })
    return /sockseek/i.test(r.stdout ?? '')
  }
  const r = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true, timeout: 10_000 })
  return /^"sockseek(\.exe)?"/im.test(r.stdout ?? '')
}

export class ServidorSockseek {
  estado: EstadoServidor = 'apagado'
  private hijo: ChildProcess | null = null
  private base: string | null = null
  /** La clave de esta vez que se prendió (se inventa cada vez). */
  private clave: string | null = null
  private motor: Motor | null = null
  private arranque: Promise<string | null> | null = null
  private caidas = 0
  private apagando = false
  /** Estuvo adentro de Soulseek desde que se prendió (adentroDe). */
  private yaEntro = false
  private reloj: ReturnType<typeof setTimeout> | null = null
  /** Los trabajos que están andando (su número). */
  private readonly activos = new Set<string>()
  /** Los que esperan a que no quede nada andando (para rearmarlo con lo suyo). */
  private alLiberar: (() => void)[] = []
  private readonly d: Required<Omit<ServidorDeps, 'avisar'>> & Pick<ServidorDeps, 'avisar'>

  constructor(deps: ServidorDeps) {
    this.d = { fijo: () => false, spawn: spawnReal, fetch: globalThis.fetch, esSockseek: esSockseekReal, matar: killTree, esperaArranque: 30_000, quieto: 10 * 60_000, esperaLibre: 120_000, ...deps }
  }

  get prendido(): { motor: Motor; ocupado: boolean } | null { return this.estado === 'listo' && this.base && this.motor ? { motor: this.motor, ocupado: this.activos.size > 0 } : null } // con qué se prendió y si tiene trabajos andando
  private get pidArchivo() { return path.join(this.d.carpeta, 'sockseek-servidor.pid') }
  private poner(e: EstadoServidor, renglon?: string) { if (this.estado !== e) { this.estado = e; this.d.avisar?.(e, renglon) } }

  /**
   * La dirección del servidor, prendiéndolo si hace falta; null: usar la forma de siempre (no arrancó, lo echaron o se cayó
   * dos veces en esta sesión). Si cambió lo que fija al arrancar y no hay nada andando, lo rearma.
   */
  async url(m: Motor, esperado = false): Promise<string | null> {
    if (this.estado === 'echado' || this.estado === 'roto') return null
    if (this.arranque) return this.arranque
    // pide otro puerto o velocidad y hay algo andando (una consulta de la red, que no pide puerto): espera a que termine y lo rearma;
    // antes usaba ese servidor sin el puerto abierto en el router y la lista bajaba con menos fuentes (m3)
    if (!esperado && this.estado === 'listo' && this.base && this.motor && !sirve(this.motor, m) && this.activos.size) {
      await this.libre(this.d.esperaLibre)
      return this.url(m, true)
    }
    if (this.estado === 'listo' && this.base && ((this.motor && sirve(this.motor, m)) || this.activos.size)) return this.base
    // rearmar (o prender): la promesa se guarda ANTES del primer await, así dos pedidos a la vez no prenden dos servidores (m1)
    const rearmar = this.estado === 'listo' && !!this.base
    this.arranque = (async () => { if (rearmar) await this.apagar(); return this.arrancar(m) })().finally(() => { this.arranque = null })
    return this.arranque
  }

  private async arrancar(m: Motor): Promise<string | null> {
    this.poner('arrancando')
    this.cerrarViejo()
    try {
      const puerto = await puertoLibre()
      const clave = claveNueva()
      this.clave = clave; this.yaEntro = false
      const hijo = this.d.spawn(m.exe, ['daemon', '--server-port', String(puerto), ...argsMotor(m)], { cwd: this.d.carpeta, env: { ...ambiente(process.env, clave), ...m.cuenta?.ambiente }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      this.hijo = hijo; this.apagando = false
      if (hijo.pid) fs.writeFileSync(this.pidArchivo, String(hijo.pid))
      const registro = fs.createWriteStream(path.join(this.d.carpeta, 'sockseek-servidor.log'), { flags: 'w' })
      registro.on('error', () => { /* sin registro se sigue igual: sin esto, un disco lleno o una carpeta que ya no está cerraba NAPIA */ })
      const leer = (s: NodeJS.ReadableStream | null) => s && readline.createInterface({ input: s }).on('line', (l) => { registro.write(l + '\n'); this.linea(l) })
      leer(hijo.stdout); leer(hijo.stderr)
      hijo.on('error', () => { /* lo ve 'close' o la espera */ })
      hijo.on('close', () => { registro.end(); this.cerrado(hijo) })
      const base = `http://127.0.0.1:${puerto}`
      for (const hasta = Date.now() + this.d.esperaArranque; Date.now() < hasta && this.hijo === hijo;) {
        if (await this.api(base, '/api/server/info')) {
          // un sockseek que contesta sin la clave no la pide (uno sin clave.patch): no se usa, la forma de siempre (M1)
          if (await this.api(base, '/api/server/info', 'GET', false)) break
          this.base = base; this.motor = m; this.poner('listo'); this.programarQuieto()
          return base
        }
        await new Promise((r) => setTimeout(r, 300))
      }
    } catch { /* no arrancó */ }
    await this.apagar()
    this.poner('roto')
    return null
  }

  private linea(l: string) {
    const h = hechoDe(l)
    if (h === 'echado' || h === 'permanente' || h === 'motor') void this.confirmar(h, l)
  }

  /**
   * Un renglón de «te echaron» o «la cuenta no sirve» se confirma con la API antes de apagar: si el servidor dice que sigue adentro
   * de Soulseek, no pasó (M5). Sin respuesta, se cree el renglón (como antes).
   */
  private async confirmar(h: 'echado' | 'permanente' | 'motor', renglon: string) {
    const base = this.base, hijo = this.hijo
    if (base) {
      const st = await this.api(base, '/api/server/status') as EstadoApi
      if (st && (st.soulseekClient?.isReady ?? st.SoulseekClient?.IsReady) === true) return
    }
    if (this.hijo !== hijo) return // ya es otro servidor
    if (h === 'echado') { this.poner('echado'); void this.apagar(false) }
    // la cuenta no sirve o el motor no arranca: la forma de siempre, que ya sabe decir qué pasó (contraseña, cuenta en uso…)
    else { this.poner('roto', renglon); void this.apagar() }
  }

  private cerrado(hijo: ChildProcess) {
    if (this.hijo !== hijo) return
    this.hijo = null; this.base = null; this.activos.clear(); this.liberar()
    fs.rmSync(this.pidArchivo, { force: true })
    if (this.apagando || this.estado === 'echado' || this.estado === 'roto') return
    // se cayó solo: la próxima lo vuelve a prender; a la segunda, la forma de siempre por el resto de la sesión
    this.caidas++
    this.poner(this.caidas >= 2 ? 'roto' : 'apagado')
  }

  /** Un sockseek de NAPIA que quedó prendido de una vez anterior (NAPIA se cerró de golpe) tiene la cuenta tomada: se cierra. */
  private cerrarViejo() {
    try {
      const pid = Number(fs.readFileSync(this.pidArchivo, 'utf8'))
      if (pid > 0 && this.d.esSockseek(pid)) this.d.matar(pid)
    } catch { /* no había */ }
    fs.rmSync(this.pidArchivo, { force: true })
  }

  /** Un pedido a la API, con la clave de esta sesión (`conClave` en false: para ver que la pide). */
  private async api(base: string, ruta: string, metodo = 'GET', conClave = true): Promise<unknown> {
    try {
      const headers: Record<string, string> = conClave && this.clave ? { [ENCABEZADO_CLAVE]: this.clave } : {}
      const r = await this.d.fetch(base + ruta, { method: metodo, headers, signal: AbortSignal.timeout(5_000) })
      return r.ok ? await r.json().catch(() => ({})) : null
    } catch { return null }
  }

  /**
   * ¿Hay conexión con Soulseek? Con el servidor prendido, lo dice su estado (adentroDe): no hace falta abrir otra conexión para
   * saberlo. `'sinServidor'`: no está prendido (o no contesta): quien pregunta lo averigua como antes (router.ts, hayConexion).
   */
  async conexion(): Promise<boolean | null | 'sinServidor'> {
    const base = this.base
    if (this.estado !== 'listo' || !base) return 'sinServidor'
    const st = await this.api(base, '/api/server/status') as EstadoApi
    if (!st || this.base !== base) return 'sinServidor'
    const r = adentroDe(st, this.yaEntro)
    if (r) this.yaEntro = true
    return r
  }

  /** Apagarlo cuando lleva un rato sin trabajos: suelta la cuenta (por si se abre Soulseek en otro programa) y la memoria. */
  programarQuieto() {
    if (this.reloj) clearTimeout(this.reloj)
    this.reloj = null
    if (this.activos.size || !this.hijo || this.d.fijo()) return
    this.reloj = setTimeout(() => { if (!this.activos.size) void this.apagar() }, this.d.quieto)
    this.reloj.unref?.()
  }

  /** Espera a que no quede nada andando, o `ms` (lo que pase primero). */
  private libre(ms: number): Promise<void> {
    if (!this.activos.size) return Promise.resolve()
    return new Promise((ok) => {
      const fin = () => { clearTimeout(reloj); this.alLiberar = this.alLiberar.filter((f) => f !== fin); ok() }
      const reloj = setTimeout(fin, ms)
      this.alLiberar.push(fin)
    })
  }
  private liberar() { if (!this.activos.size) for (const f of [...this.alLiberar]) f() }

  /**
   * Un trabajo nuevo: los argumentos para `sockseek --remote` (van antes de los de la lista o la consulta; los de la lista, pasados
   * por `sinComandos`), el ambiente con la clave (SOCKSEEK_REMOTE_API_KEY), cómo cancelarlo en el servidor y avisar que terminó. Con
   * `url()` en null no se llama: se usa la forma de siempre.
   */
  trabajo(base: string): { args: string[]; env: NodeJS.ProcessEnv; cancelar: () => Promise<void>; terminado: () => void; tema: (artist: string, title: string, accion: AccionTema) => Promise<boolean> } {
    const id = randomUUID()
    this.activos.add(id)
    this.programarQuieto()
    let listo = false
    return {
      args: ['--remote', base, '--workflow-id', id],
      env: { ...process.env, SOCKSEEK_REMOTE_API_KEY: this.clave ?? '' },
      cancelar: async () => { if (!listo && this.base === base) await this.api(base, `/api/workflows/${id}/cancel`, 'POST') },
      terminado: () => { listo = true; this.activos.delete(id); this.liberar(); this.programarQuieto() },
      // un tema de la lista, sin cortar la lista: sacarlo (aunque todavía espere su turno) o que pruebe con otra copia (servidor-temas.ts)
      tema: async (artist, title, accion) => !listo && this.base === base && actuarSobreTema((r, m) => this.api(base, r, m), id, artist, title, accion),
    }
  }

  /** Al cerrar NAPIA: cerrarlo ya (sin esperar a la red), y con él lo que estuviera haciendo. */
  cerrarYa() {
    if (this.reloj) clearTimeout(this.reloj)
    this.apagando = true
    const pid = this.hijo?.pid
    if (pid) this.d.matar(pid)
    fs.rmSync(this.pidArchivo, { force: true })
  }

  /** Cancela lo que quede y cierra el servidor por su número de proceso. `cancelar`: pedirle antes que frene cada trabajo. */
  async apagar(cancelar = true) {
    if (this.reloj) clearTimeout(this.reloj)
    this.reloj = null
    const hijo = this.hijo, base = this.base
    if (cancelar && base) await Promise.all([...this.activos].map((id) => this.api(base, `/api/workflows/${id}/cancel`, 'POST')))
    this.apagando = true
    this.base = null; this.motor = null; this.clave = null; this.activos.clear(); this.liberar()
    if (hijo?.pid) this.d.matar(hijo.pid)
    fs.rmSync(this.pidArchivo, { force: true })
    if (this.estado === 'listo' || this.estado === 'arrancando') this.poner('apagado')
  }
}
