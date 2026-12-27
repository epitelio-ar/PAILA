// Las huellas de la biblioteca leídas de la base para el índice de sonido (core/soundindex.ts): qué temas tienen una huella que
// vale, armar el índice de a tandas sin trabar la app, la huella de un tema, y el índice de la biblioteca guardado mientras no
// cambie (la Bandeja, Track ID y los sets). Partido de soundindex.ts el 15/12 (tope de renglones), sin cambiar nada.
import { decodeFingerprint } from './analysis/chromaprint'
import { visible, type Db } from './db'
import { deEstaVersion } from './fecha-archivo'
import { SoundIndex, indexParams } from './soundindex'

/**
 * Condición SQL de "tema con huella acústica que vale" (alias f = files, a = analysis): Música o Para revisar, visible, y
 * con el análisis hecho sobre el archivo como está hoy. Los sample packs nunca entran.
 */
export const PRINTED = `${visible('f')} AND f.error IS NULL AND f.kind IN ('musica', 'revisar') AND a.chromaprint IS NOT NULL AND ${deEstaVersion('a', 'f', 'src_')}`

/**
 * Arma el índice leyendo las huellas de la base de a tandas de 2.000: no hace falta tener el texto de todas en memoria
 * (con 100.000 temas serían ~340 MB) y entre tanda y tanda la app sigue respondiendo.
 */
export async function buildFromDb(db: Db, onProgress?: (done: number, total: number) => void): Promise<SoundIndex> {
  const n = (db.prepare(`SELECT COUNT(*) AS n FROM files f JOIN analysis a ON a.file_id = f.id WHERE ${PRINTED}`).get() as { n: number }).n
  const page = db.prepare(`SELECT f.id, a.chromaprint FROM files f JOIN analysis a ON a.file_id = f.id WHERE ${PRINTED} AND f.id > ? ORDER BY f.id LIMIT 2000`)
  const b = SoundIndex.builder(indexParams(n))
  let last = 0, done = 0
  for (;;) {
    const rows = page.all(last) as { id: number; chromaprint: string }[]
    if (!rows.length) break
    for (const r of rows) b.add(r)
    done += rows.length; last = rows[rows.length - 1].id
    onProgress?.(done, n)
    await new Promise((r) => setImmediate(r)) // una tanda por vuelta: la app sigue respondiendo
  }
  return b.finish()
}

/** La huella entera de un tema, leída de la base (o null si no tiene). */
export function fingerprintOf(db: Db, id: number): Uint32Array | null {
  const r = db.prepare('SELECT chromaprint FROM analysis WHERE file_id = ?').get(id) as { chromaprint: string | null } | undefined
  try { return r?.chromaprint ? decodeFingerprint(r.chromaprint) : null } catch { return null }
}

/** Huellas de la biblioteca para buscar desde afuera (la Bandeja): el índice, y la huella y duración de cada tema. */
export interface LibraryPrints { index: SoundIndex; fingerprint(id: number): Uint32Array | null; duration(id: number): number | null }

let cached: { sig: string; prints: LibraryPrints; checkedAt: number; db: Db } | null = null
/** Mirar si la biblioteca cambió cuesta ~0,7 s con 100.000 temas: se mira como mucho una vez por minuto. */
const RECHECK_MS = 60_000

/**
 * El índice de los temas de la biblioteca que tienen huella. Se guarda mientras la biblioteca no cambie (mismos temas y
 * mismas huellas), así abrir la Bandeja varias veces no lo rearma.
 */
export async function libraryPrints(db: Db): Promise<LibraryPrints> {
  if (cached?.db === db && Date.now() - cached.checkedAt < RECHECK_MS) return cached.prints
  const s = db.prepare(`SELECT COUNT(*) AS n, MAX(a.prints_at) AS p, SUM(f.id) AS ids FROM files f JOIN analysis a ON a.file_id = f.id WHERE ${PRINTED}`).get() as { n: number; p: string | null; ids: number | null }
  const sig = `${db.location() ?? ''}|${s.n}|${s.p}|${s.ids}`
  if (cached?.sig === sig) { cached.checkedAt = Date.now(); return cached.prints }
  const index = await buildFromDb(db)
  const prints: LibraryPrints = {
    index,
    fingerprint: (id) => fingerprintOf(db, id),
    duration: (id) => (db.prepare('SELECT duration FROM files WHERE id = ?').get(id) as { duration: number | null } | undefined)?.duration ?? null,
  }
  cached = { sig, prints, checkedAt: Date.now(), db }
  return prints
}
