// Lo que va a la papelera y no es un tema de tu Música (M18): los archivos que no son música de Espacio ('limpieza': videos, .tmp,
// imágenes sueltas) y los comprimidos que ya están abiertos afuera de ZIP/RAR ('comprimido'). No están en la tabla `files`, así que no
// entran en `propuestas` (core/propuestas.ts): van en `propuestas_rutas`, por carpeta de música y ruta, con la versión que se miró.
// Suman a la misma lista de arriba y se aplican con el mismo Aplicar (core/aplicar.ts), en el paso de la papelera: si el archivo cambió
// desde que se miró, no se toca y vuelve con el motivo. En la lista única van con número negativo desde -RUTAS (no se confunden con
// las otras propuestas ni con los cambios de tags).
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import { T } from './propuestas'
import type { ArchiveTrashPlan } from '@paila/shared/types'
import { enEsteIdioma } from '@paila/shared/idioma'
import type { QueResto } from './restos-organizar'
import { fechaDeStat } from './fecha-archivo'

export type TipoRuta = 'limpieza' | 'comprimido'
/**
 * En un comprimido, la vista previa que se miró (todas sus partes). En lo que no es música: de dónde vino (`origen`: 'organizar' son
 * los restos de las carpetas viejas, core/restos-organizar.ts; sin origen, lo elegiste en Espacio), qué es (`que`) y si quedó sin
 * tildar (`sinTildar`: se ve en la lista, pero Aplicar no lo manda a la papelera hasta que lo tildes; revisión del 13/12, M2).
 */
export interface DatoRuta { plan?: ArchiveTrashPlan; origen?: 'organizar'; que?: QueResto; sinTildar?: boolean }
export interface PropuestaRuta {
  id: number; tipo: TipoRuta; rootId: number; rel: string
  dato: DatoRuta; size: number | null; mtime: number | null
  /** Por qué no se pudo aplicar la última vez (vuelve a la revisión: "Aplicar" ya no la incluye). */
  error: string | null
}

/** Desde acá para abajo, los números de la lista única son de estas propuestas. */
export const RUTAS = 1_000_000_000
export const idDeRuta = (p: PropuestaRuta) => -(RUTAS + p.id)
export const esIdRuta = (i: number) => i <= -RUTAS
export const rutaDeId = (i: number) => -i - RUTAS

const ahora = () => new Date().toISOString()

function enTransaccion(db: Db, f: () => void) {
  db.exec('BEGIN')
  try { f(); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e }
}

const guardar = (db: Db) => db.prepare(`INSERT INTO propuestas_rutas (tipo, root_id, rel, dato, size, mtime, error, creada) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)
  ON CONFLICT (root_id, rel) DO UPDATE SET tipo = excluded.tipo, dato = excluded.dato, size = excluded.size, mtime = excluded.mtime, error = NULL, creada = excluded.creada`)

/**
 * Espacio: lo que querés mandar a la papelera queda exactamente en `items` (lo destildado sale de la lista). `controlar` dice si una
 * ruta no se puede (un tema, un sample pack, algo de PAILA: core/space.ts): esa no entra y vuelve con el motivo. La versión que se
 * miró (tamaño y fecha) se anota acá. Con `sumar`, lo que ya estaba queda (los restos de las carpetas viejas al Organizar,
 * core/restos-organizar.ts), y `dato` dice qué es cada uno. Sin `sumar` (Espacio), los restos de Organizar quedan salvo los que
 * Espacio mostró (`mirados`, «rootId|rel»): antes, elegir algo en Espacio los borraba de la lista sin avisar (revisión del 13/12, m5).
 */
