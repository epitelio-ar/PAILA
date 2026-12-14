// Lo que el banco de velocidad (scripts/velocidad-banco.ts) prepara y deja como estaba: la copia de la base apuntando SOLO a
// Música-copia (sin la Bandeja ni NAPIA, que podrían traer archivos de verdad, y sin buscar en internet), los temas nuevos de
// prueba (copias de temas de la misma copia, en una subcarpeta) y, al final, Música-copia contra la Música original: si algo
// quedó distinto, la vuelve al original con robocopy (solo escribe en la copia). La base real y la Música original solo se leen.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'

/** La subcarpeta de Música-copia donde van los temas nuevos de la prueba (se borra al terminar). */
export const SUB = 'Prueba de velocidad PAILA'

/** La carpeta de música de la base real (la única carpeta que no se sacó): su letra de disco y su ruta. */
export function musicaDeLaBase(real: string): string {
  const db = new DatabaseSync(real, { readOnly: true })
  try {
    const rs = db.prepare('SELECT r.rel_path AS rel, v.last_mount AS mount FROM roots r JOIN volumes v ON v.id = r.volume_id WHERE r.removed_at IS NULL').all() as { rel: string; mount: string }[]
    if (rs.length !== 1) throw new Error(`La base tiene ${rs.length} carpetas de música: el banco espera una sola`)
    return path.join(rs[0].mount, rs[0].rel)
  } finally { db.close() }
}

const igual = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()

/**
 * Copia la base (VACUUM INTO, la real solo se lee) a `datos` y la apunta a `copia`: misma carpeta, otro lugar del mismo disco.
 * Saca las otras carpetas, la carpeta vigilada de la Bandeja (con la vigilancia automática, PAILA movería archivos de las
 * descargas de verdad a la copia) y marca que ya buscó en internet hoy (así Ordenar no sale a buscar sola).
 */
export function prepararBase(real: string, datos: string, copia: string) {
  if (/[\\/]PAILA[\\/]?$/i.test(path.resolve(datos))) throw new Error('Esa parece la carpeta de datos real de PAILA')
  const dst = path.join(datos, 'paila.db')
  fs.mkdirSync(datos, { recursive: true })
  for (const f of ['paila.db', 'paila.db-wal', 'paila.db-shm']) fs.rmSync(path.join(datos, f), { force: true })
  const src = new DatabaseSync(real, { readOnly: true })
  try { src.exec(`VACUUM INTO '${dst.replace(/'/g, "''")}'`) } finally { src.close() }
  const db = new DatabaseSync(dst)
  try {
    const vivas = db.prepare('SELECT r.id, v.last_mount AS mount FROM roots r JOIN volumes v ON v.id = r.volume_id WHERE r.removed_at IS NULL').all() as { id: number; mount: string }[]
    if (vivas.length !== 1) throw new Error(`La base tiene ${vivas.length} carpetas de música`)
    const { id, mount } = vivas[0]
    if (path.parse(path.resolve(copia)).root.toLowerCase() !== path.parse(path.resolve(mount)).root.toLowerCase()) throw new Error(`La copia (${copia}) tiene que estar en el mismo disco que la Música (${mount})`)
    db.prepare('UPDATE roots SET rel_path = ? WHERE id = ?').run(path.relative(path.parse(path.resolve(copia)).root, path.resolve(copia)), id)
    db.exec('PRAGMA foreign_keys = ON')
    db.prepare('DELETE FROM files WHERE root_id != ?').run(id)
    db.prepare('DELETE FROM roots WHERE id != ?').run(id)
    const poner = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value')
    db.prepare("DELETE FROM settings WHERE key = 'inbox_dir'").run()
    poner.run('inbox.auto', '0')
    poner.run('ordenar.internet.at', String(Date.now()))
  } finally { db.close() }
  return dst
}

/** Antes de abrir la app sin PAILA_SOLO_LECTURA: la base tiene que apuntar a la copia, y a nada más. Abre la base como la app (la pone al día). */
export function controlarBase(dbFile: string, copia: string) {
  if (/[\\/]PAILA[\\/]paila\.db$/i.test(path.resolve(dbFile))) throw new Error('Esa parece la base real: el banco usa una copia')
  const lib = new Library(dbFile, findFfprobe())
  try {
    const roots = lib.roots()
    if (roots.length !== 1 || !roots[0].available || !igual(roots[0].path, copia)) throw new Error(`La copia de la base no apunta solo a ${copia}: ${roots.map((r) => r.path).join(', ')}`)
  } finally { lib.close() }
}

export interface TemaNuevo { origen: string; destino: string; mb: number }
/**
 * Elige `n` temas de la copia (música de 1 a 10 minutos, repartidos por toda la biblioteca: siempre los mismos, para comparar
 * corridas) y los copia a `copia/SUB` con otro nombre. Son temas que PAILA todavía no conoce: el escaneo los ve como nuevos.
 */
