// Ayuda de los tests de «lo borrado para siempre no traba el deshacer» (D229; tests/deshacer-borrado*.test.ts): arma una carpeta de
// música de verdad en una carpeta temporal, con PAILA encima (base, cambios con respaldo, papelera, organizador, Espacio e Historial), y
// saca la foto de la carpeta (cada archivo con la huella de su contenido y cada carpeta) para comparar byte a byte. Con `otra`, una
// segunda carpeta de música («Amigo») para sacarla de PAILA (tests/deshacer-carpeta-quitada.test.ts). Todo va varias carpetas
// adentro de la temporal, y al cerrar se controla que no quedó nada fuera (`escapes`): una papelera _PAILA creada de más arriba que
// la música (pasó en la revisión de E192) queda adentro de la temporal y hace fallar el test.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Organizer } from '@paila/core/organizer'
import { Changes } from '@paila/core/changes'
import { Trash } from '@paila/core/trash'
import { Playlists } from '@paila/core/playlists'
import { Replacer } from '@paila/core/replace'
import { Improver } from '@paila/core/improve'
import { EmptyDirs } from '@paila/core/emptydirs'
import { Archives } from '@paila/core/archives'
import { ArchiveTrash } from '@paila/core/archive/papelera'
import { Space } from '@paila/core/space'
import { History } from '@paila/core/history'
import { guardarRegla } from '@paila/core/estado-dejar'
import { proponerMover } from '@paila/core/propuestas'
import type { ResultadoAplicar } from '@paila/core/aplicar'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { purgeTrash, trashUsage } from '@paila/core/purge'
import type { HistoryEntry, OrganizePlan } from '@paila/shared/types'

export const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
export const ffprobe = findFfprobe()!
export const REGLA = { rule: '%artista%/%año% - %album%/%n% - %titulo%', dest: 'Biblioteca' } // idioma-ok: la regla y la carpeta de fábrica

export type Tema = [rel: string, meta: Record<string, string>, freq: number]
export const TEMAS: Tema[] = [
  ['Descargas/uno.mp3', { artist: 'La Renga', title: 'Uno', album: 'Disco A', date: '1996', track: '1', genre: 'Rock' }, 300],
  ['Descargas/dos.mp3', { artist: 'La Renga', title: 'Dos', album: 'Disco A', date: '1996', track: '2', genre: 'Rock' }, 500],
  ['Otros/tres.mp3', { artist: 'Soda', title: 'Tres', album: 'Disco B', date: '1990', track: '3', genre: 'Rock' }, 700],
]
/** Lo que mueve el plan con los «(2)» aceptados: sin eso, los dos de un choque esperan (core/organizer-espera.ts). */
export const conLosDos = (p: OrganizePlan) => p.moves.map((m) => { const c = p.clashes?.find((x) => x.fileId === m.fileId); return c ? { ...m, choque: c.with } : m })
/** La copia repetida de siempre: «uno (1).mp3» al lado de «uno.mp3». */
export const COPIA: [string, string][] = [['Descargas/uno.mp3', 'Descargas/uno (1).mp3']]

/**
 * Cuántas carpetas adentro de la temporal va la prueba. El `_PAILA` que se crea de más sube, como mucho, una carpeta por cada parte
 * de la ruta del tema en la papelera («_PAILA/papelera/<tanda>/Biblioteca/Artista/Disco/tema.mp3», 7): con 6 queda en la temporal.
 */
const HONDO = ['a', 'b', 'c', 'd', 'e', 'f']

/**
 * Lo que quedó fuera de las carpetas de música de la prueba: cualquier cosa entre la temporal y `dir` (ahí no se crea nada), y un
 * `_PAILA` en `dir` mismo cuando `dir` no es una carpeta de música (lo es si un test la agregó: las carpetas unidas). En `dir`
 * están también la base y los archivos sueltos de cada test: eso no cuenta.
 */
export function escapes(temporal: string, dir: string, raices: string[]): string[] {
  const fuera: string[] = []
  const camino = path.relative(temporal, dir).split(path.sep)
  let d = temporal
  for (const sigue of camino) {
    for (const n of fs.readdirSync(d)) if (n !== sigue) fuera.push(path.join(d, n))
    d = path.join(d, sigue)
  }
  const esRaiz = raices.some((r) => path.resolve(r).toLowerCase() === path.resolve(dir).toLowerCase())
  if (!esRaiz && fs.existsSync(path.join(dir, '_PAILA'))) fuera.push(path.join(dir, '_PAILA'))
  return fuera
}

