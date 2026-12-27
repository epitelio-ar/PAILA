// Cambiar un tema de Cambios pendientes (core/changes.ts): renombrar y/o escribir los tags de forma segura
// (core/changes-write.ts), con el diario antes de tocar nada y la base al final, en una sola transacción. Lo usan aplicar y
// deshacer; cada archivo deja su respaldo liviano (core/ops/backup.ts) antes de reemplazarse.
import { anotarFalla } from './fallas'
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import type { OpJournal } from './journal'
import { mismaEntrada, moveNoClobber } from './safefs'
import { checkOrThrow } from './ops/run'
import { COLUMN, checkWritable, clean, type TagField } from './tagio'
import { anotarLeido, leerComoElEscaneo } from './leer-a-la-base'
import { corregirLeido, loDePaila } from './lugares'
import { restoreFrom, writeSafe, type FileField, type WriteCtx, type WritePlan } from './changes-write'
import { workName, type SavedFile, type StepBackup } from './ops/backup'
import { T } from './changes.textos'
import { followDjTag } from './djtag'
import { reestampar } from './propuestas'
import { reestamparDicho } from './repetidos-dicho'
import { exigirEscribible } from './reemplazar'
import { dePaso } from './de-paso'
import { DE_BLOQUES } from './bloques'
import { fechaDe, fechaTrasEscribir } from './fechas'
import { deEstaVersion, fechaDeStat, sigueIgual } from './fecha-archivo'

export interface FileCtx { db: Db; pathOf: (fileId: number) => string | null; journal: OpJournal; w: WriteCtx }

/** El temporal de un tema mientras se escribe: en el mismo disco, en _PAILA/escribiendo (el escaneo no lo mira). */
export const workDir = (root: string) => path.join(root, '_PAILA', 'escribiendo')

/** ¿Otro programa lo guardó desde que PAILA lo leyó? */
function deOtraVersion(file: string, de: { size: number | null; mtime: number | null }): boolean {
  try { return !sigueIgual(fs.statSync(file), de) } catch { return false } // no está: lo dice al escribir
}
/** ¿El análisis es de la versión del tema que tiene leída la base? */
const analisisAlDia = (db: Db, fileId: number) => !!db.prepare(`SELECT 1 FROM analysis a JOIN files f ON f.id = a.file_id WHERE f.id = ? AND ${deEstaVersion('a', 'f', 'src_')}`).get(fileId)
/** Lo que PAILA analizó de ese tema, ¿es del sonido que tiene hoy? */
const mismoSonido = (db: Db, fileId: number, md5: string | null) => !!md5 && (db.prepare('SELECT audio_md5 AS h FROM analysis WHERE file_id = ?').get(fileId) as { h: string | null } | undefined)?.h === md5

/**
 * Cambia un tema: renombra (nombre nuevo sin extensión y/o extensión nueva sin punto; null = queda como está) y escribe los
 * tags verificados. Antes de tocar nada se anota en el diario; la base se actualiza (`annotate` incluido) recién al final,
 * en una sola transacción que también borra la anotación y anota el respaldo. Si algo falla, se vuelve todo atrás (el
 * contenido, desde el respaldo liviano). Si PAILA se corta en el medio, al abrir core/recovery.ts deja el archivo como estaba.
 * Nunca pisa otro archivo. `restore` y `lugares`: para deshacer (core/changes-write.ts).
 */
