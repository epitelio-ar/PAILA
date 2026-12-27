// LA regla de PAILA para sacar una copia porque hay otra: una copia se saca solo si la que se queda está ahí, en el disco, y se puede leer.
// Vale para todos los caminos (Duplicados, Ordenar todo, la Bandeja, los ZIP/RAR ya abiertos; Reemplazar copia la nueva y la compara antes
// de sacar la vieja) y se mira en el momento de mover cada archivo, no al armar la lista: con dos carpetas de música en discos distintos se
// desenchufó el de la copia que se quedaba y PAILA mandó a la papelera la única que quedaba a mano (27/12). La base no alcanza para saberlo:
// un disco desenchufado no marca sus temas como faltantes. Lo que no se puede comprobar no se toca, y se dice por qué.
// Y antes de aplicar: con ese disco afuera, esa copia no se propone ni cuenta en ningún número (`ausentes`). Vuelve sola al enchufarlo.
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import { carpetasDeMusica, type Raiz } from './mismo-archivo'
import { fechaDeStat } from './fecha-archivo'
import { discoPresente, serialOf } from './volumes'
import { textos } from '@paila/shared/idioma'

export const T = textos({
  sinCopia: { es: 'La copia que se queda ya no está (o también va a la papelera): no se manda, para no perder las dos', en: "The copy that stays isn't there anymore (or it's going to the trash too): it isn't sent, so you don't lose both" },
  disco: { es: (d: string) => `Falta conectar el disco «${d}»`, en: (d: string) => `The disk "${d}" isn't connected` },
  carpeta: { es: (c: string) => `No se encuentra la carpeta «${c}»`, en: (c: string) => `The folder "${c}" can't be found` },
  ahiQueda: { es: (falta: string) => `${falta}: ahí está la copia que se queda. No se tocó`, en: (falta: string) => `${falta}: the copy that stays is there. This one wasn't touched` },
  noSeToco: { es: (falta: string) => `${falta}. No se tocó`, en: (falta: string) => `${falta}. It wasn't touched` },
  noSeLee: { es: 'La copia que se queda no se puede leer: esta no se tocó, para no perder las dos', en: "The copy that stays can't be read: this one wasn't touched, so you don't lose both" },
  cambio: { es: 'La copia que se queda cambió desde que PAILA la miró: esta no se tocó. Escaneá de nuevo y mirá las dos', en: 'The copy that stays changed since PAILA looked at it: this one was left alone. Scan again and look at both' },
  otra: { es: 'La copia que se queda no es la misma que cuando sumaste esta (cambió, o en su lugar hay otro archivo): no se tocó. Mirá las dos', en: "The copy that stays isn't the same one as when you added this (it changed, or another file took its place): it wasn't touched. Look at both" },
  esLaMisma: { es: 'Las dos son el mismo archivo, visto desde dos carpetas: no se tocó', en: "Both are the same file, seen from two folders: it wasn't touched" },
})

/** Qué carpetas de música están conectadas ahora, por base. Lo registra la biblioteca (core/library.ts); sin registro, todas cuentan como conectadas. */
const conectadas = new WeakMap<Db, () => number[]>()
export const avisarConectadas = (db: Db, ids: () => number[]) => { conectadas.set(db, ids) }

/** Las carpetas de música que hoy no están a mano, con la frase que lo dice («Falta conectar el disco …»). */
export function ausentes(db: Db): Map<number, string> {
  const hoy = conectadas.get(db)
  if (!hoy) return new Map()
  const si = new Set(hoy())
  const todas = db.prepare('SELECT r.id FROM roots r WHERE r.removed_at IS NULL').all() as { id: number }[]
  return new Map(todas.filter((r) => !si.has(r.id)).map((r) => [r.id, queFalta(db, r.id)]))
}

/** ¿Ese tema está en una carpeta que hoy no está a mano? (para no proponerlo ni contarlo como «hay otra copia»). */
export function enDiscoAusente(db: Db): (fileId: number) => boolean {
  const faltan = ausentes(db)
  if (!faltan.size) return () => false
  const raiz = db.prepare('SELECT root_id AS r FROM files WHERE id = ?')
  return (id) => { const f = raiz.get(id) as { r: number } | undefined; return !!f && faltan.has(f.r) }
}

/** Qué hay que conectar para llegar a una carpeta de música; si el disco está y lo que falta es la carpeta, eso. */
export function queFalta(db: Db, rootId: number): string {
  const r = db.prepare('SELECT r.rel_path AS rel, v.label, v.serial, v.last_mount AS mount FROM roots r JOIN volumes v ON v.id = r.volume_id WHERE r.id = ?').get(rootId) as { rel: string; label: string | null; serial: string; mount: string | null } | undefined
  if (!r) return T.disco('?')
  const carpeta = r.mount ? path.join(r.mount, r.rel) : r.rel
  let esta = false
  try { esta = !!r.mount && discoPresente(r.mount) && serialOf(r.mount) === r.serial } catch { /* no está */ }
  return esta ? T.carpeta(carpeta) : T.disco(r.label || carpeta)
}

/**
 * ¿Se puede sacar una copia porque queda `queda`? null si está en el disco, entera como PAILA la conoce y se lee; si no, el motivo. `sale`: la
 * que se iría. `era`: cómo era la que se queda cuando se propuso (core/propuestas.ts). La base sola no alcanza: si se cortó y PAILA volvió a
 * escanear, la base ya tiene la cortada y coincide con el disco; la que hay que cuidar es la que se eligió (revisión del 27/12).
 */
export function faltaLaQueQueda(db: Db, queda: number, raiz: Raiz | null | undefined, sale?: string, era?: { size: number; mtime: number } | null): string | null {
  const f = db.prepare('SELECT root_id AS root, rel_path AS rel, size, mtime, COALESCE(trashed_at, missing_at, excluded_at) AS no FROM files WHERE id = ?').get(queda) as { root: number; rel: string; size: number; mtime: number; no: string | null } | undefined
  if (!f || f.no) return T.sinCopia
  const base = raiz ? raiz(f.root) : carpetasDeMusica(db).find((c) => c.id === f.root)?.real ?? null
  if (!base || !fs.existsSync(base)) return T.ahiQueda(queFalta(db, f.root))
  const abs = path.join(base, ...f.rel.split('/'))
  let st: fs.Stats
  try { st = fs.statSync(abs) } catch { return T.sinCopia }
  if (!st.isFile() || !seLee(abs, st.size)) return T.noSeLee
  if (st.size !== f.size || Math.abs(fechaDeStat(st) - f.mtime) > 2000) return T.cambio // 2 s: algunos discos redondean la fecha (core/ops/checks.ts)
  if (era && (st.size !== era.size || Math.abs(fechaDeStat(st) - era.mtime) > 2000)) return T.otra
  try { if (sale && fs.realpathSync.native(sale) === fs.realpathSync.native(abs)) return T.esLaMisma } catch { return T.noSeLee }
  return null
}

/** Se abre y se lee de verdad, al principio y al final (un disco que se está yendo todavía contesta que el archivo existe). */
function seLee(abs: string, size: number): boolean {
  let fd: number | null = null
  try {
    fd = fs.openSync(abs, 'r')
    const b = Buffer.alloc(Math.min(65536, size))
    return size > 0 && fs.readSync(fd, b, 0, b.length, 0) === b.length && fs.readSync(fd, b, 0, b.length, size - b.length) === b.length
  } catch { return false } finally { if (fd != null) try { fs.closeSync(fd) } catch { /* ya no está */ } }
}
