// ffmpeg solo abre música y tapas (core/freno.ts, E193): todo formato que PAILA admite sigue abriendo, lo demás no se abre aunque se
// llame .mp3 (ni se conecta a ningún lado) y se dice como lo que es, nunca «dañado» ni «sin tapa». Un tema que suena bien y trae adentro
// un video o una tapa que PAILA no abre se lee igual, solo el sonido (core/sonda.ts). Que nadie llame a ffmpeg por otro lado y qué lleva
// cada lista: tests/freno-llamadas.test.ts. Los archivos disfrazados son inofensivos y la conexión se prueba contra un servidor propio en 127.0.0.1.
import { execFile, execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { analyzeFile, analyzePrints } from '@paila/core/analysis/analyze'
import { decodeMono } from '@paila/core/analysis/gridscan'
import { errorLegible } from '@paila/core/analysis/errores.textos'
import { pcmHash } from '@paila/core/audiohash'
import { thumb } from '@paila/core/coversimilar'
import { AUDIO_EXT } from '@paila/core/files'
import { conFrenoProbe, frenado } from '@paila/core/freno'
import { leerIsrc } from '@paila/core/isrc'
import { findFfprobe, probe, SinSonido } from '@paila/core/probe'
import { soloSonido } from '@paila/core/sonda'
import { coverThumb, spectrogram, waveform } from '../apps/paila/electron/media'
import { apeCallado, dff, dsf, hecho } from './archivos-raros'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
const RAIZ = path.join(__dirname, '..')
let dir: string
const en = (n: string) => path.join(dir, n)
const ff = (...a: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...a])
const tono = (seg = 6) => ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${seg}`]
/** El sonido con el codificador `c[0]`: [lo que entra, cómo se escribe]. El ffmpeg de Mac no escribe AMR, GSM ni Speex: entra uno armado a mano. */
const sonido = (seg: number, c: string[]): [string[], string[]] => { const f = hecho(ffmpeg, c[0], seg, dir); return f ? [['-i', f], ['-c:a', 'copy']] : [tono(seg), ['-c:a', ...c]] }
const AMR = ['libopencore_amrnb', '-ar', '8000', '-ac', '1', '-b:a', '12.2k']
const job = (file: string) => ({ ffmpeg, file, ext: path.extname(file).slice(1), lossless: false, sampleRate: 44100, bits: 16, channels: 2, duration: 6, withDj: false })
const tema = (f: string) => ({ path: f, ext: path.extname(f).slice(1), codec: null, size: fs.statSync(f).size, mtime: fs.statSync(f).mtimeMs })
const NO_ABRE = /por dentro no es un formato de música/

beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-freno-')) })
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('todo formato que PAILA admite sigue abriendo', () => {
  const HACER: Record<string, () => void> = {
    mp3: () => ff(...tono(), en('t.mp3')), flac: () => ff(...tono(), en('t.flac')), wav: () => ff(...tono(), en('t.wav')),
    aif: () => ff(...tono(), '-f', 'aiff', en('t.aif')), aiff: () => ff(...tono(), en('t.aiff')), m4a: () => ff(...tono(), '-c:a', 'aac', en('t.m4a')),
    aac: () => ff(...tono(), '-c:a', 'aac', en('t.aac')), alac: () => ff(...tono(), '-c:a', 'alac', '-f', 'ipod', en('t.alac')), ogg: () => ff(...tono(), '-c:a', 'libvorbis', en('t.ogg')),
    oga: () => ff(...tono(), '-c:a', 'flac', '-f', 'ogg', en('t.oga')), opus: () => ff(...tono(), '-c:a', 'libopus', en('t.opus')), webm: () => ff(...tono(), '-c:a', 'libopus', en('t.webm')),
    wma: () => ff(...tono(), '-c:a', 'wmav2', en('t.wma')), wv: () => ff(...tono(), '-c:a', 'wavpack', en('t.wv')), mka: () => ff(...tono(), '-c:a', 'ac3', en('t.mka')), // en estéreo: el análisis de un TTA mono falla en el ffmpeg 6.1.1, con freno o sin él
    tta: () => ff(...tono(), '-ac', '2', '-c:a', 'tta', en('t.tta')),
    ape: () => fs.writeFileSync(en('t.ape'), apeCallado(6)), dsf: () => fs.writeFileSync(en('t.dsf'), dsf(6)), dff: () => fs.writeFileSync(en('t.dff'), dff(6)),
    // los que suman los sets (apps/paila/electron/ipc/sets.ts)
    amr: () => ff(...sonido(6, AMR).flat(), en('t.amr')),
    mp4: () => ff(...tono(), '-f', 'lavfi', '-i', 'testsrc=duration=6:size=160x120:rate=5', '-c:v', 'libx264', '-c:a', 'aac', en('t.mp4')),
    mkv: () => ff(...tono(), '-f', 'lavfi', '-i', 'testsrc=duration=6:size=160x120:rate=5', '-c:v', 'libx264', '-c:a', 'ac3', en('t.mkv')),
    mov: () => ff(...tono(), '-f', 'lavfi', '-i', 'testsrc=duration=6:size=160x120:rate=5', '-c:v', 'mpeg4', '-c:a', 'pcm_s16le', en('t.mov')),
    ogv: () => ff(...tono(), '-f', 'lavfi', '-i', 'testsrc=duration=6:size=160x120:rate=5', '-c:v', 'libtheora', '-c:a', 'libvorbis', en('t.ogv')),
    '3gp': () => ff(...sonido(6, AMR).flat(), en('t.3gp')),
  }
  it('la lista de acá es la de la app', () => {
    const sets = fs.readFileSync(path.join(RAIZ, 'apps/paila/electron/ipc/sets.ts'), 'utf8').match(/\[\.\.\.AUDIO_EXT, ([^\]]+)\]/)![1].match(/\w+/g)!
    expect(Object.keys(HACER).sort()).toEqual([...AUDIO_EXT, ...sets].sort())
  })
  it.each(Object.keys(HACER))('%s: se lee, se analiza y suena igual que sin el freno', async (ext) => {
    HACER[ext]()
    const f = en(`t.${ext}`)
    const m = await probe(ffprobe, f)
    expect(m.codec).toBeTruthy()
    const a = await analyzeFile({ ...job(f), channels: m.channels, duration: m.duration })
    expect(a.decodeErrors).toBe(0)
    const suelto = execFileSync(ffmpeg, ['-v', 'error', '-i', f, '-map', '0:a:0', '-c:a', 'pcm_s32le', '-f', 'md5', '-']).toString().match(/MD5=(\w+)/)![1]
    expect(a.prints.audioMd5).toBe(suelto)
    expect(await pcmHash(ffmpeg, f)).toBe(suelto)
    expect((await decodeMono(ffmpeg, f)).length).toBeGreaterThan(5 * 44100)
    expect(await leerIsrc(ffprobe, f)).toBeNull()
  })
  // lo que puede venir adentro de cada envase además de lo común: si se cae uno de la lista (core/freno.ts), ese archivo deja de abrir
  const ADENTRO: [string, string[]][] = [
    ...['adpcm_ms', 'adpcm_ima_wav', 'pcm_alaw', 'pcm_mulaw', 'pcm_u8', 'pcm_s24le', 'pcm_s32le', 'pcm_s64le', 'pcm_f32le', 'pcm_f64le', 'mp2', 'libmp3lame', 'ac3'].map((c): [string, string[]] => ['wav', [c]]),
    ['wav', ['libgsm_ms', '-ar', '8000']], ['wav', ['dca', '-strict', '-2']], ['wav', ['wmav2']], ['w64', ['pcm_s16le']], ['wav', ['pcm_s16le', '-rf64', 'always']],
    ...['pcm_s8', 'pcm_s24be', 'pcm_s32be', 'pcm_f32be', 'pcm_f64be', 'pcm_alaw', 'pcm_mulaw', 'adpcm_ima_qt'].map((c): [string, string[]] => ['aiff', [c]]),
    ...['eac3', 'mp2', 'pcm_f32le', 'pcm_s16be', 'alac', 'libvorbis', 'aac', 'libmp3lame', 'wavpack'].map((c): [string, string[]] => ['mka', [c]]),
    ['mka', ['tta', '-ac', '2']],
    ['mka', ['dca', '-strict', '-2']], ['mka', ['truehd', '-strict', '-2', '-ar', '48000']], ['mka', ['mlp', '-strict', '-2']],
    ['m4a', ['alac']], ['m4a', ['libmp3lame', '-f', 'mp4']], ['m4a', ['ac3', '-f', 'mp4']], ['m4a', ['libopus', '-f', 'mp4']], ['ogg', ['libopus']], ['ogg', ['flac']], ['ogg', ['libspeex', '-ar', '16000']],
    ['wma', ['wmav1']], ['wma', ['libmp3lame']], ['mp3', ['mp2', '-f', 'mp2']], ['amr', ['libvo_amrwbenc', '-ar', '16000', '-b:a', '12.65k']],
  ]
  it.each(ADENTRO)('un %s con %j adentro', async (ext, c) => {
    const f = en(`adentro-${c.join('').replace(/\W/g, '')}.${ext}`)
    ff(...sonido(3, c).flat(), f)
    const m = await probe(ffprobe, f)
    expect(m.codec).toBeTruthy()
    const suelto = execFileSync(ffmpeg, ['-v', 'error', '-i', f, '-map', '0:a:0', '-c:a', 'pcm_s32le', '-f', 'md5', '-']).toString().match(/MD5=(\w+)/)![1]
    expect(await pcmHash(ffmpeg, f)).toBe(suelto)
    if (c[0] === 'libspeex') return // el análisis de un Speex de 16 kHz falla en el ffmpeg 6.1.1, con freno o sin él
    const a = await analyzeFile({ ...job(f), channels: m.channels, duration: m.duration })
    expect([a.decodeErrors, a.prints.audioMd5]).toEqual([0, suelto])
  })
  // ffprobe se niega a leer un archivo si no puede con una sola de sus pistas: por eso va cada video, con el sonido que suele traer
  const VIDEO: [string, string[], string[]][] = [
    ...(['libx264', 'libx265', 'libaom-av1', 'mpeg4', 'mpeg2video', 'mjpeg'].map((v) => ['mp4', [v], ['aac']]) as [string, string[], string[]][]),
    ['mov', ['libx264'], ['pcm_s24be']], ['mov', ['libx265'], ['aac']], ['mov', ['mjpeg'], ['adpcm_ima_qt', '-ac', '1']], ['mov', ['prores_ks'], ['pcm_s16le']], ['mov', ['dvvideo', '-s', '720x576', '-r', '25', '-pix_fmt', 'yuv420p'], ['pcm_s16le']],
    ['mkv', ['libx265'], ['dca', '-strict', '-2']], ['mkv', ['mpeg2video'], ['ac3']], ['mkv', ['libvpx-vp9'], ['libopus']], ['mkv', ['msmpeg4'], ['libmp3lame']], ['mkv', ['libaom-av1'], ['flac']],
    ['ogv', ['libtheora'], ['libvorbis']], ['3gp', ['h263'], ['libopencore_amrnb', '-ar', '8000', '-ac', '1', '-b:a', '12.2k']], ['3gp', ['mpeg4'], ['aac']],
    ['webm', ['libvpx'], ['libvorbis']], ['webm', ['libvpx-vp9'], ['libopus']], ['webm', ['libaom-av1'], ['libopus']],
  ]
  it.each(VIDEO)('un set en %s con video %j y sonido %j', async (ext, v, a) => {
    const f = en(`set-${v[0]}-${a[0]}.${ext}`)
    const [entra, escribe] = sonido(2, a)
    ff(...entra, '-f', 'lavfi', '-i', 'testsrc=duration=2:size=176x144:rate=25', ...(v.includes('-pix_fmt') || v[0] === 'prores_ks' || v[0] === 'mjpeg' ? [] : ['-pix_fmt', 'yuv420p']), '-c:v', ...v, ...(v[0] === 'libaom-av1' ? ['-cpu-used', '8'] : []), ...(v[0] === 'libx265' ? ['-x265-params', 'log-level=error'] : []), ...escribe, f)
    expect((await probe(ffprobe, f)).codec).toBeTruthy()
    const suelto = execFileSync(ffmpeg, ['-v', 'error', '-i', f, '-map', '0:a:0', '-c:a', 'pcm_s32le', '-f', 'md5', '-']).toString().match(/MD5=(\w+)/)![1]
    expect(await pcmHash(ffmpeg, f)).toBe(suelto)
    // el video no es una tapa: no se muestra
    if (v[0] !== 'mjpeg') expect(await coverThumb(ffmpeg, en('tapas-set'), 5, tema(f))).toBeNull()
  })
  it('un webm llamado .mp3 con un tag ID3 adelante (hay así en bibliotecas reales; ffmpeg 8 y 9 no lo abren)', async () => {
    ff(...tono(), '-c:a', 'libopus', en('base.webm'))
    const id3 = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 15, 0x54, 0x49, 0x54, 0x32, 0, 0, 0, 5, 0, 0, 0, 0x68, 0x6f, 0x6c, 0x61])
    fs.writeFileSync(en('id3.mp3'), Buffer.concat([id3, fs.readFileSync(en('base.webm'))]))
    expect((await probe(ffprobe, en('id3.mp3'))).codec).toBe('opus')
    expect((await analyzeFile(job(en('id3.mp3')))).decodeErrors).toBe(0)
  })
  it('un M4A con capítulos o con letra, y un MKA con texto, también', async () => {
    fs.writeFileSync(en('cap.txt'), ';FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=2000\ntitle=uno\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=2000\nEND=6000\ntitle=dos\n')
    fs.writeFileSync(en('letra.srt'), '1\n00:00:00,000 --> 00:00:02,000\nhola\n')
    ff(...tono(), '-i', en('cap.txt'), '-map_chapters', '1', '-c:a', 'aac', en('cap.m4a'))
    ff(...tono(), '-i', en('letra.srt'), '-c:a', 'aac', '-c:s', 'mov_text', en('letra.m4a'))
    ff(...tono(), '-i', en('letra.srt'), '-c:a', 'flac', '-c:s', 'srt', en('letra.mka'))
    for (const n of ['cap.m4a', 'letra.m4a', 'letra.mka']) expect((await probe(ffprobe, en(n))).duration).toBeCloseTo(6, 0)
  })
})

describe('las tapas', () => {
  const conTapa = (cual: string, codec: string) => {
    ff('-f', 'lavfi', '-i', 'testsrc=duration=1:size=300x300:rate=1', '-frames:v', '1', '-c:v', codec, ...(codec === 'gif' ? [] : ['-f', 'image2']), en(`tapa.${cual}`))
    ff(...tono(), '-i', en(`tapa.${cual}`), '-map', '0:a', '-map', '1:v', '-c:v', 'copy', '-disposition:v', 'attached_pic', en(`tapa-${cual}.mp3`))
    return en(`tapa-${cual}.mp3`)
  }
  it.each([['jpg', 'mjpeg'], ['png', 'png'], ['gif', 'gif'], ['bmp', 'bmp'], ['tiff', 'tiff']])('una %s adentro de un tema se ve, y suelta se compara', async (ext, codec) => {
    const f = conTapa(ext, codec)
    expect(await coverThumb(ffmpeg, en('tapas'), 1, tema(f))).toMatch(/^data:image\/jpeg/)
    expect((await probe(ffprobe, f)).codec).toBe('mp3')
    if (ext !== 'tiff') expect(thumb(ffmpeg, fs.readFileSync(en(`tapa.${ext}`)))).toHaveLength(768)
  })
  it('un tema sin tapa sigue siendo «sin tapa»', async () => {
    ff(...tono(), en('pelado.mp3'))
    expect(await coverThumb(ffmpeg, en('tapas'), 3, tema(en('pelado.mp3')))).toBeNull()
  })
  // hasta el 24/12 quedaba «no se pudo saber» y se probaba de nuevo cada tanto, con un ffmpeg por intento
  it.each<[string, () => string]>([
    ['un video de verdad adentro de un .webm', () => { ff(...tono(2), '-f', 'lavfi', '-i', 'testsrc=duration=2:size=176x144:rate=25', '-c:v', 'libvpx-vp9', '-c:a', 'libopus', en('con-video.webm')); return en('con-video.webm') }],
    ['una tapa en un formato de imagen que no se admite', () => {
      ff('-f', 'lavfi', '-i', 'testsrc=duration=1:size=300x300:rate=1', '-frames:v', '1', '-c:v', 'targa', '-f', 'image2', en('tapa.tga'))
      ff(...tono(2), '-i', en('tapa.tga'), '-map', '0:a', '-map', '1:v', '-c:v', 'copy', '-c:a', 'flac', '-disposition:v', 'attached_pic', en('con-tga.mka'))
      return en('con-tga.mka')
    }],
  ])('%s: no hay tapa para mostrar, queda anotado y no se vuelve a lanzar ffmpeg', async (_n, hacer) => {
    const f = hacer(), dirTapas = en('tapas-anotadas')
    expect(await coverThumb(ffmpeg, dirTapas, 7, tema(f))).toBeNull()
    const avisos = fs.readdirSync(dirTapas).filter((x) => x.endsWith('.sin'))
    expect(avisos.map((x) => fs.readFileSync(path.join(dirTapas, x), 'utf8'))).toContain('no es una tapa que PAILA abra')
    // con un ffmpeg que no existe: si lo lanzara de nuevo, fallaría y contestaría «no se pudo saber»
    expect(await coverThumb(en('no-hay-ffmpeg.exe'), dirTapas, 7, tema(f))).toBeNull()
    // y el tema se lee y suena igual
    expect((await probe(ffprobe, f)).codec).toBeTruthy()
  })
  it('si ffmpeg no arranca, no se anota nada: se prueba más adelante', async () => {
    ff(...tono(), en('pelado2.mp3'))
    expect(await coverThumb(en('no-hay-ffmpeg.exe'), en('tapas-nada'), 4, tema(en('pelado2.mp3')))).toBeUndefined()
    expect(fs.readdirSync(en('tapas-nada')).filter((x) => x.endsWith('.sin'))).toEqual([])
  })
})

describe('un tema que suena bien y trae adentro algo que PAILA no abre: se lee solo el sonido', () => {
  const video = (seg = 6) => ['-f', 'lavfi', '-i', `testsrc=duration=${seg}:size=160x120:rate=5`]
  const TAGS = ['-metadata', 'title=Tema', '-metadata', 'artist=Alguien', '-metadata', 'ISRC=ARF411900123']
  const tapaRara = (cual: string, codec: string) => { ff('-f', 'lavfi', '-i', 'testsrc=duration=1:size=300x300:rate=1', '-frames:v', '1', '-c:v', codec, '-f', 'image2', en(`rara.${cual}`)); return en(`rara.${cual}`) }
  // nombre, cómo se arma y el sonido que trae. Todos se leían antes del freno (revisión del 24/12, familias A1 y A4)
  const CASOS: [string, string, (f: string) => void][] = [
    ['un MP4 con video llamado .mp3', 'aac', (f) => ff(...tono(), ...video(), ...TAGS, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-f', 'mp4', f)],
    ['un WebM con video llamado .mp3', 'opus', (f) => ff(...tono(), ...video(), ...TAGS, '-c:v', 'libvpx-vp9', '-c:a', 'libopus', '-f', 'webm', f)],
    ['un MKV con un video raro llamado .mp3', 'mp3', (f) => ff(...tono(), ...video(), ...TAGS, '-c:v', 'magicyuv', '-c:a', 'libmp3lame', '-f', 'matroska', f)],
    ['un OGG con video Theora.ogg', 'vorbis', (f) => ff(...tono(), ...video(), ...TAGS, '-c:v', 'libtheora', '-c:a', 'libvorbis', f)],
    ['un WMA con video.wma', 'wmav2', (f) => ff(...tono(), ...video(), ...TAGS, '-c:v', 'wmv2', '-c:a', 'wmav2', '-f', 'asf', f)],
    ['un MKV con video llamado .flac', 'flac', (f) => ff(...tono(), ...video(), ...TAGS, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'flac', '-f', 'matroska', f)],
    ['un MP4 con video y ALAC.alac', 'alac', (f) => ff(...tono(), ...video(), ...TAGS, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'alac', '-f', 'mp4', f)],
    ['un M4A con video MPEG-2.m4a', 'aac', (f) => ff(...tono(), ...video(), ...TAGS, '-c:v', 'mpeg2video', '-c:a', 'aac', '-f', 'mp4', f)],
    ['un MKA con video ProRes.mka', 'pcm_s24le', (f) => ff(...tono(), ...video(), ...TAGS, '-c:v', 'prores_ks', '-c:a', 'pcm_s24le', '-f', 'matroska', f)],
    ['un MKA con la tapa en JPEG 2000.mka', 'flac', (f) => ff(...tono(), '-i', tapaRara('jp2', 'jpeg2000'), '-map', '0:a', '-map', '1:v', ...TAGS, '-c:v', 'copy', '-c:a', 'flac', '-disposition:v', 'attached_pic', '-f', 'matroska', f)],
    ['un MKA con la tapa en EXR llamado .mp3', 'mp3', (f) => ff(...tono(), '-i', tapaRara('exr', 'exr'), '-map', '0:a', '-map', '1:v', ...TAGS, '-c:v', 'copy', '-c:a', 'libmp3lame', '-disposition:v', 'attached_pic', '-f', 'matroska', f)],
  ]
  const nombre = (n: string) => en(`solo-${n.replace(/[^\w.]/g, '')}${/\.\w+$/.test(n) ? '' : '.mp3'}`)
  it.each(CASOS)('%s: se lee, con los datos del sonido, y se analiza y suena igual que sin el freno', async (n, codec, hacer) => {
    const f = nombre(n)
    hacer(f)
    // sin el segundo intento ffprobe lo rechaza entero (si no, esta prueba no diría nada)
    expect(() => execFileSync(ffprobe, conFrenoProbe(['-v', 'error'], f), { stdio: 'pipe' })).toThrow(/not on whitelist/)
    const m = await probe(ffprobe, f)
    expect([m.codec, m.channels, m.title, m.artist]).toEqual([codec, 1, 'Tema', 'Alguien'])
    expect(m.duration).toBeCloseTo(6, 0)
    expect(m.kbps).toBeGreaterThan(0)
    // el ISRC, el que se leía sin el freno (un MP4 no lo guarda)
    const sinFreno = execFileSync(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_entries', 'format_tags:stream_tags', f]).toString().match(/"(?:isrc|tsrc)": "(\w+)"/i)?.[1] ?? null
    if (!/MP4|M4A/.test(n)) expect(sinFreno).toBe('ARF411900123')
    expect(await leerIsrc(ffprobe, f)).toBe(sinFreno)
    const a = await analyzeFile({ ...job(f), channels: m.channels, duration: m.duration })
    expect(a.decodeErrors).toBe(0)
    expect(a.prints.audioMd5).toBe(execFileSync(ffmpeg, ['-v', 'error', '-i', f, '-map', '0:a:0', '-c:a', 'pcm_s32le', '-f', 'md5', '-']).toString().match(/MD5=(\w+)/)![1])
  })
  it('en un MP4 da exactamente lo que daba ffprobe sin el freno; y la duración es la del sonido, no la del video', async () => {
    const f = en('largo.mp3')
    ff(...tono(), ...video(9), ...TAGS, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '127.6k', '-f', 'mp4', f)
    const j = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', '-select_streams', 'a:0', f]).toString())
    const m = await probe(ffprobe, f)
    expect(Number(j.format.duration)).toBeCloseTo(9, 0)
    expect([m.duration, m.kbps, m.sampleRate, m.codec]).toEqual([Math.round(Number(j.streams[0].duration) * 10) / 10, Math.round(Number(j.streams[0].bit_rate) / 1000), 44100, 'aac'])
  })
  it('sin abrir nada de más: todo lo que corre lleva el freno y el video queda sin decodificar', async () => {
    const f = en('informe.mp3'), informes = en('informes')
    ff(...tono(), ...video(), '-c:v', 'magicyuv', '-c:a', 'libmp3lame', '-f', 'matroska', f)
    fs.mkdirSync(informes)
    // FFREPORT: cada ffmpeg y ffprobe que arranque deja escrito con qué argumentos corrió y qué vio
    process.env.FFREPORT = `file='${informes.replace(/\\/g, '/')}/%p.log':level=32`
    try { expect((await soloSonido(ffmpeg, ffprobe, f)).streams?.[0].codec_name).toBe('mp3') } finally { delete process.env.FFREPORT }
    const dichos = fs.readdirSync(informes).map((x) => fs.readFileSync(path.join(informes, x), 'utf8'))
    expect(dichos).toHaveLength(2)
    for (const d of dichos) {
      const renglones = d.split(/\r?\n/), orden = renglones[renglones.indexOf('Command line:') + 1]
      expect(orden).toMatch(/-format_whitelist \S+ -codec_whitelist \S+/)
      expect(orden).not.toMatch(/magicyuv/)
    }
    // sin freno, ffmpeg decodifica un cuadro para saber cómo es la imagen («gbrp»); con freno ese decodificador no corre
    expect(dichos.join('\n')).toMatch(/Video: magicyuv[^\n]*, none[,(]/)
    expect(dichos.join('\n')).not.toMatch(/Video: magicyuv[^\n]*gbrp/)
  })
  it('lo que no trae sonido dice eso, como antes', async () => {
    ff(...video(2), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-f', 'mp4', en('mudo.mp3'))
    await expect(probe(ffprobe, en('mudo.mp3'))).rejects.toBeInstanceOf(SinSonido)
    await expect(probe(ffprobe, en('mudo.mp3'))).rejects.toThrow(/no tiene audio/)
    expect(await leerIsrc(ffprobe, en('mudo.mp3'))).toBeNull()
  })
  it('si el sonido mismo es de los que no se admiten, no se abre', async () => {
    ff(...tono(), '-c:a', 'adpcm_yamaha', en('telefono.wav'))
    await expect(probe(ffprobe, en('telefono.wav'))).rejects.toThrow(NO_ABRE)
    ff(...tono(), ...video(), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'adpcm_yamaha', '-f', 'matroska', en('telefono-video.mp3'))
    await expect(probe(ffprobe, en('telefono-video.mp3'))).rejects.toThrow(NO_ABRE)
  })
})

describe('lo que no es música, aunque se llame .mp3', () => {
  const video = ['-f', 'lavfi', '-i', 'testsrc=duration=6:size=160x120:rate=5']
  it.each<[string, (f: string) => void]>([
    ['un video AVI', (f) => ff(...video, '-c:v', 'mjpeg', '-f', 'avi', f)],
    ['una imagen', (f) => ff(...video, '-frames:v', '1', '-c:v', 'tiff', '-f', 'image2', f)],
    ['una lista de archivos', (f) => { ff(...tono(), en('otro.wav')); fs.writeFileSync(f, "ffconcat version 1.0\nfile 'otro.wav'\n") }],
  ])('%s: no se abre y dice por qué, sin decir que esté dañado', async (n, hacer) => {
    const f = en(`${n.replace(/\W/g, '')}.mp3`)
    hacer(f)
    // ffprobe: lo primero que mira el escaneo; con eso queda anotado y no se analiza
    const e = await probe(ffprobe, f).then(() => 'abrió', (x: Error) => errorLegible(x.message))
    expect(e).toMatch(NO_ABRE)
    expect(e).not.toMatch(/dañado|incompleto/)
    for (const leer of [() => analyzeFile(job(f)), () => analyzePrints({ ffmpeg, file: f, channels: 2 }), () => pcmHash(ffmpeg, f), () => decodeMono(ffmpeg, f), () => waveform(ffmpeg, en('ondas'), 9, tema(f)), () => spectrogram(ffmpeg, en('espectros'), 9, tema(f))]) {
      expect(await leer().then(() => 'abrió', (x: Error) => x.message)).toMatch(NO_ABRE)
    }
    expect(await coverThumb(ffmpeg, en('tapas-raras'), 9, tema(f))).toBeNull()
  })

  it('una lista con una dirección adentro no hace que PAILA se conecte', async () => {
    let pedidos = 0
    const srv = http.createServer((_q, r) => { pedidos++; r.statusCode = 404; r.end() })
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r))
    try {
      const f = en('lista.mp3'), url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/`
      // el ffprobe de Mac no trae las listas DASH: ahí va una HLS, que también lleva la dirección adentro
      const dash = / dash /.test(execFileSync(ffprobe, ['-v', 'error', '-demuxers'], { encoding: 'utf8' }))
      fs.writeFileSync(f, !dash ? `#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\n${url}a.ts\n#EXT-X-ENDLIST\n` : `<?xml version="1.0"?>\n<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT10S" minBufferTime="PT2S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011"><Period><AdaptationSet mimeType="audio/mp4" contentType="audio"><Representation id="1" bandwidth="128000" codecs="mp4a.40.2"><BaseURL>${url}a.mp4</BaseURL><SegmentBase indexRange="0-100"/></Representation></AdaptationSet></Period></MPD>\n`)
      // sin el freno se conecta (si no, esta prueba no diría nada)
      await new Promise<void>((r) => execFile(ffprobe, ['-v', 'error', '-protocol_whitelist', 'file,http,tcp', f], { timeout: 20_000 }, () => r()))
      expect(pedidos).toBeGreaterThan(0)
      pedidos = 0
      await expect(probe(ffprobe, f)).rejects.toThrow(NO_ABRE)
      await expect(leerIsrc(ffprobe, f)).rejects.toThrow(NO_ABRE)
      await expect(analyzeFile(job(f))).rejects.toThrow(NO_ABRE)
      expect(await coverThumb(ffmpeg, en('tapas-raras'), 10, tema(f))).toBeNull()
      expect(pedidos).toBe(0)
    } finally { await new Promise((r) => srv.close(r)) }
  })

  it('un archivo dañado de verdad sigue diciendo que está dañado', async () => {
    fs.writeFileSync(en('roto.m4a'), Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from('ftypM4A '), Buffer.alloc(3000, 7)]))
    expect(await probe(ffprobe, en('roto.m4a')).then(() => 'abrió', (x: Error) => errorLegible(x.message))).toMatch(/dañado o incompleto/)
    // una pista de video que se dejó quieta no convierte otra falla en «no es música»
    expect(frenado("[h264 @ 1] Codec (h264) not on whitelist 'mp3'\n    Last message repeated 1 times\n[aac @ 2] Error submitting packet to decoder: Invalid data")).toBe(false)
  })
})
