// Qué se pierde si se vacía cada tanda de la papelera (E154: el 08/12 el autor la vació sin saber que adentro había 223 versiones
// suyas que PAILA había reemplazado, y esos reemplazos ya no se pudieron deshacer). Para cada carpeta: de dónde vino, cuántos
// archivos no tienen otra copia segura en tu música y qué renglones del Historial dejan de poder deshacerse. Ante la duda, cuenta
// como sin otra copia. Solo lee la base y mira si la otra copia está en el disco; la cuenta de lo elegido la hace
// @paila/shared/papelera-vaciar.ts.
import fs from 'node:fs'
import path from 'node:path'
import { enPaila, huellaVigente, visible, type Db } from './db'
import { classify, repGroups } from './history-replace'
import { discoPresente } from './volumes'
import type { DetallePapelera, OrigenPapelera, TrashFolder, TrashUsage } from '@paila/shared/types'
import { ponerIdioma, type Idioma } from '@paila/shared/idioma'
import { trashUsage, type RootLike } from './purge'

/** Una carpeta de música, con su disco: la otra copia solo cuenta si está enchufada (core/library.ts `roots`). */
export interface RaizPierde { id: number; path: string; available: boolean }

/** Un tema que cuenta como «otra copia»: a la vista, en una carpeta que sigue en PAILA. */
const enTuMusica = (a: string) => `${visible(a)} AND ${enPaila(`${a}.root_id`)}`

/** La carpeta de la papelera de una ruta («Rock/_PAILA/papelera/<tanda>/»), para juntar las filas de cada tanda de una sola pasada. */
function carpetaDe(rel: string): string | null {
  const i = rel.indexOf(`${PAPELERA}/`)
  if (i < 0) return null
  const j = rel.indexOf('/', i + PAPELERA.length + 1)
  return j < 0 ? null : rel.slice(0, j + 1)
}
const PAPELERA = '_PAILA/papelera'

/**
 * Suma a cada tanda de `trashUsage` (core/purge.ts) su `origen`, `sinOtraCopia`, `otraVersion`, `cambios` (los renglones del
 * Historial, con la misma clave que los arma el Historial), `deshacen` (cuántos archivos tienen esos renglones) y, en lo demás,
 * `detalle`. Ante la duda, sin otra copia:
 * - el original de un reemplazo es una versión tuya sin otra copia, salvo WAV o AIFF pasado a FLAC si ese FLAC sigue en tu música y
 *   no se reemplazó después por otro (como «reemplazado después» del Historial, core/history-replace.ts `repBlock`);
 * - la copia nueva de un reemplazo deshecho (`…-deshecho`) es música: va aparte y sin otra copia (PAILA no sabe si tenés otra);
 * - un tema mandado a la papelera tiene otra copia solo si hay un tema con la misma huella del sonido (vigente en los dos) en tu
 *   música, en un disco enchufado y en su lugar. La copia que se quedó en Duplicados no alcanza: en un grupo de versiones (otra
 *   mezcla, radio edit) es otra grabación, y sin huella no se sabe; esas cuentan como sin otra copia y además como `otraVersion`;
 * - lo que la base no tiene anotado (otra base sobre el mismo disco, un vaciado que se cortó) va aparte, todo sin otra copia; y si
 *   una tanda tiene más archivos que filas, los de más también;
 * - lo que no es música (limpiezas de Espacio, comprimidos ya abiertos, respaldos, tapas, separaciones deshechas) va en lo demás.
 * Las filas se leen una vez y se juntan por tanda (con miles de tandas, una consulta por tanda recorría la tabla miles de veces).
 */
