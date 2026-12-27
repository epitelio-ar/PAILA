// Lo que el escaneo no pudo leer por algo del momento (a PAILA le falta su ffmpeg, se cerró solo, Windows no dejó abrir el archivo)
// no se anota para siempre como un tema con error, ni con un número dudoso: queda para el escaneo siguiente, y se avisa (core/scan.ts,
// `NoAhora` en core/sonda.ts). Antes un tema sano con un video raro al lado quedaba como «no se pudo leer» hasta que el archivo
// cambiara (revisión de la 1.1.15, hallazgo 1). Con archivos armados y un escaneo de verdad; el ffmpeg «falta» escondiéndolo.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const falso = vi.hoisted(() => ({ sinFfmpeg: false }))
vi.mock('node:fs', async (importar) => {
  const fs = await importar<typeof import('node:fs')>()
  const existsSync = ((p: import('node:fs').PathLike) => (falso.sinFfmpeg && /ffmpeg(\.exe)?$/i.test(String(p)) ? false : fs.existsSync(p))) as typeof fs.existsSync
  return { ...fs, existsSync, default: { ...fs, existsSync } }
})
const fs = (await import('node:fs')).default
const { findFfmpeg, findFfprobe } = await import('@paila/core/probe')
const { Library } = await import('@paila/core/library')
const { ponerIdioma } = await import('@paila/shared/idioma')

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
let dir: string, M: string, lib: InstanceType<typeof Library>
const ff = (...a: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...a])
const ruido = (seg: number) => ['-f', 'lavfi', '-i', `anoisesrc=d=${seg}:c=pink:a=0.3:r=44100`, '-ac', '2']
const filas = () => Object.fromEntries((lib.db.prepare('SELECT rel_path AS rel, error, kbps, title FROM files ORDER BY rel_path').all() as { rel: string; error: string | null; kbps: number | null; title: string | null }[]).map((f) => [f.rel, f]))
const escanear = async (sinFfmpeg: boolean) => { falso.sinFfmpeg = sinFfmpeg; try { await lib.scan() } finally { falso.sinFfmpeg = false }; return filas() }

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-despues-')); M = path.join(dir, 'musica'); fs.mkdirSync(M)
  ff(...ruido(6), '-c:a', 'libmp3lame', '-b:a', '128k', '-metadata', 'title=Comun', path.join(M, 'comun.mp3'))
  // un tema sano con un video que el freno no deja abrir al lado: ffprobe solo no lo lee, hace falta el segundo intento (con ffmpeg)
  ff(...ruido(6), '-f', 'lavfi', '-i', 'testsrc=duration=6:size=160x120:rate=5', '-c:v', 'magicyuv', '-c:a', 'libmp3lame', '-b:a', '128k', '-metadata', 'title=Raro', '-f', 'matroska', path.join(M, 'raro.mp3'))
  // un M4A partido en pedazos: para saber sus kbps hay que contar el sonido (con ffmpeg)
  ff(...ruido(40), '-c:a', 'aac', '-b:a', '128k', '-metadata', 'title=Partido', '-movflags', 'frag_keyframe+empty_moov+default_base_moof+global_sidx', '-frag_duration', '25000000', path.join(M, 'partido.m4a'))
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(M, [{ rel: '', kind: 'musica' }])
}, 120_000)
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('lo que no se pudo leer ahora queda para el escaneo siguiente', () => {
  it('sin el ffmpeg de PAILA: lo que no lo necesita se lee; lo otro no queda anotado, ni como error ni con un número dudoso', async () => {
    falso.sinFfmpeg = true
    expect(findFfmpeg()).toBeNull()
    const f = await escanear(true)
    expect(f['comun.mp3']).toMatchObject({ error: null, kbps: 128, title: 'Comun' })
    expect(f['raro.mp3']).toBeUndefined()
    expect(f['partido.m4a']).toBeUndefined()
    expect(lib.status.errors).toBe(0)
    // terminó bien, pero no entero: lo que se pidió para después de escanear esa carpeta sigue debido (core/escaneo-pedido.ts)
    expect([lib.status.outcome, lib.enteras]).toEqual(['ok', { raices: [], todas: false }])
    // y se dice, una vez, con el motivo
    const avisos = lib.status.warnings.filter((w) => /no se pudieron leer en este escaneo/.test(w))
    expect(avisos).toHaveLength(1)
    expect(avisos[0]).toMatch(/^2 archivos no se pudieron leer en este escaneo \(entre ellos «(partido\.m4a|raro\.mp3)»: a PAILA le falta una pieza de su instalación\)\. PAILA vuelve a probar en el próximo\.$/)
  }, 120_000)
  it('en inglés, el mismo aviso', async () => {
    ponerIdioma('en')
    try { await escanear(true) } finally { ponerIdioma('es') }
    expect(lib.status.warnings.filter((w) => /^2 files couldn't be read in this scan \(one of them «.+»: a piece of PAILA's installation is missing\)\. PAILA tries again on the next one\.$/.test(w))).toHaveLength(1)
    expect(lib.status.warnings.join('\n')).not.toMatch(/no se pud/)
  }, 120_000)
  it('el escaneo siguiente, ya con ffmpeg, los lee bien: sin tocar los archivos y sin que nadie lo pida', async () => {
    const f = await escanear(false)
    expect(f['raro.mp3']).toMatchObject({ error: null, kbps: 128, title: 'Raro' })
    expect(f['partido.m4a']).toMatchObject({ error: null, title: 'Partido' })
    expect(Math.abs(f['partido.m4a'].kbps! - 128)).toBeLessThanOrEqual(8)
    expect(lib.status.warnings.filter((w) => /en este escaneo/.test(w))).toEqual([])
  }, 120_000)
  it('un tema ya leído que cambió y justo ahora no se puede leer: queda como estaba, y se lee en el siguiente', async () => {
    const raro = path.join(M, 'raro.mp3'), antes = filas()['raro.mp3']
    ff(...ruido(8), '-f', 'lavfi', '-i', 'testsrc=duration=8:size=160x120:rate=5', '-c:v', 'magicyuv', '-c:a', 'libmp3lame', '-b:a', '192k', '-metadata', 'title=Raro nuevo', '-f', 'matroska', path.join(dir, 'nuevo.mp3'))
    fs.copyFileSync(path.join(dir, 'nuevo.mp3'), raro)
    expect((await escanear(true))['raro.mp3']).toEqual(antes)
    expect((await escanear(false))['raro.mp3']).toMatchObject({ error: null, kbps: 192, title: 'Raro nuevo' })
  }, 120_000)
  it('con todo leído, el escaneo deja anotado que esa carpeta de música quedó entera', async () => {
    await escanear(false)
    expect(lib.enteras).toEqual({ raices: [lib.roots()[0].id], todas: true })
    // con una carpeta de música desenchufada, «todas» no vale: las que estaban quedaron enteras, pero falta esa
    const otra = path.join(path.dirname(lib.roots()[0].path), 'otro-disco'); fs.mkdirSync(otra)
    const id2 = (await lib.addRoot(otra, [{ rel: '', kind: 'musica' }])).id
    await lib.scan()
    expect(lib.enteras).toEqual({ raices: [lib.roots()[0].id, id2], todas: true })
    fs.rmSync(otra, { recursive: true })
    await lib.scan()
    expect(lib.enteras).toEqual({ raices: [lib.roots()[0].id], todas: false })
  }, 120_000)
})
