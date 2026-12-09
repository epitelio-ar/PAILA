// Rearmar la Música como estaba antes de PAILA (pedido del autor, 08/12/2026), en D:\PAILA-trabajo\Música-antes-de-PAILA: una
// copia de D:\Música que vuelve atrás todo lo que hizo PAILA según su historial. Nunca toca D:\Música, Música-copia ni la base
// real: lee una COPIA de la base y la foto más vieja de la base (respaldo del 20/10/2026), y solo escribe dentro de la carpeta
// rearmada. La lógica del plan está en scripts/musica-antes-plan.ts (test: tests/musica-antes.test.ts); aplicarlo, en
// scripts/musica-antes-aplicar.ts. Modos:
//   plan:     solo mira. Arma el plan (plan.json) y la vista previa: cuántas operaciones de cada tipo, choques, lo que falta.
//   aplicar:  aplica plan.json en la carpeta rearmada (mover, traer, sacar, tags, fechas, carpetas).
//   verificar: cuenta archivos y compara cada tema contra la foto de antes (tamaño y fecha), más una muestra al azar.
//
//   node scripts/run-ts.mjs scripts/musica-antes.ts plan --base <copia.db> --antes <foto.db> --carpeta <rearmada> --copia <Música-copia> --indice <json> --salida <carpeta>
//   node scripts/run-ts.mjs scripts/musica-antes.ts aplicar|verificar --salida <carpeta> --carpeta <rearmada>
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { armarPlan, carpetaDePaila, resumen, type Antes, type Hoy, type Entrada } from './musica-antes-plan'
import { aplicar, verificar, carpetaSegura, recorrer, rehacerTags } from './musica-antes-aplicar'

const args = process.argv.slice(2)
const mode = args[0]
const arg = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined }
const fail = (m: string): never => { console.error(m); process.exit(2) }
const salida = arg('salida') ?? fail('Falta --salida')
const carpeta = arg('carpeta') ?? fail('Falta --carpeta')
const key = (rel: string) => rel.normalize('NFC').toLowerCase()

/** "Fulano - (2) Tema.mp3" → "fulano tema": para comparar nombres de una copia renombrada. */
const nombreSuelto = (p: string) => path.basename(p, path.extname(p)).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\(\d+\)/g, ' ').replace(/^[\d\s.\-_]+/, '').replace(/[^a-z0-9]+/g, ' ').trim()

