// Ayuda de los tests de Arreglar con archivos de verdad (arreglar-romper, arreglar-choques…): una carpeta de música inventada con PAILA
// encima, lo que propone cada parte y cómo queda el disco después de aplicar.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Organizer } from '@paila/core/organizer'
import { Changes } from '@paila/core/changes'
import { Replacer } from '@paila/core/replace'
import { Improver } from '@paila/core/improve'
import { History } from '@paila/core/history'
import { Trash } from '@paila/core/trash'
import { Playlists } from '@paila/core/playlists'
import { aplicarTodo } from '@paila/core/aplicar'
import { leerRevision } from '@paila/core/revision'
import { armarCarpetas } from '@paila/core/revision-armar'
import { lugaresDeHoy, planDeHoy } from '@paila/core/arreglar-hoy'
import { loQueAplica, repartir, type FilaParte, type ParteConCambios } from '@paila/shared/arreglar-partes'
import { vistosDe } from '../apps/paila/ui/src/aplicarOpciones'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
export const REGLA = { rule: '%artista%/%titulo%', dest: 'Biblioteca' } // idioma-ok: la carpeta de fábrica
let dir = '', lib: Library | null = null
afterEach(() => { lib?.close(); lib = null; fs.rmSync(dir, { recursive: true, force: true }) })

export async function armar(temas: [string, Record<string, string>][], sueltos: string[] = []) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-romper-'))
  const M = (rel: string) => path.join(dir, 'M', ...rel.split('/'))
  let freq = 300
  for (const [rel, meta] of temas) {
    fs.mkdirSync(path.dirname(M(rel)), { recursive: true })
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq += 70}:duration=1`, ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), M(rel)])
  }
  for (const s of sueltos) { fs.mkdirSync(path.dirname(M(s)), { recursive: true }); fs.writeFileSync(M(s), s) }
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  const l = lib, db = l.db
  await l.addRoot(M(''), [{ rel: '', kind: 'musica' }]); await l.scan()
  const rootPath = (rid: number) => l.roots().find((r) => r.id === rid)?.path ?? null
  const changes = new Changes(db, (i) => l.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
  const replacer = new Replacer(db, rootPath, findFfprobe()!, ffmpeg)
  const d = { db, changes, organizer: new Organizer(db, rootPath), trash: new Trash(db, rootPath, new Playlists(db, (i) => l.trackPath(i))) }
  const hist = new History(db, { ...d, replacer, improver: new Improver(db), rootPath })
  const id = (rel: string) => (db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number }).id
  const partes = () => repartir(leerRevision(db, changes, d.organizer), lugaresDeHoy(db, planDeHoy(db, d.organizer)))
  /** Todo lo que hay en el disco, también lo que no es música y las carpetas. */
  const disco = () => fs.readdirSync(M(''), { recursive: true, withFileTypes: true }).filter((e) => !path.join(e.parentPath, e.name).includes('_PAILA'))
    .map((e) => { const f = path.join(e.parentPath, e.name); return path.relative(M(''), f).replaceAll('\\', '/') + (e.isFile() ? ` ${createHash('sha1').update(fs.readFileSync(f)).digest('hex')}` : '/') }).sort()
  const nombres = () => disco().filter((x) => !x.endsWith('/')).map((x) => x.replace(/ [0-9a-f]{40}$/, ''))
  const aplicar = (filas: FilaParte[], o: { parte?: boolean; isCancelled?: () => boolean } = {}) => aplicarTodo(d, { vistos: vistosDe(filas), parte: true, ...o })
  const tandaDe = (tanda: number, cual: 'mover' | 'tags') => (JSON.parse((db.prepare('SELECT partes FROM tandas WHERE id = ?').get(tanda) as { partes: string }).partes) as Record<string, { tanda: number }>)[cual].tanda
  const una = async (p: ParteConCambios) => { const r = await aplicar(loQueAplica(partes()[p])); armarCarpetas(d); return r }
  return { lib: l, db, d, hist, id, partes, disco, nombres, aplicar, tandaDe, una, M }
}
export type Bib = Awaited<ReturnType<typeof armar>>
