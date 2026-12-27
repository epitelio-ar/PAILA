// Un archivo que promete más sonido del que tiene (core/analysis/cortado.ts): se marca como dañado y no le gana a ninguna copia. Los enteros, los
// que se grabaron en vivo (dicen 0 o el máximo) y los de otros programas, no. Con archivos de ffmpeg cortados por la mitad.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { analyzeFile } from '@paila/core/analysis/analyze'
import { cortado } from '@paila/core/analysis/cortado'
import { grade } from '@paila/core/analysis/grade'
import { clearlyBetter } from '@paila/core/better'
import { revisarCortados } from '@paila/core/cortados-viejos'
import { pickKeeper } from '@paila/core/dupkeeper'
import { revisarArchivo } from '@paila/core/sockseek/calidad'
import { armar, ffmpeg, ffprobe, type Bib } from './deshacer-borrado-base'

let b: Bib
afterEach(() => { b?.cerrar(); b = null! })
const nada = async () => { b = await armar({ temas: [], copias: [] }) }
/** 12 segundos de ruido (siempre el mismo): así cada formato pesa parejo de punta a punta. */
const hacer = (nombre: string, args: string[] = []) => { const f = path.join(b.dir, nombre); execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anoisesrc=d=12:a=0.3:seed=7', '-ac', '2', ...args, f]); return f }
const mitad = (f: string, parte = 0.5) => { fs.truncateSync(f, Math.round(fs.statSync(f).size * parte)); return f }
const CASOS: [string, string[]][] = [
  ['a.wav', []], ['b.wav', ['-c:a', 'pcm_s24le', '-ar', '96000']], ['c.aiff', []], ['d.flac', []], ['e.flac', ['-sample_fmt', 's32', '-ar', '96000', '-compression_level', '12']],
  ['f.mp3', ['-b:a', '320k']], ['g.mp3', ['-q:a', '2']], ['h.mp3', ['-b:a', '64k', '-ar', '22050', '-ac', '1']],
]

describe('lo que promete el encabezado', () => {
  it.each(CASOS)('%s: entero no le falta nada; por la mitad, sí', async (n, args) => {
    await nada(); const f = hacer(n, args)
    expect(cortado(f)).toBeNull()
    const r = cortado(mitad(f))!
    expect(r.promete).toBeCloseTo(12, 0); expect(Math.abs(r.tiene - 6)).toBeLessThan(0.7)
  })
  it('un FLAC cortado en cualquier lado: la cuenta no se corre', async () => {
    await nada(); const f = hacer('z.flac'), todo = fs.readFileSync(f)
    for (let i = 1; i < 40; i++) { fs.writeFileSync(f, todo.subarray(0, Math.round((todo.length * i) / 45))); expect(Math.abs(cortado(f)!.tiene - (12 * i) / 45)).toBeLessThan(0.35) }
  })
  it('los grabados en vivo o escritos a un caño (0 o el máximo) no están cortados', async () => {
    await nada()
    for (const [n, args] of [['v.wav', ['-f', 'wav']], ['v.flac', ['-f', 'flac']], ['v.mp3', ['-f', 'mp3']]] as const) {
      const f = path.join(b.dir, n); fs.writeFileSync(f, execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'anoisesrc=d=3', ...args, '-'], { maxBuffer: 1e8 }))
      expect([n, cortado(f)]).toEqual([n, null])
    }
    const f = hacer('x.wav'), x = fs.readFileSync(f), en = x.indexOf('data') + 4
    for (const v of [0, 0xffffffff, 0x7fffffff, 0x80000000]) { x.writeUInt32LE(v, en); fs.writeFileSync(f, x); expect([v, cortado(f)]).toEqual([v, null]) }
  })
  it('un MP3 sano, recortado con un editor que deja la cabecera vieja: termina en un cuadro entero y no se marca', async () => {
    await nada()
    for (const [n, args] of [['r.mp3', ['-b:a', '192k', '-ar', '44100']], ['q.mp3', ['-q:a', '2', '-ar', '44100']], ['m.mp3', ['-b:a', '64k', '-ar', '22050', '-ac', '1']]] as const) {
      const f = hacer(n, [...args]), x = fs.readFileSync(f), kb = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], kb2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
      let p = x.indexOf(Buffer.from(n === 'm.mp3' ? [0xff, 0xf3] : [0xff, 0xfb])); const mitadDe = x.length / 2
      while (p < mitadDe) p += n === 'm.mp3' ? Math.floor((72000 * kb2[x[p + 2] >> 4]) / 22050) + ((x[p + 2] >> 1) & 1) : Math.floor((144000 * kb[x[p + 2] >> 4]) / 44100) + ((x[p + 2] >> 1) & 1)
      fs.writeFileSync(f, x.subarray(0, p)); expect([n, cortado(f)]).toEqual([n, null])
      fs.writeFileSync(f, Buffer.concat([x.subarray(0, p), Buffer.from(`TAG${' '.repeat(125)}`)])); expect([n, cortado(f)]).toEqual([n, null])
      fs.writeFileSync(f, x.subarray(0, p + 50)); expect([n, cortado(f)]).toEqual([n, expect.anything()]) // y ese, con medio cuadro más, sí
    }
  })
  it('un MP3 sin la cabecera, uno con tags al final, y un archivo que no es lo que dice: no se sabe, y no se marca', async () => {
    await nada()
    expect(cortado(mitad(hacer('s.mp3', ['-write_xing', '0'])))).toBeNull()
    const f = hacer('t.mp3'); fs.appendFileSync(f, `TAG${' '.repeat(125)}`); expect(cortado(f)).toBeNull()
    const g = path.join(b.dir, 'n.flac'); fs.writeFileSync(g, 'nada'); expect(cortado(g)).toBeNull()
  })
})