export function conPerdida(db: Db, usage: TrashUsage, raices: () => RaizPierde[]): TrashUsage {
  const byId = new Map(raices().map((r) => [r.id, r]))
  const esta = (rootId: number, rel: string) => {
    const r = byId.get(rootId)
    return !!r?.available && discoPresente(r.path) && fs.existsSync(path.join(r.path, ...rel.split('/')))
  }
  const grupo = new Map<number, number>() // reemplazo → el primero de su renglón del Historial (core/history-replace.ts)
  for (const g of repGroups(db)) for (const r of g) grupo.set(r.id, g[0].id)
  const porTanda = <T>(rows: (T & { rootId: number; rel: string })[]) => {
    const m = new Map<string, T[]>()
    for (const r of rows) { const c = carpetaDe(r.rel); if (c) { const k = `${r.rootId}|${c}`; const l = m.get(k); if (l) l.push(r); else m.set(k, [r]) } }
    return m
  }
  type Tema = { b: number; id: number; kept: number | null }
  type Rep = { id: number; fileId: number; oldRow: string; newRel: string; batch: string | null }
  const temas = porTanda<Tema>(db.prepare(
    `SELECT f.root_id AS rootId, t.trash_rel AS rel, t.batch_id AS b, t.file_id AS id, t.kept_id AS kept FROM trash_log t JOIN files f ON f.id = t.file_id
     WHERE t.restored_at IS NULL AND t.purged_at IS NULL`).all() as (Tema & { rootId: number; rel: string })[])
  const reps = porTanda<Rep>(db.prepare(
    `SELECT f.root_id AS rootId, r.old_trash_rel AS rel, r.id, r.file_id AS fileId, r.old_row AS oldRow, r.new_rel AS newRel, r.batch FROM replacements r
     JOIN files f ON f.id = r.file_id WHERE r.undone_at IS NULL AND r.purged_at IS NULL`).all() as (Rep & { rootId: number; rel: string })[])
  const movs = porTanda<{ b: number }>(db.prepare('SELECT root_id AS rootId, to_rel AS rel, batch_id AS b FROM moves_log WHERE undone_at IS NULL AND purged_at IS NULL').all() as { b: number; rootId: number; rel: string }[])
  const zips = porTanda<{ b: number }>(db.prepare('SELECT root_id AS rootId, trash_rel AS rel, batch AS b FROM archive_trashed WHERE restored_at IS NULL AND purged_at IS NULL').all() as { b: number; rootId: number; rel: string }[])
  const queda = db.prepare(`SELECT k.root_id AS rootId, k.rel_path AS rel FROM files k WHERE k.id = ? AND ${enTuMusica('k')}`)
  const despues = db.prepare('SELECT 1 FROM replacements WHERE file_id = ? AND id > ? AND undone_at IS NULL')
  const iguales = db.prepare(
    `SELECT x.root_id AS rootId, x.rel_path AS rel FROM files t JOIN analysis a ON a.file_id = t.id
       JOIN analysis o ON o.audio_md5 = a.audio_md5 AND o.file_id <> a.file_id JOIN files x ON x.id = o.file_id
     WHERE t.id = ? AND a.audio_md5 IS NOT NULL AND ${huellaVigente('a', 't')} AND ${huellaVigente('o', 'x')} AND ${enTuMusica('x')} LIMIT 20`)
  const enDisco = (o: unknown) => !!o && esta((o as { rootId: number }).rootId, (o as { rel: string }).rel)

  const una = (f: TrashFolder): TrashFolder => {
    const k = `${f.rootId}|${f.trash}/${f.folder}/`
    const cambios = new Set<string>()
    let origen: OrigenPapelera | null = null, sinOtraCopia = 0, otraVersion = 0, detalle: DetallePapelera | undefined
    const rs = reps.get(k) ?? []
    for (const r of rs) {
      cambios.add(`r${grupo.get(r.id) ?? r.id}`)
      const oldRel = (JSON.parse(r.oldRow) as { rel_path?: string }).rel_path ?? ''
      const mismoSonido = !r.batch && classify(oldRel, r.newRel) === 'flac' && !despues.get(r.fileId, r.id) && enDisco(queda.get(r.fileId))
      if (!mismoSonido) sinOtraCopia++
    }
    if (rs.length) origen = 'reemplazos'
    const ts = temas.get(k) ?? []
    for (const t of ts) {
      cambios.add(`t${t.b}`)
      if (iguales.all(t.id).some(enDisco)) continue
      sinOtraCopia++
      // quedó otra del grupo, pero no se sabe que sea la misma grabación (una versión, o sin huella para comparar)
      if (t.kept != null && enDisco(queda.get(t.kept))) otraVersion++
    }
    // de Duplicados (con la copia que se queda) son repetidas, aunque alguna ya no tenga esa copia: eso lo dice sinOtraCopia
    if (ts.length && !origen) origen = ts.some((t) => t.kept != null) ? 'repetidos' : 'aMano'
    const ms = movs.get(k) ?? [], zs = zips.get(k) ?? []
    for (const m of ms) cambios.add(`m${m.b}`)
    for (const z of zs) cambios.add(`a${z.b}`)
    const filas = rs.length + ts.length + ms.length + zs.length
    if (!origen) {
      if (f.kind === 'deshecho') { origen = 'deshechos'; sinOtraCopia = f.files }
      else if (ms.length || f.kind === 'limpieza') { origen = 'resto'; detalle = 'limpieza' }
      else if (zs.length || f.kind === 'comprimido') { origen = 'resto'; detalle = 'comprimido' }
      else if (f.kind === 'respaldo') { origen = 'resto'; detalle = 'respaldo' }
      else if (/_tapas-(deshechas|cambiadas)_/.test(f.folder)) { origen = 'resto'; detalle = 'tapas' }
      else if (/_separado-\d+_/.test(f.folder)) { origen = 'resto'; detalle = 'separado' }
      else { origen = 'desconocido'; sinOtraCopia = f.files } // la base no sabe qué es: ante la duda, sin otra copia
    } else sinOtraCopia += Math.max(0, f.files - filas) // archivos de más, sin fila: tampoco se sabe
    return { ...f, origen, sinOtraCopia: Math.min(sinOtraCopia, f.files), otraVersion, cambios: [...cambios], deshacen: filas, ...(detalle ? { detalle } : {}) }
  }
  return { ...usage, folders: usage.folders.map(una) }
}

/** Las tandas de Vaciar papelera con lo que se pierde, en el idioma pedido (los nombres de cada tanda salen de core/purge.ts):
 * lo usan el hilo de la papelera (core/papeleraworker.ts) y, si el hilo falla, el proceso principal con el mismo idioma. */
export function tandasPapelera(db: Db, roots: () => RootLike[], idioma: Idioma): TrashUsage {
  ponerIdioma(idioma)
  return conPerdida(db, trashUsage(db, roots), roots)
}
