// Tests de Separar voz, lo que toca archivos (core/stems/separar.ts y correr.ts): a dónde va (adentro de tu Música, nunca en
// _PAILA), cómo se llaman (el BPM y el tono en el nombre, que es de donde los lee Producción), que el original quede igual, que
// la carpeta pase a Producción, el Historial con deshacer a la papelera, el modo "solo mirar", un corte en el medio, el
// buscador y la espera de una versión mejor. Con modelos de mentira (los de verdad se bajan aparte) y audio sintético.
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ScnetModel } from '@paila/core/stems/scnet'
import type { RoformerModel } from '@paila/core/stems/roformer'
import { RESTO } from '@paila/shared/stems-nombres'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { COMENTARIO, STEMS4_FOLDER, STEMS_FOLDER, STEMS_STAGING, StemsSeparate, bajaCalidad } from '@paila/core/stems/separar'
import { decodeStereo, separarArchivo } from '@paila/core/stems/correr'
import { sdr, type Stereo } from '@paila/core/analysis/stems'
import { djFromName } from '@paila/core/analysis/dj'
import { History, type HistoryDeps } from '@paila/core/history'
import { OpJournal } from '@paila/core/journal'
import { recover } from '@paila/core/recovery'
import { readTags, readComment } from '@paila/core/tagio'
import { trashUsage } from '@paila/core/purge'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
const md5 = (f: string) => crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex')