describe('la nota y las copias', () => {
  const nota = async (f: string, ext: string) => {
    const info = { codec: null, ext, lossless: ext !== 'mp3', kbps: 320, sampleRate: 44100, bits: 16, channels: 2 }
    return grade(info, await analyzeFile({ ffmpeg, file: f, ...info, duration: 12, withDj: false, withPrints: false } as never))
  }
  it('un WAV por la mitad: F, dañado, y dice cuánto prometía y cuánto tiene', async () => {
    await nada(); const f = hacer('a.wav')
    expect((await nota(f, 'wav')).flags).not.toContain('damaged')
    const v = await nota(mitad(f), 'wav')
    expect([v.grade, v.flags]).toEqual(['F', expect.arrayContaining(['damaged', 'cortado'])])
    expect(v.why).toContain('Dice durar 0:12 y tiene 0:06 de sonido: el archivo está dañado o cortado.')
    expect(await revisarArchivo(f, {} as never, { ffmpeg, ffprobe } as never)).toMatchObject({ nota: 'F', motivo: 'danado' }) // NAPIA
  })
  it('una cortada no le gana a ninguna, ni a una sin nota ni a una F', () => {
    const rota = { grade: 'F', effKbps: 1411, flags: ['damaged', 'cortado'] }
    for (const g of [null, 'F', 'D', 'A']) expect(clearlyBetter(rota, { grade: g, effKbps: 64, flags: [] })).toBe(false)
    const item = { ext: 'flac', kbps: 900, kind: 'musica', tagged: true, inAlbum: true, clipEvents: 0, lufs: -9, cutoff: 22000, sampleRate: 44100, encoder: null, grade: 'F' }
    expect(pickKeeper([{ ...item, id: 1, rel: 'a.flac', gaps: true }, { ...item, id: 2, rel: 'muy largo (1).mp3', ext: 'mp3', kbps: 64, gaps: false }] as never)).toBe(2)
  })
})

it('los que ya tenían nota: se mira cada encabezado una sola vez y solo al cortado se le pide de nuevo', async () => {
  b = await armar({ copias: [], temas: ['uno', 'dos', 'tres'].map((n, i) => [`${n}.wav`, { title: n }, 300 + i]) })
  const db = b.lib.db, bases = new Map([[b.rootId, b.M()]]), pedidos = () => (db.prepare('SELECT f.rel_path AS r FROM analysis a JOIN files f ON f.id = a.file_id WHERE a.quality_v = 0').all() as { r: string }[]).map((x) => x.r)
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=8', b.M('dos.wav')]); mitad(b.M('dos.wav')); await b.lib.scan()
  db.exec("INSERT OR REPLACE INTO analysis (file_id, version, src_size, src_mtime, grade, quality_v, analyzed_at) SELECT id, 1, size, mtime, 'A', 6, '' FROM files")
  expect([await revisarCortados(db, bases), pedidos()]).toEqual([1, ['dos.wav']])
  // el próximo análisis lo vuelve a medir a él solo, y sale dañado
  const leidos: string[] = [], full = async (j: Parameters<typeof analyzeFile>[0]) => { leidos.push(path.basename(j.file)); return analyzeFile(j) }
  db.exec("UPDATE analysis SET dj_v = 99, prints_at = ''")
  await b.lib.analyze({ full, prints: async () => { throw new Error('no') }, silence: async () => null, precise: async () => null } as never, ffmpeg, 1)
  expect(leidos).toEqual(['dos.wav'])
  expect(db.prepare("SELECT a.grade AS g, a.quality_v AS v FROM analysis a JOIN files f ON f.id = a.file_id WHERE f.rel_path = 'dos.wav'").get()).toEqual({ g: 'F', v: 6 })
  expect([await revisarCortados(db, bases), pedidos()]).toEqual([0, []])
})
