// El cronómetro del banco de velocidad (scripts/velocidad-banco.ts): cada etapa dice cuánto tardó, cuánto trabajó la PC (CPU de toda
// la PC, promedio y pico, cada un segundo), cuánto trabajó PAILA (CPU de sus procesos: principal, ventana, análisis) y el disco
// (MB leídos y escritos y qué tan ocupado estuvo, de cada disco). El disco se lee con los contadores de Windows en crudo
// (Win32_PerfRawData_PerfDisk_LogicalDisk, que no cambian de nombre con el idioma de Windows, como sí cambian los de typeperf),
// con un PowerShell que queda andando y escribe una muestra por segundo. Las cuentas son funciones puras (tests/velocidad-banco.test.ts).
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import os from 'node:os'

/** Una muestra de un disco: bytes leídos y escritos desde que arrancó Windows, y el tiempo quieto (en 100 ns). */
export interface MuestraDisco { r: number; w: number; quieto: number; ts: number }
/** Un proceso, con su CPU (100 ns) y lo que leyó y escribió (bytes, incluye red y archivos). */
export interface Proc { pid: number; padre: number; nombre: string; cpu: number; lee: number; escribe: number }
export interface DiscoEtapa { leidoMB: number; escritoMB: number; ocupado: number }
export interface Etapa {
  nombre: string
  s: number
  cpu: { promedio: number; pico: number } | null
  /** Segundos de CPU de los procesos de PAILA (los que terminan antes del final, como cada ffmpeg, no se ven). */
  paila: { cpuS: number; porProceso: Record<string, number>; leidoMB: number; escritoMB: number } | null
  disco: Record<string, DiscoEtapa>
  /** Lo de cada etapa (cuántos temas, sus fases, el desglose). */
  extra?: Record<string, unknown>
  error?: string
}

const r1 = (x: number) => Math.round(x * 10) / 10
const MB = (b: number) => r1(b / 1e6)

/** Lo que cambió un disco entre dos muestras. `ocupado`: % del tiempo que no estuvo quieto. */
export function difDisco(a: MuestraDisco, b: MuestraDisco): DiscoEtapa {
  const dt = b.ts - a.ts
  const ocupado = dt > 0 ? Math.min(100, Math.max(0, Math.round(100 * (1 - (b.quieto - a.quieto) / dt)))) : 0
  return { leidoMB: MB(Math.max(0, b.r - a.r)), escritoMB: MB(Math.max(0, b.w - a.w)), ocupado }
}

/** Los procesos que salen de `raiz` (ella incluida), siguiendo padre → hijo. */
export function arbol(procs: Proc[], raiz: number): Proc[] {
  const hijos = new Map<number, Proc[]>()
  for (const p of procs) hijos.set(p.padre, [...(hijos.get(p.padre) ?? []), p])
  const out: Proc[] = []
  const cola = procs.filter((p) => p.pid === raiz)
  const vistos = new Set<number>()
  while (cola.length) {
    const p = cola.shift()!
    if (vistos.has(p.pid)) continue
    vistos.add(p.pid); out.push(p)
    // un pid reusado por Windows puede tener de "padre" a uno que nació después: solo se siguen los hijos de verdad
    cola.push(...(hijos.get(p.pid) ?? []).filter((h) => h.pid !== p.pid))
  }
  return out
}

/**
 * Lo que gastó el árbol de PAILA entre dos fotos: CPU por nombre de proceso (los que siguen vivos; uno nuevo cuenta desde cero) y
 * lo que leyó y escribió. Un proceso que terminó en el medio no está en la segunda foto y no se cuenta.
 */
export function difPaila(antes: Proc[], despues: Proc[]): NonNullable<Etapa['paila']> {
  const a = new Map(antes.map((p) => [p.pid, p]))
  const porProceso: Record<string, number> = {}
  let cpu = 0, lee = 0, escribe = 0
  for (const p of despues) {
    const q = a.get(p.pid)
    const c = Math.max(0, p.cpu - (q?.cpu ?? 0)) / 1e7
    cpu += c; lee += Math.max(0, p.lee - (q?.lee ?? 0)); escribe += Math.max(0, p.escribe - (q?.escribe ?? 0))
    const n = p.nombre.replace(/\.exe$/i, '')
    porProceso[n] = r1((porProceso[n] ?? 0) + c)
  }
  return { cpuS: r1(cpu), porProceso, leidoMB: MB(lee), escritoMB: MB(escribe) }
}