export function copiarNuevos(dbFile: string, copia: string, n: number): TemaNuevo[] {
  const db = new DatabaseSync(dbFile, { readOnly: true })
  let rels: string[]
  try {
    rels = (db.prepare("SELECT rel_path AS rel FROM files WHERE kind = 'musica' AND trashed_at IS NULL AND missing_at IS NULL AND excluded_at IS NULL AND duration BETWEEN 60 AND 600 ORDER BY id").all() as { rel: string }[]).map((r) => r.rel)
  } finally { db.close() }
  const paso = Math.max(1, Math.floor(rels.length / n))
  const elegidos = rels.filter((_, i) => i % paso === 0).slice(0, n)
  const dir = path.join(copia, SUB)
  fs.mkdirSync(dir, { recursive: true })
  return elegidos.map((rel, i) => {
    const origen = path.join(copia, ...rel.split(/[\\/]/))
    const destino = path.join(dir, `${String(i + 1).padStart(3, '0')} ${path.basename(origen)}`)
    fs.copyFileSync(origen, destino)
    return { origen, destino, mb: Math.round(fs.statSync(destino).size / 1e5) / 10 }
  })
}

/** Borra la subcarpeta de prueba (solo si es esa, adentro de la copia). */
export function sacarNuevos(copia: string) {
  const dir = path.join(copia, SUB)
  if (!igual(path.dirname(dir), copia)) throw new Error('La carpeta de prueba no está adentro de la copia')
  fs.rmSync(dir, { recursive: true, force: true })
}

export interface Diferencias { faltan: string[]; sobran: string[]; cambiaron: string[]; carpetasFaltan: string[]; carpetasSobran: string[] }
type Arbol = { archivos: Map<string, { size: number; mtime: number }>; carpetas: Set<string> }

/** Todo lo que hay en una carpeta: archivos (tamaño y fecha) y carpetas, con la ruta de adentro en minúsculas. */
export function listar(raiz: string): Arbol {
  const archivos = new Map<string, { size: number; mtime: number }>(), carpetas = new Set<string>()
  for (const e of fs.readdirSync(raiz, { recursive: true, withFileTypes: true })) {
    const abs = path.join(e.parentPath, e.name)
    const rel = path.relative(raiz, abs).split(path.sep).join('/').toLowerCase()
    if (e.isDirectory()) carpetas.add(rel)
    else if (e.isFile()) { const st = fs.statSync(abs); archivos.set(rel, { size: st.size, mtime: st.mtimeMs }) }
  }
  return { archivos, carpetas }
}

/** La copia contra el original: lo que falta, sobra o cambió (tamaño, o fecha por más de 2 s). */
export function diferencias(original: Arbol, copia: Arbol): Diferencias {
  const d: Diferencias = { faltan: [], sobran: [], cambiaron: [], carpetasFaltan: [], carpetasSobran: [] }
  for (const [rel, a] of original.archivos) {
    const b = copia.archivos.get(rel)
    if (!b) d.faltan.push(rel)
    else if (a.size !== b.size || Math.abs(a.mtime - b.mtime) > 2000) d.cambiaron.push(rel)
  }
  for (const rel of copia.archivos.keys()) if (!original.archivos.has(rel)) d.sobran.push(rel)
  for (const c of original.carpetas) if (!copia.carpetas.has(c)) d.carpetasFaltan.push(c)
  for (const c of copia.carpetas) if (!original.carpetas.has(c)) d.carpetasSobran.push(c)
  return d
}
export const cuantas = (d: Diferencias) => d.faltan.length + d.sobran.length + d.cambiaron.length + d.carpetasFaltan.length + d.carpetasSobran.length

/** Vuelve la copia al original con robocopy /MIR (lo de AGENTS.es.md). Solo escribe en `copia`, que tiene que ser Música-copia. */
export function restaurarCopia(original: string, copia: string, log: (m: string) => void) {
  if (igual(original, copia) || !/[\\/]Música-copia$/i.test(path.resolve(copia))) throw new Error(`No restauro ${copia}: no es la copia de la Música`)
  const t0 = Date.now()
  log(`Volviendo ${copia} al original con robocopy (unos minutos)…`)
  const r = spawnSync('robocopy', [original, copia, '/MIR', '/COPY:DAT', '/DCOPY:T', '/R:1', '/W:1', '/MT:8', '/NFL', '/NDL', '/NP'], { encoding: 'utf8', windowsHide: true, timeout: 60 * 60_000 })
  // robocopy: 0 a 7 es bien (copió, sobraba algo, etc.); 8 o más, falló algo
  if (r.status == null || r.status >= 8) throw new Error(`robocopy falló (código ${r.status}): ${(r.stdout ?? '').slice(-600)}`)
  log(`Copia al día en ${Math.round((Date.now() - t0) / 1000)} s.`)
}
