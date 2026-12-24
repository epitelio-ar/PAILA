// NAPIA: el registro del flujo de cada lista que baja (el autor, 15/12: «espero registres todo así podés ver cómo va fluyendo y a
// veces se enlentece mucho, dependiendo las disponibilidades y demás»). Un archivo por lista en <datos de NAPIA>/registro-bajadas,
// un renglón JSON por cosa que pasa, con la hora (ms desde que empezó la lista): cada búsqueda, la copia elegida (de quién, cuántas
// había, cola, lugar libre y velocidad que anunciaba), cuándo llegó el primer byte, cada intento que falló, cómo terminó cada
// tema, y lo que hace NAPIA (otra copia por una cola larga, sacar un tema, cortar una corrida, las vueltas). Del avance, solo el
// primer byte de cada copia: el resto se ve en cómo termina. Con esto se miden los tiempos de espera con datos (`npm run flujo`).
// La carpeta entera de un disco tiene su propio archivo («Carpeta entera - <lista>», desde el 22/12, E177): cada archivo de la carpeta
// con los mismos renglones que un tema suelto, más los de NAPIA (`carpeta`, `carpetaFase`, `carpetaTema`, `carpetaFin`: disco-correr.ts).
// Se guardan los últimos MAX_ARCHIVOS. Nunca frena la bajada: si no puede escribir, sigue sin registro. Tests: tests/napia-1-1-6.test.ts.
import fs from 'node:fs'
import path from 'node:path'

export const MAX_ARCHIVOS = 40

/** Un renglón del registro. `t`: ms desde que empezó la lista. */
export interface Paso { t: number; que: string; tema?: string; [k: string]: unknown }

const nombre = (d: Record<string, unknown>) => {
  if (typeof d.title === 'string') return d.artist ? `${d.artist} - ${d.title}` : d.title
  if (typeof d.query === 'string') return d.query
  // la carpeta entera de un disco (una fila sin título): la búsqueda y el final nombran el disco
  return typeof d.album === 'string' && d.album ? `${d.artist ? `${d.artist} - ` : ''}${d.album} (disco entero)` : undefined
}
const num = (x: unknown) => (typeof x === 'number' ? x : undefined)

/**
 * Lo que se anota de un aviso de sockseek (--progress-json), sin lo que sobra; null si no se anota. `primerByte`: el tema y la
 * copia de un download_progress ya anotado (solo va el primero que trae bytes de cada copia).
 */
export function pasoDeAviso(tipo: string, d: Record<string, unknown>, t: number, primerByte: (clave: string) => boolean): Paso | null {
  const tema = nombre(d)
  switch (tipo) {
    case 'search_start': return { t, que: 'busca', tema }
    case 'download_start': {
      const c = Array.isArray(d.candidates) ? d.candidates.length : undefined
      return { t, que: 'elige', tema, de: d.username, archivo: d.filename, bytes: num(d.size), copias: c, cola: num(d.queueLength), libre: d.freeSlot, velocidad: num(d.uploadSpeed), duda: d.doubt ?? undefined }
    }
    case 'download_failed': return { t, que: 'falla', tema, de: d.username, error: d.error ?? d.reason, intento: num(d.attempt) }
    case 'download_progress': {
      const bytes = num(d.bytesTransferred) ?? 0
      const clave = `${String(d.jobId ?? '')}|${String(d.totalBytes ?? '')}`
      return bytes > 0 && primerByte(clave) ? { t, que: 'primerByte', tema, total: num(d.totalBytes) } : null
    }
    case 'track_state': {
      const fin = String(d.terminalOutcome ?? 'None')
      return fin === 'None' ? null : { t, que: 'termina', tema, como: fin, motivo: d.failureReason ?? d.skipReason ?? undefined }
    }
    default: return null
  }
}

export class RegistroFlujo {
  private readonly inicio = Date.now()
  private readonly vistos = new Set<string>()
  private roto = false
  readonly archivo: string

  /** `carpeta`: donde van los registros; `lista`: el nombre de la lista (va en el nombre del archivo). */
  constructor(carpeta: string, lista: string, ahora = new Date()) {
    const dia = ahora.toISOString().slice(0, 19).replace(/[:T]/g, '-')
    const limpio = lista.replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'lista'
    this.archivo = path.join(carpeta, `${dia} ${limpio}.jsonl`)
    try {
      fs.mkdirSync(carpeta, { recursive: true })
      const viejos = fs.readdirSync(carpeta).filter((f) => f.endsWith('.jsonl')).sort()
      for (const f of viejos.slice(0, Math.max(0, viejos.length - (MAX_ARCHIVOS - 1)))) fs.rmSync(path.join(carpeta, f), { force: true })
    } catch { this.roto = true }
    this.napia('empieza', { lista })
  }

  private escribir(p: Paso) {
    if (this.roto) return
    try { fs.appendFileSync(this.archivo, JSON.stringify(p) + '\n') } catch { this.roto = true }
  }

  /** Un aviso de sockseek (lo llama Progress con cada línea JSON). */
  aviso = (tipo: string, d: Record<string, unknown>) => {
    const p = pasoDeAviso(tipo, d, Date.now() - this.inicio, (k) => { if (this.vistos.has(k)) return false; this.vistos.add(k); return true })
    if (p) this.escribir(p)
  }

  /** Lo que hace NAPIA (otra copia, sacar, cortar, una vuelta, la carpeta entera…). */
  napia(que: string, datos: Record<string, unknown> = {}) { this.escribir({ t: Date.now() - this.inicio, que, ...datos }) }
}
