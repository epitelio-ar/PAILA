// Pendrive y celular, sin pantalla (apps/paila/ui/src/copia.ts y copiarA.ts): qué se manda a copiar según lo elegido, si entra, y «Copiar a…».
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { TODA_LA_MUSICA, type ExportPlan, type PhonePlan } from '@paila/shared/types'
import { cuentaCelular, cuentaEquipo, deFabrica, queSeCopia, sobra } from '../apps/paila/ui/src/copia'

const pl = { tipo: 'playlist' as const, id: 8, nombre: 'Para el auto', ids: [5, 3, 9] }
const con = (...ids: number[]) => new Set(ids)

describe('qué se copia', () => {
  it('una playlist entera, o toda tu música, va por su número: sale en su orden y con su nombre', () => {
    expect(queSeCopia(pl, con(3, 5, 9), [3, 5, 9], 'x')).toEqual({ playlistId: 8 })
    expect(queSeCopia({ tipo: 'toda', id: TODA_LA_MUSICA, nombre: 'Toda tu música', ids: [1, 2] }, con(1, 2), [2, 1], 'x')).toEqual({ playlistId: TODA_LA_MUSICA })
    expect(queSeCopia({ ...pl, ids: [5, 3, 5] }, con(3, 5), [3, 5], 'x')).toEqual({ playlistId: 8 }) // con un tema repetido, igual
  })
  it('con algo destildado o sumado van los temas: los de la playlist en su orden y después el resto', () => {
    expect(queSeCopia(pl, con(9, 5), [9, 5], 'Para el auto')).toEqual({ ids: [5, 9], name: 'Para el auto' })
    expect(queSeCopia(pl, con(5, 3, 9, 1), [1, 3, 5, 9], 'n')).toEqual({ ids: [5, 3, 9, 1], name: 'n' })
  })
  it('un disco va en su orden, y los sueltos como se ven', () => {
    expect(queSeCopia({ tipo: 'disco', id: 8, nombre: 'Disco', ids: [2, 1] }, con(1, 2), [1, 2], 'Disco')).toEqual({ ids: [2, 1], name: 'Disco' })
    expect(queSeCopia({ tipo: 'sueltos' }, con(1, 2), [2, 1], 'Temas elegidos')).toEqual({ ids: [2, 1], name: 'Temas elegidos' })
  })
  it('toda tu música va en carpetas; lo demás, numerado y en una sola', () => {
    expect(deFabrica(true)).toMatchObject({ equipo: { carpetas: true, auto: true }, celular: { layout: 'discos' } })
    expect(deFabrica(false)).toMatchObject({ equipo: { carpetas: false, numbered: true, fat32: true, convert: true, keepFlac: false }, celular: { layout: 'lista', numbered: true } })
  })
})

describe('si entra', () => {
  const plan = { items: [{ fileId: 1, rel: 'a/b.flac', outName: '001 - B.aiff', action: 'convert', why: 'FLAC' }], skipped: [], warnings: ['No alcanza', 'otro'], totalBytes: 30, freeBytes: 20, convertCount: 1, copyCount: 0, folder: 'E:/x' } as unknown as ExportPlan
  it('cuánto sobra; si entra o no se sabe el lugar, nada', () => {
    expect(sobra({ bytes: 30, libre: 20 })).toBe(10)
    expect(sobra({ bytes: 20, libre: 20 })).toBe(0)
    expect(sobra({ bytes: 30, libre: null })).toBe(0)
  })
  it('que no alcanza lo dice la barra, una vez; los demás avisos quedan', () => {
    expect(cuentaEquipo(plan)).toMatchObject({ temas: 1, bytes: 30, libre: 20, convierten: 1, avisos: ['otro'], impide: false, ejemplos: [{ de: 'b.flac', a: '001 - B.aiff', convierte: true }] })
    expect(cuentaEquipo({ ...plan, freeBytes: 99, warnings: ['otro'] }).avisos).toEqual(['otro'])
    const celu = { ...plan, items: [], warnings: ['adentro de tu música', 'No alcanza', 'otro'], insideLibrary: true } as unknown as PhonePlan
    expect(cuentaCelular(celu)).toMatchObject({ impide: true, avisos: ['adentro de tu música', 'otro'] })
  })
})

describe('«Copiar a…»', () => {
  it('abre la pantalla y le deja lo pedido, una sola vez, esté abierta o no', async () => {
    const idas: string[] = []
    vi.stubGlobal('window', { dispatchEvent: (e: CustomEvent<string>) => { idas.push(e.detail); return true } })
    const { alPedirCopia, copiarA } = await import('../apps/paila/ui/src/copiarA')
    const llegaron: unknown[] = []
    copiarA({ tipo: 'estos', ids: [1, 2] })
    const dejar = alPedirCopia((p) => llegaron.push(p))
    copiarA({ tipo: 'playlist', id: 8, nombre: 'Para el auto' })
    dejar()
    alPedirCopia((p) => llegaron.push(p))()
    expect(idas).toEqual(['carry', 'carry'])
    expect(llegaron).toEqual([{ tipo: 'estos', ids: [1, 2] }, { tipo: 'playlist', id: 8, nombre: 'Para el auto' }])
    vi.unstubAllGlobals()
  })
  it('está en una playlist, en un disco, en la barra de Temas y en el clic derecho', () => {
    const ui = (f: string) => fs.readFileSync(path.resolve(__dirname, '../apps/paila/ui/src', f), 'utf8')
    for (const f of ['PaginaPlaylist.tsx', 'PaginaDisco.tsx', 'BarraTemas.tsx', 'MenuTema.tsx']) expect(ui(f), f).toMatch(/copiarA\(\{ tipo: '/)
  })
})
