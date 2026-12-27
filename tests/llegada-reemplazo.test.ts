// La carpeta de NAPIA adentro de tu música y vigilada por la Bandeja, con audio de verdad (generado): lo que tests/llegada-regla.test.ts
// no puede probar con archivos de mentira. Una biblioteca con playlist, análisis e historial no pierde nada al prender la Bandeja
// y escanear dos veces; una copia mejor que llega ahí adentro reemplaza con sus tags y su playlist, y la usada no entra como
// música; un tema renombrado a mano adentro se reconecta por la duración o por el sonido (con su playlist y su análisis); y lo
// que volvió con «Deshacer» de «Pasar a tu Música» no se reconecta aunque dure y pese igual: es una llegada otra vez.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { visible } from '@paila/core/db'
import { findFfprobe, probe } from '@paila/core/probe'
import { Inbox } from '@paila/core/inbox'
import { Wanted } from '@paila/core/wanted'
import { InboxFlow, USED_DIR } from '@paila/core/inboxflow'
import { InboxAdd, RECEIVED_DIR } from '@paila/core/inboxadd'
import { Replacer, describeCandidate } from '@paila/core/replace'
import { Playlists } from '@paila/core/playlists'
import { carpetasDe, ponerBandeja } from '@paila/core/llegada'
import { analyzeFile, analyzePrints } from '@paila/core/analysis/analyze'
import type { AnalysisRunner } from '@paila/core/analysis/pool'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
const real: AnalysisRunner = { full: analyzeFile, prints: analyzePrints }
const SONG = [
  "0.3*sin(2*PI*(220+110*gte(mod(t,4),2))*t)+0.2*sin(2*PI*330*t)*lt(mod(t,3),1.5)+0.1*sin(2*PI*523*t)*gte(mod(t,5),2.5)",
  "0.3*sin(2*PI*(294+98*gte(mod(t,3),1))*t)+0.2*sin(2*PI*370*t)*lt(mod(t,2),1)+0.1*sin(2*PI*440*t)*gte(mod(t,7),3)",
  "0.3*sin(2*PI*(196+65*gte(mod(t,5),2))*t)+0.2*sin(2*PI*247*t)*lt(mod(t,2.5),1)+0.15*sin(2*PI*392*t)*gte(mod(t,3),1.5)",
  "0.3*sin(2*PI*(165+55*gte(mod(t,6),3))*t)+0.2*sin(2*PI*277*t)*lt(mod(t,4),2)+0.15*sin(2*PI*466*t)*gte(mod(t,2),1)",
]
let dir: string, lib: Library, inbox: Inbox, flow: InboxFlow, add: InboxAdd, replacer: Replacer, playlists: Playlists, fiesta: number
const M = (rel = '') => path.join(dir, 'M', ...rel.split('/').filter(Boolean))
const N = (rel = '') => M(`NAPIA/${rel}`)
const B = (rel = '') => path.join(dir, 'Bandeja', ...rel.split('/').filter(Boolean))
const DOS = 'NAPIA/lista/Los Dos - Dos.mp3', UNO = 'NAPIA/lista/Los Uno - Uno.flac', UNO_MALO = 'NAPIA/lista/descartados/Los Uno - Uno.mp3', TRES = 'Rock/tres.mp3'
const ff = (...args: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...args])
const master = (i: number) => {
  const out = path.join(dir, 'src', `${i}.flac`)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  ff('-f', 'lavfi', '-i', `aevalsrc='${SONG[i]}':s=44100:d=30`, '-f', 'lavfi', '-i', 'anoisesrc=d=30:c=pink:a=0.08:s=7:r=44100', '-filter_complex', 'amix=inputs=2:normalize=0', '-ac', '2', '-sample_fmt', 's16', out)
  return out
}
const derive = (src: string, out: string, args: string[], meta: Record<string, string> = {}) => {
  fs.mkdirSync(path.dirname(out), { recursive: true })
  ff('-i', src, '-map_metadata', '-1', ...args, ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), out)
}
const idDe = (rel: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number } | undefined)?.id
const relDe = (id: number) => (lib.db.prepare('SELECT rel_path AS rel FROM files WHERE id = ?').get(id) as { rel: string }).rel
const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid && r.available)?.path ?? null
const visibles = () => (lib.db.prepare(`SELECT rel_path AS rel FROM files WHERE ${visible()} ORDER BY rel_path`).all() as { rel: string }[]).map((r) => r.rel)
const escanear = async () => { const s = await lib.scan(); inbox.llegadas.olvidar(); return s }
/** Todo lo que PAILA sabe de cada tema: las filas, la playlist, el análisis y el historial de reemplazos. */
const foto = () => ({
  filas: lib.db.prepare('SELECT id, rel_path AS rel, missing_at AS falta, trashed_at AS papelera, excluded_at AS excluido FROM files ORDER BY id').all(),
  lista: playlists.trackIds(fiesta),
  analisis: lib.db.prepare('SELECT file_id AS id, grade, audio_md5 AS md5 FROM analysis ORDER BY file_id').all(),
  historial: replacer.list().map((r) => r.id),
})
const sinPerder = () => expect(lib.db.prepare('SELECT COUNT(*) AS n FROM files WHERE missing_at IS NOT NULL AND trashed_at IS NULL').get()).toEqual({ n: 0 })

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-llegada-audio-'))
  const m = [0, 1, 2, 3].map(master)
  // NAPIA bajó adentro de tu música y el escaneo ya lo sumó todo, también una copia que NAPIA había descartado
  derive(m[0], M(UNO), [], { artist: 'Los Uno', title: 'Uno' })
  derive(m[0], M(UNO_MALO), ['-b:a', '96k'], { artist: 'Los Uno', title: 'Uno' })
  derive(m[1], M(DOS), ['-b:a', '128k'], { artist: 'Los Dos', title: 'Dos' })
  derive(m[2], M(TRES), ['-b:a', '96k'], { artist: 'Los Tres', title: 'Tres' })
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  await lib.analyze(real, ffmpeg, 2)
  const wanted = new Wanted(lib.db)
  replacer = new Replacer(lib.db, rootPath, ffprobe, ffmpeg)
  add = new InboxAdd(lib.db, { rootPath })
  inbox = new Inbox(lib.db, ffprobe, path.join(dir, 'work'), ffmpeg, wanted, rootPath)
  flow = new InboxFlow(lib.db, inbox, wanted, replacer, { ffprobe, describe: (f) => describeCandidate(real, ffprobe, ffmpeg, f), inRekordbox: () => [] })
  playlists = new Playlists(lib.db, (i) => lib.trackPath(i))
  fiesta = playlists.create('Fiesta')
  playlists.addTracks(fiesta, [idDe(DOS)!, idDe(UNO)!, idDe(UNO_MALO)!, idDe(TRES)!])
  // el historial: un reemplazo de antes, con la Bandeja de afuera
  derive(m[2], B('Los Tres - Tres.flac'), [])
  await flow.evaluate(B('Los Tres - Tres.flac'))
  expect(await flow.apply(B(), flow.plan(B()))).toEqual({ replaced: 1, rejected: 0, failed: [] })
  await lib.scan()
  await lib.analyze(real, ffmpeg, 2)
  // lo que va a llegar después
  derive(m[1], path.join(dir, 'llegan', 'Los Dos - Dos.flac'), [])
  derive(m[3], path.join(dir, 'llegan', 'Los Cuatro - Cuatro.flac'), [], { artist: 'Los Cuatro', title: 'Cuatro' })
}, 300_000)
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })
const llega = (nombre: string, rel: string) => { fs.mkdirSync(path.dirname(N(rel)), { recursive: true }); fs.copyFileSync(path.join(dir, 'llegan', nombre), N(rel)) }

