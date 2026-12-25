// Los kbps del sonido, con archivos armados (core/tasa.ts, core/probe.ts): el M4A en pedazos que ffprobe lee mal (siempre, no solo
// cuando el error es grande), el OGG que dice la tasa que se le pidió, el MP3 con un encabezado que miente o con una tapa enorme, el
// WAV que dice durar cuatro veces lo que dura, el tema cortado, el video al lado, y que lo de siempre no cambia.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { analyzeFile } from '@paila/core/analysis/analyze'
import { findFfprobe, probe } from '@paila/core/probe'
import { contarSonido, type Sonda } from '@paila/core/sonda'
import { hayQueContar, loDicho } from '@paila/core/tasa'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
let dir: string
const en = (n: string) => path.join(dir, n)
const ff = (...a: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...a])
const tono = (seg: number) => ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${seg}`]
/** Ruido: no se comprime como un tono, así los kbps salen parecidos a los de la música. */
const ruido = (seg: number) => ['-f', 'lavfi', '-i', `anoisesrc=d=${seg}:c=pink:a=0.3:r=44100`, '-ac', '2']
/** El ffprobe de Windows (6.1.1) es el que lee mal los M4A partidos; el de Mac (4.x) no. Lo que se afirma de ffprobe solo vale ahí. */
const ffprobe6 = /ffprobe version 6\./.test(execFileSync(ffprobe, ['-version']).toString())
const PEDAZOS = 'frag_keyframe+empty_moov+default_base_moof'
/** Lo que contesta ffprobe sin ninguna regla de PAILA. */
const crudo = (f: string) => JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', f]).toString()) as Sonda
const sonido = (j: Sonda) => j.streams!.find((x) => x.codec_type === 'audio')!
const seCuenta = (f: string) => { const j = crudo(f); return hayQueContar(loDicho(j, sonido(j))) }
/** Una imagen que no se comprime: `mb` megas de ruido. */
const tapaDe = (mb: number, n: string) => { const lado = Math.round(Math.sqrt((mb * 1e6) / 3)); ff('-f', 'lavfi', '-i', `nullsrc=s=${lado}x${lado},geq=random(1)*255:128:128`, '-frames:v', '1', '-c:v', 'png', en(n)); return en(n) }

beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-tasa-')) })
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('el dato de la pista que el archivo contradice', () => {
  // [nombre, opciones para partirlo, ¿ffprobe 6 lo lee mal?]
  const PARTIDOS: [string, string[], boolean][] = [
    ['con índice de pedazos, de a 5 s (ffprobe dice la doceava parte)', ['-movflags', `${PEDAZOS}+global_sidx`, '-frag_duration', '5000000'], true],
    ['con índice, de a 35 s (dice algo más de la mitad: mirando solo el peso se escapaba)', ['-movflags', `${PEDAZOS}+global_sidx`, '-frag_duration', '35000000'], true],
    ['con índice, de a 45 s (dice tres cuartos)', ['-movflags', `${PEDAZOS}+global_sidx`, '-frag_duration', '45000000'], true],
    ['armado para DASH', ['-movflags', 'dash', '-frag_duration', '5000000'], true],
    ['sin índice de pedazos (ese ffprobe lo lee bien: tiene que seguir dando lo mismo)', ['-movflags', PEDAZOS, '-frag_duration', '5000000'], false],
  ]
  let real = 0
  beforeAll(async () => { ff(...ruido(60), '-c:a', 'aac', '-b:a', '128k', en('entero.m4a')); real = (await probe(ffprobe, en('entero.m4a'))).kbps! })
  it.each(PARTIDOS)('un M4A partido en pedazos, %s: PAILA lee lo que es', async (_n, opciones, loLeeMal) => {
    expect(real).toBeGreaterThan(110)
    ff('-i', en('entero.m4a'), '-c', 'copy', ...opciones, en('pedazos.m4a'))
    // sin esto la prueba no diría nada: ese ffprobe hace la cuenta con el primer pedazo sobre la duración entera
    if (ffprobe6 && loLeeMal) expect(Number(sonido(crudo(en('pedazos.m4a'))).bit_rate) / 1000).toBeLessThan(real * 0.95)
    const m = await probe(ffprobe, en('pedazos.m4a'))
    expect(Math.abs(m.kbps! - real)).toBeLessThanOrEqual(2)
    expect(m.duration).toBeCloseTo(60, 0)
  })
  it('uno corto (15 s en pedazos de 10) y uno cortado por la mitad: los kbps de verdad, y la duración que dice queda (así se ve que está cortado)', async () => {
    ff(...ruido(15), '-c:a', 'aac', '-b:a', '128k', '-movflags', `${PEDAZOS}+global_sidx`, '-frag_duration', '10000000', en('corto.m4a'))
    ff(...ruido(15), '-c:a', 'aac', '-b:a', '128k', en('corto-entero.m4a'))
    const corto = await probe(ffprobe, en('corto.m4a'))
    expect(Math.abs(corto.kbps! - (await probe(ffprobe, en('corto-entero.m4a'))).kbps!)).toBeLessThanOrEqual(3)
    expect(corto.duration).toBeCloseTo(15, 0)
    ff('-i', en('entero.m4a'), '-c', 'copy', '-movflags', `${PEDAZOS}+global_sidx`, '-frag_duration', '5000000', en('pedazos.m4a'))
    fs.writeFileSync(en('mitad.m4a'), fs.readFileSync(en('pedazos.m4a')).subarray(0, fs.statSync(en('pedazos.m4a')).size / 2))
    const m = await probe(ffprobe, en('mitad.m4a'))
    expect(Math.abs(m.kbps! - real)).toBeLessThanOrEqual(3)
    expect(m.duration).toBeCloseTo(60, 0)
  })
  it('un MP3 con el encabezado que miente (dice la cuarta parte de los cuadros): más de 320 no puede ser, se cuenta', async () => {
    ff(...ruido(30), '-c:a', 'libmp3lame', '-q:a', '4', en('vbr-sano.mp3'))
    const sano = await probe(ffprobe, en('vbr-sano.mp3'))
    const b = fs.readFileSync(en('vbr-sano.mp3')), xing = b.indexOf('Xing')
    expect(xing).toBeGreaterThan(0)
    b.writeUInt32BE(Math.round(b.readUInt32BE(xing + 8) / 4), xing + 8)
    fs.writeFileSync(en('vbr-miente.mp3'), b)
    const j = crudo(en('vbr-miente.mp3'))
    expect(Number(sonido(j).bit_rate)).toBeGreaterThan(320_000)
    expect(Number(j.format!.duration)).toBeLessThan(10)
    const m = await probe(ffprobe, en('vbr-miente.mp3'))
    expect(Math.abs(m.kbps! - sano.kbps!)).toBeLessThanOrEqual(2)
    expect(m.duration).toBeCloseTo(30, 0)
    // el límite que queda: si la mentira deja el promedio dentro de lo posible (acá, el doble de cuadros: la mitad de kbps), no hay
    // cómo saberlo sin leer entero cada MP3, y queda lo que dice
    b.writeUInt32BE(b.readUInt32BE(xing + 8) * 8, xing + 8)
    fs.writeFileSync(en('vbr-miente-poco.mp3'), b)
    expect(seCuenta(en('vbr-miente-poco.mp3'))).toBe(false)
  })
  it('el sonido que empieza tarde (5 s después que el video): se cuenta lo que dura el sonido, no desde el principio del archivo', async () => {
    ff('-f', 'lavfi', '-i', 'testsrc=duration=10:size=160x120:rate=5', '-itsoffset', '5', ...ruido(5), '-c:v', 'mpeg4', '-c:a', 'libmp3lame', '-b:a', '128k', en('tarde.mkv'))
    const c = await contarSonido(ffmpeg, en('tarde.mkv'))
    expect(c.segundos).toBeGreaterThan(4.8)
    expect(c.segundos).toBeLessThan(5.3)
    expect(Math.round((c.bytes * 8) / c.segundos! / 1000)).toBe(128)
  })
  it('un WAV con MP3 adentro que dice durar cuatro veces lo que dura, y un MP3 cortado por la mitad: los kbps y la duración que dicen quedan', async () => {
    ff(...tono(20), '-c:a', 'libmp3lame', '-b:a', '128k', '-f', 'wav', en('mp3.wav'))
    const b = fs.readFileSync(en('mp3.wav')), fact = b.indexOf('fact')
    b.writeUInt32LE(b.readUInt32LE(fact + 8) * 4, fact + 8)
    fs.writeFileSync(en('mp3-largo.wav'), b)
    expect(Number(crudo(en('mp3-largo.wav')).format!.duration)).toBeGreaterThan(75)
    const m = await probe(ffprobe, en('mp3-largo.wav'))
    // el archivo entero «rinde» 32: los kbps no bajan a eso, y la duración sigue siendo la que dice (así se reconoce un tema cortado)
    expect([m.kbps, Math.round(m.duration!)]).toEqual([128, 80])
    ff(...tono(20), '-c:a', 'libmp3lame', '-b:a', '320k', en('sano.mp3'))
    fs.writeFileSync(en('cortado.mp3'), fs.readFileSync(en('sano.mp3')).subarray(0, fs.statSync(en('sano.mp3')).size / 2))
    expect(seCuenta(en('cortado.mp3'))).toBe(true)
    const c = await probe(ffprobe, en('cortado.mp3'))
    expect([c.kbps, Math.round(c.duration!)]).toEqual([320, 20])
  })
})

describe('lo que pesa y no es el sonido', () => {
  it('un OGG que declara su tasa nominal y pesa mucho menos: vale el promedio de verdad', async () => {
    // un tono solo se comprime muchísimo: Vorbis declara los 160 de la calidad pedida y el archivo no llega ni a la mitad
    ff(...tono(30), '-c:a', 'libvorbis', '-q:a', '5', en('nominal.ogg'))
    const j = crudo(en('nominal.ogg')), entero = Number(j.format!.bit_rate)
    expect(Number(sonido(j).bit_rate)).toBeGreaterThan(entero * 2)
    const m = await probe(ffprobe, en('nominal.ogg'))
    expect(m.kbps! * 1000).toBeLessThanOrEqual(entero)
    expect(m.kbps! * 1000).toBeGreaterThan(entero * 0.8)
    expect(m.duration).toBeCloseTo(30, 0)
  })
  it('un OGG con música (ruido): dice los 160 que se le pidieron y promedia mucho menos; vale el promedio, y la duración no cambia', async () => {
    ff(...ruido(30), '-c:a', 'libvorbis', '-q:a', '5', en('pedido.ogg'))
    const j = crudo(en('pedido.ogg')), entero = Number(j.format!.bit_rate)
    expect(Number(sonido(j).bit_rate)).toBe(160_000)
    const m = await probe(ffprobe, en('pedido.ogg'))
    expect(m.kbps! * 1000).toBeLessThanOrEqual(entero)
    expect(m.kbps! * 1000).toBeGreaterThan(entero * 0.95)
    expect(m.kbps).toBeLessThan(130)
    expect(m.duration).toBeCloseTo(30, 0)
    // lo que el archivo dice no se pierde: el análisis lo junta para la nota, que compara eso con cómo suena (core/analysis/grade.ts)
    const a = await analyzeFile({ ffmpeg, file: en('pedido.ogg'), ext: 'ogg', lossless: false, sampleRate: 44100, bits: null, channels: 2, duration: m.duration, withDj: false, withPrints: false })
    expect(a.dice).toBe(160)
  })
  it('dos OGG pegados en uno: ffprobe dice lo que dura el primero; PAILA, lo que dura el sonido entero', async () => {
    ff(...ruido(20), '-c:a', 'libvorbis', '-q:a', '5', en('uno.ogg'))
    fs.writeFileSync(en('pegados.ogg'), Buffer.concat([fs.readFileSync(en('pedido.ogg')), fs.readFileSync(en('uno.ogg'))]))
    expect(Number(crudo(en('pegados.ogg')).format!.duration)).toBeLessThan(40)
    const m = await probe(ffprobe, en('pegados.ogg'))
    expect(m.duration).toBeCloseTo(50, 0)
    expect(Math.abs(m.kbps! - (await probe(ffprobe, en('pedido.ogg'))).kbps!)).toBeLessThanOrEqual(3)
  })
  it('un MP3 de 320 con una tapa que pesa el triple que el sonido sigue siendo de 320', async () => {
    ff(...tono(20), '-i', tapaDe(3.6, 'enorme.png'), '-map', '0:a', '-map', '1:v', '-c:a', 'libmp3lame', '-b:a', '320k', '-c:v', 'copy', '-id3v2_version', '3', '-disposition:v', 'attached_pic', en('tapa.mp3'))
    const j = crudo(en('tapa.mp3'))
    // el archivo entero «rinde» más del doble que su sonido: por eso se cuenta
    expect(Number(j.format!.bit_rate)).toBeGreaterThan(800_000)
    expect(seCuenta(en('tapa.mp3'))).toBe(true)
    const m = await probe(ffprobe, en('tapa.mp3'))
    expect(m.kbps).toBe(320)
    expect(m.duration).toBeCloseTo(20, 0)
  })
  it('un WebM con video: los kbps son los del sonido, no los del archivo', async () => {
    ff(...tono(10), '-f', 'lavfi', '-i', 'testsrc=duration=10:size=320x240:rate=25', '-c:v', 'libvpx-vp9', '-b:v', '600k', '-c:a', 'libopus', '-b:a', '64k', en('set.webm'))
    const j = crudo(en('set.webm'))
    expect(sonido(j).bit_rate).toBeUndefined()
    const m = await probe(ffprobe, en('set.webm'))
    expect(m.kbps).toBeGreaterThan(40)
    expect(m.kbps).toBeLessThan(90)
    expect(Number(j.format!.bit_rate) / 1000).toBeGreaterThan(m.kbps! * 2)
  })
  it('un M4A con video que declara lo que pesa: no hace falta contar, y queda el dato de la pista', async () => {
    ff(...tono(10), '-f', 'lavfi', '-i', 'testsrc=duration=10:size=320x240:rate=25', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-b:v', '800k', '-c:a', 'aac', '-b:a', '128k', '-f', 'mp4', en('video.m4a'))
    const j = crudo(en('video.m4a'))
    expect(Number(j.format!.bit_rate)).toBeGreaterThan(Number(sonido(j).bit_rate) * 2)
    expect(seCuenta(en('video.m4a'))).toBe(false)
    expect((await probe(ffprobe, en('video.m4a'))).kbps).toBe(Math.round(Number(sonido(j).bit_rate) / 1000))
  })
})

describe('lo que hoy está bien no cambia', () => {
  const COMUNES: [string, string[]][] = [
    ['cbr.mp3', ['-c:a', 'libmp3lame', '-b:a', '192k']], ['vbr.mp3', ['-c:a', 'libmp3lame', '-q:a', '2']], ['a.flac', ['-c:a', 'flac']],
    ['a.wav', ['-c:a', 'pcm_s16le']], ['a.aiff', ['-c:a', 'pcm_s24be']], ['a.opus', ['-c:a', 'libopus', '-b:a', '96k']],
    ['a.m4a', ['-c:a', 'aac', '-b:a', '160k']], ['alac.m4a', ['-c:a', 'alac']], ['a.wma', ['-c:a', 'wmav2', '-b:a', '128k']], ['a.mka', ['-c:a', 'libopus', '-b:a', '96k']],
  ]
  it.each(COMUNES)('%s, y con una tapa común: no se cuenta nada y da lo mismo que antes', async (n, c) => {
    ff(...tono(30), ...c, en(n))
    const j = crudo(en(n)), s = sonido(j), antes = Number(s.bit_rate) || Number(j.format!.bit_rate)
    expect(seCuenta(en(n))).toBe(false)
    const m = await probe(ffprobe, en(n))
    expect([m.kbps, m.duration]).toEqual([Math.round(antes / 1000), Math.round(Number(s.duration ?? j.format!.duration) * 10) / 10])
    // la tapa de siempre (unos 60 KB) en los que llevan tapa y declaran sus kbps
    if (!/cbr\.mp3|a\.m4a/.test(n)) return
    ff('-f', 'lavfi', '-i', 'testsrc=duration=1:size=600x600:rate=1', '-frames:v', '1', en('tapa.jpg'))
    ff('-i', en(n), '-i', en('tapa.jpg'), '-map', '0:a', '-map', '1:v', '-c', 'copy', '-disposition:v', 'attached_pic', en(`con-tapa-${n}`))
    expect(seCuenta(en(`con-tapa-${n}`))).toBe(false)
    expect((await probe(ffprobe, en(`con-tapa-${n}`))).kbps).toBe(m.kbps)
  })
})
