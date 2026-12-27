// La imagen de la carpeta de un disco es la que llevan sus temas (core/tapa-carpeta.ts). En «Eye In The Sky» de The Alan Parsons
// Project los 10 temas tenían la tapa original (500×499) y Discos y tapas proponía la de una reedición (599×591) «En 0 de 10 temas +
// cover.jpg»: la carpeta quedaba con una tapa y los temas con otra (el autor, 23/12). Internet va simulado.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Changes } from '@paila/core/changes'
import { imageInfo } from '@paila/core/coverstore'
import { readCover, writeTags } from '@paila/core/tagio'
import { AlbumSources } from '@paila/core/albumsources'
import { AlbumCheck } from '@paila/core/albumrun'
import { Covers } from '@paila/core/covers'
import { tapasAlDia } from '@paila/core/covers-guardadas'
import { tapaParaCarpeta } from '@paila/core/tapa-carpeta'
import { descartarVistos } from '@paila/core/aplicar'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { esNueva } from '../apps/paila/ui/src/AlbumsCovers'
import type { FetchFn } from '@paila/core/online/http'
import { ayudasTapas, coverOf } from './fixtures/tapas'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
let dir: string, lib: Library, ch: Changes
const { tone, enPapelera } = ayudasTapas(() => dir)
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-tapa-carpeta-'))
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe()!)
  ch = new Changes(lib.db, (i) => lib.trackPath(i), ffmpeg, path.join(dir, 'datos', 'resguardo'))
})
afterEach(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

/** Una imagen lisa de ese tamaño (también impar) y color. */
const img = (w: number, h: number, color: string, ext = 'jpg') => {
  const f = path.join(dir, `${color}-${w}x${h}.${ext}`)
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=64x64`, '-vf', `format=${ext === 'png' ? 'rgb24' : 'yuvj444p'},scale=${w}:${h}`, '-frames:v', '1', f])
  return fs.readFileSync(f)
}
const DISCO = 'Alan/Eye'
const enCarpeta = (n: string) => path.join(dir, 'M', ...DISCO.split('/'), ...n.split('/'))
const archivo = (t: string) => enCarpeta(`${t}.mp3`)
/** Cuánto mide de lado la imagen de ese archivo (null = no está). */
const mide = (n: string) => (fs.existsSync(enCarpeta(n)) ? imageInfo(fs.readFileSync(enCarpeta(n)))!.width : null)

/** El disco, con la tapa de cada tema (null = sin tapa), y lo que se propone si internet tiene esa imagen. `cd`: en qué subcarpeta va cada tema. */
async function buscar(tapas: (Buffer | null)[], web: Buffer, cd: (i: number) => string = () => '', antes = () => {}) {
  const T = (i: number) => `${cd(i)}T${i}`
  tapas.forEach((_, i) => tone(`${DISCO}/${T(i)}.mp3`, { artist: 'Alan', title: `T${i}`, album: 'Eye', track: String(i + 1) }, 300 + i * 100))
  tapas.forEach((b, i) => { if (b) writeTags(archivo(T(i)), { cover: JSON.stringify({ mime: imageInfo(b)!.mime, data: b.toString('base64') }) }) })
  await lib.addRoot(path.join(dir, 'M'), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  antes()
  const fetchFn: FetchFn = async (url) => {
    if (url.includes('musicbrainz.org')) return { ok: true, status: 200, json: async () => ({ releases: [{ id: 'r1', score: 100, title: 'Eye', status: 'Official', 'track-count': tapas.length, 'artist-credit': [{ name: 'Alan' }], 'release-group': { id: 'g1' } }] }) }
    if (url.includes('coverartarchive.org/release/r1/')) return { ok: true, status: 200, json: async () => ({}), arrayBuffer: async () => web.buffer.slice(web.byteOffset, web.byteOffset + web.length) } as never
    return { ok: false, status: 404, json: async () => ({}) }
  }
  const covers = new Covers(lib.db, ch, (i) => lib.trackPath(i), new AlbumCheck(lib.db, new AlbumSources(lib.db, { ua: 't', fetchFn, gapMs: 0 })), { ua: 't', fetchFn, gapMs: 0, ffmpeg })
  const mirar = async () => (await covers.scan(() => {}, () => false)).find((x) => x.album === 'Eye')!
  return { covers, mirar, p: await mirar() }
}

describe('la imagen de la carpeta es la que llevan los temas', () => {
  it('todos con la misma tapa y sin cover.jpg: se arma con esa, no con la de otra edición; los temas no se tocan', async () => {
    const original = img(500, 499, 'red')
    const { covers, mirar, p } = await buscar([original, original, original], img(599, 591, 'green'))
    expect(p).toMatchObject({ embed: 0, folderFile: true, why: null, proposed: { width: 500, height: 499, source: 'la que ya llevan los temas' } })
    expect(covers.stage([p.key])).toEqual({ tracks: 0, folders: 1 })
    expect((await ch.apply()).failed).toEqual([])
    expect(fs.readFileSync(enCarpeta('cover.jpg')).equals(original)).toBe(true)
    expect(readCover(archivo('T0'))).toBe(coverOf(original))
    // ya está: al buscar de nuevo no se propone otra vez
    const otra = await mirar()
    expect(otra).toMatchObject({ proposed: null, folder: { name: 'cover.jpg', width: 500, height: 499 } })
    expect(otra.why).toMatch(/Queda la que tiene/)
  })

  it('con tapas distintas entre sí no se elige ninguna, tampoco la de internet', async () => {
    const { p } = await buscar([img(500, 500, 'red'), img(500, 500, 'red'), img(500, 500, 'blue')], img(600, 600, 'green'))
    expect(p.proposed).toBeNull()
    expect(p.why).toMatch(/no llevan todos la misma tapa/)
  })

  it('la misma en dos tamaños: va la más grande a la carpeta y los temas siguen sin tocarse', async () => {
    const { covers, p } = await buscar([img(500, 500, 'red'), img(500, 500, 'red'), img(900, 900, 'red')], img(600, 600, 'green'))
    expect(p).toMatchObject({ embed: 0, folderFile: true, proposed: { width: 900, source: 'la que ya llevan los temas' } })
    expect(covers.stage([p.key])).toEqual({ tracks: 0, folders: 1 })
  })

  it('si la llevan en PNG, la carpeta queda como está (el cover.jpg es JPG)', async () => {
    const png = img(500, 500, 'red', 'png')
    const { p } = await buscar([png, png, png], img(600, 600, 'green'))
    expect(p.proposed).toBeNull()
    expect(p.why).toMatch(/en PNG/)
  })

  it('alguno sin tapa: hay algo que poner adentro, sigue como antes (la de internet a los temas y a la carpeta)', async () => {
    const { p } = await buscar([img(500, 500, 'red'), img(500, 500, 'red'), null], img(600, 600, 'green'))
    expect(p).toMatchObject({ embed: 3, without: 1, folderFile: true, proposed: { width: 600, source: 'Cover Art Archive' } })
  })

  it('la carpeta no es solo de ese disco: no se le pone nada, sigue como antes', async () => {
    for (const t of ['X', 'Y', 'Z']) tone(`${DISCO}/${t}.mp3`, { artist: 'Otro', title: t, album: `Suelto ${t}` })
    const roja = img(500, 500, 'red')
    const { p } = await buscar([roja, roja, roja], img(600, 600, 'green'))
    expect(p).toMatchObject({ proposed: null, folderFile: false, why: 'La que tiene ya es igual o mejor (500×500)' })
  })

  it('un cover.jpg más grande que la de los temas no se pisa, aunque el Folder.jpg de Windows sea chico', async () => {
    fs.mkdirSync(enCarpeta(''), { recursive: true })
    fs.writeFileSync(enCarpeta('cover.jpg'), img(700, 700, 'blue'))
    fs.writeFileSync(enCarpeta('Folder.jpg'), img(200, 200, 'red'))
    const roja = img(500, 500, 'red')
    const { p } = await buscar([roja, roja, roja], img(600, 600, 'green'))
    expect(p.proposed).toBeNull()
  })

  it('la buena que ya estaba en la carpeta (Front.jpg, la misma tapa) sigue ganando: es más grande que la de los temas', async () => {
    fs.mkdirSync(enCarpeta(''), { recursive: true })
    fs.writeFileSync(enCarpeta('Front.jpg'), img(1200, 1200, 'red'))
    fs.writeFileSync(enCarpeta('Folder.jpg'), img(200, 200, 'red'))
    const roja = img(980, 980, 'red')
    const { p } = await buscar([roja, roja, roja], img(1100, 1100, 'green'))
    expect(p).toMatchObject({ embed: 0, windowsFolder: true, proposed: { width: 1200, source: 'la carpeta (Front.jpg)' } })
  })

  it('compara de a una, soltando la ventana entre tapa y tapa', async () => {
    let veces = 0
    const f = path.join(dir, 'r.jpg'), files = [2, 6, 12].map((q, i) => {
      execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=600x600', '-frames:v', '1', '-q:v', String(q), f]) // la misma imagen, otros bytes
      tone(`${DISCO}/T${i}.mp3`, { artist: 'Alan', title: `T${i}` })
      writeTags(archivo(`T${i}`), { cover: coverOf(fs.readFileSync(f)) })
      return archivo(`T${i}`)
    })
    const r = await tapaParaCarpeta(files, null, false, ffmpeg, ch.covers, async () => { veces++ })
    expect(r.proposed).toMatchObject({ width: 600 })
    expect(veces).toBe(5) // tres lecturas y dos comparaciones
  })
})

describe('un disco doble: una carpeta por CD', () => {
  const cd = (i: number) => (i < 2 ? 'CD 1/' : 'CD 2/')
  for (const [caso, adentro, enCd2, web] of [
    ['temas de 1400, internet de 1200, CD 2 con uno de 2000', 1400, 2000, 1200],
    ['temas de 500, internet de 600, CD 2 con uno de 1200', 500, 1200, 600],
  ] as const) it(`${caso}: el del CD 2 no se cambia por uno más chico, y se cuenta solo el del CD 1`, async () => {
    const roja = img(adentro, adentro, 'red'), buena = img(enCd2, enCd2, 'red')
    const { covers, p } = await buscar([roja, roja, roja, roja], img(web, web, 'green'), cd, () => fs.writeFileSync(enCarpeta('CD 2/cover.jpg'), buena))
    expect(p).toMatchObject({ embed: 0, folderFile: true, carpetas: 1, proposed: { width: adentro } })
    expect(covers.stage([p.key])).toEqual({ tracks: 0, folders: 1 })
    expect((await ch.apply()).failed).toEqual([])
    expect([mide('CD 1/cover.jpg'), mide('CD 2/cover.jpg')]).toEqual([adentro, enCd2])
    expect(enPapelera('')).toEqual([])
  })

  it('con la de internet para los temas, tampoco se pisa la más grande del CD 2', async () => {
    const { covers, p } = await buscar([null, null, null, null], img(1200, 1200, 'green'), cd, () => fs.writeFileSync(enCarpeta('CD 2/cover.jpg'), img(2000, 2000, 'red')))
    expect(p).toMatchObject({ embed: 4, folderFile: true, carpetas: 1 })
    expect(covers.stage([p.key])).toEqual({ tracks: 4, folders: 1 })
    expect((await ch.apply()).failed).toEqual([])
    expect([mide('CD 1/cover.jpg'), mide('CD 2/cover.jpg')]).toEqual([1200, 2000])
  })

  it('sin imagen en ninguna: va a las dos, y se cuentan las dos', async () => {
    const roja = img(500, 500, 'red')
    const { covers, p } = await buscar([roja, roja, roja, roja], img(600, 600, 'green'), cd)
    expect(p.carpetas).toBe(2)
    expect(covers.stage([p.key])).toEqual({ tracks: 0, folders: 2 })
  })
})

describe('la pantalla nunca muestra una imagen y aplica otra', () => {
  /** Lo que dejó una versión anterior: el cover.jpg de otra edición, ya en la lista (a mano o sumado por Ordenar sola). */
  const conVieja = async (tapas: Buffer[], aMano: boolean) => {
    const ajena = img(599, 591, 'green')
    let id = 0
    const r = await buscar(tapas, ajena, undefined, () => {
      id = (lib.db.prepare("SELECT id FROM files WHERE rel_path LIKE '%T0.mp3'").get() as { id: number }).id
      ch.stageMany([{ id, field: 'folderCover', value: ch.covers.refValue(ajena) }])
      if (aMano) sumadoAMano(lib.db, { cambios: [{ id, field: 'folderCover' }] })
    })
    return { ...r, id, ajena, sha: ch.covers.put(ajena), alDia: () => tapasAlDia(lib.db, r.covers.last, '2000-01-01', ch.covers)[0] }
  }

  it('la ajena que eligió la persona queda: la tarjeta muestra esa, no la de los temas; al sacarla se ofrece la de los temas', async () => {
    const roja = img(500, 499, 'red')
    const { p, sha, alDia } = await conVieja([roja, roja, roja], true)
    expect(p.proposed).toMatchObject({ width: 500, height: 499 })
    const d = alDia()
    expect(d).toMatchObject({ staged: true, enLista: [{ sha, width: 599, height: 591, temas: 0, carpetas: 1 }] })
    expect(esNueva(d)).toBe(false)
    // lo que hace «Sacarla»: descartar justo los renglones que mostró la tarjeta, por el camino de «Descartar»
    const vistos = d.enLista!.flatMap((x) => x.vistos)
    expect([vistos.length, descartarVistos(lib.db, ch, vistos)]).toEqual([1, 0])
    expect(alDia().enLista).toBeUndefined()
    expect(esNueva(alDia())).toBe(true)
  })

  it('con temas de tapas distintas también se ve la que se va a poner, aunque ahora no se proponga ninguna', async () => {
    const { p, sha, alDia } = await conVieja([img(500, 500, 'red'), img(500, 500, 'red'), img(500, 500, 'blue')], true)
    expect(p.proposed).toBeNull()
    expect(alDia()).toMatchObject({ staged: true, enLista: [{ sha, carpetas: 1 }] })
  })

  it('la ajena que sumó Ordenar sola sale al buscar de nuevo; una tapa con nota (de otra herramienta) no se toca', async () => {
    const roja = img(500, 499, 'red')
    const { alDia, id, covers, ajena } = await conVieja([roja, roja, roja], false)
    expect(ch.list()).toEqual([])
    expect(alDia()).toMatchObject({ staged: false })
    ch.stageMany([{ id, field: 'cover', value: ch.covers.refValue(ajena) }])
    lib.db.prepare("INSERT INTO pending_nota (file_id, field, nota) VALUES (?, 'cover', '{}')").run(id)
    await covers.scan(() => {}, () => false)
    expect(ch.list().map((c) => c.field)).toEqual(['cover'])
  })

  it('«la que ya tienen los demás» suma otra imagen a propósito: queda, y es la que se ve', async () => {
    const roja = img(500, 500, 'red')
    const { covers, p, mirar } = await buscar([roja, roja, null], img(700, 700, 'green'))
    covers.stage([p.key], { [p.key]: 'propia' })
    sumadoAMano(lib.db, { cambios: covers.armados })
    await mirar() // buscar de nuevo no la saca
    expect(tapasAlDia(lib.db, covers.last, '2000-01-01', ch.covers)[0]).toMatchObject({ staged: true, enLista: [{ sha: ch.covers.put(roja), width: 500, temas: 1, carpetas: 1 }] })
  })
})