if (mode === 'plan') {
  const base = arg('base') ?? fail('Falta --base'), antesDb = arg('antes') ?? fail('Falta --antes')
  const copia = arg('copia') ?? fail('Falta --copia'), indice = arg('indice') ?? fail('Falta --indice')
  const db = new DatabaseSync(base, { readOnly: true })
  db.exec(`ATTACH '${antesDb.replace(/'/g, "''")}' AS old`)
  const all = <T>(sql: string, ...p: (string | number | null)[]) => db.prepare(sql).all(...p) as T[]

  const antes = all<Antes>(`SELECT o.id, o.rel_path AS rel, COALESCE(a.src_size, o.size) AS size, COALESCE(a.src_mtime, o.mtime) AS mtime
    FROM old.files o LEFT JOIN old.analysis a ON a.file_id = o.id WHERE o.root_id = 1`)
  const hoy = new Map<number, Hoy>()
  for (const r of all<{ id: number; rel: string; size: number; t: number; m: number }>('SELECT id, rel_path AS rel, size, trashed_at IS NOT NULL AS t, missing_at IS NOT NULL AS m FROM main.files WHERE root_id = 1'))
    hoy.set(r.id, { rel: r.rel, size: r.size, trashed: !!r.t, missing: !!r.m })
  const idPorRuta = new Map<string, number>()
  for (const [id, h] of hoy) if (!h.trashed && !h.missing) idPorRuta.set(key(h.rel), id)

  const papelera = all<Entrada['papelera'][number]>(`SELECT t.file_id AS fileId, t.orig_rel AS origRel, t.trash_rel AS trashRel, t.created_at AS at, f.size
    FROM trash_log t JOIN main.files f ON f.id = t.file_id WHERE t.restored_at IS NULL AND f.root_id = 1`)
  const reemplazos = all<Entrada['reemplazos'][number]>(`SELECT r.file_id AS fileId, json_extract(old_row, '$.rel_path') AS oldRel, old_trash_rel AS oldTrashRel,
    json_extract(old_row, '$.size') AS oldSize, new_rel AS newRel, r.created_at AS at FROM replacements r JOIN main.files f ON f.id = r.file_id WHERE r.undone_at IS NULL AND f.root_id = 1`)
  const movSinId = all<Entrada['movSinId'][number]>('SELECT id, from_rel AS "from", to_rel AS "to" FROM moves_log WHERE undone_at IS NULL AND file_id IS NULL AND root_id = 1')

  // lo que trajo PAILA: la Bandeja y NAPIA (inbox_added), separar voz, el cover.jpg que puso en las carpetas
  const traidos = new Set<number>()
  for (const r of all<{ rel: string }>('SELECT rel FROM inbox_added WHERE undone_at IS NULL AND root_id = 1')) {
    const m = db.prepare('SELECT file_id AS id FROM moves_log WHERE from_rel = ? AND file_id IS NOT NULL ORDER BY moves_log.id LIMIT 1').get(r.rel) as { id: number } | undefined
    const id = m?.id ?? idPorRuta.get(key(r.rel))
    if (id != null) traidos.add(id)
  }
  const stems = new Set(all<{ rel: string }>('SELECT rel FROM stems_made WHERE root_id = 1').map((r) => key(r.rel)))
  const adelante = (rel: string) => { let p = rel; for (const m of movSinId) if (key(m.from) === key(p)) p = m.to; return p }
  const coverPaila = new Set(all<{ rel: string }>("SELECT rel_path AS rel FROM journal WHERE field = 'folderCover' AND before IS NULL AND undone_at IS NULL")
    .map((r) => key(adelante(path.posix.join(path.posix.dirname(r.rel), 'cover.jpg')))))
  const dePaila = (rel: string): string | null => {
    const id = idPorRuta.get(key(rel))
    if (id != null && traidos.has(id)) return 'traído por la Bandeja o NAPIA'
    if (stems.has(key(rel)) || /^Stems \(PAILA\)\//i.test(rel)) return 'separar voz (PAILA)'
    if (coverPaila.has(key(rel))) return 'cover.jpg que puso PAILA'
    // una tapa suelta en Biblioteca que no vino de ninguna carpeta de antes (esas vuelven por los movimientos anotados)
    if (/^Biblioteca\/.+\/(cover|folder)\.(jpe?g|png)$/i.test(rel)) return 'cover.jpg que puso PAILA'
    return null
  }
  const copias = new Map<string, string>()
  for (const r of all<{ rel: string; dir: string; p: string }>("SELECT f.rel, b.dir, f.path AS p FROM backup_files f JOIN backups b ON b.id = f.backup_id WHERE f.kind = 'copia' ORDER BY f.id DESC"))
    copias.set(r.rel, path.join(r.dir, ...r.p.split('/'))) // la más vieja queda última

  // buscar afuera: la copia vieja (mismo lugar), después otras copias por nombre y tamaño
  const rearmada = path.resolve(carpeta).toLowerCase()
  const idx = (JSON.parse(fs.readFileSync(indice, 'utf8')) as [string, number][]).filter(([p]) => !path.resolve(p).toLowerCase().startsWith(rearmada))
  const porTam = new Map<number, string[]>()
  for (const [p, s] of idx) porTam.set(s, [...(porTam.get(s) ?? []), p])
  const buscar: Entrada['buscar'] = (rutas, size, antes) => {
    // 1) una copia con el nombre y el tamaño de antes de PAILA: el original, intacto
    if (antes) {
      const o = (porTam.get(antes.size) ?? []).find((p) => path.basename(p).toLowerCase() === path.posix.basename(antes.rel).toLowerCase())
      if (o) return { src: o, como: 'copia del original de antes de PAILA (mismo nombre y tamaño)', size: antes.size }
    }
    for (const r of rutas) {
      const p = path.join(copia, ...r.split('/'))
      try { const s = fs.statSync(p).size; if (size < 0 || s === size) return { src: p, como: 'copia vieja, mismo lugar', size: s } } catch { /* no está */ }
    }
    if (size >= 0) {
      const c = porTam.get(size) ?? [], n = nombreSuelto(rutas[0]), ext = path.extname(rutas[0]).toLowerCase()
      const igual = c.find((p) => path.basename(p).toLowerCase() === path.basename(rutas[0]).toLowerCase())
      if (igual) return { src: igual, como: 'otra copia, mismo nombre y tamaño', size }
      const pare = c.find((p) => path.extname(p).toLowerCase() === ext && n.length > 3 && (nombreSuelto(p).includes(n) || n.includes(nombreSuelto(p))))
      if (pare) return { src: pare, como: 'otra copia, mismo tamaño exacto', size }
    }
    // 3) último recurso: una versión más vieja del mismo archivo, en un lugar por donde pasó (los tags se arreglan después)
    for (const r of rutas) {
      const p = path.join(copia, ...r.split('/'))
      if (antes && path.extname(r).toLowerCase() !== path.extname(antes.rel).toLowerCase()) continue
      try { return { src: p, como: 'copia vieja, otra versión (revisar)', size: fs.statSync(p).size } } catch { /* no está */ }
    }
    return null
  }

  const origen = new Map<number, string>()
  for (const r of all<{ id: number; rel: string }>('SELECT file_id AS id, from_rel AS rel FROM moves_log WHERE undone_at IS NULL AND file_id IS NOT NULL AND root_id = 1 ORDER BY moves_log.id DESC'))
    origen.set(r.id, r.rel) // el más viejo queda último

  const historia = new Map<number, string[]>()
  for (const r of all<{ id: number; f: string; t: string }>('SELECT file_id AS id, from_rel AS f, to_rel AS t FROM moves_log WHERE file_id IS NOT NULL AND root_id = 1 ORDER BY moves_log.id DESC'))
    historia.set(r.id, [...(historia.get(r.id) ?? []), r.t, r.f])

  const carpetaHoy = recorrer(carpeta)
  const plan = armarPlan({ antes, hoy, papelera, reemplazos, movSinId, carpeta: carpetaHoy, idPorRuta, buscar, dePaila, copias, origen, historia })

  // los tags de cada tema: sus tandas, de la más nueva a la más vieja, con el respaldo liviano si hay
  const tagsDe = db.prepare(`SELECT batch_id AS b, field, before FROM journal WHERE file_id = ? AND undone_at IS NULL
    AND field NOT IN ('folderCover', 'filename', 'extension') AND (? IS NULL OR applied_at < ?) ORDER BY batch_id DESC, id DESC`)
  const deltaDe = db.prepare(`SELECT b.dir, f.path, f.pos, f.old_sha1 AS oldSha1, f.new_sha1 AS newSha1, f.new_size AS newSize, f.kind FROM backup_files f
    JOIN backups b ON b.id = f.backup_id WHERE b.op = 'tags' AND b.ref = ? AND f.file_id = ? AND f.kind IN ('cambio', 'entero') ORDER BY f.id DESC LIMIT 1`)
  const temas = plan.temas.map((t) => {
    const porTanda = new Map<number, Record<string, string | null>>()
    for (const r of tagsDe.all(t.id, t.fin, t.fin) as { b: number; field: string; before: string | null }[]) {
      const f = porTanda.get(r.b) ?? {}
      f[r.field] = r.before // la última fila de la tanda queda (ORDER BY id DESC): la primera que se escribió
      porTanda.set(r.b, f)
    }
    const tandas = [...porTanda].map(([b, campos]) => {
      const d = deltaDe.get(b, t.id) as { dir: string; path: string; pos: number | null; oldSha1: string; newSha1: string | null; newSize: number | null; kind: string } | undefined
      return { b, campos, delta: d ? { file: path.join(d.dir, ...d.path.split('/')), pos: d.pos ?? 0, oldSha1: d.oldSha1, newSha1: d.newSha1, newSize: d.newSize, entero: d.kind === 'entero' } : null }
    })
    return { ...t, tandas }
  })
  const vacias = all<{ rel: string }>('SELECT rel FROM empty_dirs_log WHERE restored_at IS NULL AND root_id = 1').map((r) => r.rel)
    .filter((rel) => !/^Biblioteca(\/|$)/i.test(rel) && !carpetaDePaila(rel)) // las vacías que borró dentro de lo suyo no vuelven
  const creadas = all<{ rel: string }>("SELECT rel FROM creados WHERE sacada_at IS NULL AND root_id = 1 AND rel <> ''").map((r) => r.rel)

  fs.mkdirSync(salida, { recursive: true })
  fs.writeFileSync(path.join(salida, 'plan.json'), JSON.stringify({ ...plan, temas, vacias, creadas, carpeta: path.resolve(carpeta) }))
  const r = resumen(plan)
  const conTags = temas.filter((t) => t.tandas.length), exactos = conTags.filter((t) => t.tandas.every((x) => x.delta))
  r['tags · temas a deshacer'] = conTags.length
  r['tags · todo con respaldo byte a byte'] = exactos.length
  r['tags · alguna tanda sin respaldo (se reescriben los valores)'] = conTags.length - exactos.length
  r['carpetas a recrear'] = vacias.length
  console.log(JSON.stringify(r, null, 1))
  const ej = (t: string) => plan.ops.filter((o) => o.tipo === t).slice(0, 3)
  console.log('ejemplos', JSON.stringify({ mover: ej('mover'), traer: ej('traer'), sacar: ej('sacar') }, null, 1))
  console.log('choques', JSON.stringify(plan.choques.slice(0, 10), null, 1))
  console.log('faltan', JSON.stringify(plan.faltan.slice(0, 10), null, 1))
  console.log('sin rastro', plan.sinRastro.length, JSON.stringify(plan.sinRastro.slice(0, 10)))
} else if (mode === 'aplicar') {
  carpetaSegura(carpeta)
  await aplicar(path.join(salida, 'plan.json'), carpeta, salida)
} else if (mode === 'rehacer-tags') {
  await rehacerTags(path.join(salida, 'plan.json'), carpeta, salida)
} else if (mode === 'verificar') {
  await verificar(path.join(salida, 'plan.json'), carpeta, salida)
} else fail('Uso: plan|aplicar|verificar (ver el encabezado)')
