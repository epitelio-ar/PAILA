// Recuperación con la app abierta: si quedó algo a medias en un disco que no estaba (se desconectó en medio de Organizar,
// por ejemplo), cuando ese disco vuelve PAILA lo termina o lo vuelve atrás sin tener que cerrarla. Solo mira mientras haya
// algo pendiente (sin pendientes no hace nada), corre con el candado de operaciones tomado y nunca pisa una operación en
// marcha: si el candado está ocupado, prueba en la vuelta siguiente. Si terminarlo falla, queda en el registro de fallas con el
// motivo, la persona se entera por el mismo aviso (una vez por motivo) y sigue probando en cada vuelta (E211).
import type { Db } from './db'
import type { OpLock } from './oplock'
import type { RecoveryReport } from '@paila/shared/types'
import { anotarFalla } from './fallas'
import { motivosSinTerminar, pendingRoots, recover, type RecoveryDeps } from './recovery'
import { textos } from '@paila/shared/idioma'

// Lo que dice PAILA si mientras tanto le piden otra cosa ("Ahora PAILA está terminando…").
const T = textos({ terminando: { es: 'terminando lo que quedó a medias', en: 'finishing what was left half done' } })

export interface WatchDeps extends RecoveryDeps {
  lock: OpLock
  /** Cada cuánto mirar si volvió el disco (solo mientras haya algo pendiente). */
  everyMs?: number
  /** Se resolvió algo (`resolved` = cuántas anotaciones), o no se pudo terminar (0: el motivo va en lo `sin-terminar`). */
  onResolved?: (report: RecoveryReport, resolved: number) => void
}

const CADA_MS = 10_000

export class RecoveryWatch {
  private timer: NodeJS.Timeout | null = null
  private running = false
  /** Los motivos de los que ya se avisó: no se repiten en cada vuelta. */
  private avisados: string[] = []
  /** Cuánto se espera para volver a probar solo lo que no se pudo (ms), y hasta cuándo. No frena si vuelve un disco o se va a escanear. */
  private espera = 0
  private proxima = 0
  constructor(private db: Db, private deps: WatchDeps) {}

  start() {
    if (this.timer) return
    this.timer = setInterval(() => { if (Date.now() >= this.proxima) void this.check() }, this.deps.everyMs ?? CADA_MS)
    this.timer.unref?.()
  }

  stop() { if (this.timer) clearInterval(this.timer); this.timer = null }

  /**
   * ¿Volvió algún disco con algo a medias? Si sí, lo resuelve ahora (con el candado). También se llama antes de escanear.
   * Devuelve cuántas anotaciones resolvió (0 si no había nada, si el disco sigue sin estar o si PAILA está ocupada).
   */
  async check(): Promise<number> {
    if (this.running || this.deps.lock.busy || this.deps.lock.reading.length) return 0 // ocupada: en la vuelta siguiente
    const p = pendingRoots(this.db)
    const back = p.roots.filter((id) => this.deps.rootPath(id) != null)
    if (!back.length && !p.outside) { this.avisados = []; return 0 }
    this.running = true
    let rep: RecoveryReport, resolved: number
    try {
      const before = this.open()
      rep = await this.deps.lock.run(T.terminando, () => recover(this.db, this.deps, { live: { roots: back } }))
      resolved = before - this.open()
    } catch (e) {
      if (this.db.isOpen) anotarFalla('mirar si quedó algo a medias', e) // cerrada: PAILA se cerró en el medio, se revisa al abrir
      return 0
    } finally { this.running = false }
    const motivos = motivosSinTerminar(this.db)
    if (resolved <= 0 && !motivos.some((m) => !this.avisados.includes(m))) this.avisados = motivos
    else if (this.avisar(rep, resolved)) this.avisados = motivos
    // lo que sigue sin poderse se prueba cada vez más espaciado: cada intento toma el candado, y si algo está colgado, por minutos
    this.espera = motivos.length ? Math.min(this.espera * 2 || CADA_MS, 5 * 60_000) : 0
    this.proxima = Date.now() + this.espera
    return resolved
  }

  /** Si el aviso salió. Que no salga (la ventana se está cerrando) no cambia lo que se hizo. */
  private avisar(rep: RecoveryReport, resolved: number): boolean {
    try { this.deps.onResolved?.(rep, resolved); return true } catch (e) { anotarFalla('avisar de lo que había quedado a medias', e); return false }
  }

  private open = () => (this.db.prepare('SELECT COUNT(*) AS n FROM op_journal WHERE recovered_at IS NULL').get() as { n: number }).n
}
