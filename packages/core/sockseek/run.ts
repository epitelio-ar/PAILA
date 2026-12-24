// NAPIA: correr sockseek como proceso hijo, leer su avance línea por línea y cancelarlo sin dejar procesos colgados.
// En Windows se corta el árbol entero (taskkill /T /F): sockseek puede haber lanzado acciones al terminar (on-complete).
// También: saber si SoulseekQt está abierto (con la misma cuenta, sockseek no puede entrar). El firewall de Windows (si deja
// entrar conexiones a sockseek en la red de ahora) está en firewall.ts.
import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process'
import readline from 'node:readline'
import { Progress, type Row } from './progress'
import type { TrackProgress } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import type { AccionTema } from './servidor-temas'

const T = textos({
  noAbre: { es: (m: string) => `No se pudo abrir sockseek: ${m}`, en: (m: string) => `Couldn't open sockseek: ${m}` },
})

export interface RunSpec {
  command: string
  args: string[]
  cwd?: string
  env?: NodeJS.ProcessEnv
  /**
   * Con la conexión única (servidor.ts), cortar el sockseek de afuera no frena el trabajo adentro del servidor: antes de
   * matarlo, se le pide al servidor que lo cancele.
   */
  cancelarAntes?: () => Promise<void>
  /** Con la conexión única: sacar un tema de la lista o hacerlo probar con otra copia, sin cortar la lista (servidor-temas.ts). */
  tema?: (artist: string, title: string, accion: AccionTema) => Promise<boolean>
}

export interface RunEnd { exitCode: number | null; cancelled: boolean }

/** Corta un proceso y todos los que lanzó. */
export function killTree(pid: number) {
  if (process.platform === 'win32') {
    const r = spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: TOPE_PARADA })
    // taskkill se trabó: por lo menos se corta el proceso mismo, sin otro programa en el medio
    if (r.error) { try { process.kill(pid) } catch { /* ya terminó */ } }
  } else { try { process.kill(-pid, 'SIGTERM') } catch { try { process.kill(pid, 'SIGTERM') } catch { /* ya terminó */ } } }
}

export class SockseekRun {
  readonly progress: Progress
  private child: ChildProcess | null = null
  private cancelled = false
  /** La cortó NAPIA porque solo quedaban fuentes muy lentas (lentitud.ts): no es un "Cortar" de la persona. */
  private cortada: Set<TrackProgress> | null = null
  /** Se resuelve cuando sockseek terminó (bien, mal o cancelado). */
  readonly done: Promise<RunEnd>

  private cancelarAntes?: () => Promise<void>
  private temaSpec?: RunSpec['tema']
  /** Todavía no arrancó (con la conexión única, primero se espera al servidor). */
  private esperando = true

  /** `spec` puede llegar después (la conexión única primero prende el servidor): mientras, cancelar ya vale. */
  constructor(spec: RunSpec | Promise<RunSpec>, rows: Row[], onChange: () => void) {
    this.progress = new Progress(rows)
    this.done = Promise.resolve(spec).then((s) => this.lanzar(s, onChange), (e: Error) => {
      this.esperando = false
      this.progress.problem = { kind: 'noArranco', text: T.noAbre(e.message) }
      return { exitCode: null, cancelled: false }
    })
  }