describe('una biblioteca con playlist, análisis e historial, y la carpeta de NAPIA adentro', () => {
  it('prender la Bandeja y escanear dos veces deja todo igual: las filas, la playlist, el análisis y el historial', async () => {
    const antes = foto()
    expect(antes.filas).toHaveLength(4)
    expect([antes.lista.length, antes.analisis.length, antes.historial.length]).toEqual([4, 4, 1])
    ponerBandeja(lib.db, N(), carpetasDe(lib.roots()))
    inbox.llegadas.olvidar()
    for (let i = 0; i < 2; i++) expect((await escanear()).removed).toBe(0)
    expect(foto()).toEqual(antes)
    sinPerder()
    expect(flow.results(N())).toEqual([]) // y la Bandeja no toma por llegada ningún tema tuyo
  })

  it('llega una copia mejor: el escaneo no la suma; reemplaza con sus tags y su playlist; la usada no entra como música', async () => {
    llega('Los Dos - Dos.flac', 'otra/Los Dos - Dos.flac')
    const antes = visibles()
    await escanear()
    expect(visibles()).toEqual(antes)
    const dos = idDe(DOS)!
    const r = await flow.revisar(N('otra/Los Dos - Dos.flac'))
    expect([r!.decision, r!.match?.fileId]).toEqual(['reemplazar', dos])
    expect(await flow.apply(N(), flow.plan(N()))).toEqual({ replaced: 1, rejected: 0, failed: [] })
    expect(relDe(dos)).toBe('NAPIA/lista/Los Dos - Dos.flac')
    expect(await probe(ffprobe, M(relDe(dos)))).toMatchObject({ artist: 'Los Dos', title: 'Dos', codec: 'flac' })
    expect(playlists.trackIds(fiesta)).toContain(dos)
    expect(fs.readdirSync(N(USED_DIR))).toEqual(['Los Dos - Dos.flac'])
    await escanear()
    expect(visibles()).toEqual(antes.map((x) => (x === DOS ? 'NAPIA/lista/Los Dos - Dos.flac' : x)).sort())
    expect(idDe(`NAPIA/${USED_DIR}/Los Dos - Dos.flac`)).toBeUndefined()
    sinPerder()
    // y se deshace como siempre: vuelve el mp3, con su fila
    replacer.undo(replacer.list().find((x) => x.fileId === dos)!.id)
    await escanear()
    expect([relDe(dos), fs.existsSync(M(DOS))]).toEqual([DOS, true])
    expect(visibles()).toEqual(antes)
    sinPerder()
  })

  it('un tema renombrado a mano adentro se reconecta: por el tamaño y la duración, o por el sonido si otro programa le cambió los tags', async () => {
    const uno = idDe(UNO)!, md5 = (lib.db.prepare('SELECT audio_md5 AS md5 FROM analysis WHERE file_id = ?').get(uno) as { md5: string }).md5
    fs.renameSync(M(UNO), N('lista/renombrado a mano.flac'))
    let s = await escanear()
    expect([relDe(uno), s.removed, visibles().includes('NAPIA/lista/renombrado a mano.flac')]).toEqual(['NAPIA/lista/renombrado a mano.flac', 0, true])
    sinPerder()
    // otro programa le escribe un tag (otro tamaño) y lo guarda con otro nombre: es el mismo sonido
    ff('-i', N('lista/renombrado a mano.flac'), '-c:a', 'copy', '-metadata', 'comment=tocado por otro programa', N('lista/y retagueado.flac'))
    fs.rmSync(N('lista/renombrado a mano.flac'))
    s = await escanear()
    expect(relDe(uno)).toBe('NAPIA/lista/y retagueado.flac')
    sinPerder()
    expect(playlists.trackIds(fiesta)).toContain(uno)
    expect(lib.db.prepare('SELECT audio_md5 AS md5 FROM analysis WHERE file_id = ?').get(uno)).toEqual({ md5 })
    expect(flow.results(N())).toEqual([]) // sigue siendo un tema tuyo: la Bandeja no lo toma
  })

  it('la fila no salta a una copia de igual nombre, tamaño y fecha: ni a la usada de un reemplazo, ni a la que espera en la Bandeja', async () => {
    const uno = idDe('NAPIA/lista/y retagueado.flac')!, tres = idDe('Rock/tres.flac')!, cuantas = foto().filas.length
    const copiar = (de: string, a: string) => { fs.mkdirSync(path.dirname(M(a)), { recursive: true }); fs.copyFileSync(M(de), M(a)); const st = fs.statSync(M(de)); fs.utimesSync(M(a), st.atime, st.mtime) }
    // A: en `usados` quedó una copia con el nombre del tema, y el tema se renombra a mano
    copiar('NAPIA/lista/y retagueado.flac', `NAPIA/${USED_DIR}/y retagueado.flac`)
    fs.renameSync(N('lista/y retagueado.flac'), N('lista/uno otra vez.flac'))
    // B: una copia exacta espera en la Bandeja, y el original de tu música se renombra a mano
    copiar('Rock/tres.flac', 'NAPIA/tres.flac')
    fs.renameSync(M('Rock/tres.flac'), M('Rock/tres renombrado.flac'))
    for (let i = 0; i < 2; i++) await escanear()
    expect([relDe(uno), relDe(tres)]).toEqual(['NAPIA/lista/uno otra vez.flac', 'Rock/tres renombrado.flac'])
    expect(foto().filas).toHaveLength(cuantas) // nadie entró como tema nuevo, sin historia
    sinPerder()
    expect(playlists.trackIds(fiesta)).toEqual(expect.arrayContaining([uno, tres]))
    expect(replacer.list().map((r) => r.fileId)).toContain(tres)
  })

  it('llega un tema nuevo, pasa a tu Música y se deshace: vuelve como llegada, aunque pese y dure igual que la fila que quedó', async () => {
    llega('Los Cuatro - Cuatro.flac', 'lista/Los Cuatro - Cuatro.flac')
    const antes = visibles()
    await escanear()
    expect(visibles()).toEqual(antes)
    const r = await flow.revisar(N('lista/Los Cuatro - Cuatro.flac'))
    expect(r!.decision).toBe('sin-pareja')
    const plan = add.plan(flow.results(N()), N())
    expect(plan.items.map((x) => x.rel)).toEqual([`${RECEIVED_DIR}/Los Cuatro - Cuatro.flac`])
    const p = await add.apply(plan, plan.items.map((x) => x.path))
    expect(p).toMatchObject({ added: 1, failed: [] })
    await escanear()
    await lib.analyze(real, ffmpeg, 2)
    const cuatro = idDe(`${RECEIVED_DIR}/Los Cuatro - Cuatro.flac`)!
    expect(add.temasDeTanda(p.batch)).toEqual([cuatro])
    expect(await add.undo(p.batch)).toEqual({ done: 1, failed: [] })
    for (let i = 0; i < 2; i++) await escanear()
    expect(relDe(cuatro)).toBe(`${RECEIVED_DIR}/Los Cuatro - Cuatro.flac`) // la fila quedó donde estaba, como desaparecida
    expect(idDe('NAPIA/lista/Los Cuatro - Cuatro.flac')).toBeUndefined()
    expect(visibles()).toEqual(antes)
    expect((await flow.revisar(N('lista/Los Cuatro - Cuatro.flac')))!.decision).toBe('sin-pareja')
    expect(add.plan(flow.results(N()), N()).items.map((x) => x.name)).toEqual(['Los Cuatro - Cuatro.flac'])
  })

  it('al final, cada audio está de un solo lado: tema de tu música, llegada en la Bandeja o canasto', async () => {
    const lista = await inbox.expand([N()]), conFila = new Set(visibles())
    const todos = (fs.readdirSync(M(), { recursive: true }) as string[]).map((f) => f.split(path.sep).join('/')).filter((f) => /\.(mp3|flac)$/.test(f) && !f.startsWith('_PAILA/'))
    const lado: Record<string, string> = {}
    for (const rel of todos) {
      const fila = conFila.has(rel), llegada = lista.includes(M(rel)) && (await flow.revisar(M(rel))) !== null, canasto = inbox.llegadas.apartado(M(rel))
      lado[rel] = [fila && 'tuyo', llegada && 'llegada', !fila && canasto && 'canasto'].filter(Boolean).join('+') || 'nadie'
    }
    expect(lado).toEqual({
      'NAPIA/lista/Los Cuatro - Cuatro.flac': 'llegada', [DOS]: 'tuyo', [UNO_MALO]: 'tuyo', 'NAPIA/lista/uno otra vez.flac': 'tuyo',
      [`NAPIA/${USED_DIR}/Los Dos - Dos.flac`]: 'canasto', [`NAPIA/${USED_DIR}/y retagueado.flac`]: 'canasto', 'NAPIA/tres.flac': 'llegada', 'Rock/tres renombrado.flac': 'tuyo',
    })
  })
})