/** CPU de la PC entre dos lecturas de os.cpus() (en %). */
export const cpuTomar = () => os.cpus().reduce((a, c) => { const t = c.times; a.ocio += t.idle; a.total += t.user + t.nice + t.sys + t.idle + t.irq; return a }, { ocio: 0, total: 0 })
export const cpuPct = (a: { ocio: number; total: number }, b: { ocio: number; total: number }) => (b.total > a.total ? Math.round(100 * (1 - (b.ocio - a.ocio) / (b.total - a.total))) : 0)

/** Los procesos de la PC ahora (Windows), con su CPU y su E/S. Tarda ~0,3 s; fuera de Windows, nada. */
export function procesos(): Proc[] {
  if (process.platform !== 'win32') return []
  const ps = 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,KernelModeTime,UserModeTime,ReadTransferCount,WriteTransferCount | ConvertTo-Json -Compress'
  try {
    const j = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', timeout: 30_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 })) as Record<string, number | string>[]
    return j.map((p) => ({ pid: Number(p.ProcessId), padre: Number(p.ParentProcessId), nombre: String(p.Name), cpu: Number(p.KernelModeTime) + Number(p.UserModeTime), lee: Number(p.ReadTransferCount), escribe: Number(p.WriteTransferCount) }))
  } catch { return [] }
}

/** El cronómetro: arrancar, medir etapas, parar. `discos`: las letras a mirar ("C:", "F:"). */
export class Medidor {
  readonly etapas: Etapa[] = []
  private ps: ChildProcess | null = null
  private disco: { t: number; d: Record<string, MuestraDisco> }[] = []
  private cpu: { t: number; pct: number }[] = []
  private reloj: NodeJS.Timeout | null = null
  constructor(private readonly discos: string[], private readonly log: (m: string) => void = console.log) {}

  arrancar() {
    let c0 = cpuTomar()
    this.reloj = setInterval(() => { const c1 = cpuTomar(); this.cpu.push({ t: Date.now(), pct: cpuPct(c0, c1) }); c0 = c1 }, 1000)
    if (process.platform !== 'win32') return
    const filtro = this.discos.map((d) => `Name='${d}'`).join(' or ')
    const guion = `while ($true) { $d = Get-CimInstance Win32_PerfRawData_PerfDisk_LogicalDisk -Filter "${filtro}" | Select-Object Name,DiskReadBytesPersec,DiskWriteBytesPersec,PercentIdleTime,Timestamp_Sys100NS; [Console]::Out.WriteLine((@{t=[DateTimeOffset]::Now.ToUnixTimeMilliseconds(); d=@($d)} | ConvertTo-Json -Compress -Depth 3)); [Console]::Out.Flush(); Start-Sleep -Milliseconds 1000 }`
    this.ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', guion], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    let resto = ''
    this.ps.stdout!.setEncoding('utf8').on('data', (b: string) => {
      resto += b
      const lineas = resto.split(/\r?\n/)
      resto = lineas.pop() ?? ''
      for (const l of lineas) {
        try {
          const j = JSON.parse(l) as { t: number; d: { Name: string; DiskReadBytesPersec: number; DiskWriteBytesPersec: number; PercentIdleTime: number; Timestamp_Sys100NS: number }[] }
          this.disco.push({ t: j.t, d: Object.fromEntries(j.d.map((x) => [x.Name, { r: x.DiskReadBytesPersec, w: x.DiskWriteBytesPersec, quieto: x.PercentIdleTime, ts: x.Timestamp_Sys100NS }])) })
        } catch { /* una línea cortada */ }
      }
    })
  }

  /** El PowerShell del disco (para matarlo por número al final, si quedara). */
  get pidDisco() { return this.ps?.pid ?? null }

