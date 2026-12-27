// Volver un archivo byte a byte aunque se deshaga por partes: PAILA guarda, en cada escritura, lo justo para rearmar el archivo de
// antes desde el de después (core/ops/delta.ts). Acá se encadenan: de la huella que tiene hoy el archivo se va, respaldo por
// respaldo (también los de deshacer), hasta la que tenía antes de la tanda más vieja de las que ya se deshicieron enteras en él. Cada
// paso se arma aparte y se comprueba con su huella; si una no coincide o falta un respaldo, no se usa nada de eso y
// core/changes-deshacer.ts vuelve a escribir los valores de antes (vuelven los datos y el sonido; los bytes, quizás no) y lo dice.
// Un respaldo dañado (cortado, vacío, con el encabezado roto) es lo mismo que uno que falta.
// Los respaldos no se borran solos: solo si la persona los manda a la papelera (Configuración → Respaldos) y la vacía.
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import { sacarTemporal } from './safefs'
import { fileSha1, rebuild, respaldoSano } from './ops/delta'

/** Un respaldo de un archivo: con él, del que tiene la huella `nueva` se rearma el que tenía la `vieja`. `tanda`: null si es de deshacer. */
export interface Paso { nueva: string; vieja: string; delta: string; pos: number; tanda: number | null; at: string; esta: boolean }
/** Un cambio de adentro del archivo, como está en el diario. `deshecho`: cuándo (null = sigue hecho). */
export interface Escrito { id: number; tanda: number; deshecho: string | null }
export interface DeUnTema { pasos: Paso[]; escritos: Escrito[] }

/** Lo que hay guardado y escrito de esos temas (una sola pasada: esos registros no tienen índice por tema). */
export function respaldosDe(db: Db, temas: ReadonlySet<number>): Map<number, DeUnTema> {
  const out = new Map<number, DeUnTema>([...temas].map((f) => [f, { pasos: [], escritos: [] }])), hay = new Map<string, boolean>()
  const esta = (p: string) => { let x = hay.get(p); if (x == null) hay.set(p, x = fs.existsSync(p)); return x }
  for (const r of db.prepare(`SELECT f.file_id AS f, f.old_sha1 AS vieja, f.new_sha1 AS nueva, b.dir, f.path, f.pos, f.at, b.op, b.ref, b.deleted_at IS NULL AS vivo
    FROM backup_files f JOIN backups b ON b.id = f.backup_id WHERE b.op IN ('tags', 'deshacer-tags') AND f.kind IN ('cambio', 'entero') AND f.new_sha1 IS NOT NULL ORDER BY f.id`)
    .iterate() as Iterable<{ f: number; vieja: string; nueva: string; dir: string; path: string; pos: number | null; at: string; op: string; ref: number | null; vivo: number }>) {
    const d = out.get(r.f)
    if (!d) continue
    const delta = path.join(r.dir, ...r.path.split('/'))
    d.pasos.push({ nueva: r.nueva, vieja: r.vieja, delta, pos: r.pos ?? 0, tanda: r.op === 'tags' ? r.ref : null, at: r.at, esta: !!r.vivo && esta(delta) })
  }
  for (const r of db.prepare("SELECT id, file_id AS f, batch_id AS tanda, undone_at AS deshecho FROM journal WHERE field NOT IN ('filename', 'extension', 'folderCover', 'trim')")
    .iterate() as Iterable<Escrito & { f: number }>) out.get(r.f)?.escritos.push({ id: r.id, tanda: r.tanda, deshecho: r.deshecho })
  return out
}

/**
 * A qué huellas puede volver el archivo si además se deshacen los cambios `ahora`, de la más vieja a la más nueva: la de antes de una
 * tanda sirve si de ella en adelante no queda nada hecho, y si lo de antes estaba, cuando se escribió, igual que va a quedar.
 */
export function metas(d: DeUnTema, ahora: ReadonlySet<number>): string[] {
  const queda = (e: Escrito) => !e.deshecho && !ahora.has(e.id)
  return d.pasos.filter((p) => p.tanda != null && d.escritos.every((e) => (e.tanda >= p.tanda! ? !queda(e) : queda(e) || (e.deshecho != null && e.deshecho <= p.at)))).map((p) => p.vieja)
}

/** ¿Todo lo que se le escribió fue de PAILA? Cada escritura empezó donde terminó la anterior: nadie lo cambió en el medio. */
export const soloPaila = (d: DeUnTema) => d.pasos.every((p, i) => i === 0 || p.vieja === d.pasos[i - 1].nueva)

/** ¿Ese respaldo está y se puede usar? */
const sirveHoy = (p: Paso) => p.esta && respaldoSano(p.delta, p.pos, p.nueva, p.vieja)

/** El camino más corto de respaldos que sirven, de la huella `desde` a la primera de `a` que se alcance; null si no hay. */
export function camino(pasos: readonly Paso[], desde: string, a: readonly string[], sirve: (p: Paso) => boolean = sirveHoy): Paso[] | null {
  const llego = new Map<string, Paso | null>([[desde, null]]), cola = [desde]
  for (let h = cola.shift(); h != null; h = cola.shift()) {
    for (const p of pasos) if (p.nueva === h && !llego.has(p.vieja) && sirve(p)) { llego.set(p.vieja, p); cola.push(p.vieja) }
  }
  const fin = a.find((x) => x !== desde && llego.has(x))
  if (!fin) return null
  const out: Paso[] = []
  for (let p = llego.get(fin); p; p = llego.get(p.nueva)) out.unshift(p)
  return out
}

/**
 * Rearma en `tmp` el archivo de antes. Nunca toca `file`. false si hoy no se puede (el archivo es otro, o falta un respaldo). 'derecho': el
 * archivo de hoy es el último que dejó PAILA y todo lo que se le escribió fue de ella, así que no hay nada de la persona que mirar.
 */
export async function rearmar(d: DeUnTema, a: readonly string[], file: string, tmp: string): Promise<false | 'derecho' | 'armado'> {
  if (!a.length) return false
  const hoy = await fileSha1(file), pasos = camino(d.pasos, hoy, a)
  if (!pasos) return false
  let de = file
  const medio: string[] = []
  try {
    for (const [i, p] of pasos.entries()) {
      const out = i === pasos.length - 1 ? tmp : `${tmp}.${i}`
      if (out !== tmp) medio.push(out)
      if ((await rebuild(p.delta, de, out, p.pos)) !== p.vieja) return false
      de = out
    }
    return d.pasos.at(-1)!.nueva === hoy && soloPaila(d) ? 'derecho' : 'armado'
  } finally { for (const m of medio) if (fs.existsSync(m)) sacarTemporal(m, 'rearmar un archivo desde sus respaldos') }
}
