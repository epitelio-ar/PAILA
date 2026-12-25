// NAPIA y lo que baja y por dentro no es música (D235; core/sockseek/noesmusica.ts, calidad.ts y control.ts): un programa, un
// comprimido o una página con nombre de tema, un video sin sonido y lo que PAILA no abre van a «descartados» con su motivo, no se
// borran, no cuentan como llegados y se busca otra copia. Lo que no se pudo mirar (archivo en uso, programa colgado) y lo dañado o a
// medio bajar no se apartan: llegan «sin revisar» y se dice por qué. Los archivos son inventados e inofensivos.
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { errorLegible } from '@paila/core/analysis/errores.textos'
import { SinSonido } from '@paila/core/probe'
import { SinAvance } from '@paila/core/sinavance'
import { ARGS_CARPETA } from '@paila/core/sockseek/disco'
import { bajarCarpetaEntera, listaDeDisco } from '@paila/core/sockseek/disco-correr'
import { buildArgs } from '@paila/core/sockseek/args'
import { revisarArchivo } from '@paila/core/sockseek/calidad'
import { DESCARTADOS } from '@paila/core/sockseek/carpetas'
import { ControlCalidad } from '@paila/core/sockseek/control'
import { ultimoDe } from '@paila/core/sockseek/enlace-armar'
import { NoEsMusica, VECES_MIRAR, empiezaComoMusica, queFallo } from '@paila/core/sockseek/noesmusica'
import { SockseekRun } from '@paila/core/sockseek/run'
import { entradaDe, resumir, Tanda } from '@paila/core/sockseek/tanda'
import { ponerIdioma } from '@paila/shared/idioma'
import type { NapiaOptions, TrackProgress } from '@paila/shared/napia'
import { filaCalidad } from '../apps/napia/ui/src/Calidad'
import { amr, apeCallado, dff, dsf, sabeEscribir } from './archivos-raros'
import { bajarLista, deps, ffmpeg, hacerAudios } from './fixtures/napia-lista'
import { textoSegunSistema } from '@paila/shared/teclas'

