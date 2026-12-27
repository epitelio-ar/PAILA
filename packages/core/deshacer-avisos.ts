// Lo que la persona hizo sobre algo que se va a ir a la papelera de PAILA al deshacer (core/deshacer-plan.ts dice qué se deshace): los
// cambios que le hizo a una copia mejor (vuelve el archivo de antes) y el cover.jpg que puso ella (vuelve la tapa de antes). No se
// pierde nada y se puede deshacer igual, pero tiene que saberlo ANTES. Solo lee.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import type { CoverStore } from './coverstore'
import { dir, type Cosa } from './deshacer-renglones'
import type { MotivoPapelera } from './deshacer.textos'
import { sigueIgual, versionDeStat, type Version } from './fecha-archivo'
import { FOLDER_COVER, findFile } from './foldercover'
import { clave as lug } from './mayusculas-disco'

export interface AvisosDeps { db: Db; covers: () => CoverStore; abs: (raiz: number | null, rel: string) => string | null }

/** Cuánto puede correrse la fecha de un archivo sin que nadie lo toque: FAT guarda de a 2 segundos. */
const MARGEN = 2000

/** `cosas`: lo que se deshace. `todas`: todo lo hecho, de lo más viejo a lo más nuevo. */
export function conLoTuyo(d: AvisosDeps, cosas: readonly Cosa[], todas: readonly Cosa[]): Map<MotivoPapelera, Cosa[]> {
  const copias = ultimas(cosas.filter((c) => c.reg === 'r'), (c) => `${c.tema}`).filter((c) => copiaCambiada(d, c))
  const tapas = cosas.filter((c) => c.campo === 'folderCover').length
    ? ultimas(cosas.filter((c) => c.campo === 'folderCover'), (c) => `${c.raiz}|${lug(dir(c.de))}`).filter((c) => tapaCambiada(d, c, todas)) : []
  return new Map([['copia' as const, copias], ['tapa' as const, tapas]].filter(([, l]) => l.length) as [MotivoPapelera, Cosa[]][])
}
/** La más nueva de cada una: es la que está hoy en tu música. */
function ultimas(l: readonly Cosa[], de: (c: Cosa) => string): Cosa[] {
  const m = new Map<string, Cosa>()
  for (const c of l) { const y = m.get(de(c)); if (!y || c.at > y.at || (c.at === y.at && c.id > y.id)) m.set(de(c), c) }
  return [...m.values()]
}

/**
 * ¿La persona cambió la copia desde que la puso PAILA? O el archivo de hoy no es ninguno de los que dejó PAILA, o alguna de las veces que
 * PAILA le escribió datos encontró uno que no era el que había dejado (lo de la persona quedó abajo, y vuelve al deshacer esos datos).
 */
