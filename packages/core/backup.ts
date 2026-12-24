// Respaldos de la base de PAILA (playlists, análisis, historial, cambios pendientes). La música no se copia: solo la base.
// Uno por día al abrir la app, uno antes de cada tanda grande que toca archivos y uno antes de que una versión nueva de PAILA
// ponga al día la base de la anterior. Se guardan los últimos de cada tipo.
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import { anotarFalla } from './fallas'

export interface BackupInfo { file: string; name: string; size: number; createdAt: string }

const p2 = (n: number) => String(n).padStart(2, '0')
const day = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`

/**
 * Copia consistente de la base (VACUUM INTO: sirve aunque la app esté escribiendo) a `dir`.
 * `why` va en el nombre ("diario", "antes-de-organizar"…). Después borra los más viejos y deja `keep` de cada tipo.
 */
export function backupNow(db: Db, dir: string, why = 'diario', keep = 14): BackupInfo {
  fs.mkdirSync(dir, { recursive: true })
  const d = new Date()
  const name = `paila_${day(d)}_${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}_${why}.db`
  const file = path.join(dir, name)
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`)
  prune(dir, why, keep)
  return { file, name, size: fs.statSync(file).size, createdAt: d.toISOString() }
}

/** El respaldo del día, si todavía no se hizo hoy. Devuelve null si ya había uno. */
export function backupDaily(db: Db, dir: string, keep = 14): BackupInfo | null {
  const today = day(new Date())
  if (list(dir).some((b) => b.name.startsWith(`paila_${today}_`) && b.name.endsWith('_diario.db'))) return null
  return backupNow(db, dir, 'diario', keep)
}

const ANTES = 'antes-de-actualizar'
/** Lo libre en el disco de `dir`, en bytes (null: no se pudo saber). */
const lugarLibre = (dir: string) => { try { const s = fs.statfsSync(dir); return s.bavail * s.bsize } catch { return null } }

/**
 * Antes de que una PAILA nueva ponga al día la base de una versión anterior (core/db.ts, `openDb`): una copia de cómo estaba, para
 * poder volver a esa versión (una PAILA vieja abre una base más nueva solo para leer). Antes el respaldo del día se hacía con la
 * base ya puesta al día y no había con qué volver (revisión de E206, 24/12). `ro` es la base abierta sin poder escribir: la copia
 * trae también lo que quedó en el `-wal` de un cierre a los golpes, y a la base no se la toca.
 * Nunca frena el arranque: si falla o no hay lugar, queda anotado y PAILA abre igual. No copia si después no quedara libre otro
 * tanto: la puesta al día también escribe, y un disco lleno ahí sí dejaría a PAILA sin abrir. No repite si la base no cambió desde
 * la última copia (una puesta al día que falla y se reintenta en cada arranque): así las de antes no se pierden por la limpieza.
 */
export function backupAntesDeActualizar(ro: Db, file: string, dir: string, o: { keep?: number; libre?: number | null } = {}): BackupInfo | null {
  let parcial: string | null = null
  try {
    fs.mkdirSync(dir, { recursive: true })
    for (const f of fs.readdirSync(dir)) if (f.endsWith(`_${ANTES}.db.parcial`)) fs.rmSync(path.join(dir, f), { force: true }) // una copia que se cortó por la mitad
    const base = [file, `${file}-wal`].map((f) => fs.statSync(f, { throwIfNoEntry: false }))
    const cambio = Math.max(...base.map((s) => s?.mtimeMs ?? 0)), peso = base.reduce((n, s) => n + (s?.size ?? 0), 0)
    const ultima = list(dir).find((b) => b.name.endsWith(`_${ANTES}.db`))
    if (ultima && fs.statSync(ultima.file).mtimeMs >= cambio) return null
    const libre = o.libre !== undefined ? o.libre : lugarLibre(dir)
    if (libre != null && libre < peso * 2) throw new Error(`no hay lugar: la base pesa ${peso} bytes y hay ${libre} libres`)
    const d = new Date()
    const name = `paila_${day(d)}_${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}_${ANTES}.db`
    parcial = path.join(dir, `${name}.parcial`)
    ro.exec(`VACUUM INTO '${parcial.replace(/'/g, "''")}'`)
    fs.renameSync(parcial, path.join(dir, name))
    prune(dir, ANTES, o.keep ?? 3)
    return { file: path.join(dir, name), name, size: fs.statSync(path.join(dir, name)).size, createdAt: d.toISOString() }
  } catch (e) {
    anotarFalla('guardar una copia de la base antes de ponerla al día', e)
    try { if (parcial) fs.rmSync(parcial, { force: true }) } catch { /* queda para la próxima: se borra al empezar */ }
    return null
  }
}

export function list(dir: string): BackupInfo[] {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter((f) => /^paila_.*\.db$/.test(f)).map((name) => {
    const st = fs.statSync(path.join(dir, name))
    return { file: path.join(dir, name), name, size: st.size, createdAt: st.mtime.toISOString() }
  }).sort((a, b) => b.name.localeCompare(a.name))
}

function prune(dir: string, why: string, keep: number) {
  const mine = list(dir).filter((b) => b.name.endsWith(`_${why}.db`)) // ya vienen del más nuevo al más viejo
  // Son copias de la base de PAILA hechas por PAILA (no música ni nada del usuario): las viejas sí se borran.
  for (const b of mine.slice(keep)) fs.rmSync(b.file, { force: true })
}