let dir: string, M: string, tema: string, lib: Library, s: StemsSeparate, hist: History, id: number
const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid && r.available)?.path ?? null
const sine = (out: string, hz: number, secs = 3, extra: string[] = []) => execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${hz}:duration=${secs}`, '-ac', '2', ...extra, out])

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-separar-'))
  M = path.join(dir, 'Música')
  fs.mkdirSync(path.join(M, 'Rock'), { recursive: true })
  fs.mkdirSync(path.join(M, 'Producción'), { recursive: true })
  tema = path.join(M, 'Rock', 'Sumo - Mejor no hablar.mp3')
  sine(tema, 440, 3, ['-metadata', 'artist=Sumo', '-metadata', 'title=Mejor no hablar (de ciertas cosas)', '-metadata', 'genre=Rock', '-b:a', '192k'])
  sine(path.join(M, 'Producción', 'Mejor no hablar loop.wav'), 220, 1)
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(M, [{ rel: '', kind: 'musica' }, { rel: 'Producción', kind: 'produccion' }])
  await lib.scan()
  s = new StemsSeparate({ db: lib.db, rootPath, roots: () => lib.roots(), setRule: (r, rel, k) => lib.setRule(r, rel, k) })
  hist = new History(lib.db, { rootPath, separar: s, improver: { batches: () => [] } } as unknown as HistoryDeps)
  id = (lib.db.prepare("SELECT id FROM files WHERE rel_path LIKE 'Rock/%'").get() as { id: number }).id
})
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

/** Lo que devolvería la separación: dos FLAC en la carpeta de trabajo. */
function separado() {
  const st = s.staging(s.destination())
  const staged = { acapella: path.join(st, 'acapella.flac'), instrumental: path.join(st, 'instrumental.flac') }
  sine(staged.acapella, 880); sine(staged.instrumental, 110)
  return { st, staged }
}

describe('a dónde va', () => {
  it('de fábrica, «Acapellas e instrumentales (PAILA)» en la carpeta de música; se puede elegir otra adentro de la Música', () => {
    expect(s.destination()).toMatchObject({ rel: STEMS_FOLDER, chosen: false, available: true })
    expect(s.choose(path.join(M, 'Rock', 'Acapellas')).rel).toBe('Rock/Acapellas')
    expect(() => s.choose(path.join(dir, 'afuera'))).toThrow()
    expect(() => s.choose(path.join(M, '_PAILA', 'x'))).toThrow()
    expect(s.choose(null)).toMatchObject({ rel: STEMS_FOLDER, chosen: false })
  })

  it('el nombre lleva BPM y tono (Producción los lee del nombre) y nunca pisa uno que ya está', () => {
    const t = { id, name: 'Sumo - Mejor no hablar', duration: 180, grade: null, bpm: 94.6, musicKey: 'Am' }
    const n = s.names(t, s.destination())
    expect(n.acapella).toBe(`${STEMS_FOLDER}/Sumo - Mejor no hablar (Acapella) 95 BPM Am.flac`)
    expect(djFromName(path.posix.basename(n.acapella!))).toMatchObject({ bpm: 95, key: 'Am' })
    fs.mkdirSync(path.join(M, STEMS_FOLDER), { recursive: true })
    fs.writeFileSync(path.join(M, ...n.instrumental!.split('/')), 'ocupado')
    expect(s.names(t, s.destination()).instrumental).toBe(`${STEMS_FOLDER}/Sumo - Mejor no hablar (Instrumental) 95 BPM Am (2).flac`)
    fs.rmSync(path.join(M, STEMS_FOLDER), { recursive: true })
  })
})

describe('guardar lo separado', () => {
  it('en modo "solo mirar" no escribe nada', async () => {
    const { st, staged } = separado()
    process.env.PAILA_SOLO_LECTURA = '1'
    try { await expect(s.place(id, staged)).rejects.toThrow(/solo para mirar/) } finally { delete process.env.PAILA_SOLO_LECTURA; s.dropStaging(st) }
  })

  it('va a su carpeta con los tags del original, el original queda igual, la carpeta pasa a Producción y queda en el Historial', async () => {
    const antes = md5(tema)
    const { st, staged } = separado()
    const r = await s.place(id, staged)
    s.dropStaging(st)
    expect(r.done).toBe(2)
    expect(md5(tema)).toBe(antes)
    const aca = path.join(M, ...r.rels.find((x) => x.includes('(Acapella)'))!.split('/'))
    expect(readTags(aca)).toMatchObject({ artist: 'Sumo', title: 'Mejor no hablar (de ciertas cosas) (Acapella)', genre: 'Rock' })
    expect(readComment(aca)).toMatch(/Separado por PAILA/)
    expect(fs.existsSync(path.join(M, ...STEMS_STAGING.split('/')))).toBe(false)
    expect(lib.roots()[0].rules).toContainEqual({ rel: STEMS_FOLDER, kind: 'produccion' })
    await lib.scan()
    const kinds = lib.db.prepare('SELECT kind FROM files WHERE rel_path LIKE ?').all(`${STEMS_FOLDER}/%`) as { kind: string }[]
    expect(kinds.map((k) => k.kind)).toEqual(['produccion', 'produccion'])
    const e = hist.list().find((h) => h.kind === 'separar')!
    expect(e).toMatchObject({ files: 2, canUndo: true, undone: false })
    expect(hist.detail('separar', e.id).rows.map((x) => x.before)).toEqual(['Sumo - Mejor no hablar.mp3', 'Sumo - Mejor no hablar.mp3'])
    expect(s.made()[0]).toMatchObject({ batch: e.id, source: 'Sumo - Mejor no hablar.mp3', available: true })
    // auditoría del 09/12: si esa carpeta se sacó de PAILA, no es un "Disco no conectado" (el disco está): se dice que la sacaste
    const rid = lib.roots()[0].id
    lib.db.prepare("UPDATE roots SET removed_at = '2026-12-09' WHERE id = ?").run(rid)
    expect(s.made()[0]).toMatchObject({ available: false, quitada: true })
    lib.db.prepare('UPDATE roots SET removed_at = NULL WHERE id = ?').run(rid)
    expect(s.made()[0].quitada).toBeUndefined()
  })

  it('deshacer manda los dos a la papelera de PAILA (con su nombre en la papelera) y deja de listarlos', async () => {
    const e = hist.list().find((h) => h.kind === 'separar' && !h.undone)!
    const u = await hist.undo('separar', e.id)
    expect(u).toMatchObject({ done: 2, failed: [] })
    expect(fs.readdirSync(path.join(M, STEMS_FOLDER))).toEqual([])
    expect(hist.list().find((h) => h.id === e.id)).toMatchObject({ undone: true, canUndo: false })
    expect(s.made()).toEqual([])
    const tanda = trashUsage(lib.db, () => lib.roots()).folders.find((f) => /_separado-\d+_/.test(f.folder))
    expect(tanda?.label).toMatch(/separaste/i)
  })

  it('si lo cambiaste después de separarlo, deshacer lo deja donde está', async () => {
    const { st, staged } = separado()
    const r = await s.place(id, staged)
    s.dropStaging(st)
    fs.appendFileSync(path.join(M, ...r.rels[0].split('/')), 'editado')
    const u = await hist.undo('separar', r.batch)
    expect(u.done).toBe(1)
    expect(u.failed.length).toBe(1)
    expect(fs.existsSync(path.join(M, ...r.rels[0].split('/')))).toBe(true)
  })

  it('un corte en el medio: lo que llegó se anota, lo que quedó en la carpeta de trabajo se saca', async () => {
    const { st, staged } = separado()
    const dst = (p: string) => path.join(M, STEMS_FOLDER, `Corte (${p}).flac`)
    fs.renameSync(staged.acapella, dst('Acapella')) // la acapella llegó; el instrumental no
    const j = new OpJournal(lib.db)
    const data = (part: string, p: string) => ({ batch: 77, sourceId: id, sourceRel: 'Rock/Sumo - Mejor no hablar.mp3', part, rootId: lib.roots()[0].id, rel: `${STEMS_FOLDER}/Corte (${p}).flac` })
    j.begin({ op: 'separar', rootId: null, src: staged.acapella, dst: dst('Acapella'), data: data('acapella', 'Acapella') })
    j.begin({ op: 'separar', rootId: null, src: staged.instrumental, dst: dst('Instrumental'), data: data('instrumental', 'Instrumental') })
    const rep = await recover(lib.db, { rootPath, ffmpeg })
    expect(rep.items.map((i) => i.result).sort()).toEqual(['completado', 'no-hecho'])
    expect(fs.existsSync(staged.instrumental)).toBe(false)
    expect(hist.detail('separar', 77).rows.map((x) => x.name)).toEqual(['Corte (Acapella).flac'])
    s.dropStaging(st)
  })
})

describe('separar en 4: cada tema en su subcarpeta', () => {
  it('«Artista - Título» con sus cuatro archivos (la cuarta parte se llama «Instrumentales»); si ya hay una, «(2)»', () => {
    const t = { id, name: 'Sumo - Mejor no hablar', duration: 180, grade: null, bpm: 94.6, musicKey: 'Am' }
    const partes = ['acapella', 'bateria', 'bajo', 'resto'] as const
    const n = s.names(t, s.destination(true), partes)
    expect(RESTO.es).toBe('Instrumentales')
    expect(n.resto).toBe(`${STEMS4_FOLDER}/Sumo - Mejor no hablar/Sumo - Mejor no hablar (Instrumentales) 95 BPM Am.flac`)
    expect(n.bateria).toBe(`${STEMS4_FOLDER}/Sumo - Mejor no hablar/Sumo - Mejor no hablar (Batería) 95 BPM Am.flac`)
    fs.mkdirSync(path.join(M, STEMS4_FOLDER, 'Sumo - Mejor no hablar'), { recursive: true })
    expect(s.names(t, s.destination(true), partes).acapella).toBe(`${STEMS4_FOLDER}/Sumo - Mejor no hablar (2)/Sumo - Mejor no hablar (Acapella) 95 BPM Am.flac`)
    fs.rmSync(path.join(M, STEMS4_FOLDER), { recursive: true })
    // voz e instrumental siguen sueltos en su carpeta
    expect(s.names(t, s.destination()).acapella).toBe(`${STEMS_FOLDER}/Sumo - Mejor no hablar (Acapella) 95 BPM Am.flac`)
  })
  it('se guarda ahí, el Historial lo dice en 4 y deshacer saca también la subcarpeta vacía', async () => {
    const st = s.staging(s.destination(true))
    const staged = Object.fromEntries((['acapella', 'bateria', 'bajo', 'resto'] as const).map((p, i) => [p, path.join(st, `${p}.flac`)]))
    Object.values(staged).forEach((f, i) => sine(f, 220 * (i + 1)))
    const r = await s.place(id, staged, 'cuatro')
    s.dropStaging(st)
    expect(r.done).toBe(4)
    expect(new Set(r.rels.map((x) => path.posix.dirname(x)))).toEqual(new Set([`${STEMS4_FOLDER}/Sumo - Mejor no hablar (de ciertas cosas)`]))
    expect(readComment(path.join(M, ...r.rels[0].split('/')))).toBe(COMENTARIO.cuatro)
    const e = hist.list().find((h) => h.kind === 'separar' && h.id === r.batch)!
    expect(e.summary).toMatch(/voz, batería, bajo e instrumentales/)
    expect((await hist.undo('separar', r.batch)).done).toBe(4)
    expect(fs.readdirSync(path.join(M, STEMS4_FOLDER))).toEqual([])
  })
})

describe('elegir temas', () => {
  it('el buscador encuentra sin acentos ni mayúsculas, y no busca en Producción', () => {
    expect(s.buscar('MEJOR hablar').map((t) => t.name)).toEqual(['Sumo - Mejor no hablar (de ciertas cosas)'])
    expect(s.buscar('loop')).toEqual([])
    expect(s.buscar('   ')).toEqual([])
  })

  it('"Buscar uno mejor": queda esperando hasta que se separe o se saque', () => {
    s.esperar([id, id])
    expect(s.esperando().map((t) => t.id)).toEqual([id])
    s.dejarDeEsperar(id)
    expect(s.esperando()).toEqual([])
  })
})

describe('el aviso de baja calidad', () => {
  it('avisa en D y F (desde un MP3 de 128, también inflado a 320) y no en A, B ni C (un MP3 de 192 separa igual que el FLAC)', () => {
    expect(['A+', 'A', 'B', 'C', 'D', 'F', null].map((g) => bajaCalidad(g))).toEqual([false, false, false, false, true, true, false])
  })
  it('con "Cuenta como mala desde" en B o C igual avisa solo en D y F (separa igual); con "solo F", solo en F', () => {
    const notas = ['A+', 'A', 'B', 'C', 'D', 'F']
    expect(notas.filter((g) => bajaCalidad(g, 'B'))).toEqual(['D', 'F'])
    expect(notas.filter((g) => bajaCalidad(g, 'C'))).toEqual(['D', 'F'])
    expect(notas.filter((g) => bajaCalidad(g, 'F'))).toEqual(['F'])
  })
})

/** SCNet de mentira: la STFT de entrada [1, 4, F, T] va a las partes de `reparto` (batería, bajo, resto, voz), multiplicada por su peso. */
const scnetFalso = (reparto: number[]): ScnetModel => async (spec) => {
  const o = new Float32Array(4 * spec.length)
  reparto.forEach((w, p) => { for (let i = 0; i < spec.length; i++) o[p * spec.length + i] = spec[i] * w })
  return o
}
/** BS-RoFormer de mentira: devuelve la STFT de entrada como la voz (todo es voz). */
const roformerFalso: RoformerModel = async (spec) => Float32Array.from(spec)
const sumaDe = (partes: Stereo[], n: number) => [0, 1].map((ch) => { const s = new Float32Array(n); for (const p of partes) for (let i = 0; i < n; i++) s[i] += p[ch][i]; return s }) as Stereo
const corte = (x: Stereo, n: number): Stereo => [x[0].subarray(0, n), x[1].subarray(0, n)]

describe('el trabajo pesado (con modelos de mentira)', () => {
  it('Separar voz (SCNet): la acapella es la voz y el instrumental, batería + bajo + resto; juntos dan el tema, en FLAC de 24 bits', async () => {
    const out = path.join(dir, 'salida')
    const salidas = { acapella: path.join(out, 'v.flac'), instrumental: path.join(out, 'i.flac') }
    const r = await separarArchivo({ file: tema, modo: 'voz', salidas, dir: '', ffmpeg, threads: 1 }, scnetFalso([0.1, 0.2, 0.3, 0.4]))
    expect(r.seconds).toBeGreaterThan(2.9)
    const [orig, voz, inst] = await Promise.all([tema, salidas.acapella, salidas.instrumental].map((f) => decodeStereo(ffmpeg, f)))
    const n = Math.min(orig[0].length, voz[0].length, inst[0].length)
    expect(sdr(corte(orig, n), sumaDe([voz, inst], n))).toBeGreaterThan(25)
    // el instrumental es 6/10 del tema (batería, bajo y resto), la voz 4/10
    const e = (x: Float32Array) => x.subarray(0, n).reduce((t, v) => t + v * v, 0)
    expect(Math.sqrt(e(inst[0]) / e(orig[0]))).toBeCloseTo(0.6, 1)
    expect(execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_name,bits_per_raw_sample', '-of', 'csv=p=0', salidas.acapella], { encoding: 'utf8' }).trim()).toBe('flac,24')
  })
  it('la opción lenta (BS-RoFormer): con un modelo que dice que todo es voz, la acapella es el tema y el instrumental, silencio', async () => {
    const out = path.join(dir, 'salida-lenta')
    const salidas = { acapella: path.join(out, 'v.flac'), instrumental: path.join(out, 'i.flac') }
    await separarArchivo({ file: tema, modo: 'vozmax', salidas, dir: '', ffmpeg, threads: 1 }, roformerFalso)
    const [orig, voz, inst] = await Promise.all([tema, salidas.acapella, salidas.instrumental].map((f) => decodeStereo(ffmpeg, f)))
    const n = Math.min(orig[0].length, voz[0].length)
    expect(sdr(corte(orig, n), corte(voz, n))).toBeGreaterThan(25)
    expect(inst[0].subarray(0, n).reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThan(0.01)
  })
  it('en 4 (SCNet): escribe voz, batería, bajo e instrumentales; con la limpieza del bajo (prendida de fábrica) la suma sigue dando el tema', async () => {
    const out = path.join(dir, 'salida4')
    const salidas = { acapella: path.join(out, 'voz.flac'), bateria: path.join(out, 'bat.flac'), bajo: path.join(out, 'bajo.flac'), resto: path.join(out, 'resto.flac') }
    await separarArchivo({ file: tema, modo: 'cuatro', salidas, dir: '', ffmpeg, threads: 1 }, scnetFalso([0.25, 0.25, 0.25, 0.25]))
    const orig = await decodeStereo(ffmpeg, tema)
    const partes = await Promise.all(Object.values(salidas).map((f) => decodeStereo(ffmpeg, f)))
    const n = Math.min(orig[0].length, ...partes.map((p) => p[0].length))
    expect(sdr(corte(orig, n), sumaDe(partes, n))).toBeGreaterThan(25)
    // el tema es un tono de 440 Hz, cerca del corte (800 Hz): el bajo pierde un poco y el resto («instrumentales») lo gana
    const e = (x: Float32Array) => x.reduce((t, v) => t + v * v, 0)
    expect(e(partes[2][0]) / e(partes[1][0])).toBeLessThan(0.99)
    expect(e(partes[3][0])).toBeGreaterThan(e(partes[1][0]))
  })
  it('en 4 sin la limpieza: las cuatro partes salen como las da el modelo', async () => {
    const out = path.join(dir, 'salida4s')
    const salidas = { acapella: path.join(out, 'voz.flac'), bateria: path.join(out, 'bat.flac'), bajo: path.join(out, 'bajo.flac'), resto: path.join(out, 'resto.flac') }
    await separarArchivo({ file: tema, modo: 'cuatro', salidas, dir: '', ffmpeg, threads: 1, limpiarBajo: false }, scnetFalso([0.25, 0.25, 0.25, 0.25]))
    const partes = await Promise.all(Object.values(salidas).map((f) => decodeStereo(ffmpeg, f)))
    const e = (x: Float32Array) => x.reduce((t, v) => t + v * v, 0)
    expect(e(partes[2][0]) / e(partes[1][0])).toBeCloseTo(1, 2)
  })
})

describe('a dónde va lo separado con dos carpetas de música', () => {
  it('a la carpeta del tema si está conectada; si no, a la primera conectada (con F: desenchufado se podía separar nada, 31/10)', () => {
    const roots = [{ id: 1, path: 'F:\Música', available: false, rules: [] }, { id: 2, path: 'C:\Temas', available: true, rules: [] }] as unknown as ReturnType<Library['roots']>
    const st = new StemsSeparate({ db: lib.db, rootPath: () => null, roots: () => roots, setRule: () => {} })
    expect(st.destination(false, 2)).toMatchObject({ rootId: 2, available: true, rel: STEMS_FOLDER })
    expect(st.destination(true)).toMatchObject({ rootId: 2, available: true, rel: STEMS4_FOLDER })
    expect(st.destination(false, 1)).toMatchObject({ rootId: 2, available: true })
  })
})
