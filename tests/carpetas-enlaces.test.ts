// Un enlace a otra carpeta (junction) nunca se saca ni se ofrece como «carpeta vacía», aunque lo que hay del otro lado esté vacío (E208;
// core/carpetas-creadas.ts): ni en Espacio, ni al vaciar la carpeta de donde salió todo, ni al terminar algo cortado, ni al deshacer un
// «Sacar al lado». Lo sacaba, y al deshacer volvía como carpeta común: la música iba a parar al disco equivocado. Con carpetas de verdad.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pruneEmpty } from '@paila/core/archive/extract'
import { OpJournal } from '@paila/core/journal'
import { Library } from '@paila/core/library'
import { recover } from '@paila/core/recovery'
import { vaciarOrigen } from '@paila/core/restos'
import { Space } from '@paila/core/space'

let dir: string, lib: Library, space: Space, raiz: number
const M = (rel = '') => path.join(dir, 'M', ...rel.split('/').filter(Boolean))
const enlazar = (rel: string) => { const otro = path.join(dir, `otro-${path.posix.basename(rel)}`); fs.mkdirSync(otro); fs.mkdirSync(path.dirname(M(rel)), { recursive: true }); fs.symlinkSync(otro, M(rel), 'junction') }
const sigue = (rel: string) => !!fs.lstatSync(M(rel), { throwIfNoEntry: false })?.isSymbolicLink()
const vacias = () => space.junk().emptyDirs.map((d) => d.rel).sort()
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-enlaces-')); fs.mkdirSync(M('Vieja/Adentro'), { recursive: true })
  lib = new Library(path.join(dir, 'paila.db'), null)
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
  raiz = lib.roots()[0].id; space = new Space(lib.db, () => lib.roots())
})
afterEach(() => { vi.restoreAllMocks(); lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('un enlace a otra carpeta', () => {
  it('Espacio no lo ofrece, ni a la carpeta que solo lo tiene a él, ni las tapas de al lado como restos', () => {
    enlazar('Enlace'); enlazar('Coleccion/Rock'); fs.writeFileSync(M('Coleccion/Folder.jpg'), 'x')
    const r = space.junk()
    expect(r.emptyDirs.map((d) => d.rel).sort()).toEqual(['Vieja', 'Vieja/Adentro'])
    expect(r.files).toEqual([])
  })
  it('Carpetas vacías no lo saca aunque se lo pidan, y dice por qué; las vacías de verdad, sí', () => {
    enlazar('Enlace')
    const r = space.empty.remove(['Enlace', 'Vieja/Adentro', 'Vieja'].map((rel) => ({ rootId: raiz, rel })))
    expect(sigue('Enlace')).toBe(true)
    expect(r).toMatchObject({ removed: 2, failed: [{ rel: 'Enlace', error: 'Es un enlace a otra carpeta: no se toca' }] })
    expect(fs.existsSync(M('Vieja'))).toBe(false)
  })
  it('Aplicar movió todo lo que tenía adentro: el enlace queda, y la carpeta de al lado que quedó vacía se va', () => {
    enlazar('Enlace')
    vaciarOrigen(lib.db, () => M(), [{ rootId: raiz, from: 'Enlace/a.mp3' }, { rootId: raiz, from: 'Vieja/Adentro/b.mp3' }])
    expect(sigue('Enlace')).toBe(true)
    expect(fs.existsSync(M('Vieja'))).toBe(false)
  })
  it('algo cortado antes de moverse: al abrir PAILA se saca la carpeta que quedó de más, no el enlace', async () => {
    enlazar('Enlace'); fs.writeFileSync(M('a.mp3'), 'a'); fs.mkdirSync(M('Enlace/Disco'))
    new OpJournal(lib.db).begin({ op: 'organizar', rootId: raiz, src: 'a.mp3', dst: 'Enlace/Disco/a.mp3', data: null })
    await recover(lib.db, { rootPath: () => M(), ffmpeg: 'ffmpeg' })
    expect(fs.existsSync(M('Enlace/Disco'))).toBe(false)
    expect(sigue('Enlace')).toBe(true)
  })
  it('deshacer «Sacar al lado» y comprimidos: igual', () => {
    enlazar('Enlace'); fs.mkdirSync(M('Enlace/Disco'))
    pruneEmpty(M(), M('Enlace/Disco'))
    expect(fs.readdirSync(path.join(dir, 'otro-Enlace'))).toEqual([])
    expect(sigue('Enlace')).toBe(true)
  })
})

it('una carpeta que no se pudo leer no se ofrece como vacía', () => {
  const real = fs.readdirSync
  vi.spyOn(fs, 'readdirSync').mockImplementation(((p: string, o?: unknown) => { if (String(p) === M('Vieja/Adentro')) throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); return real(p, o as never) }) as never)
  expect(vacias()).toEqual([])
})