let dir: string
let a: (n: string) => string
const ff = (...args: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...args])
const tono = ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=3']
const azar = (n: number) => crypto.randomBytes(n)
/** Lo que no es música, con nombre de tema: el contenido de cada uno. */
const DISFRAZ: Record<string, () => Buffer> = {
  programa: () => Buffer.concat([Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff\x00\x00', 'latin1'), Buffer.alloc(48), Buffer.from('This program cannot be run in DOS mode.\r\n$'), azar(200_000)]),
  comprimido: () => Buffer.concat([Buffer.from('PK\x03\x04\x14\x00\x00\x00\x08\x00', 'latin1'), azar(200_000)]),
  rar: () => Buffer.concat([Buffer.from('Rar!\x1a\x07\x01\x00', 'latin1'), azar(200_000)]),
  pagina: () => Buffer.from(`<!DOCTYPE html>\n<html><body>${'hola '.repeat(20_000)}</body></html>`),
  texto: () => Buffer.from('esto no es un tema\r\n'.repeat(5000)),
  ceros: () => Buffer.alloc(200_000),
  vacio: () => Buffer.alloc(0),
}

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-no-musica-'))
  a = hacerAudios(dir)
  for (const [n, hacer] of Object.entries(DISFRAZ)) for (const ext of ['mp3', 'flac', 'm4a', 'wav']) fs.writeFileSync(a(`${n}.${ext}`), hacer())
  ff('-f', 'lavfi', '-i', 'testsrc=duration=1:size=300x300:rate=1', '-frames:v', '1', '-c:v', 'png', '-f', 'image2', a('foto.mp3'))
  ff(...tono, '-c:a', 'libmp3lame', '-f', 'avi', a('avi.mp3'))
  ff('-f', 'lavfi', '-i', 'testsrc=duration=3:size=160x120:rate=5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-f', 'mp4', a('video-mudo.m4a'))
  ff('-f', 'lavfi', '-i', 'anoisesrc=d=20:c=pink:r=44100:a=0.3', '-f', 'lavfi', '-i', 'testsrc=duration=20:size=160x120:rate=5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', '-f', 'mp4', a('video-con-sonido.mp3'))
  // a medio bajar: la primera mitad de un M4A (le falta el índice, que va al final) y el principio de un MP3 y de un FLAC
  ff('-i', a('real.flac'), '-c:a', 'aac', '-b:a', '256k', a('entero.m4a'))
  const mitad = (de: string, n: string, parte: number) => { const b = fs.readFileSync(a(de)); fs.writeFileSync(a(n), b.subarray(0, Math.floor(b.length * parte))) }
  mitad('entero.m4a', 'medio.m4a', 0.5); mitad('m320.mp3', 'cabeza.mp3', 0.0005); mitad('real.flac', 'cabeza.flac', 0.001)
}, 180_000)
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('qué es «por dentro no es música»', () => {
  it('cada formato de música que PAILA abre empieza como música; un programa, un comprimido, una página o un archivo vacío, no', () => {
    const hechos: [string, string[]][] = [['mp3', ['-c:a', 'libmp3lame', '-id3v2_version', '0']], ['flac', []], ['wav', []], ['m4a', ['-c:a', 'aac']], ['ogg', ['-c:a', 'libvorbis']], ['opus', ['-c:a', 'libopus']], ['aiff', []],
      ['wma', ['-c:a', 'wmav2']], ['mka', ['-c:a', 'flac']], ['webm', ['-c:a', 'libopus']], ['wv', []], ['tta', ['-ac', '2']], ['aac', ['-c:a', 'aac']], ...(sabeEscribir(ffmpeg, 'libopencore_amrnb') ? [['amr', ['-ar', '8000', '-ac', '1']] as [string, string[]]] : []), ['w64', []]]
    for (const [ext, c] of hechos) { ff(...tono, ...c, a(`f.${ext}`)); expect(empiezaComoMusica(a(`f.${ext}`)), ext).toBe(true) }
    if (!fs.existsSync(a('f.amr'))) { fs.writeFileSync(a('f.amr'), amr(3)); expect(empiezaComoMusica(a('f.amr'))).toBe(true) } // el ffmpeg de Mac no lo escribe
    ff(...tono, '-rf64', 'always', a('rf64.wav'))
    fs.writeFileSync(a('f.dsf'), dsf(1)); fs.writeFileSync(a('f.dff'), dff(1)); fs.writeFileSync(a('f.ape'), apeCallado(1))
    for (const n of ['rf64.wav', 'f.dsf', 'f.dff', 'f.ape', 'm320.mp3', 'cabeza.mp3', 'cabeza.flac', 'medio.m4a']) expect(empiezaComoMusica(a(n)), n).toBe(true)
    for (const n of [...Object.keys(DISFRAZ).map((x) => `${x}.mp3`), 'foto.mp3', 'avi.mp3']) expect(empiezaComoMusica(a(n)), n).toBe(false)
  })

  it('según el error y el archivo: no es música, no se pudo mirar ahora, o está dañado o a medio bajar', () => {
    const nada = new Error('C:\\x\\tema.mp3: Invalid data found when processing input')
    // lo dice PAILA: el freno (en los dos idiomas) o un archivo que se leyó bien y no trae sonido
    for (const i of ['es', 'en'] as const) expect(queFallo(new Error(errorLegible("[avi @ 1] Format not on whitelist 'mp3'", i)), a('m320.mp3'))).toBe('noEsMusica')
    expect(queFallo(new SinSonido(), a('m320.mp3'))).toBe('noEsMusica')
    // ffmpeg no encontró nada que leer: depende de cómo empieza el archivo
    for (const e of [nada, new Error('Conversion failed!'), new Error('moov atom not found')]) {
      expect(queFallo(e, a('programa.mp3'))).toBe('noEsMusica')
      expect(queFallo(e, a('cabeza.mp3'))).toBe('ilegible')
      expect(queFallo(e, a('medio.m4a'))).toBe('ilegible')
      // y si ahora ni se puede mirar el archivo, no se sabe
      expect(queFallo(e, a('no-esta.mp3'))).toBe('ahora')
    }
    // nada de esto dice qué hay adentro, aunque el archivo no sea música: no se aparta por esto
    for (const e of [new SinAvance(), new Error("EBUSY: resource busy or locked, open 'x.mp3'"), new Error('spawn UNKNOWN'), new Error('ENOENT: no such file or directory'), new Error('El proceso de calidad se cerró'),
      new Error('Detenido'), new Error('ffprobe falló'), new Error('FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory'), 'algo raro']) expect(queFallo(e, a('programa.mp3')), String(e)).toBe('ahora')
  })

  it('la revisión de archivos de verdad: lo disfrazado falla con NoEsMusica; lo dañado o a medio bajar falla como antes; lo bueno se revisa', async () => {
    for (const n of [...Object.keys(DISFRAZ).flatMap((x) => ['mp3', 'flac', 'm4a', 'wav'].map((e) => `${x}.${e}`)), 'foto.mp3', 'avi.mp3', 'video-mudo.m4a'])
      await expect(revisarArchivo(a(n), 'buena', deps), n).rejects.toBeInstanceOf(NoEsMusica)
    for (const n of ['medio.m4a', 'cabeza.mp3', 'cabeza.flac']) {
      const e = await revisarArchivo(a(n), 'buena', deps).then(() => null, (x: Error) => x)
      expect(e, n).toBeInstanceOf(Error)
      expect(e, n).not.toBeInstanceOf(NoEsMusica)
      expect(errorLegible(e!.message), n).toMatch(/dañado o incompleto/)
    }
    // un video con sonido bueno llamado .mp3 es música: se revisa (se lee solo el sonido: core/sonda.ts)
    expect(await revisarArchivo(a('video-con-sonido.mp3'), 'cualquiera', deps)).toMatchObject({ motivo: null, duracion: 20 })
    expect(await revisarArchivo(a('m320.mp3'), 'buena', deps)).toMatchObject({ nota: 'B', motivo: null })
  }, 180_000)
})

