// ffmpeg que se cae justo después de avisar que dejó quieta una pista (el video o una tapa rara al lado del sonido) no es el freno
// (core/freno.ts, `frenado`; revisión de E193, hallazgo 7). Hasta la 1.1.14 alcanzaba con que el aviso del freno fuera lo último que
// dijo: esa caída dejaba el tema como «por dentro no es un formato de música» y la tapa chica anotada para siempre como «no es una
// tapa». Acá, un ffmpeg de mentira que dice lo mismo que el de verdad (copiado de ffmpeg 6.1.1) y se cierra, por los caminos de la app.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const falso = vi.hoisted(() => ({ guion: '', modo: '' }))
vi.mock('node:child_process', async (importar) => {
  const cp = await importar<typeof import('node:child_process')>()
  const spawn = ((cmd: string, args: string[], opts: object) =>
    cmd === 'programa-de-mentira' ? cp.spawn(process.execPath, [falso.guion, falso.modo, ...args], opts) : cp.spawn(cmd, args, opts)) as typeof cp.spawn
  return { ...cp, spawn, default: { ...cp, spawn } }
})
const { analyzeFile } = await import('@paila/core/analysis/analyze')
const { frenado, motivo } = await import('@paila/core/freno')
const { errorLegible } = await import('@paila/core/analysis/errores.textos')
const { queFallo } = await import('@paila/core/sockseek/noesmusica')
const { enCadaIdioma } = await import('@paila/shared/idioma')
const { coverThumb } = await import('../apps/paila/electron/media')

// lo que dice ffmpeg 6.1.1 de un MKA con sonido MP3 y un video MagicYUV cuando le piden solo el sonido: avisa dos veces y sigue
const AVISO = "[magicyuv @ 000002773637d980] Codec (magicyuv) not on whitelist 'mp3float,mp3,aac,flac,mjpeg,png'\n    Last message repeated 1 times\n"
// y cuando la pista que le piden es la que el freno no deja abrir (acá, una tapa en JPEG 2000)
const NEGADO = "[jpeg2000 @ 000001b2d4e4e140] Codec (jpeg2000) not on whitelist 'mp3float,mp3,aac,flac,mjpeg,png'\n    Last message repeated 1 times\n"
  + '[vist#0:1/jpeg2000 @ 000001b2d4e7f600] Error while opening decoder: Invalid argument\n[vost#0:0/mjpeg @ 000001b2d4e81fc0] Error initializing a simple filtergraph\nError opening output file -.\nError opening output files: Invalid argument\n'
const GUION = `
const fs = require('fs')
const dice = { cae: ${JSON.stringify(AVISO)}, negado: ${JSON.stringify(NEGADO)}, 'cae-y-dice': ${JSON.stringify(AVISO + 'tema.mp3: Invalid data found when processing input\n')} }[process.argv[2]]
fs.writeSync(2, dice)
process.exit(1)
`
let dir: string
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-caida-')); falso.guion = path.join(dir, 'falso.cjs'); fs.writeFileSync(falso.guion, GUION); fs.writeFileSync(path.join(dir, 'tema.mp3'), 'x') })
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
const tema = () => ({ path: path.join(dir, 'tema.mp3'), ext: 'mp3', codec: null, size: 1, mtime: 1 })
const analizar = () => analyzeFile({ ffmpeg: 'programa-de-mentira', file: path.join(dir, 'tema.mp3'), ext: 'mp3', lossless: false, sampleRate: 44100, bits: null, channels: 2, duration: 1, withDj: false, withPrints: false })
const NO_ABRE = /por dentro no es un formato de música/

describe('ffmpeg se cae después de avisar que dejó quieta una pista', () => {
  it('el análisis no dice «no es un formato de música»: el sonido no lo frenó nadie', async () => {
    falso.modo = 'cae'
    const e = await analizar().then(() => null, (x: Error) => x)
    expect(e).toBeInstanceOf(Error)
    expect(e!.message).not.toMatch(NO_ABRE)
    // el aviso no es un motivo: si no dijo nada más, lo que se sabe es que se cerró
    expect(e!.message).toBe('ffmpeg terminó con código 1')
  })
  it('lo que queda GUARDADO con el tema (la cola guarda `errorLegible` del mensaje) tampoco lo dice, en ningún idioma', async () => {
    falso.modo = 'cae'
    const e = (await analizar().then(() => null, (x: Error) => x))!
    const guardado = enCadaIdioma(() => errorLegible(e.message))
    expect(guardado).toEqual({ es: 'ffmpeg terminó con código 1', en: 'ffmpeg ended with code 1' })
    // y NAPIA, que mira ese mismo error, no aparta el archivo como «no es música»
    expect(queFallo(e, path.join(dir, 'tema.mp3'))).toBe('ahora')
    // aunque a `errorLegible` le llegara todo lo que dijo ffmpeg, con el aviso adentro
    expect(errorLegible(AVISO)).not.toMatch(NO_ABRE)
    expect(errorLegible(NEGADO)).toMatch(NO_ABRE)
  })
  it('si después del aviso ffmpeg dice por qué se cayó, ese es el motivo', async () => {
    falso.modo = 'cae-y-dice'
    const e = (await analizar().then(() => null, (x: Error) => x))!
    expect(e.message).toMatch(/Invalid data found/)
    expect(errorLegible(e.message)).toMatch(/dañado o incompleto/)
  })
  it('la tapa chica no queda anotada como «no es una tapa»: se prueba más adelante', async () => {
    falso.modo = 'cae'
    const tapas = path.join(dir, 'tapas-cae')
    expect(await coverThumb('programa-de-mentira', tapas, 1, tema())).toBeUndefined()
    expect(fs.readdirSync(tapas).filter((x) => x.endsWith('.sin'))).toEqual([])
  })
})

describe('y cuando el freno sí negó lo que se pedía, se sigue diciendo', () => {
  it('el análisis y la tapa chica', async () => {
    falso.modo = 'negado'
    await expect(analizar()).rejects.toThrow(NO_ABRE)
    const tapas = path.join(dir, 'tapas-negado')
    expect(await coverThumb('programa-de-mentira', tapas, 2, tema())).toBeNull()
    expect(fs.readdirSync(tapas).filter((x) => x.endsWith('.sin'))).toHaveLength(1)
  })
  it('renglón por renglón: ffmpeg lo dice con «Error while opening decoder»; ffprobe no dice nada más, y su aviso es lo último', () => {
    expect(frenado(NEGADO)).toBe(true)
    expect(frenado(AVISO)).toBe(false)
    expect(frenado(AVISO, true)).toBe(true)
    expect(frenado(`${AVISO}tema.mp3: Invalid data found when processing input\n`, true)).toBe(false)
    expect(frenado("[in#0 @ 0000] Format not on whitelist 'mp3,flac'\n")).toBe(true)
    // «Last message repeated…» y el aviso de la pista quieta no son un motivo: si no hay otro, vale el que se pasa
    expect(motivo(AVISO, 'ffmpeg terminó con código 1')).toBe('ffmpeg terminó con código 1')
    expect(motivo(`${AVISO}tema.mp3: Invalid data found when processing input\n`)).toBe('tema.mp3: Invalid data found when processing input')
    expect(motivo(AVISO, '', true)).toMatch(NO_ABRE)
  })
})
