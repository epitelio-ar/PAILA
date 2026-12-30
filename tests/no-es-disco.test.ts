// Una carpeta con nombre de formato, de calidad o de cajón de sastre no es un disco (prueba con personas, 29/12: a ocho temas de
// `Sueltos/FLAC` PAILA les proponía «FLAC» de disco, ya tildado). Y una sola lista para la carpeta y para el tag.
import { afterEach, describe, expect, it } from 'vitest'
import { realAlbum } from '@paila/core/albums'
import { openDb, type Db } from '@paila/core/db'
import { tidy } from '@paila/core/tidy'
import { carpetaDeSueltos, carpetaNombraDisco, noNombraDisco } from '@paila/shared/no-es-disco'

const NO = ['FLAC', 'flac', 'MP3', 'WAV', '320', '320 kbps', 'MP3 320', 'MP3 (320kbps)', '[FLAC]', 'FLAC 24-96', 'FLAC 24bit 96kHz', 'Hi-Res', 'Sueltos', 'Varios', 'Descargas', 'Downloads', 'Recibidos',
  'New folder', 'Nueva carpeta', 'Música', 'Musica', 'mis temas sueltos', 'Temas', 'Playlists', 'Para revisar', 'Singles', 'Sueltos FLAC', 'FLAC sueltos', 'Celular']
const SI = ['Salón', 'Nuevos días', 'Nada personal', 'Varios caminos', '1989', '21', 'Mix de emociones', 'Discovery', 'Wave of Mutilation', 'Opus Dei', 'La máquina de hacer pájaros', 'Musicology', 'Disco Inferno', 'Setlist', 'Disco A', 'Opus', 'Wave', 'Songs', 'Otros aires', 'Ape Escape', 'Singles Going Steady']

let db: Db | null = null
afterEach(() => { db?.close(); db = null })
const discoDe = (rels: [rel: string, album: string | null][]) => {
  db = openDb(':memory:')
  db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
  const st = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, duration, artist, title, album) VALUES (1, ?, 1, 1, 'musica', 'flac', 'flac', 200, 'Los Faroles', ?, ?)")
  rels.forEach(([rel, album], i) => st.run(rel, `Tema ${i + 1}`, album))
  return tidy(db, ['folder']).changes.filter((c) => c.field === 'album').map((c) => c.to)
}
const enCarpeta = (d: string, album: string | null = null): [string, string | null][] => [1, 2, 3, 4].map((n) => [`${d}/Los Faroles - Tema ${n}.flac`, album])

describe('nombres que no son un disco', () => {
  it('formatos, calidades y cajones de sastre; no los discos que se les parecen', () => {
    expect(NO.filter((v) => !noNombraDisco(v))).toEqual([])
    expect(SI.filter((v) => noNombraDisco(v) || !carpetaNombraDisco(v))).toEqual([])
    expect(NO.filter((v) => realAlbum(v))).toEqual([]) // la misma lista vale para el tag
  })
  it('la carpeta con de quién es o de cuándo; un formato no la hace de sueltos', () => {
    for (const v of ['Charly García - Sueltos', 'Singles 2020', '2020 - FLAC', 'CD1', 'Disco 2', 'Lado B']) expect(carpetaNombraDisco(v), v).toBe(false)
    for (const v of ['Sueltos', 'Singles 2020', 'Charly García - Sueltos', 'Varios (2004)']) expect(carpetaDeSueltos(v), v).toBe(true)
    for (const v of ['FLAC', 'Nuevos días', 'Salón', 'CD1']) expect(carpetaDeSueltos(v), v).toBe(false)
  })
  it('PAILA no propone «FLAC» ni «Sueltos» de disco, tampoco copiándolo de un tema que ya lo decía; el de verdad, sí', () => {
    for (const d of ['Sueltos/FLAC', 'Rock/Sueltos', 'Descargas', 'Los Faroles/320', 'Los Faroles/2020 - MP3', 'Los Faroles/Salón/CD1']) expect(discoDe(enCarpeta(d)), d).toEqual([])
    expect(discoDe([...enCarpeta('Rock/Salón', 'FLAC').slice(0, 3), ['Rock/Salón/Los Faroles - Tema 9.flac', null]])).toEqual([])
    expect(discoDe(enCarpeta('Los Faroles/2004 - Salón'))).toEqual(['Salón', 'Salón', 'Salón', 'Salón'])
  })
})
