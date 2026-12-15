// Espacio → «Lo que no es música»: las carpetas viejas que quedaron sin ningún tema y solo con su tapa (Folder.jpg, cover.jpg,
// front.jpg, las miniaturas del Reproductor de Windows). Antes la tapa contaba como «algo»: la carpeta no salía ni vacía ni con
// restos, y en la Música del autor quedaron unas 40 así después de Organizar (repaso del 15/12: «por fuera de Biblioteca hay mucha
// música», y era casi todo carpetas huecas). Ahora se ven: las miniaturas del Reproductor como auxiliares (tildadas), y Folder.jpg,
// cover.jpg o front.jpg como «tapaSola», SIN tildar, con su imagen para mirarla (pueden ser imágenes que él eligió para la carpeta:
// El autor, 15/12, «¿pensaste bien esa decisión?»). Sacadas, la carpeta sale vacía. Donde hay un tema (o un comprimido) no se toca.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { Space } from '@paila/core/space'

let dir: string, lib: Library, space: Space
const M = (rel: string) => path.join(dir, 'M', ...rel.split('/'))
const put = (rel: string, data = 'x') => { fs.mkdirSync(path.dirname(M(rel)), { recursive: true }); fs.writeFileSync(M(rel), data) }

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-huecas-'))
  put('Folder.jpg') // la de la carpeta de música misma: nunca
  put('Rock/Folder.jpg') // Rock tiene un tema adentro (Random): se queda
  put('Rock/Callejeros/Folder.jpg')
  put('Rock/Spinetta/Pescado Rabioso/Folder.jpg')
  put('Rock/Random/la reina momo.mp3')
  put('2002 - Los Calientes Remixes/Folder.jpg'); put('2002 - Los Calientes Remixes/AlbumArtSmall.jpg')
  put('2002 - Los Calientes Remixes/Babasónicos - Los Calientes Remixes (2002).jpg') // una imagen que no es tapa: sin tildar
  put('2007. El disco de tu corazón/covers/front.jpg')
  put('Paul/Shadow (Remixes)/AlbumArt_{B5020207-474E-4720-769F-5E2C4832C200}_Large.jpg')
  put('Disco/01 - Uno.flac'); put('Disco/cover.jpg') // con música: la tapa se queda
  put('Comprimido/disco.zip'); put('Comprimido/Folder.jpg') // un comprimido puede tener el disco: no se toca
  lib = new Library(path.join(dir, 'paila.db'), null)
  await lib.addRoot(M(''), [{ rel: '', kind: 'musica' }])
  space = new Space(lib.db, () => lib.roots())
})
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('Espacio: tapas en carpetas sin música', () => {
  it('las tapas de carpetas sin ningún tema salen como restos; donde hay música, no', () => {
    const j = space.junk()
    const tapas = j.files.filter((f) => f.kind === 'tapaSola').map((f) => f.rel).sort()
    expect(tapas).toEqual([
      '2002 - Los Calientes Remixes/Folder.jpg',
      '2007. El disco de tu corazón/covers/front.jpg',
      'Rock/Callejeros/Folder.jpg',
      'Rock/Spinetta/Pescado Rabioso/Folder.jpg',
    ])
    // las miniaturas que arma el Reproductor de Windows, en carpetas sin temas: auxiliares (las que Espacio tilda de entrada)
    const miniaturas = j.files.filter((f) => /AlbumArt/.test(f.rel)).map((f) => f.kind)
    expect(miniaturas).toEqual(['basura', 'basura'])
    const todos = j.files.map((f) => f.rel)
    for (const r of ['Folder.jpg', 'Rock/Folder.jpg', 'Disco/cover.jpg', 'Comprimido/Folder.jpg']) expect(todos).not.toContain(r)
    // la imagen que no es tapa sigue siendo «imagen suelta», sin tildar de entrada
    expect(j.files.find((f) => f.rel.endsWith('(2002).jpg'))?.kind).toBe('imagen')
    expect(j.byKind.tapaSola?.count).toBe(4)
  })

  it('sacadas las tapas (a la papelera), esas carpetas salen vacías para sacarlas', async () => {
    const rootId = lib.roots()[0].id
    const tapas = space.junk().files.filter((f) => f.kind === 'tapaSola' || /AlbumArt/.test(f.rel)).map((f) => ({ rootId, rel: f.rel }))
    const r = await space.trashFiles(tapas)
    expect(r.moved).toBe(6)
    const vacias = space.junk().emptyDirs.map((d) => d.rel)
    expect(vacias).toEqual(expect.arrayContaining(['Rock/Callejeros', 'Rock/Spinetta', 'Rock/Spinetta/Pescado Rabioso', '2007. El disco de tu corazón', 'Paul']))
    expect(vacias).not.toContain('Rock')
    expect(fs.existsSync(M('Rock/Random/la reina momo.mp3'))).toBe(true)
    expect(fs.existsSync(M('Disco/cover.jpg'))).toBe(true)
  })

  it('la imagen para mirarla: solo imágenes dentro de la carpeta de música, nunca afuera', () => {
    const rootId = lib.roots()[0].id
    expect(space.imagen(rootId, 'Disco/cover.jpg')).toMatch(/^data:image\/jpeg;base64,/)
    expect(space.imagen(rootId, 'Disco/01 - Uno.flac')).toBeNull() // no es una imagen
    expect(space.imagen(rootId, '../paila.db')).toBeNull()
    expect(space.imagen(rootId, path.join(dir, 'M', 'Disco', 'cover.jpg'))).toBeNull() // una ruta completa no
    expect(space.imagen(9999, 'Disco/cover.jpg')).toBeNull()
    expect(space.dentro(rootId, 'Disco/..\\..\\paila.db')).toBeNull()
  })
})