function copiaCambiada(d: AvisosDeps, c: Cosa): boolean {
  const f = d.db.prepare('SELECT root_id AS raiz, rel_path AS rel, size, mtime, probed_at AS leido FROM files WHERE id = ?').get(c.tema!) as { raiz: number; rel: string; size: number; mtime: number; leido: string | null } | undefined
  const file = f && d.abs(f.raiz, f.rel)
  let st: fs.Stats
  try { st = fs.statSync(file!) } catch { return false } // no está: eso lo dice lo que no se puede
  const alDia = sigueIgual(st, f)
  if (alDia && (f!.leido ?? '') <= c.at) return false // nadie la volvió a leer desde que se puso: sigue como la dejó PAILA
  const quedo = quedoDe(d.db, c)
  if (!quedo) return !alDia // de una versión anterior, sin anotar cómo quedó: se dice solo si se ve
  const escrito = d.db.prepare(`SELECT f.old_size AS peso, f.old_sha1 AS vieja, f.new_size AS dejo, f.new_sha1 AS nueva FROM backup_files f JOIN backups b ON b.id = f.backup_id
    WHERE f.file_id = ? AND f.at >= ? AND b.op IN ('tags', 'deshacer-tags') AND f.kind IN ('cambio', 'entero') ORDER BY f.id`).all(c.tema!, c.at) as { peso: number; vieja: string; dejo: number | null; nueva: string | null }[]
  const fechas = d.db.prepare('SELECT despues, antes FROM fechas WHERE file_id = ? AND despues > ? ORDER BY despues').all(c.tema!, quedo.desde) as { despues: number; antes: string }[]
  const cerca = (a: number, b: number) => Math.abs(a - b) <= MARGEN
  // la primera vez que le escribió, ¿era la que había dejado? Con la huella se sabe; sin ella (hasta la 1.2.0), por la fecha
  const encontroLaSuya = !fechas.length || cerca(Number(BigInt(fechas[0].antes)) / 1e6, quedo.mtime)
  if (escrito.some((r, i) => r.vieja !== quedo.sha1 && !escrito.slice(0, i).some((x) => x.nueva === r.vieja) && !(r.peso === quedo.size && encontroLaSuya))) return true
  const v = versionDeStat(st)
  if (![quedo.size, ...escrito.map((r) => r.dejo)].includes(v.size)) return true
  if ([quedo.mtime, ...fechas.map((x) => x.despues)].some((x) => cerca(x, v.mtime))) return false
  // solo cambió la fecha (una copia, una sincronización): si por dentro es alguna de las que dejó PAILA, no hay nada de la persona
  const hoy = huellaDe(file!)
  return hoy !== quedo.sha1 && !escrito.some((r) => r.nueva === hoy)
}
/** La huella del contenido, de a pedazos: una copia puede pesar cientos de megas. null: no se deja leer. */
function huellaDe(file: string): string | null {
  try {
    const fd = fs.openSync(file, 'r'), h = createHash('sha1'), b = Buffer.alloc(4 << 20)
    try { for (let n = fs.readSync(fd, b, 0, b.length, null); n > 0; n = fs.readSync(fd, b, 0, b.length, null)) h.update(b.subarray(0, n)) } finally { fs.closeSync(fd) }
    return h.digest('hex')
  } catch { return null }
}
/** Cómo dejó PAILA la copia al ponerla (core/replace.ts). `desde`: las fechas de escrituras anteriores son del archivo de antes. */
function quedoDe(db: Db, c: Cosa): (Version & { desde: number; sha1?: string }) | null {
  const r = db.prepare('SELECT old_row AS v FROM replacements WHERE id = ?').get(c.id) as { v: string } | undefined
  try {
    const v = JSON.parse(r!.v) as { quedo?: Version & { sha1?: string }; mtime?: number }, puesta = Date.parse(c.at)
    return v.quedo ? { ...v.quedo, desde: v.mtime != null && v.mtime <= puesta ? Math.max(v.mtime + 1, puesta - MARGEN) : puesta - MARGEN } : null
  } catch { return null }
}

/** ¿El cover.jpg de la carpeta es uno que puso la persona? (el de PAILA, o el que ya había antes, no). */
function tapaCambiada(d: AvisosDeps, c: Cosa, todas: readonly Cosa[]): boolean {
  let rel = `${dir(c.de) ? `${dir(c.de)}/` : ''}${FOLDER_COVER}`
  for (const x of todas) if (x.reg === 'm' && x.tema == null && x.raiz === c.raiz && x.at > c.at && lug(x.de) === lug(rel)) rel = x.a // se fue con su disco
  const abs = d.abs(c.raiz, rel), file = abs && findFile(path.dirname(abs), FOLDER_COVER)
  if (!file) return false
  const hoy = createHash('sha1').update(fs.readFileSync(file)).digest('hex')
  const ref = (v: string | null | undefined): string | null => { try { const x = JSON.parse(v ?? 'null') as { ref?: string; cover?: { ref?: string } | null } | null; return x?.ref ?? x?.cover?.ref ?? null } catch { return null } }
  return hoy !== ref(d.covers().compact(c.despues ?? null)) && hoy !== ref(c.antes)
}