/** Un tema de prueba: un tono de un segundo con sus tags. */
export function tono(abs: string, meta: Record<string, string>, freq: number) {
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=1`, ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), abs])
}

/**
 * Una carpeta de música de prueba con PAILA encima. `sueltos`: archivos que no son música (para Espacio). `otra`: los temas de una
 * segunda carpeta de música, «Amigo»; `antes` corre con todo en el disco y antes del primer escaneo (para dejar un ZIP, por ejemplo).
 * `sobre`: abre PAILA de nuevo sobre esa carpeta temporal, como quedó (después de un corte), sin crear ni escanear nada.
 */
export async function armar(o: { temas?: Tema[]; copias?: [string, string][]; sueltos?: [string, string][]; otra?: Tema[]; antes?: (dir: string) => void; sobre?: string } = {}) {
  const temporal = o.sobre ?? fs.mkdtempSync(path.join(os.tmpdir(), 'paila-borrado-')), nueva = !o.sobre
  const dir = path.join(temporal, ...HONDO)
  fs.mkdirSync(dir, { recursive: true })
  const M = (rel = '') => path.join(dir, 'M', ...rel.split('/').filter(Boolean))
  const R = (rel = '') => path.join(dir, 'Amigo', ...rel.split('/').filter(Boolean))
  if (nueva) for (const [rel, meta, freq] of o.temas ?? TEMAS) tono(M(rel), meta, freq)
  for (const [rel, meta, freq] of o.otra ?? []) tono(R(rel), meta, freq)
  if (nueva) for (const [de, a] of o.copias ?? COPIA) fs.copyFileSync(M(de), M(a))
  for (const [rel, txt] of o.sueltos ?? []) {
    fs.mkdirSync(path.dirname(M(rel)), { recursive: true })
    fs.writeFileSync(M(rel), txt)
  }
  o.antes?.(dir)
  const lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  if (nueva) await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
  if (o.otra) await lib.addRoot(R(), [{ rel: '', kind: 'musica' }])
  if (nueva) { await lib.scan(); guardarRegla(lib.db, REGLA) }
  const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid)?.path ?? null
  const rootId = lib.roots()[0].id
  const roots = () => lib.roots()
  const changes = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'resguardo'))
  const trash = new Trash(lib.db, rootPath, new Playlists(lib.db, (i) => lib.trackPath(i)))
  const organizer = new Organizer(lib.db, rootPath)
  const space = new Space(lib.db, roots)
  const carpetas = new EmptyDirs(lib.db, () => lib.roots().map((r) => ({ id: r.id, path: r.path, available: true, rules: [] })))
  const replacer = new Replacer(lib.db, rootPath, ffprobe, ffmpeg)
  const archives = new Archives(lib.db, rootPath), archiveTrash = new ArchiveTrash(archives, rootPath)
  const hist = new History(lib.db, { changes, trash, organizer, replacer, improver: new Improver(lib.db), carpetas, archiveTrash, rootPath })
  /** Saca «Amigo» de PAILA, como el botón de Configuración: en el disco no se toca nada. */
  const quitar = () => lib.removeRoot(lib.roots().find((r) => path.resolve(r.path) === path.resolve(R()))!.id)
  const deps = { db: lib.db, changes, trash, organizer, space, rootPath }
  const id = (nombre: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path LIKE ? AND trashed_at IS NULL').get(`%${nombre}`) as { id: number }).id
  const dato = (fileId: number, campo: 'genre' | 'title' | 'rel_path') => (lib.db.prepare(`SELECT ${campo} AS v FROM files WHERE id = ?`).get(fileId) as { v: string | null }).v
  /** Aplica todo lo que hay en la lista; con `borrar`, como la casilla «Borrar definitivo» (core/aplicar-borrar.ts). */
  const aplicar = async (borrar = false): Promise<ResultadoAplicar & { tanda: number }> => {
    const r = await aplicarYBorrar(deps, roots, { borrar })
    if (r.failed.length || r.tanda == null) throw new Error(`el Aplicar de la prueba falló: ${JSON.stringify(r.failed)}`)
    if (borrar && !r.borrado?.deleted) throw new Error(`«Borrar definitivo» no borró: ${JSON.stringify(r.borrado)}`)
    return r as ResultadoAplicar & { tanda: number }
  }
  /** Vaciar la papelera entera, como el botón de la pantalla Papelera. */
  const vaciar = () => purgeTrash(lib.db, roots, trashUsage(lib.db, roots).folders.map((f) => f.key))
  const mover = () => proponerMover(lib.db, conLosDos(organizer.plan(REGLA, true)))
  const entrada = (tanda: number) => hist.list().find((e) => e.kind === 'aplicar' && e.id === tanda) as HistoryEntry
  /** Lo que queda en la papelera de PAILA, archivo por archivo (sin los respaldos de tags). */
  const enPapelera = () => trashUsage(lib.db, roots).folders.filter((f) => f.kind !== 'respaldo').reduce((n, f) => n + f.files, 0)
  /** Cierra y borra todo. Antes controla que nada quedó fuera de las carpetas de música de la prueba: si quedó, falla y dice qué. */
  const cerrar = () => {
    const fuera = escapes(temporal, dir, lib.roots().map((r) => r.path))
    lib.close()
    fs.rmSync(temporal, { recursive: true, force: true })
    if (fuera.length) throw new Error(`Quedó algo FUERA de la carpeta de música de prueba (una papelera _PAILA donde no hay música): ${fuera.join(' · ')}`)
  }
  return { temporal, dir, M, R, quitar, lib, rootId, rootPath, roots, changes, trash, organizer, space, replacer, archives, archiveTrash, hist, deps, id, dato, aplicar, vaciar, mover, entrada, enPapelera, cerrar }
}
export type Bib = Awaited<ReturnType<typeof armar>>

export interface Foto { archivos: Record<string, string>; carpetas: string[] }
/** Cómo está la carpeta: cada archivo con la huella de su contenido y cada carpeta. Lo de PAILA (_PAILA) va aparte. */
export function foto(raiz: string): Foto {
  const archivos: Record<string, string> = {}, carpetas: string[] = []
  const ir = (rel: string) => {
    for (const e of fs.readdirSync(path.join(raiz, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name
      if (r === '_PAILA') continue
      if (e.isDirectory()) {
        carpetas.push(r)
        ir(r)
      } else archivos[r] = createHash('sha1').update(fs.readFileSync(path.join(raiz, r))).digest('hex')
    }
  }
  ir('')
  return { archivos, carpetas: carpetas.sort() }
}
/** La misma foto sin esos archivos (los que se borraron para siempre). */
export function sin(f: Foto, ...rels: string[]): Foto {
  const archivos = { ...f.archivos }
  for (const r of rels) {
    if (!(r in archivos)) throw new Error(`la foto no tiene ${r}`)
    delete archivos[r]
  }
  return { archivos, carpetas: f.carpetas }
}