describe('una lista en la que llega algo que no es música', () => {
  it('va a descartados con su motivo, no se borra, no cuenta como llegado y se busca otra copia; lo que no hay en otro lado queda para buscar de nuevo', async () => {
    const r = await bajarLista(path.join(dir, 'lista'), 'buena', {
      Uno: [['ana', a('programa.mp3')], ['beto', a('m320.mp3')]], // un programa, y otra persona lo tiene bien
      Dos: [['caro', a('comprimido.flac')], ['dani', a('pagina.mp3')]], // nadie lo tiene de verdad
      Tres: [['eli', a('m320.mp3')]], // bueno de entrada
      Cuatro: [['fede', a('medio.m4a')]], // a medio bajar: llega igual, como antes, y se dice
      Cinco: [['gabi', a('foto.mp3')]], // una imagen: PAILA no la abre
    })
    const [uno, dos, tres, cuatro, cinco] = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco'].map(r.porTitulo)
    expect(uno.calidad).toMatchObject({ estado: 'reemplazado', descartadas: 1, nota: 'B' })
    expect(uno.fuente).toBe('beto')
    expect(dos.calidad).toMatchObject({ estado: 'soloFalsa', motivo: 'noEsMusica', descartadas: 2, nota: null })
    expect(tres.calidad).toMatchObject({ estado: 'buena', descartadas: 0 })
    expect(cuatro.calidad).toMatchObject({ estado: 'sinRevisar', descartadas: 0 })
    expect(cuatro.calidad!.noRevisado).toMatch(/dañado o incompleto/)
    expect(cinco.calidad).toMatchObject({ estado: 'soloFalsa', motivo: 'noEsMusica', descartadas: 1 })
    // a quien mandó algo que no es música no se le vuelve a pedir ese tema
    expect(r.vetadosPorRonda[0].sort()).toEqual(['ana', 'caro', 'gabi'])
    // nada se borró: en la carpeta, lo que llegó; en descartados, cada archivo que no era música, entero
    const descartados = fs.readdirSync(path.join(r.carpeta, DESCARTADOS))
    expect(descartados).toHaveLength(4)
    expect(descartados.map((f) => fs.statSync(path.join(r.carpeta, DESCARTADOS, f)).size).sort()).toEqual([a('programa.mp3'), a('comprimido.flac'), a('pagina.mp3'), a('foto.mp3')].map((f) => fs.statSync(f).size).sort())
    expect(fs.readdirSync(r.carpeta).filter((f) => f !== DESCARTADOS)).toHaveLength(3)
    for (const t of [uno, tres, cuatro]) expect(path.dirname(t.path!)).toBe(r.carpeta)
    for (const t of [dos, cinco]) expect(path.dirname(t.path!)).toBe(path.join(r.carpeta, DESCARTADOS))
    // las cuentas: en NAPIA, en el historial y en lo que ve PAILA
    expect(r.control.cuenta()).toMatchObject({ descartados: 3, reemplazados: 1, soloFalsa: 2 })
    const resumen = resumir(r.tracks)
    expect(resumen).toMatchObject({ total: 5, bajados: 3, descartados: 3, reemplazados: 1, soloFalsa: 2 })
    const tanda = new Tanda()
    const it = tanda.sumar({ name: 'Lista', source: 'x', tracks: [], skipped: [] })
    tanda.empezar(it.id, r.carpeta)
    tanda.terminar(it.id, { resumen, cortada: false })
    const e = entradaDe(it, r.tracks, new Date().toISOString(), new Date().toISOString())!
    expect(e.llegaron.map((x) => x.title).sort()).toEqual(['Cuatro', 'Tres', 'Uno'])
    // quedan como no conseguidos: «Buscar de otra forma» los ofrece
    expect(e.faltan.map((x) => [x.title, x.estado, x.detalle]).sort()).toEqual([['Cinco', 'soloFalsa', 'Solo se encontró en archivos que por dentro no son música.'], ['Dos', 'soloFalsa', 'Solo se encontró en archivos que por dentro no son música.']])
    // lo que le cuenta a PAILA de cada uno: llegó, o trucho con su porqué
    expect([uno, dos, tres, cuatro, cinco].map((t) => { const u = ultimoDe(t)!; return [u.estado, u.es ?? null] })).toEqual(
      [['llego', null], ['trucho', 'Por dentro no es música'], ['llego', null], ['llego', null], ['trucho', 'Por dentro no es música']])
  }, 240_000)

  it('lo que se ve en cada tema, en castellano y en inglés', () => {
    const fila = (calidad: TrackProgress['calidad']) => filaCalidad({ artist: 'A', title: 'x', state: 'bajado', percent: 100, detail: null, path: null, format: 'mp3', calidad })
    const base = { nota: null, es: null, descartadas: 1, intentos: 0, tuya: null }
    try {
      ponerIdioma('es')
      expect(fila({ ...base, estado: 'trucho', motivo: 'noEsMusica' })).toMatchObject({ label: 'No es música', sub: 'Por dentro no era música (quedó en «descartados»): cuando termine la lista, se busca otra fuente.' })
      expect(fila({ ...base, estado: 'otraFuente', motivo: 'noEsMusica', intentos: 1 })!.sub).toMatch(/^Por dentro no era música .*probando la 2\.ª fuente/)
      expect(fila({ ...base, estado: 'soloFalsa', motivo: 'noEsMusica' })).toMatchObject({ tone: 'error', label: 'No es música', sub: 'Solo se encontró en archivos que por dentro no son música: quedaron en «descartados»' })
      expect(fila({ ...base, descartadas: 0, estado: 'sinRevisar', motivo: null, noRevisado: textoSegunSistema('Windows no dejó abrirlo (está en uso o sin permiso)') })).toEqual({ sub: textoSegunSistema('Llegó sin revisar: Windows no dejó abrirlo (está en uso o sin permiso)'), activo: false })
      // una entrada vieja del historial, sin el porqué: como antes
      expect(fila({ ...base, descartadas: 0, estado: 'sinRevisar', motivo: null })).toBeNull()
      ponerIdioma('en')
      expect(fila({ ...base, estado: 'trucho', motivo: 'noEsMusica' })).toMatchObject({ label: 'Not music' })
      expect(fila({ ...base, estado: 'soloFalsa', motivo: 'noEsMusica' })!.sub).toMatch(/aren't music inside/)
      expect(fila({ ...base, descartadas: 0, estado: 'sinRevisar', motivo: null, noRevisado: 'x' })!.sub).toBe('Arrived unchecked: x')
    } finally { ponerIdioma('es') }
  })
})

describe('lo que no se pudo mirar no se aparta', () => {
  /** Un control con un tema ya bajado en la carpeta de trabajo y una revisión que contesta lo que se le diga. */
  const armar = (n: string, de: string, revisar: (f: string, vez: number) => Promise<never> | ReturnType<typeof revisarArchivo>) => {
    const base = path.join(dir, n), trabajo = path.join(base, 'trabajo'), carpeta = path.join(base, 'Lista')
    fs.mkdirSync(path.join(trabajo, 'Lista'), { recursive: true })
    const f = path.join(trabajo, 'Lista', 'tema.mp3')
    fs.copyFileSync(a(de), f)
    let veces = 0
    const hechos: string[] = []
    const control = new ControlCalidad({ trabajo, carpeta, calidad: 'buena', esperaMirar: 5, revisar: (x) => revisar(x, ++veces), fama: (_u, h) => hechos.push(h.tipo) })
    const t: TrackProgress = { artist: 'A', title: 'tema', state: 'bajado', percent: 100, detail: null, path: f, format: 'mp3', fuente: 'ana' }
    return { control, t, carpeta, veces: () => veces, hechos, mirar: async () => { control.ver([t]); await control.vacio() } }
  }
  const enUso = () => Promise.reject(new Error("EBUSY: resource busy or locked, open 'tema.mp3'"))

  it('un archivo en uso se vuelve a mirar: si después se puede, se revisa como cualquiera', async () => {
    const x = armar('en-uso-un-rato', 'm320.mp3', (f, vez) => (vez < VECES_MIRAR ? enUso() : revisarArchivo(f, 'buena', deps)))
    await x.mirar()
    expect(x.veces()).toBe(VECES_MIRAR)
    expect(x.t.calidad).toMatchObject({ estado: 'buena', nota: 'B', descartadas: 0 })
    expect(path.dirname(x.t.path!)).toBe(x.carpeta)
  }, 60_000)

  it('si sigue en uso, llega sin revisar y se dice; no va a descartados ni se le anota nada a quien lo mandó', async () => {
    // el archivo es un programa disfrazado, pero no se llegó a mirarlo: no se decide nada sobre él
    const x = armar('en-uso-siempre', 'programa.mp3', enUso)
    await x.mirar()
    expect(x.veces()).toBe(VECES_MIRAR)
    expect(x.t.calidad).toMatchObject({ estado: 'sinRevisar', descartadas: 0, motivo: null, noRevisado: textoSegunSistema('Windows no dejó abrirlo (está en uso o sin permiso)') })
    expect(path.dirname(x.t.path!)).toBe(x.carpeta)
    expect(fs.existsSync(path.join(x.carpeta, DESCARTADOS))).toBe(false)
    expect(x.hechos).toEqual([])
    expect(x.control.cuenta()).toMatchObject({ descartados: 0, soloFalsa: 0 })
  })

  it('un programa que no contesta o un proceso que se cerró: una sola vez, y llega sin revisar', async () => {
    for (const [n, e] of [['colgado', new SinAvance()], ['cerrado', new Error('El proceso de calidad se cerró')]] as const) {
      const x = armar(n, 'm320.mp3', () => Promise.reject(e))
      await x.mirar()
      expect(x.veces()).toBe(1)
      expect(x.t.calidad).toMatchObject({ estado: 'sinRevisar', descartadas: 0 })
      expect(x.t.calidad!.noRevisado).toBeTruthy()
      expect(path.dirname(x.t.path!)).toBe(x.carpeta)
    }
  })

  it('lo que no es música se aparta a la primera, y a quien lo mandó se le anota como un archivo que no sirve', async () => {
    const x = armar('programa', 'programa.mp3', (f) => revisarArchivo(f, 'buena', deps))
    await x.mirar()
    expect(x.veces()).toBe(1)
    expect(x.t.calidad).toMatchObject({ estado: 'trucho', motivo: 'noEsMusica', descartadas: 1, es: 'Por dentro no es música' })
    expect(path.dirname(x.t.path!)).toBe(path.join(x.carpeta, DESCARTADOS))
    expect(fs.statSync(x.t.path!).size).toBe(fs.statSync(a('programa.mp3')).size)
    expect(x.hechos).toEqual(['danada'])
    expect(x.control.paraOtraFuente()).toMatchObject({ filas: [x.t], vetados: ['ana'] })
  }, 60_000)

  it('una copia de otra fuente que no se pudo revisar no se da por buena: dice «sin revisar», no «reemplazado»', async () => {
    const x = armar('otra-sin-revisar', 'cabeza.mp3', (f) => revisarArchivo(f, 'buena', deps))
    x.t.calidad = { estado: 'otraFuente', nota: 'F', es: null, motivo: 'inflado', descartadas: 1, intentos: 1, tuya: null }
    await x.mirar()
    expect(x.t.calidad).toMatchObject({ estado: 'sinRevisar', nota: null, descartadas: 1 })
    expect(x.t.calidad!.noRevisado).toMatch(/dañado o incompleto/)
    expect(x.control.cuenta()).toMatchObject({ reemplazados: 0 })
  }, 60_000)
})

describe('la carpeta entera de un disco', () => {
  const FALSO = path.join(__dirname, 'fixtures', 'sockseek-falso.mjs')
  const OPC: NapiaOptions = { calidad: 'cualquiera', sacarRemaster: true, primeros: null, saltearTenes: false }

  it('el tema que no es música va a descartados; la letra, la tapa y los otros archivos de la carpeta no son temas y no se apartan', async () => {
    const base = path.join(dir, 'disco'), datos = path.join(base, 'datos'), destino = path.join(base, 'NAPIA', 'Plan B - Love and Sex'), src = path.join(base, 'de-ana')
    fs.mkdirSync(src, { recursive: true })
    fs.copyFileSync(a('m320.mp3'), path.join(src, '01 - Love and Sex.mp3'))
    fs.copyFileSync(a('programa.mp3'), path.join(src, '02 - Candy.mp3'))
    fs.copyFileSync(a('medio.m4a'), path.join(src, '03 - Si No Le Contesto.m4a'))
    // lo que acompaña a un disco: la letra de cada tema, la tapa, las notas de quien lo armó
    fs.writeFileSync(path.join(src, '01 - Love and Sex.lrc'), '[00:01.00] la letra\n')
    fs.writeFileSync(path.join(src, '02 - Candy.lrc'), '[00:01.00] otra letra\n')
    fs.copyFileSync(a('foto.mp3'), path.join(src, 'cover.png'))
    fs.writeFileSync(path.join(src, 'info.nfo'), 'ripeado por alguien\n')
    fs.writeFileSync(path.join(src, 'disco.cue'), 'FILE "x.flac" WAVE\n')
    const temas = [{ n: 1, artist: 'Plan B', title: 'Love and Sex', duration: 30 }, { n: 2, artist: 'Plan B', title: 'Candy', duration: 30 }, { n: 3, artist: 'Plan B', title: 'Si No Le Contesto', duration: 30 }]
    const lista = listaDeDisco({ artista: 'Plan B', titulo: 'Love and Sex', edicion: { fuente: 'musicbrainz', id: 'mb-1', artista: 'Plan B', titulo: 'Love and Sex', anio: '2014', pais: 'US', formato: 'CD', temas: 3, tipo: 'Album' } }, temas)
    const env = { ...process.env, FALSO_DISCOS: JSON.stringify({ 'Love and Sex': fs.readdirSync(src).map((f) => path.join(src, f)) }) }
    const anotado: Record<string, unknown>[] = []
    const intento = await bajarCarpetaEntera(lista, {
      datos, carpeta: destino,
      correr: (csv, trabajo, indice) => new SockseekRun({ command: process.execPath, args: [FALSO, ...buildArgs({ csvPath: csv, outputDir: trabajo, options: OPC, indexPath: indice }), ...ARGS_CARPETA], env }, [], () => {}),
      revisar: (f) => revisarArchivo(f, 'cualquiera', deps),
      registro: (que, datos) => { if (que === 'carpetaTema') anotado.push(datos!) },
    })
    // el bueno llega; el que está a medio bajar, también, sin revisar; el programa, no
    expect(intento).toMatchObject({ llegaron: 2, truchos: 1, de: 3 })
    expect(anotado.map((x) => [x.tema, x.como, x.motivo ?? null])).toEqual([['Plan B - Love and Sex', 'llego', null], ['Plan B - Candy', 'trucho', 'noEsMusica'], ['Plan B - Si No Le Contesto', 'sinRevisar', null]])
    // y se dice, como en una lista (E211): hasta el 25/12 era uno más que «llegó»
    expect(intento.sinRevisar?.['plan b|si no le contesto']).toMatch(/dañado o incompleto/)
    expect(fs.readdirSync(path.join(destino, DESCARTADOS))).toEqual(['02 - Candy.mp3'])
    expect(fs.statSync(path.join(destino, DESCARTADOS, '02 - Candy.mp3')).size).toBe(fs.statSync(a('programa.mp3')).size)
    expect(fs.readdirSync(destino).filter((f) => /\.(?:lrc|png|nfo|cue)$/.test(f))).toEqual([])
  }, 120_000)
})