export async function changeFile(
  c: FileCtx, op: 'tags' | 'deshacer-tags', fileId: number, rename: { base: string | null; ext: string | null } | null,
  tags: Partial<Record<FileField, string | null>>, annotate: () => void, bk: StepBackup, restore?: WritePlan['restore'], lugares?: WritePlan['lugares'],
) {
  const from = c.pathOf(fileId)
  if (!from) throw new Error(T.sinDisco)
  const row = c.db.prepare('SELECT root_id AS rootId, rel_path AS rel, size, mtime FROM files WHERE id = ?').get(fileId) as { rootId: number; rel: string; size: number | null; mtime: number | null }
  // nombre nuevo (si hay que renombrar)
  let to = from
  if (rename) {
    const oldExt = path.extname(from)
    const name = (rename.base ?? path.basename(from, oldExt)) + (rename.ext != null ? `.${rename.ext}` : oldExt)
    to = path.join(path.dirname(from), name)
    if (to !== from) {
      if (!fs.existsSync(from)) throw new Error(T.yaNoEsta)
      if (fs.existsSync(to) && !mismaEntrada(from, to)) throw new Error(T.yaExiste(name))
    }
  }
  const hasTags = Object.keys(tags).length > 0
  const ajeno = hasTags && deOtraVersion(from, row), valia = hasTags && analisisAlDia(c.db, fileId)
  const antes = hasTags ? fechaDe(from) : null // la fecha del archivo: deshacer la devuelve (core/fechas.ts)
  // Deshacer "Extensiones equivocadas" junto con tags (un M4A que se llamaba .mp3): el nombre de antes vuelve a mentir.
  // Los tags se escriben primero, con el nombre de hoy (el que dice la verdad), y después se renombra (corrida del 21/10/2026).
  let tagsFirst = false
  if (hasTags) {
    try { checkWritable(to, from) } catch (e) {
      if (to === from) throw e
      checkWritable(from, from)
      tagsFirst = true
    }
    exigirEscribible(from) // solo lectura o sin permiso: falla acá, antes de mover, copiar y verificar
  }
  const sep = row.rel.includes('\\') ? '\\' : '/'
  const newRel = (row.rel.includes(sep) ? row.rel.slice(0, row.rel.lastIndexOf(sep) + 1) : '') + path.basename(to)
  const root = from.slice(0, from.length - row.rel.length)
  // chequeos centrales del motor de operaciones (candado, sample packs); el disco ya se sabe conectado (`from`)
  checkOrThrow(c.db, { kind: 'escribir', op, rootId: row.rootId, fileId, src: row.rel, dst: newRel, data: null }, { rootPath: (id) => (id === row.rootId ? root : null) })
  // dónde se trabaja: el temporal al lado (mismo disco) y lo de antes en la carpeta del respaldo (si pasó lo previsto, frena acá)
  const written = tagsFirst ? row.rel : newRel
  // un WAV o un AIFF donde PAILA escribió un solo lugar (la 1.2.0): al escribir cualquier cosa, los demás se ponen de acuerdo con ese
  const bloques = hasTags && DE_BLOQUES.has(path.extname(to).slice(1).toLowerCase()), puso = bloques ? Object.entries(loDePaila(c.db, fileId, from)).filter(([k]) => !(k in tags)) : []
  const acuerdo = Object.fromEntries(puso.map(([k, v]) => [k, v.valor]))
  const plan: WritePlan | null = hasTags
    ? { tmp: path.join(workDir(root), workName(fileId, path.extname(tagsFirst ? from : to))), delta: bk.target(row.rootId), rel: written, restore, lugares, acuerdo }
    : null
  const jid = c.journal.begin({ op, rootId: row.rootId, fileId, src: row.rel, dst: newRel, backup: plan?.delta ?? null, data: { fields: Object.keys(tags).concat(rename ? ['filename'] : []), tmp: plan?.tmp ?? null } })
  let renamed = false
  let w: Awaited<ReturnType<typeof writeSafe>> | null = null
  try {
    if (tagsFirst) w = await writeSafe(c.w, jid, fileId, from, tags, plan!)
    if (to !== from) { moveNoClobber(from, to); renamed = true; dePaso.set(fileId, to) }
    if (hasTags && !tagsFirst) w = await writeSafe(c.w, jid, fileId, to, tags, plan!)
    const saved: SavedFile | null = w?.saved ?? null
    // PAILA escribió encima de una versión que no había leído: todo lo que cambió la persona va también a la base, leído como lo lee el
    // escaneo. Si no, la lista mostraba el dato viejo para siempre: el tamaño y la fecha quedan al día y no se vuelve a leer.
    // Un WAV o un AIFF tiene cada dato en varios lugares: también se lee siempre como el escaneo, que mira uno (core/bloques-tags.ts).
    const releer = ajeno || bloques, visto = w && releer ? w.leido ?? await leerComoElEscaneo(to) : null, leido = visto && bloques ? corregirLeido(c.db, fileId, to, visto) : visto
    // lo que no se pidió queda como lo mostraba la lista, si nadie más tocó el archivo: PAILA no lo cambia por leer otro lugar. Si volvió
    // byte a byte a como era, no: lo que se había sumado a la lista al escribir (el artista del álbum) se va con lo demás
    if (leido && !ajeno && !w?.exact) {
      const era = c.db.prepare('SELECT title, artist, album_artist AS albumArtist, album, track, year, genre FROM files WHERE id = ?').get(fileId) as Record<TagField, string | null>
      for (const k of Object.keys(COLUMN) as TagField[]) if (!(k in tags) && era[k] != null) leido[k] = era[k]
    }
    c.journal.done(jid, () => {
      if (renamed) c.db.prepare('UPDATE files SET rel_path = ?, ext = ? WHERE id = ?').run(newRel, path.extname(to).slice(1).toLowerCase(), fileId)
      if (w) {
        const st = fechaTrasEscribir(c.db, op, fileId, to, antes, w.st)
        if (!ajeno) followDjTag(c.db, fileId, st, tags) // lo leído del BPM y el tono sigue valiendo (antes de anotar el tamaño nuevo)
        const cols = Object.entries(tags).filter(([k]) => k in COLUMN)
        const sets = cols.map(([k]) => `${COLUMN[k as TagField]} = ?`)
        const vals = cols.map(([, v]) => clean(v as string | null))
        c.db.prepare(`UPDATE files SET ${[...sets, 'size = ?', 'mtime = ?'].join(', ')} WHERE id = ?`).run(...vals, st.size, fechaDeStat(st), fileId)
        // El audio no cambió: que el análisis no se repita solo por haber tocado los tags. Pero solo si ya valía: si la persona cambió el
        // sonido y PAILA escaneó sin volver a analizar, escribir un dato no lo da por bueno (27/12)
        const vale = (valia && (!ajeno || w.exact)) || mismoSonido(c.db, fileId, w.md5)
        if (vale) c.db.prepare('UPDATE analysis SET src_size = ?, src_mtime = ? WHERE file_id = ?').run(st.size, fechaDeStat(st), fileId)
        // y la huella sigue siendo la misma: queda lista para el próximo guardado
        if (w.md5 && vale) c.db.prepare('UPDATE analysis SET audio_md5 = ?, audio_size = ?, audio_mtime = ? WHERE file_id = ?').run(w.md5, st.size, fechaDeStat(st), fileId)
        if (releer) anotarLeido(c.db, fileId, leido)
        { const era = !ajeno || w.exact || vale ? row : null; reestampar(c.db, fileId, era); reestamparDicho(c.db, fileId, era) } // lo escribió PAILA: lo que queda propuesto de este tema pasa a la versión nueva
      }
      // la 1.2.0 no veía lo que decía la lista INFO y anotó «vacío»: ahora que ese lugar cambia, el diario guarda lo que decía
      if (w && !w.exact) for (const [, v] of puso) if (v.otro != null) c.db.prepare('UPDATE journal SET before = ? WHERE id = ? AND before IS NULL').run(v.otro, v.renglon)
      if (saved) bk.record(row.rootId, fileId, written, saved)
      annotate()
    })
  } catch (e) {
    // El original no se tocó si la escritura no terminó. Si ya se había reemplazado (falló el renombre o la base), vuelve desde
    // el respaldo liviano; si eso también falla, la anotación del diario queda y la recuperación lo arregla al abrir.
    try {
      if (w && !(await restoreFrom(plan!.delta, w.saved.pos!, renamed ? to : from, path.join(workDir(root), workName(fileId, path.extname(to)))))) throw e
      if (renamed) moveNoClobber(to, from)
      c.journal.drop(jid)
    } catch (e2) { anotarFalla('volver atrás un cambio que falló (queda para la recuperación al abrir)', e2) }
    throw e
  } finally { dePaso.delete(fileId) }
}
