// Lo que encontró la revisión en Windows del deshacer por partes (26/12): la firma del plan que no veía un cambio, una carpeta grande con
// letras que trababa la app, la base distinta del archivo después de deshacer (WAV y AIFF), un respaldo dañado que dejaba un tema sin
// poder deshacerse, y lo que hizo la persona que se va a la papelera sin avisar antes. Con archivos de verdad.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { transaction } from '@paila/core/db'
import { Planificador } from '@paila/core/deshacer-plan'
import { cosasHechas, lotesDe } from '@paila/core/deshacer-renglones'
import { probe } from '@paila/core/probe'
import { readTags, writeTags } from '@paila/core/tagio'
import type { PedidoDeshacer } from '@paila/shared/types'
import { armar, ffmpeg, ffprobe, foto, tono, type Bib } from './deshacer-borrado-base'

let b: Bib
afterEach(() => { vi.restoreAllMocks(); b.cerrar() })
const de = (id: number, kind: PedidoDeshacer['tanda']['kind'] = 'aplicar'): PedidoDeshacer => ({ tanda: { kind, id } })
const plan = (p: PedidoDeshacer) => b.hist.partes.plan(p)
const genero = (rel: string) => readTags(b.M(rel), { exact: true }).genre
const deltas = () => (b.lib.db.prepare('SELECT DISTINCT b.dir, f.path FROM backup_files f JOIN backups b ON b.id = f.backup_id').all() as { dir: string; path: string }[]).map((r) => path.join(r.dir, ...r.path.split('/')))
const jpg = (color: string) => { const f = path.join(b.dir, `${color}.jpg`); execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=32x32`, '-frames:v', '1', f]); return fs.readFileSync(f) }

describe('la firma: si algo de lo que se vio cambió, no se toca nada y vuelve el plan nuevo', () => {
  const dos = async () => { b = await armar({ copias: [] }); b.changes.stage([b.id('uno.mp3'), b.id('dos.mp3')], 'genre', 'Cumbia'); return de((await b.aplicar()).tanda) }
  it('la persona cambió uno de los dos: pasó de «vuelve» a «no se puede»', async () => {
    const p = await dos(), visto = plan(p)
    writeTags(b.M('Descargas/uno.mp3'), { genre: 'Suyo' })
    const antes = foto(b.M()), r = await b.hist.partes.deshacer(p, visto.firma)
    expect(r).toMatchObject({ done: 0, failed: [], cambio: { cambios: 1, noSePuede: [{ motivo: 'suyo', cambios: 1 }] } }); expect(foto(b.M())).toEqual(antes)
  })
  it('se perdieron los respaldos: ya no va a quedar byte a byte', async () => {
    const p = await dos(), visto = plan(p)
    for (const f of deltas()) fs.rmSync(f)
    expect((await b.hist.partes.deshacer(p, visto.firma)).cambio?.sinRespaldo).toBe(2); expect(genero('Descargas/uno.mp3')).toBe('Cumbia')
  })
  it('sigue sin poderse, por otra cosa', async () => {
    const p = await dos(); writeTags(b.M('Descargas/uno.mp3'), { genre: 'Suyo' })
    const visto = plan(p); fs.renameSync(b.M('Descargas/uno.mp3'), b.M('Descargas/otro.mp3'))
    expect((await b.hist.partes.deshacer(p, visto.firma)).cambio?.noSePuede.map((x) => x.motivo)).toEqual(['noEsta'])
  })
  it('sin cambios, la firma es la misma', async () => { const p = await dos(); expect(plan(p).firma).toBe(plan(p).firma) })
})

describe('una carpeta grande con letras', () => {
  /** `n` temas con su letra, y un .cue del disco, ya movidos juntos de «Viejo» a «Lejos». */
  const carpeta = async (n: number) => {
    b = await armar({ copias: [] }); fs.mkdirSync(b.M('Lejos'))
    const db = b.lib.db, f0 = db.prepare('SELECT * FROM files WHERE id = ?').get(b.id('uno.mp3')) as Record<string, unknown>, cols = Object.keys(f0).filter((c) => c !== 'id')
    const fila = db.prepare(`INSERT INTO files (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`), mov = db.prepare('INSERT INTO moves_log (batch_id, file_id, root_id, from_rel, to_rel, created_at) VALUES (77, ?, ?, ?, ?, ?)')
    let k = 0
    const mover = (id: number | null, nombre: string) => { fs.writeFileSync(b.M(`Lejos/${nombre}`), 'x'); mov.run(id, b.rootId, `Viejo/${nombre}`, `Lejos/${nombre}`, new Date(1.79e12 + k++).toISOString()) }
    transaction(db, () => {
      for (let i = 0; i < n; i++) { mover(Number(fila.run(...cols.map((c) => (c === 'rel_path' ? `Lejos/t${i}.mp3` : f0[c])) as never[]).lastInsertRowid), `t${i}.mp3`); mover(null, `t${i}.lrc`) }
      mover(null, 'disco.cue')
    })
    return cosasHechas(db)
  }
  it('el plan de 1.000 temas sale enseguida, y cada letra va con su tema', async () => {
    const filas = await carpeta(1000), t0 = performance.now(), p = plan(de(77, 'organizar'))
    expect(p).toMatchObject({ cambios: 1000, archivos: 2001, tambien: [], noSePuede: [] })
    const pl = new Planificador({ db: b.lib.db, rootPath: b.rootPath, covers: () => b.changes.covers }), lotes = lotesDe(b.lib.db, { kind: 'organizar', id: 77 })
    expect(pl.dependencias(pl.todas.filter((c) => lotes.some((l) => l.reg === c.reg && l.lote === c.lote))).size).toBe(2001) // lo que pide el Deshacer de siempre
    expect(performance.now() - t0).toBeLessThan(4000) // en la Mac, menos de medio segundo; antes no terminaba en un minuto
    const una = (n: string) => plan({ ...de(77, 'organizar'), cosas: [filas.find((x) => x.a === `Lejos/${n}`)!.clave] }).tambien.map((x) => [x.motivo, x.cambios])
    expect([una('t5.mp3'), una('t5.lrc'), una('disco.cue')]).toEqual([[['acompana', 1]], [['disco', 1]], [['acompana', 1000], ['disco', 1000]]])
  }, 60_000)
})

describe('la base queda como la leería el escaneo', () => {
  const COLS = 'artist, album_artist AS albumArtist, title, album, genre, track, year, kbps, duration, sample_rate AS sampleRate'
  const enBase = (id: number) => b.lib.db.prepare(`SELECT ${COLS} FROM files WHERE id = ?`).get(id) as Record<string, unknown>
  const delEscaneo = async (rel: string) => { const p = await probe(ffprobe, b.M(rel)) as unknown as Record<string, unknown>; return Object.fromEntries(Object.keys(enBase(1)).map((k) => [k, p[k]])) }
  const con = async (ext: string) => {
    b = await armar({ temas: [[`Descargas/uno.${ext}`, { artist: 'La Renga', title: 'Uno', album: 'Disco A', genre: 'Rock' }, 300]], copias: [] })
    const id = b.id(`uno.${ext}`), alPrincipio = enBase(id); b.changes.stage([id], 'genre', 'Cumbia')
    return { id, alPrincipio, rel: `Descargas/uno.${ext}`, tanda: (await b.aplicar()).tanda }
  }
  /** Otro programa lo guarda de nuevo con otro álbum. */
  const otroPrograma = (rel: string) => { const t = path.join(b.dir, `t${path.extname(rel)}`); execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', b.M(rel), '-c', 'copy', '-metadata', 'album=Suyo', t]); fs.copyFileSync(t, b.M(rel)) }
  it.each(['wav', 'aiff', 'mp3', 'flac'])('%s: otro programa cambió la fecha, o el álbum', async (ext) => {
    const { id, rel, tanda, alPrincipio } = await con(ext)
    fs.utimesSync(b.M(rel), 1.7e9, 1.7e9)
    expect((await b.hist.undo('aplicar', tanda)).failed).toEqual([])
    expect(enBase(id)).toEqual(await delEscaneo(rel)); expect(enBase(id)).toEqual(alPrincipio)
    b.changes.stage([id], 'title', 'Nuevo'); const otra = (await b.aplicar()).tanda; otroPrograma(rel)
    expect((await b.hist.undo('aplicar', otra)).failed).toEqual([])
    const f = enBase(id); expect(f).toEqual(await delEscaneo(rel)); if (ext !== 'aiff') expect(f).toMatchObject({ artist: 'La Renga', album: 'Suyo' }) // ffmpeg guarda un AIFF sin el artista
    await b.lib.scan(); expect(enBase(id)).toEqual(f)
  }, 30_000)
  it('si en ese momento no se puede leer, el próximo escaneo lo lee', async () => {
    const { id, rel, tanda } = await con('mp3')
    otroPrograma(rel); const lector = await import('@paila/core/probe')
    vi.spyOn(lector, 'findFfprobe').mockReturnValue(null)
    b.lib.db.exec('CREATE TEMP TRIGGER nada AFTER UPDATE ON files WHEN NEW.album = \'Suyo\' BEGIN SELECT RAISE(ABORT, \'no\'); END')
    await b.hist.undo('aplicar', tanda); b.lib.db.exec('DROP TRIGGER nada'); await b.lib.scan()
    expect(enBase(id)).toMatchObject({ album: 'Suyo', genre: 'Rock' })
  })
  it('el análisis sigue valiendo solo si el sonido es el mismo', async () => {
    const { id, rel, tanda } = await con('flac'), db = b.lib.db
    db.prepare("INSERT OR REPLACE INTO analysis (file_id, version, src_size, src_mtime, audio_md5, analyzed_at) SELECT id, 1, size, mtime, 'de otro sonido', '' FROM files WHERE id = ?").run(id)
    otroPrograma(rel); await b.hist.undo('aplicar', tanda)
    expect(db.prepare('SELECT a.src_size = f.size AS vale FROM analysis a JOIN files f ON f.id = a.file_id WHERE f.id = ?').get(id)).toEqual({ vale: 0 })
  })
})

describe('escribir un dato no da por bueno un análisis viejo', () => {
  const vale = (id: number) => (b.lib.db.prepare('SELECT a.src_size = f.size AND ABS(a.src_mtime - f.mtime) < 1 AS vale FROM analysis a JOIN files f ON f.id = a.file_id WHERE f.id = ?').get(id) as { vale: number }).vale
  it.each([['valía', false, 1], ['la persona cambió el sonido y PAILA escaneó sin analizar', true, 0]])('%s', async (_n, cambia, queda) => {
    b = await armar({ copias: [] }); const id = b.id('uno.mp3')
    b.lib.db.prepare("INSERT OR REPLACE INTO analysis (file_id, version, src_size, src_mtime, audio_md5, analyzed_at) SELECT id, 1, size, mtime, 'el de antes', '' FROM files WHERE id = ?").run(id)
    if (cambia) { tono(b.M('Descargas/uno.mp3'), { title: 'Uno', artist: 'La Renga' }, 1234); await b.lib.scan() }
    b.changes.stage([id], 'genre', 'Cumbia'); await b.aplicar()
    expect(vale(id)).toBe(queda)
  })
})

describe('un respaldo dañado es como uno que falta: vuelven los valores y se dice', () => {
  it.each<[string, (f: string) => void]>([
    ['cortado', (f) => fs.truncateSync(f, 200)], ['cortado al final', (f) => fs.truncateSync(f, fs.statSync(f).size - 1)], ['vacío', (f) => fs.truncateSync(f, 0)],
    ['con el encabezado roto', (f) => { const x = fs.readFileSync(f); x.fill(0x7b, 12, 60); fs.writeFileSync(f, x) }],
    ['con un largo imposible', (f) => { const x = fs.readFileSync(f), en = x.indexOf('{"v"'); x.writeUInt32LE(0xfffffff0, en - 4); fs.writeFileSync(f, x) }],
  ])('%s', async (_n, romper) => {
    b = await armar({ copias: [] }); b.changes.stage([b.id('uno.mp3')], 'genre', 'Cumbia')
    const p = de((await b.aplicar()).tanda)
    for (const f of deltas()) romper(f)
    const x = plan(p); expect(x).toMatchObject({ cambios: 1, noSePuede: [], sinRespaldo: 1 })
    expect(await b.hist.partes.deshacer(p, x.firma)).toMatchObject({ done: 1, failed: [], parecidos: 1 })
    expect(genero('Descargas/uno.mp3')).toBe('Rock'); expect(b.entrada(p.tanda.id).undone).toBe(true)
  })
})

describe('lo que hiciste encima y se va a la papelera, dicho antes', () => {
  const avisos = (p: PedidoDeshacer) => plan(p).aLaPapelera.map((x) => [x.motivo, x.cambios, x.ejemplos])
  const conCopia = async () => {
    b = await armar({ copias: [] }); const id = b.id('uno.mp3'), mejor = path.join(b.dir, 'mejor', 'uno.flac'); tono(mejor, { artist: 'La Renga', title: 'Uno' }, 300)
    return de((await b.replacer.replace(id, mejor, { tags: false, cover: false } as never)).replacementId, 'reemplazo')
  }
  /** La persona le cambia un dato, un rato después. */
  const cambiar = () => { const f = b.M('Descargas/uno.flac'); writeTags(f, { genre: 'Suyo' }); const s = Date.now() / 1000 + 60; fs.utimesSync(f, s, s) }
  it('una copia mejor que cambiaste, sin escanear y escaneada; y la firma lo mira', async () => {
    const p = await conCopia(); expect(avisos(p)).toEqual([])
    const visto = plan(p).firma; cambiar()
    expect(avisos(p)).toEqual([['copia', 1, ['uno.mp3']]]); await b.lib.scan(); expect(avisos(p)).toEqual([['copia', 1, ['uno.mp3']]])
    expect((await b.hist.partes.deshacer(p, visto)).cambio?.aLaPapelera[0].texto).toBe('Cambiaste 1 copia nueva después de que PAILA la puso: va a la papelera con tus cambios, y vuelve el archivo de antes')
    expect(await b.hist.partes.deshacer(p, plan(p).firma)).toMatchObject({ done: 1, failed: [] })
  })
  it('lo que le escribió PAILA a la copia no es tuyo, ni una fecha corrida por el disco', async () => {
    const p = await conCopia(), f = b.M('Descargas/uno.flac')
    b.changes.stage([b.id('uno.flac')], 'genre', 'De PAILA'); const t = (await b.aplicar()).tanda; expect(avisos(p)).toEqual([])
    const s = fs.statSync(f).mtimeMs / 1000; fs.utimesSync(f, s + 1.5, s + 1.5); await b.lib.scan(); expect(avisos(p)).toEqual([])
    await b.hist.undo('aplicar', t); await b.lib.scan(); expect(avisos(p)).toEqual([])
  })
  it('si solo cambió la fecha (una copia, una sincronización), no es tuyo: por dentro es la de PAILA', async () => {
    const p = await conCopia(), f = b.M('Descargas/uno.flac'), correr = () => { const s = Date.now() / 1000 + 90; fs.utimesSync(f, s, s) }
    correr(); expect(avisos(p)).toEqual([]); await b.lib.scan(); expect(avisos(p)).toEqual([])
    b.changes.stage([b.id('uno.flac')], 'genre', 'De PAILA'); await b.aplicar(); correr(); expect(avisos(p)).toEqual([])
    const x = fs.readFileSync(f); x.write('La Rengo', x.indexOf('La Renga')); fs.writeFileSync(f, x); correr(); expect(avisos(p)).toEqual([['copia', 1, ['uno.mp3']]]) // y con el mismo tamaño, sí
  })
  it('la cambiaste y después PAILA le escribió encima: tu cambio está abajo, y también se dice', async () => {
    const p = await conCopia(); cambiar(); await b.lib.scan()
    b.changes.stage([b.id('uno.flac')], 'genre', 'De PAILA'); await b.aplicar(); expect(avisos(p)).toEqual([['copia', 1, ['uno.mp3']]])
  })
  it('un reemplazo de antes, sin anotar cómo quedó: se dice solo si se ve', async () => {
    const p = await conCopia(); b.lib.db.exec("UPDATE replacements SET old_row = json_remove(old_row, '$.quedo')")
    expect(avisos(p)).toEqual([]); cambiar(); expect(avisos(p)).toHaveLength(1)
  })
  it('un cover.jpg tuyo, también si se fue con su disco; el de PAILA y el que ya estaba, no', async () => {
    b = await armar({ copias: [] }); const vieja = jpg('green'); fs.writeFileSync(b.M('Descargas/cover.jpg'), vieja)
    const id = b.id('uno.mp3'); b.changes.stage([id], 'folderCover', JSON.stringify({ mime: 'image/jpeg', ref: b.changes.covers.put(jpg('red')) }))
    const p = de((await b.aplicar()).tanda), f = b.M('Descargas/cover.jpg')
    expect(avisos(p)).toEqual([]); fs.writeFileSync(f, vieja); expect(avisos(p)).toEqual([]); fs.writeFileSync(f, jpg('blue')); expect(avisos(p)).toEqual([['tapa', 1, ['uno.mp3']]])
    const m = (n: string) => ({ fileId: b.id(n), rootId: b.rootId, from: `Descargas/${n}`, to: `Lejos/${n}` })
    await b.organizer.apply({ moves: [m('uno.mp3'), m('dos.mp3')], extras: [{ rootId: b.rootId, from: 'Descargas/cover.jpg', to: 'Lejos/cover.jpg' }], alreadyOk: 0, skipped: [], conflicts: 0, clashes: [] } as never)
    expect(avisos(p)).toEqual([['tapa', 1, ['uno.mp3']]])
  })
})

it('si nadie más lo tocó, deshacer un dato no lee el archivo de más (en Windows cada lectura cuesta)', async () => {
  b = await armar({ copias: [] }); b.changes.stage([b.id('uno.mp3')], 'genre', 'Cumbia'); const { tanda } = await b.aplicar(), abrir = vi.spyOn(fs, 'openSync')
  await b.hist.undo('aplicar', tanda)
  expect(abrir.mock.calls.length).toBeLessThanOrEqual(18) // Mac 15, Windows 17; con la comparación de más, 27 y 28; la 1.2.0, 14 y 15
})
