// El año se lee igual en todos los caminos (core/anio.ts): el escaneo y quien escribe los tags, en cada formato. El 27/12, en un WAV con « 2014»
// (un espacio adelante) cambiar otro dato se negaba: uno leía 201 y el otro 2014.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { anioDeFecha } from '@paila/core/anio'
import { probe } from '@paila/core/probe'
import { readTags } from '@paila/core/tagio'
import { armar, ffmpeg, ffprobe, type Bib } from './deshacer-borrado-base'
import { ck, data, fmt, forma, id3, info } from './bloques-base'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })
it.each([['2014', '2014'], [' 2014', '2014'], ['  2014-06-17', '2014'], ['20140617', '2014'], ['98', '98'], [' ', ''], [null, '']])('«%s» → «%s»', (s, q) => { expect(anioDeFecha(s)).toBe(q) })

const conFecha = async (ext: string, fecha: string) => {
  const rel = `x.${ext}`
  b = await armar({ temas: [], copias: [], sueltos: [[rel, '']], antes: (d) => {
    const f = path.join(d, 'M', rel)
    if (ext === 'wav') fs.writeFileSync(f, forma('WAVE', [fmt, info({ IART: 'Ana', INAM: 'Uno', ICRD: fecha }), data]))
    else execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anoisesrc=d=1:a=0.2:seed=3', '-metadata', `date=${fecha}`, '-metadata', 'title=Uno', '-metadata', 'artist=Ana', f])
  } })
  return { id: b.id(rel), file: b.M(rel) }
}
describe('en cada formato, el mismo año para el escaneo y para quien escribe, y otro dato se cambia', () => {
  it.each(['mp3', 'flac', 'm4a', 'wav', 'ogg'].flatMap((e) => [[e, ' 2014'], [e, '20140617']]))('%s con «%s»', async (ext, fecha) => {
    const { id, file } = await conFecha(ext, fecha)
    expect([(await probe(ffprobe, file)).year, readTags(file).year]).toEqual(['2014', '2014'])
    b!.changes.stage([id], 'genre' as never, 'Tango'); expect((await b!.changes.apply()).failed).toEqual([])
    expect(await probe(ffprobe, file)).toMatchObject({ year: '2014', genre: 'Tango' })
  })
  it('el ID3 de un WAV con el espacio', async () => {
    const { file } = await conFecha('wav', '2014'); fs.writeFileSync(file, forma('WAVE', [fmt, data, ck('id3 ', id3({ TDRC: ' 2014' }))]))
    expect([(await probe(ffprobe, file)).year, readTags(file).year]).toEqual(['2014', '2014'])
  })
})
