// El segundo intento de leer un tema (core/sonda.ts: cuando ffprobe se niega por una pista que no es el sonido, se lee solo el
// sonido), en lo que la revisión de E193 encontró sin cubrir: si falla por algo que no es el archivo (ffmpeg no está, se cierra, el
// archivo dejó de estar o lo tiene otro), el motivo es ese y nunca «no es un formato de música» (NAPIA lo apartaría); los sonidos
// admitidos que el MKA no lleva; el tope de memoria; y que se copia una sola pista de sonido. Lo demás: tests/freno-formatos.test.ts.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { errorLegible } from '@paila/core/analysis/errores.textos'
import { conFrenoProbe } from '@paila/core/freno'
import { findFfprobe, probe } from '@paila/core/probe'
import { NoAhora, soloSonido, sondear } from '@paila/core/sonda'
import { queFallo } from '@paila/core/sockseek/noesmusica'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
let dir: string
const en = (n: string) => path.join(dir, n)
const ff = (...a: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...a])
const tono = (seg = 6) => ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${seg}`]
const video = (seg = 6) => ['-f', 'lavfi', '-i', `testsrc=duration=${seg}:size=160x120:rate=5`]
const ARGS = ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams']
const NO_ABRE = /por dentro no es un formato de música|isn't a music format/
/** Un tema que suena bien con un video que PAILA no abre al lado: ffprobe se niega y hay que leer solo el sonido. */
const conVideo = (n: string) => { ff(...tono(), ...video(), '-c:v', 'magicyuv', '-c:a', 'libmp3lame', '-metadata', 'title=Tema', '-f', 'matroska', en(n)); return en(n) }
const falla = (p: Promise<unknown>) => p.then(() => { throw new Error('tenía que fallar') }, (e: Error) => e)

beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-segundo-')) })
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('si el segundo intento no se puede hacer, no es que el archivo no sea música', () => {
  it.each<[string, () => string | null, RegExp]>([
    ['PAILA no encuentra su ffmpeg', () => null, /^no se pudo leer ahora: a PAILA le falta una pieza de su instalación$/],
    ['ffmpeg no arranca', () => path.join(os.tmpdir(), 'no-hay-ffmpeg.exe'), /^no se pudo leer ahora: a PAILA le falta una pieza de su instalación$/],
    // node en lugar de ffmpeg: no entiende lo que le piden y se cierra enseguida sin decir nada del archivo
    ['ffmpeg se cierra apenas arranca', () => process.execPath, /^no se pudo leer ahora: la lectura se cortó antes de terminar$/],
  ])('%s: «no se pudo leer ahora», y NAPIA no lo aparta', async (n, cual, dice) => {
    const f = conVideo(`falla-${n.length}.mp3`)
    // sin el segundo intento ffprobe lo rechaza entero, y con ffmpeg se lee (si no, esta prueba no diría nada)
    expect(() => execFileSync(ffprobe, conFrenoProbe(['-v', 'error'], f), { stdio: 'pipe' })).toThrow(/not on whitelist/)
    expect((await probe(ffprobe, f)).codec).toBe('mp3')
    const e = await falla(sondear(ffprobe, f, ARGS, { ffmpeg: cual }))
    expect(e).toBeInstanceOf(NoAhora)
    expect(e.message).toMatch(dice)
    expect(e.message).not.toMatch(NO_ABRE)
    expect(errorLegible(e.message, 'en')).not.toMatch(NO_ABRE)
    expect(queFallo(e, f)).toBe('ahora')
  })
  it('si no alcanza el tiempo que se le dio, tampoco', async () => {
    const e = await falla(sondear(ffprobe, conVideo('lento.mp3'), ARGS, { ffmpeg: () => ffmpeg, espera: 1 }))
    expect(e.message).not.toMatch(NO_ABRE)
    expect(queFallo(e, en('lento.mp3'))).toBe('ahora')
  })
  it('el archivo que deja de estar, o que pasa a tenerlo otro, entre un intento y el otro: se dice eso', async () => {
    const ido = conVideo('ido.mp3'), tomado = conVideo('tomado.mp3')
    const e1 = await falla(sondear(ffprobe, ido, ARGS, { ffmpeg: () => { fs.rmSync(ido); return ffmpeg } }))
    expect(errorLegible(e1.message)).toMatch(/ya no está en su lugar/)
    expect(queFallo(e1, ido)).toBe('ahora')
    // en su lugar queda una carpeta: Windows no deja abrirla como archivo, igual que si lo tuviera tomado otro programa
    const e2 = await falla(sondear(ffprobe, tomado, ARGS, { ffmpeg: () => { fs.rmSync(tomado); fs.mkdirSync(tomado); return ffmpeg } }))
    expect(e2.message).not.toMatch(NO_ABRE)
    expect(errorLegible(e2.message)).toMatch(/(?:Windows|la Mac) no dejó abrirlo|ya no está en su lugar/)
    expect(queFallo(e2, tomado)).toBe('ahora')
  })
  it('y si el segundo intento falla por lo que el archivo trae (el sonido mismo no se admite), sigue siendo «no es un formato de música»', async () => {
    ff(...tono(), ...video(), '-c:v', 'magicyuv', '-c:a', 'adpcm_yamaha', '-f', 'matroska', en('telefono.mp3'))
    const e = await falla(sondear(ffprobe, en('telefono.mp3'), ARGS, { ffmpeg: () => ffmpeg }))
    expect(e.message).toMatch(NO_ABRE)
    expect(queFallo(e, en('telefono.mp3'))).toBe('noEsMusica')
  })
})

describe('los sonidos admitidos que un MKA no puede llevar, con un video al lado', () => {
  it.each(['adpcm_ima_qt', 'pcm_s8', 'pcm_f32be', 'pcm_f64be'])('%s: se lee, con los datos del sonido', async (codec) => {
    const f = en(`mac-${codec}.m4a`)
    ff(...tono(), ...video(), '-c:v', 'mpeg2video', '-c:a', codec, '-metadata', 'title=Tema', '-f', 'mov', f)
    expect(() => execFileSync(ffprobe, conFrenoProbe(['-v', 'error'], f), { stdio: 'pipe' })).toThrow(/not on whitelist/)
    // lo que dice ffprobe sin el freno de esa pista
    const s = JSON.parse(execFileSync(ffprobe, [...ARGS, '-select_streams', 'a:0', f]).toString()).streams[0]
    const j = await soloSonido(ffmpeg, ffprobe, f)
    expect(j.streams).toHaveLength(1)
    const p = j.streams![0]
    expect([p.codec_name, p.sample_rate, p.channels, p.sample_fmt, p.bits_per_sample]).toEqual([s.codec_name, s.sample_rate, s.channels, s.sample_fmt, s.bits_per_sample])
    const m = await probe(ffprobe, f)
    expect([m.codec, m.title, m.channels]).toEqual([codec, 'Tema', 1])
    expect(m.duration).toBeCloseTo(6, 0)
    expect(Math.abs(m.kbps! - Math.round(Number(s.bit_rate) / 1000))).toBeLessThanOrEqual(1)
  })
})

describe('lo que el segundo intento copia', () => {
  it('una sola pista de sonido, la primera: ni la segunda ni sus kbps', async () => {
    const f = en('dos-pistas.mp3')
    ff(...tono(), '-f', 'lavfi', '-i', 'sine=frequency=880:duration=6', ...video(), '-map', '2:v', '-map', '0:a', '-map', '1:a', '-c:v', 'magicyuv', '-c:a:0', 'flac', '-c:a:1', 'libmp3lame', '-b:a:1', '320k', '-f', 'matroska', f)
    ff('-i', f, '-map', '0:a:0', '-c', 'copy', en('primera.flac'))
    const j = await soloSonido(ffmpeg, ffprobe, f)
    expect(j.streams!.map((x) => x.codec_name)).toEqual(['flac'])
    // un tono en FLAC pesa mucho menos que los 320 kbps de la otra pista: si se colara, se notaría
    const sola = fs.statSync(en('primera.flac')).size * 8 / 6
    expect(Number(j.streams![0].bit_rate)).toBeLessThan(sola * 1.1)
    expect(Number(j.streams![0].bit_rate)).toBeGreaterThan(sola * 0.7)
  })
  it('no más de 64 MB en memoria: un «sonido» que en 5 segundos pesa más que eso no se lee', async () => {
    // 16 canales a 192 kHz en 64 bits: 24 MB por segundo. Ninguna música pesa eso
    const f = en('enorme.mp3')
    ff('-f', 'lavfi', '-i', 'anullsrc=r=192000:cl=hexadecagonal', ...video(4), '-t', '3.4', '-c:v', 'magicyuv', '-c:a', 'pcm_f64le', '-f', 'matroska', f)
    expect(fs.statSync(f).size).toBeGreaterThan(70 << 20)
    const antes = process.memoryUsage().arrayBuffers
    const e = await falla(soloSonido(ffmpeg, ffprobe, f))
    expect(e).not.toBeInstanceOf(NoAhora)
    expect(process.memoryUsage().arrayBuffers - antes).toBeLessThan(70 << 20)
    // y por el camino de la app, el motivo es del archivo
    await expect(probe(ffprobe, f)).rejects.toThrow(NO_ABRE)
    fs.rmSync(f)
  }, 120_000)
})