  private lanzar(spec: RunSpec, onChange: () => void): Promise<RunEnd> {
    this.esperando = false
    this.cancelarAntes = spec.cancelarAntes
    this.temaSpec = spec.tema
    if (this.cancelled || this.cortada) {
      this.progress.cancelPending(this.cortada ?? undefined)
      void spec.cancelarAntes?.().catch(() => {})
      return Promise.resolve({ exitCode: null, cancelled: this.cancelled })
    }
    return new Promise<RunEnd>((resolve) => {
      let child: ChildProcess
      try {
        child = spawn(spec.command, spec.args, { cwd: spec.cwd, env: spec.env ?? process.env, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] })
      } catch (e) {
        this.progress.problem = { kind: 'noArranco', text: T.noAbre((e as Error).message) }
        resolve({ exitCode: null, cancelled: false })
        return
      }
      this.child = child
      const lines = (s: NodeJS.ReadableStream, fn: (l: string) => boolean) => readline.createInterface({ input: s }).on('line', (l) => { if (fn(l)) onChange() })
      const out = new Promise((r) => lines(child.stdout!, (l) => this.progress.stdout(l)).on('close', r))
      const err = new Promise((r) => lines(child.stderr!, (l) => this.progress.stderr(l)).on('close', r))
      child.on('error', (e) => { this.progress.problem = { kind: 'noArranco', text: T.noAbre(e.message) } })
      child.on('close', (code) => {
        void Promise.all([out, err]).then(() => {
          this.child = null
          if (this.cancelled || this.cortada) this.progress.cancelPending(this.cortada ?? undefined)
          resolve({ exitCode: code, cancelled: this.cancelled })
        })
      })
    })
  }

  get pid() { return this.child?.pid ?? null }

  /** ¿Se puede actuar sobre un tema sin cortar la lista? Solo por la conexión única (y una vez que arrancó). */
  get porTema() { return !!this.temaSpec }

  /** Saca un tema de la lista (aunque espere su turno) o lo hace probar con otra copia. false: no se pudo (no va por el servidor, ya terminó). */
  async tema(artist: string, title: string, accion: AccionTema): Promise<boolean> {
    if (!this.temaSpec || this.cancelled) return false
    return this.temaSpec(artist, title, accion).catch(() => false)
  }

  /** Corta sockseek y lo que haya lanzado. Lo que estaba a medio bajar queda como .incomplete y se retoma la próxima vez. */
  async cancel(): Promise<RunEnd> {
    if (this.esperando) this.cancelled = true
    else if (this.child?.pid) { this.cancelled = true; await this.avisarServidor(); if (this.child?.pid) killTree(this.child.pid) }
    return this.done
  }

  /**
   * Corta sockseek porque lo único que queda son fuentes muy lentas (lentitud.ts; quien llama ya anotó esos temas para buscarlos
   * en otro usuario: no quedan como cancelados). Termina como si hubiera terminado sola (`cancelled` false): la lista sigue.
   */
  cortar(lentas: TrackProgress[] = []) {
    if (this.esperando && !this.cancelled) this.cortada = new Set(lentas)
    else if (this.child?.pid && !this.cancelled) {
      this.cortada = new Set(lentas)
      void this.avisarServidor().then(() => { if (this.child?.pid) killTree(this.child.pid) })
    }
  }

  /** Pedirle al servidor que cancele el trabajo (con la conexión única); como mucho 5 s, y si falla, igual se corta. */
  private async avisarServidor() {
    if (!this.cancelarAntes) return
    await Promise.race([this.cancelarAntes().catch(() => {}), new Promise((r) => setTimeout(r, 5_000))])
  }
}

/** Qué programa se corre para saber si `image` está abierto, y cómo se lee lo que contesta (null: en este sistema no se mira). */
function mirarPrograma(image: string): { cmd: string; args: string[]; esta: (out: string) => boolean } | null {
  if (process.platform === 'darwin') {
    const want = image.replace(/\.exe$/i, '').toLowerCase()
    return { cmd: 'ps', args: ['-axo', 'comm='], esta: (out) => out.split(/\r?\n/).some((l) => (l.trim().split('/').pop() ?? '').toLowerCase() === want) }
  }
  if (process.platform !== 'win32') return null
  return { cmd: 'tasklist', args: ['/FI', `IMAGENAME eq ${image}`, '/FO', 'CSV', '/NH'], esta: (out) => out.toLowerCase().includes(`"${image.toLowerCase()}"`) }
}

/** Lo más que se espera a tasklist, ps o taskkill: si Windows o el antivirus los traban, NAPIA no se queda parada con ellos. */
const TOPE_MIRAR = 15_000, TOPE_PARADA = 5_000

/**
 * ¿Hay un programa con ese nombre abierto? (por ejemplo SoulseekQt.exe; en Mac, SoulseekQt). No traba el proceso mientras mira
 * (~0,1 s; NAPIA lo mira al abrir y cada vez que vuelve a primer plano). null: no contestó a tiempo, no se sabe. Siempre termina,
 * también si ni siquiera se lo puede cortar. En un sistema donde no se mira, false.
 */
export function programaAbierto(image: string): Promise<boolean | null> {
  const m = mirarPrograma(image)
  if (!m) return Promise.resolve(false)
  return new Promise((ok) => {
    const reloj = setTimeout(() => ok(null), TOPE_MIRAR + 1_000)
    execFile(m.cmd, m.args, { encoding: 'utf8', windowsHide: true, timeout: TOPE_MIRAR }, (e, out) => { clearTimeout(reloj); ok(e ? null : m.esta(out ?? '')) })
  })
}

/** ¿Hay una ventana con ese título abierta? (para no abrir PAILA dos veces). Solo Windows. */
export function isWindowOpen(title: string): boolean {
  if (process.platform !== 'win32') return false
  const r = spawnSync('tasklist', ['/FI', `WINDOWTITLE eq ${title}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true, timeout: TOPE_PARADA })
  return /^"/m.test(r.stdout ?? '')
}
