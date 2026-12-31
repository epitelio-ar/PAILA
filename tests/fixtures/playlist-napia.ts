// Para probar la playlist que NAPIA le pide a PAILA: una base, una música y una Bandeja de mentira en una carpeta temporal, con cómo quedan un
// tema tuyo, uno bajado y uno revisado. Lo usan playlist-de-napia.test.ts y playlist-de-napia-bandeja.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach } from 'vitest'
import { armarPlaylist, entradasDe, planDePlaylist } from '@paila/core/playlist-de-napia'
import { InboxAdd } from '@paila/core/inboxadd'
import { Library } from '@paila/core/library'
import { Playlists } from '@paila/core/playlists'
import { Requests } from '@paila/core/requests'
import { Wanted } from '@paila/core/wanted'
import type { PedidoPlaylist, PlanPlaylist, TemaPedido } from '@paila/shared/napia-playlist'
import type { InboxResult } from '@paila/shared/types'

export let dir: string, lib: Library, add: InboxAdd, req: Requests, pls: Playlists, wanted: Wanted
export const M = () => path.join(dir, 'M'), B = () => path.join(dir, 'Bandeja', 'Fiesta')
export const raiz = (id: number) => lib.roots().find((r) => r.id === id && r.available)?.path ?? null
export const rutaDe = (id: number) => { const f = lib.db.prepare('SELECT root_id AS r, rel_path AS rel FROM files WHERE id = ?').get(id) as { r: number; rel: string } | undefined; const b = f && raiz(f.r); return b ? path.join(b, ...f.rel.split('/')) : null }
/** Un tema de tu música, como lo dejaría el escaneo. */
export const tuyo = (rel: string, artist: string, title: string, grade = 'A') => {
  const file = path.join(M(), ...rel.split('/'))
  fs.mkdirSync(path.dirname(file), { recursive: true })
  if (!fs.existsSync(file)) fs.writeFileSync(file, `tuyo ${title}`)
  const id = Number(lib.db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, artist, title, duration) VALUES (1, ?, ?, 1, 'musica', 'mp3', ?, ?, 200)").run(rel, fs.statSync(file).size, artist, title).lastInsertRowid)
  lib.db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade) VALUES (?, 1, 1, 1, 'x', ?)").run(id, grade)
  return id
}
export const bajado = (name: string) => { const p = path.join(B(), name); fs.writeFileSync(p, `bajado ${name}`); return p }
export const revisado = (file: string, x: Partial<InboxResult> = {}): InboxResult => ({
  path: file, name: path.basename(file), ext: 'mp3', size: 4, kbps: 320, duration: 200, codec: null, artist: null, title: null, match: null, missing: null, check: null, decision: 'sin-pareja', why: 'x', checkedAt: '', libStamp: null, ...x,
})
/** Lo que la Bandeja reconoció como uno tuyo. */
export const deUnoTuyo = (fileId: number, rel: string, kind: 'mismo' | 'probable' | 'dudoso' = 'mismo') => ({ fileId, rel, kind, wantedId: null, sharedSeconds: 100 }) as unknown as InboxResult['match']
export const tema = (artist: string, title: string, file: string | null = null, x: Partial<TemaPedido> = {}): TemaPedido => ({ artist, title, album: null, duration: 200, path: file, ...x })
export const pedido = (temas: TemaPedido[], nombre = 'Fiesta'): PedidoPlaylist => ({ id: 'x', hora: 1, nombre, temas })
export const plan = (p: PedidoPlaylist, revisados: (string | InboxResult)[] = [], bandeja: string | null = path.join(dir, 'Bandeja')) => {
  const rs = revisados.map((r) => (typeof r === 'string' ? revisado(r) : r))
  return planDePlaylist(p, req.match(entradasDe(lib.db, p, raiz)), { db: lib.db, raiz, resultados: rs, bandeja, archivos: (ids) => req.files(ids), lista: (r) => req.detail(r)?.items ?? [], pasar: (solo) => add.plan(rs, bandeja, solo) })
}
export const enPlaylist = (id: number) => pls.trackIds(id).map((f) => (lib.db.prepare('SELECT title FROM files WHERE id = ?').get(f) as { title: string }).title)

/** Una base y carpetas nuevas en cada prueba. */
export const preparar = () => {
  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-playlist-napia-'))
    fs.mkdirSync(M(), { recursive: true }); fs.mkdirSync(B(), { recursive: true })
    fs.writeFileSync(path.join(M(), 'viejo.mp3'), 'x')
    lib = new Library(path.join(dir, 'paila.db'), null)
    await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
    add = new InboxAdd(lib.db, { rootPath: raiz })
    pls = new Playlists(lib.db, rutaDe)
    wanted = new Wanted(lib.db)
    req = new Requests(lib.db, pls, wanted, rutaDe)
  })
  afterEach(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })
}
/** Pasa a tu música lo tildado (como la ventana) y lo lee, con esos tags. */
export const pasarTodo = async (v: PlanPlaylist, tags: Record<string, [string, string]>) => {
  const van = v.temas.filter((t) => t.donde === 'bandeja').map((t) => t.path!), d = armarPlaylist(lib.db, req, v, van)
  await add.apply(v.pasar, van)
  for (const x of v.pasar.items) tuyo(x.rel, ...tags[x.name])
  req.sync()
  return req.detail(d.id)!
}
export const renglones = (d: { items: { title: string; file: { rel: string } | null }[] }) => d.items.map((i) => [i.title, i.file && path.basename(i.file.rel)])