export function proponerLimpieza(db: Db, items: { rootId: number; rel: string }[], rootPath: (id: number) => string | null,
  controlar: (it: { rootId: number; rel: string }) => string | null,
  opts: { sumar?: boolean; dato?: (it: { rootId: number; rel: string }) => DatoRuta; mirados?: string[] } = {}): { sumados: number; failed: { rel: string; error: string }[] } {
  const failed: { rel: string; error: string }[] = []
  const ok: { rootId: number; rel: string; size: number; mtime: number }[] = []
  for (const it of items) {
    const malo = controlar(it)
    if (malo) { failed.push({ rel: it.rel, error: malo }); continue }
    try {
      const st = fs.statSync(path.join(rootPath(it.rootId)!, ...it.rel.split('/')))
      if (!st.isFile()) throw new Error()
      ok.push({ ...it, size: st.size, mtime: fechaDeStat(st) })
    } catch { failed.push({ rel: it.rel, error: T.noEsta }) }
  }
  enTransaccion(db, () => {
    if (!opts.sumar) {
      const mirados = new Set(opts.mirados ?? [])
      const del = db.prepare('DELETE FROM propuestas_rutas WHERE id = ?')
      for (const p of propuestasRuta(db, 'limpieza')) if (p.dato.origen !== 'organizar' || mirados.has(`${p.rootId}|${p.rel}`)) del.run(p.id)
    }
    // un comprimido ya sumado desde ZIP/RAR queda como está (con la vista previa de todas sus partes): Espacio también lo ve, como
    // "comprimido sin abrir", y no lo pisa (corrida supervisada del 12/12). Uno que ya estaba se pone al día (tamaño, fecha, sin el
    // error viejo); en Espacio, además, lo elegiste vos: queda tildado.
    const st = db.prepare(`INSERT INTO propuestas_rutas (tipo, root_id, rel, dato, size, mtime, error, creada) VALUES ('limpieza', ?, ?, ?, ?, ?, NULL, ?)
      ON CONFLICT (root_id, rel) DO UPDATE SET size = excluded.size, mtime = excluded.mtime, error = NULL${opts.sumar ? '' : ', dato = NULL'}
      WHERE propuestas_rutas.tipo = 'limpieza'`)
    for (const it of ok) {
      const dato = opts.dato?.(it)
      st.run(it.rootId, it.rel, dato ? JSON.stringify(dato) : null, it.size, it.mtime, ahora())
    }
  })
  return { sumados: ok.length, failed }
}

/** ZIP/RAR: suma un comprimido ya abierto afuera, con la vista previa que se vio (core/archive/papelera.ts, `plan`). */
export function proponerComprimido(db: Db, plan: ArchiveTrashPlan) {
  const dato: DatoRuta = { plan }
  guardar(db).run('comprimido', plan.rootId, plan.archiveRel, JSON.stringify(dato), plan.bytes, null, ahora())
}

/** Lo que está para aplicar (de un tipo, o todo). El motivo guardado se lee en el idioma de ahora (E159). */
export function propuestasRuta(db: Db, tipo?: TipoRuta): PropuestaRuta[] {
  return (db.prepare(`SELECT id, tipo, root_id AS rootId, rel, dato, size, mtime, error FROM propuestas_rutas ${tipo ? 'WHERE tipo = ?' : ''} ORDER BY tipo, rel`)
    .all(...(tipo ? [tipo] : [])) as unknown as (Omit<PropuestaRuta, 'dato'> & { dato: string | null })[])
    .map((p) => ({ ...p, error: p.error && enEsteIdioma(p.error), dato: p.dato ? (JSON.parse(p.dato) as DatoRuta) : {} }))
}

/** Saca de la lista (por número, de un tipo, esos comprimidos, o todo): no toca ningún archivo. */
export function sacarRutas(db: Db, que: { ids?: number[]; tipo?: TipoRuta; archiveIds?: number[] } = {}) {
  enTransaccion(db, () => {
    if (que.ids) { const st = db.prepare('DELETE FROM propuestas_rutas WHERE id = ?'); for (const id of que.ids) st.run(id) }
    else if (que.archiveIds) {
      const quitar = new Set(que.archiveIds)
      const st = db.prepare('DELETE FROM propuestas_rutas WHERE id = ?')
      for (const p of propuestasRuta(db, 'comprimido')) if (p.dato.plan && quitar.has(p.dato.plan.archiveId)) st.run(p.id)
    } else if (que.tipo) db.prepare('DELETE FROM propuestas_rutas WHERE tipo = ?').run(que.tipo)
    else db.exec('DELETE FROM propuestas_rutas')
  })
}

/** Tildar los restos que quedaron sin tildar: desde ahí, Aplicar los manda a la papelera como lo demás. */
export function tildarRutas(db: Db, ids: number[]) {
  const st = db.prepare('UPDATE propuestas_rutas SET dato = ? WHERE id = ?')
  enTransaccion(db, () => {
    for (const p of propuestasRuta(db, 'limpieza')) if (ids.includes(p.id) && p.dato.sinTildar) st.run(JSON.stringify({ ...p.dato, sinTildar: undefined }), p.id)
  })
}

/** Una que no se pudo aplicar: queda, aparte y con el motivo, para revisarla o sacarla. */
export function marcarFalladaRuta(db: Db, id: number, error: string) {
  db.prepare('UPDATE propuestas_rutas SET error = ? WHERE id = ?').run(error, id)
}