  parar() {
    if (this.reloj) clearInterval(this.reloj)
    this.reloj = null
    try { this.ps?.kill() } catch { /* ya terminó */ }
    this.ps = null
  }

  /** Espera la próxima muestra del disco (hasta 3 s), para que la etapa empiece y termine con una. */
  private async muestra() {
    const n = this.disco.length, t0 = Date.now()
    while (this.ps && this.disco.length === n && Date.now() - t0 < 3000) await new Promise((r) => setTimeout(r, 50))
    return this.disco[this.disco.length - 1] ?? null
  }

  /**
   * Mide una etapa. `pid`: el proceso principal de PAILA (o NAPIA), para contar lo que gastó su árbol (si nace en la etapa, todo
   * lo suyo). `tiempo`: el tiempo de verdad en ms, si la etapa lo mide mejor que el reloj de afuera (abrir: hasta el último cambio
   * de la pantalla, sin el segundo que se espera para saber que quedó quieta).
   */
  async etapa<T>(nombre: string, fn: () => Promise<T>, o: { pid?: () => number | null; extra?: (r: T) => Record<string, unknown>; tiempo?: (r: T) => number | null } = {}): Promise<T> {
    const pid = o.pid?.() ?? null
    const pa = pid ? arbol(procesos(), pid) : null
    const da = await this.muestra()
    const t0 = Date.now()
    this.log(`· ${nombre}…`)
    let r: T | undefined, error: string | undefined
    try { r = await fn() } catch (e) { error = (e as Error).message }
    const t1 = Date.now()
    const db = await this.muestra()
    const pid2 = o.pid?.() ?? pid
    const pb = pid2 ? arbol(procesos(), pid2) : null
    const cpus = this.cpu.filter((m) => m.t > t0 && m.t <= t1 + 1000).map((m) => m.pct)
    const disco: Record<string, DiscoEtapa> = {}
    if (da && db) for (const d of this.discos) if (da.d[d] && db.d[d]) disco[d] = difDisco(da.d[d], db.d[d])
    const ms = r !== undefined ? o.tiempo?.(r) : null
    const e: Etapa = {
      nombre, s: r1((ms ?? t1 - t0) / 1000),
      cpu: cpus.length ? { promedio: Math.round(cpus.reduce((a, b) => a + b, 0) / cpus.length), pico: Math.max(...cpus) } : null,
      paila: pb ? difPaila(pa ?? [], pb) : null,
      disco,
      ...(r !== undefined && o.extra ? { extra: o.extra(r) } : {}),
      ...(error ? { error } : {}),
    }
    this.etapas.push(e)
    this.log(`  ${e.s} s${e.cpu ? ` · CPU ${e.cpu.promedio} % (pico ${e.cpu.pico} %)` : ''}${e.paila ? ` · PAILA ${e.paila.cpuS} s de CPU` : ''}${Object.entries(disco).map(([d, x]) => ` · ${d} ${x.leidoMB}/${x.escritoMB} MB ${x.ocupado} %`).join('')}${error ? ` · ERROR: ${error}` : ''}`)
    if (error) throw Object.assign(new Error(error), { etapa: nombre })
    return r as T
  }

  /** El uso de CPU de la PC entre dos horas (promedio), para las fases de adentro de una etapa. */
  cpuEntre(t0: number, t1: number) {
    const xs = this.cpu.filter((m) => m.t > t0 && m.t <= t1 + 1000).map((m) => m.pct)
    return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null
  }

  /** Lo que leyó y escribió un disco entre dos horas (las muestras más cercanas). */
  discoEntre(d: string, t0: number, t1: number): DiscoEtapa | null {
    const antes = [...this.disco].reverse().find((m) => m.t <= t0 && m.d[d]) ?? this.disco.find((m) => m.d[d])
    const despues = this.disco.find((m) => m.t >= t1 && m.d[d]) ?? [...this.disco].reverse().find((m) => m.d[d])
    return antes && despues && despues.t > antes.t ? difDisco(antes.d[d], despues.d[d]) : null
  }
}
