// La fila de un tema (playlists, historia, análisis, tags, notas) pasa a un archivo solo cuando hay evidencia de que es ESE archivo
// (core/mismo-tema.ts). Antes, un archivo nuevo se quedaba con la fila de un desaparecido si pesaba y duraba lo mismo, y eso no
// prueba nada: dos MP3 de bitrate fijo o dos WAV del mismo largo pesan y duran igual. Acá, con audio de verdad: temas distintos
// que pesan y duran lo mismo, y cada caso de mover o renombrar a mano. La pregunta de siempre: ¿cada fila quedó con SU sonido?
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ScanStatus } from '@paila/shared/types'

// Para frenar el escaneo en un punto fijo (no por tiempo ni por el aviso de avance, que puede llegar tarde): justo antes de leer
// el archivo número N, o de decodificar el número N para comparar el sonido.
const frenar = { alLeer: 0, alOir: 0, leidos: 0, oidos: 0, ya: () => {} }
vi.mock('@paila/core/probe', async (importar) => {
  const de = await importar<typeof import('@paila/core/probe')>()
  return { ...de, probe: (f: string, p: string) => { if (++frenar.leidos === frenar.alLeer) frenar.ya(); return de.probe(f, p) } }
})
vi.mock('@paila/core/audiohash', async (importar) => {
  const de = await importar<typeof import('@paila/core/audiohash')>()
  return { ...de, pcmHash: (f: string, p: string) => { if (++frenar.oidos === frenar.alOir) frenar.ya(); return de.pcmHash(f, p) } }
})
const { Library } = await import('@paila/core/library')
const { findFfprobe } = await import('@paila/core/probe')
const { pcmHash } = await import('@paila/core/audiohash')
const { ANALYSIS_VERSION } = await import('@paila/core/queue')

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ffprobe = findFfprobe()!
let dir = '', lib: InstanceType<typeof Library>, largo = 2, alAvisar: ((s: ScanStatus) => void) | null = null
const M = (rel = '', raiz = 'M') => path.join(dir, raiz, ...rel.split('/').filter(Boolean))
/** Un tema: un tono. Todos duran lo mismo y, en MP3 de bitrate fijo o en WAV, pesan lo mismo. `meta`: sus tags. */
function tema(rel: string, freq: number, meta: Record<string, string> = {}, raiz = 'M') {
  fs.mkdirSync(path.dirname(M(rel, raiz)), { recursive: true })
  const fijo = rel.endsWith('.mp3') ? ['-b:a', '128k', '-write_xing', '0'] : []
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=${largo}`, ...fijo, ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), M(rel, raiz)])
}
const mover = (de: string, a: string, raizA = 'M') => { fs.mkdirSync(path.dirname(M(a, raizA)), { recursive: true }); fs.renameSync(M(de), M(a, raizA)) }
/** Como pasar un archivo a otro disco copiando y borrando con un programa que no conserva la fecha. */
const copiarYBorrar = (de: string, a: string) => { fs.mkdirSync(path.dirname(M(a)), { recursive: true }); fs.copyFileSync(M(de), M(a)); fs.rmSync(M(de)); const t = new Date(Date.now() + 5000 + Math.random() * 1e6); fs.utimesSync(M(a), t, t) }
/** Otro programa le cambia los tags (y con eso el tamaño y la fecha) sin tocar el sonido. */
const otroProgramaLeCambiaLosTags = (rel: string) => { const tmp = M(rel) + '.tmp.mp3'; execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', M(rel), '-c', 'copy', '-write_xing', '0', '-metadata', 'title=Un título bastante más largo que el de antes', '-metadata', 'comment=tocado por otro programa', tmp]); fs.renameSync(tmp, M(rel)) }

type Fila = { id: number; rel: string; falta: boolean }
const filas = () => (lib.db.prepare('SELECT id, rel_path AS rel, missing_at IS NOT NULL AS falta FROM files ORDER BY id').all() as { id: number; rel: string; falta: number }[]).map((r) => ({ ...r, falta: !!r.falta })) as Fila[]
const idDe = (rel: string) => (lib.db.prepare('SELECT id FROM files WHERE rel_path = ?').get(rel) as { id: number }).id
const donde = (id: number) => { const r = filas().find((x) => x.id === id)!; return r.falta ? `FALTA ${r.rel}` : r.rel }
const sonido = new Map<number, string>() // el sonido de cada tema cuando entró: su identidad de verdad
/** Arma la biblioteca, la escanea y anota qué sonido es cada fila. `analizados`: con la huella del sonido guardada, como después del análisis. */
async function armar(analizados: boolean, raices = ['M']) {
  lib = new Library(path.join(dir, 'paila.db'), ffprobe, (s) => alAvisar?.(s))
  for (const r of raices) { fs.mkdirSync(M('', r), { recursive: true }); await lib.addRoot(M('', r), [{ rel: '', kind: 'musica' }]) }
  await lib.scan()
  sonido.clear()
  for (const f of filas()) sonido.set(f.id, await pcmHash(ffmpeg, lib.trackPath(f.id)!))
  if (analizados) analizar()
}
/** Guarda la huella del sonido de cada tema a la vista, con el tamaño y la fecha de su fila (lo que deja la cola del análisis). */
function analizar() {
  for (const [id, md5] of sonido) lib.db.prepare(`INSERT OR REPLACE INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, audio_md5, audio_size, audio_mtime, prints_at, grade)
    SELECT id, ?, size, mtime, 'x', ?, size, mtime, 'x', 'A' FROM files WHERE id = ? AND missing_at IS NULL`).run(ANALYSIS_VERSION, md5, id)
}
/** LA pregunta: ninguna fila a la vista quedó con el archivo de otro tema. Devuelve cuántas filas hay a la vista. */
async function cadaUnaConLoSuyo() {
  const vivas = filas().filter((f) => !f.falta)
  for (const f of vivas) { const antes = sonido.get(f.id); if (antes) expect(`${f.rel}: ${await pcmHash(ffmpeg, lib.trackPath(f.id)!)}`).toBe(`${f.rel}: ${antes}`) }
  return vivas.length
}
const pesanYDuranIgual = () => expect(new Set((lib.db.prepare('SELECT size, duration FROM files').all() as { size: number; duration: number }[]).map((r) => `${r.size}|${r.duration}`)).size).toBe(1)
const empezar = () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-mismo-')) }
afterEach(() => { alAvisar = null; largo = 2; Object.assign(frenar, { alLeer: 0, alOir: 0, ya: () => {} }); try { lib?.close() } catch { /* ya estaba cerrada */ } if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = '' })

describe('un archivo nuevo no se queda con la historia de otro tema', () => {
  for (const analizados of [false, true]) it(`un tema borrado a propósito y otro distinto que pesa y dura lo mismo (${analizados ? 'analizados' : 'sin analizar'}): el nuevo entra como nuevo`, async () => {
    empezar(); tema('Disco/01 uno.mp3', 300); tema('Disco/02 dos.mp3', 400)
    await armar(analizados)
    pesanYDuranIgual()
    const uno = idDe('Disco/01 uno.mp3')
    fs.rmSync(M('Disco/01 uno.mp3'))
    tema('Bajados/otra cosa.mp3', 900)
    for (let i = 0; i < 2; i++) await lib.scan()
    expect(donde(uno)).toBe('FALTA Disco/01 uno.mp3')
    expect(idDe('Bajados/otra cosa.mp3')).not.toBe(uno)
    expect(await cadaUnaConLoSuyo()).toBe(2)
  })

  it('un disco de WAV del mismo largo: se renombran dos y se borra uno; nadie se cruza', async () => {
    empezar(); for (let i = 1; i <= 4; i++) tema(`Disco/0${i}.wav`, 200 + 100 * i)
    await armar(false)
    pesanYDuranIgual()
    const [a, b, c, d] = [1, 2, 3, 4].map((i) => idDe(`Disco/0${i}.wav`))
    mover('Disco/01.wav', 'Disco/uno.wav'); mover('Disco/02.wav', 'Otra carpeta/dos.wav'); fs.rmSync(M('Disco/03.wav')); tema('Disco/nuevo.wav', 950)
    await lib.scan()
    expect([a, b, c, d].map(donde)).toEqual(['Disco/uno.wav', 'Otra carpeta/dos.wav', 'FALTA Disco/03.wav', 'Disco/04.wav'])
    expect(await cadaUnaConLoSuyo()).toBe(4)
  })
})

describe('el tema que moviste o renombraste a mano sigue siendo ese tema', () => {
  it('sin analizar todavía: renombrar, mover de carpeta y pasar a otra carpeta de música (el archivo no cambia: mismo tamaño y fecha)', async () => {
    empezar(); for (let i = 1; i <= 3; i++) tema(`Disco/0${i}.mp3`, 200 + 100 * i)
    await armar(false, ['M', 'Otra'])
    const [a, b, c] = [1, 2, 3].map((i) => idDe(`Disco/0${i}.mp3`))
    mover('Disco/01.mp3', 'Disco/renombrado.mp3'); mover('Disco/02.mp3', 'Lejos/de acá/02.mp3'); mover('Disco/03.mp3', 'tres.mp3', 'Otra')
    const s = await lib.scan()
    expect([a, b, c].map(donde)).toEqual(['Disco/renombrado.mp3', 'Lejos/de acá/02.mp3', 'tres.mp3'])
    expect(s.toProbe).toBe(0) // es el mismo archivo: ni se vuelve a leer
    expect(await cadaUnaConLoSuyo()).toBe(3)
  })

  it('a otro disco, copiando y borrando (cambia la fecha): con el mismo nombre alcanza si además dura lo mismo y tiene los mismos tags', async () => {
    empezar(); for (let i = 1; i <= 3; i++) tema(`Disco/0${i}.mp3`, 200 + 100 * i, { artist: 'Los Mismos', title: `Tema ${i}` })
    await armar(false)
    const ids = [1, 2, 3].map((i) => idDe(`Disco/0${i}.mp3`))
    for (let i = 1; i <= 3; i++) copiarYBorrar(`Disco/0${i}.mp3`, `En otro disco/0${i}.mp3`)
    await lib.scan()
    expect(ids.map(donde)).toEqual([1, 2, 3].map((i) => `En otro disco/0${i}.mp3`))
    expect(await cadaUnaConLoSuyo()).toBe(3)
  })

  it('a otro disco y con otro nombre: analizado, se reconoce por el sonido; sin analizar no hay evidencia y queda desaparecido, con su historia', async () => {
    for (const analizados of [true, false]) {
      empezar(); for (let i = 1; i <= 3; i++) tema(`Disco/0${i}.mp3`, 200 + 100 * i)
      await armar(analizados)
      const ids = [1, 2, 3].map((i) => idDe(`Disco/0${i}.mp3`))
      // al revés: el que ahora se llama «1» era el 3
      for (let i = 1; i <= 3; i++) copiarYBorrar(`Disco/0${i}.mp3`, `En otro disco/cambiado ${4 - i}.mp3`)
      for (let k = 0; k < 2; k++) await lib.scan()
      expect(ids.map(donde)).toEqual(analizados ? [3, 2, 1].map((n) => `En otro disco/cambiado ${n}.mp3`) : [1, 2, 3].map((i) => `FALTA Disco/0${i}.mp3`))
      expect(await cadaUnaConLoSuyo()).toBe(3)
      expect(filas()).toHaveLength(analizados ? 3 : 6)
      lib.close(); fs.rmSync(dir, { recursive: true, force: true })
    }
    dir = ''
  })

  it('renombrado y además con los tags cambiados por otro programa (otro tamaño y otra fecha): por el sonido', async () => {
    empezar(); tema('Disco/01.mp3', 300, { title: 'Uno' }); tema('Disco/02.mp3', 400, { title: 'Dos' })
    await armar(true)
    const [a, b] = [idDe('Disco/01.mp3'), idDe('Disco/02.mp3')]
    otroProgramaLeCambiaLosTags('Disco/01.mp3'); mover('Disco/01.mp3', 'Disco/uno arreglado.mp3')
    await lib.scan()
    expect([a, b].map(donde)).toEqual(['Disco/uno arreglado.mp3', 'Disco/02.mp3'])
    expect(await cadaUnaConLoSuyo()).toBe(2)
  })

  it('dos temas que intercambian el nombre: cada fila sigue a su archivo, no al nombre', async () => {
    empezar(); tema('Disco/A.mp3', 300); tema('Disco/B.mp3', 400); tema('Disco/C.mp3', 500)
    await armar(false)
    const [a, b, c] = ['A', 'B', 'C'].map((n) => idDe(`Disco/${n}.mp3`))
    mover('Disco/A.mp3', 'Disco/x.mp3'); mover('Disco/B.mp3', 'Disco/A.mp3'); mover('Disco/x.mp3', 'Disco/B.mp3')
    const s = await lib.scan()
    expect([a, b, c].map(donde)).toEqual(['Disco/B.mp3', 'Disco/A.mp3', 'Disco/C.mp3'])
    expect(s.toProbe).toBe(0)
    expect(await cadaUnaConLoSuyo()).toBe(3)
    // y una rueda de tres, con uno que además se va a otra carpeta
    mover('Disco/A.mp3', 'Disco/x.mp3'); mover('Disco/B.mp3', 'Disco/A.mp3'); mover('Disco/C.mp3', 'Disco/B.mp3'); mover('Disco/x.mp3', 'Otra/C.mp3')
    await lib.scan()
    expect([a, b, c].map(donde)).toEqual(['Disco/A.mp3', 'Otra/C.mp3', 'Disco/B.mp3'])
    expect(await cadaUnaConLoSuyo()).toBe(3)
    expect(filas()).toHaveLength(3)
  })

  it('duplicados exactos (hasta en la fecha): renombrar uno, y después los dos a la vez, cada uno en su carpeta', async () => {
    empezar(); tema('Uno/tema.mp3', 300); tema('Otro/distinto.mp3', 700)
    fs.mkdirSync(M('Dos')); fs.copyFileSync(M('Uno/tema.mp3'), M('Dos/tema.mp3')); const st = fs.statSync(M('Uno/tema.mp3')); fs.utimesSync(M('Dos/tema.mp3'), st.atime, st.mtime)
    await armar(true)
    const [uno, dos] = [idDe('Uno/tema.mp3'), idDe('Dos/tema.mp3')]
    mover('Uno/tema.mp3', 'Uno/el mismo.mp3')
    await lib.scan()
    expect([uno, dos].map(donde)).toEqual(['Uno/el mismo.mp3', 'Dos/tema.mp3'])
    mover('Uno/el mismo.mp3', 'Uno/a.mp3'); mover('Dos/tema.mp3', 'Dos/b.mp3')
    await lib.scan()
    expect([uno, dos].map(donde)).toEqual(['Uno/a.mp3', 'Dos/b.mp3'])
    // los dos a una carpeta nueva y con otros nombres: no hay cómo saber cuál es cuál; ninguno recibe la historia del otro por azar
    mover('Uno/a.mp3', 'Juntos/x.mp3'); mover('Dos/b.mp3', 'Juntos/y.mp3')
    await lib.scan()
    expect([uno, dos].map(donde)).toEqual(['FALTA Uno/a.mp3', 'FALTA Dos/b.mp3'])
    expect(filas().filter((f) => !f.falta).map((f) => f.rel).sort()).toEqual(['Juntos/x.mp3', 'Juntos/y.mp3', 'Otro/distinto.mp3'])
  })

  it('se copia un tema (la copia conserva la fecha) y después otro programa le cambia los tags al original: la historia se queda con el original', async () => {
    empezar(); tema('Disco/tema.mp3', 440, { title: 'Uno' }); tema('Disco/otro.mp3', 880, { title: 'Dos' })
    await armar(true)
    const id = idDe('Disco/tema.mp3')
    fs.copyFileSync(M('Disco/tema.mp3'), M('Disco/tema - copia.mp3'))
    const st = fs.statSync(M('Disco/tema.mp3')); fs.utimesSync(M('Disco/tema - copia.mp3'), st.atime, st.mtime) // como el Explorador
    otroProgramaLeCambiaLosTags('Disco/tema.mp3')
    await lib.scan()
    expect(donde(id)).toBe('Disco/tema.mp3')
    expect(filas().filter((f) => !f.falta).map((f) => f.rel).sort()).toEqual(['Disco/otro.mp3', 'Disco/tema - copia.mp3', 'Disco/tema.mp3'])
    expect(lib.status.phase).not.toMatch(/reconectad/)
    await lib.scan()
    expect(donde(id)).toBe('Disco/tema.mp3')
  })

  it('un escaneo cancelado a la mitad no cruza nada, y el siguiente termina de reconectar', async () => {
    empezar(); for (let i = 1; i <= 6; i++) tema(`Disco/0${i}.mp3`, 200 + 100 * i)
    await armar(true)
    const ids = [1, 2, 3, 4, 5, 6].map((i) => idDe(`Disco/0${i}.mp3`))
    for (let i = 1; i <= 6; i++) copiarYBorrar(`Disco/0${i}.mp3`, `En otro disco/cambiado ${7 - i}.mp3`)
    Object.assign(frenar, { leidos: 0, alLeer: 3, ya: () => lib.stop() }) // frena justo antes de leer el tercero
    const s = await lib.scan(1)
    expect(s.outcome).toBe('stopped')
    frenar.alLeer = 0
    expect(await cadaUnaConLoSuyo()).toBeLessThan(6)
    await lib.scan()
    expect(ids.map(donde)).toEqual([6, 5, 4, 3, 2, 1].map((n) => `En otro disco/cambiado ${n}.mp3`))
    expect(await cadaUnaConLoSuyo()).toBe(6)
    expect(filas()).toHaveLength(6)
  })

  // El caso caro: movidos, renombrados y con otra fecha, ya analizados. Hay que decodificarlos para comparar el sonido.
  it('frenado mientras compara el sonido: lo ya comparado queda guardado, el cartel dice cuántos, y el escaneo siguiente sigue con el resto', async () => {
    empezar()
    for (let i = 1; i <= 6; i++) { largo = 1 + i; tema(`Disco/0${i}.mp3`, 200 + 100 * i) } // cada uno con su duración
    await armar(true)
    const ids = [1, 2, 3, 4, 5, 6].map((i) => idDe(`Disco/0${i}.mp3`))
    for (let i = 1; i <= 6; i++) copiarYBorrar(`Disco/0${i}.mp3`, `En otro disco/cambiado ${7 - i}.mp3`)
    const visto: string[] = []
    alAvisar = (s) => { if (s.running) visto.push(`${s.phase} ${s.probed}/${s.toProbe}`) }
    Object.assign(frenar, { oidos: 0, alOir: 4, ya: () => lib.stop() }) // frena cuando empieza a decodificar el cuarto (ese se termina)
    const s = await lib.scan(1)
    alAvisar = null; frenar.alOir = 0
    expect(s.outcome).toBe('stopped')
    // los cuatro que se llegaron a comparar quedaron reconectados; los otros, sin anotar (ni como nuevos)
    expect(ids.map(donde).filter((d) => !d.startsWith('FALTA'))).toHaveLength(4)
    expect(filas()).toHaveLength(6)
    expect(s.phase).toBe('Escaneo detenido: 4 de 6 guardados (el resto, en el próximo escaneo)')
    expect(await cadaUnaConLoSuyo()).toBe(4)
    // mientras comparaba se vio el avance, con su propio texto
    expect(visto.some((v) => /Comparando el sonido/.test(v))).toBe(true)
    frenar.leidos = 0
    await lib.scan()
    expect(frenar.leidos).toBe(2) // el siguiente lee solo los que faltaban
    expect(ids.map(donde)).toEqual([6, 5, 4, 3, 2, 1].map((n) => `En otro disco/cambiado ${n}.mp3`))
    expect(await cadaUnaConLoSuyo()).toBe(6)
  })

  it('en pausa, la comparación del sonido espera', async () => {
    empezar()
    for (let i = 1; i <= 3; i++) { largo = 1 + i; tema(`Disco/0${i}.mp3`, 200 + 100 * i) }
    await armar(true)
    for (let i = 1; i <= 3; i++) copiarYBorrar(`Disco/0${i}.mp3`, `Otro/x${i}.mp3`)
    let enPausa = -1 // cuántos se habían empezado a decodificar cuando se soltó la pausa
    Object.assign(frenar, { oidos: 0, alOir: 2, ya: () => { lib.pause(); setTimeout(() => { enPausa = frenar.oidos; lib.resume() }, 1500) } })
    const s = await lib.scan(1)
    expect(s.outcome).not.toBe('stopped')
    expect(enPausa).toBe(2) // un segundo y medio después de pausar no había empezado con el tercero
    expect(await cadaUnaConLoSuyo()).toBe(3)
  })
})
