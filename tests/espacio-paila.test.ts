// Lo que guarda PAILA y ocupa lugar, arriba de Espacio (EspacioPaila.lista.ts; hasta el 29/12, «Para hacer» del Inicio): la papelera,
// los respaldos viejos y su carpeta, sin invitar a vaciar (E176). Y el renglón Espacio de Arreglar (Estado.lista.ts) cuenta de la papelera solo lo que el panel de vaciar trae tildado (@paila/shared/papelera-vaciar.ts
// `librePapelera`). Cuatro casos: todo se borra sin perder nada, casi nada, mezcla y papelera vacía. La papelera se arma a mano
// (tests/fixtures/papelera.ts), sin ffmpeg.
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BackupInfo, TrashSummary } from '@paila/shared/types'
import { ponerIdioma } from '@paila/shared/idioma'
import { comoEsta, librePapelera, type LibrePapelera } from '@paila/shared/papelera-vaciar'
import { guardaPaila, VIEJO_MS, type DatosEspacio } from '../apps/paila/ui/src/EspacioPaila.lista'
import { renglonEspacio } from '../apps/paila/ui/src/Estado.lista'
import { papelera, type Papelera } from './fixtures/papelera'

const AHORA = Date.parse('2026-12-29T12:00:00Z')
const resumen = (bytes: number, files: number): TrashSummary => ({ bytes, files, backups: 0, tracks: bytes, other: 0, warn: true, limit: 5e9, offline: 0 })
const base = (d: Partial<DatosEspacio>): DatosEspacio => ({ papelera: null, papeleraLibre: null, respaldos: [], carpetaRespaldos: 'D:/R', carpetaOk: false, ahora: AHORA, ...d })
const fila = (p: TrashSummary, l: LibrePapelera | null) => guardaPaila(base({ papelera: p, papeleraLibre: l }))[0]
const peso = (b: number) => `${Math.round(b / 1e6)} MB`

ponerIdioma('es')
afterAll(() => ponerIdioma('es'))

describe('librePapelera: la misma cuenta que el panel de vaciar al abrirse', () => {
  let p: Papelera
  beforeEach(() => { p = papelera() })
  afterEach(() => p.cerrar())
  // repetidos con la misma huella que la copia que se quedó: se borran sin perder nada (el panel los trae tildados)
  const repetidos = (n: number) => { const q = p.tema('Bib/Queda.flac', { md5: 'igual' }); p.tanda(1, Array.from({ length: n }, (_, i) => ({ rel: `Viejos/T${i}.mp3`, kept: q, md5: 'igual' }))) }
  // versiones tuyas que PAILA reemplazó con lo de NAPIA: sin otra copia
  const reemplazos = (n: number) => { for (let k = 1; k <= n; k++) p.reemplazo(k, `Bib/A/T${k}.mp3`, `Bib/A/T${k}.flac`, 'bandeja-1') }

  it('todo se borra sin perder nada', () => {
    repetidos(3)
    const l = librePapelera(p.usage())
    expect(l).toEqual({ bytes: 3000, files: 3, sinCopia: 0 })
    expect(comoEsta(l, 3000)).toBe('todo')
  })
  it('casi nada (el caso del dueño: 1 de 1.250)', () => {
    reemplazos(30); repetidos(1)
    const l = librePapelera(p.usage())
    expect(l).toEqual({ bytes: 1000, files: 1, sinCopia: 30 })
    expect(comoEsta(l, 31000)).toBe('casiNada')
  })
  it('mezcla', () => {
    reemplazos(3); repetidos(3)
    const l = librePapelera(p.usage())
    expect(l).toEqual({ bytes: 3000, files: 3, sinCopia: 3 })
    expect(comoEsta(l, 6000)).toBe('mezcla')
  })
  it('papelera vacía', () => {
    expect(librePapelera(p.usage())).toEqual({ bytes: 0, files: 0, sinCopia: 0 })
  })
})

describe('arriba de Espacio: dice cuánto ocupa la papelera y no invita a vaciarla', () => {
  it('todo se borra sin perder nada: lo dice, y el único botón es mirarla', () => {
    const r = fila(resumen(3.2e9, 1204), { bytes: 3.2e9, files: 1204, sinCopia: 0 })
    expect(r.acciones).toEqual(['verPapelera'])
    expect(r.texto).toBe('La papelera ocupa **3,2 GB** (1.204 archivos). Sin perder nada se puede borrar **3,2 GB**.')
  })
  it('lo que no tiene otra copia va primero', () => {
    expect(fila(resumen(14.2e9, 1250), { bytes: 5e6, files: 1, sinCopia: 1249 })).toMatchObject({ acciones: ['verPapelera'], texto: 'La papelera ocupa **14,2 GB** (1.250 archivos). **1.249 archivos** no tienen otra copia en tu música: si la vaciás, se pierden. Sin perder nada se puede borrar **5 MB**.' })
    // nada que se pueda borrar sin perder: ni lo menciona
    expect(fila(resumen(6e9, 2), { bytes: 0, files: 0, sinCopia: 1 }).texto).toBe('La papelera ocupa **6 GB** (2 archivos). **1 archivo** no tiene otra copia en tu música: si la vaciás, se pierde.')
  })
  it('mientras no se sabe: cuánto ocupa; vacía o sin datos, no hay renglón', () => {
    expect(fila(resumen(14.2e9, 1250), null).texto).toBe('La papelera ocupa **14,2 GB** (1.250 archivos).')
    expect(fila(resumen(0, 0), { bytes: 0, files: 0, sinCopia: 0 })).toBeUndefined()
    expect(guardaPaila(base({ respaldos: null, carpetaRespaldos: undefined }))).toEqual([])
  })
  it('en inglés', () => {
    ponerIdioma('en')
    expect(fila(resumen(14.2e9, 1250), { bytes: 5e6, files: 1, sinCopia: 1249 }).texto).toBe('The trash takes up **14.2 GB** (1,250 files). **1,249 files** have no other copy in your music: emptying it loses them. You can delete **5 MB** without losing anything.')
    ponerIdioma('es')
  })
})

describe('los respaldos', () => {
  const respaldo = (dias: number, bytes: number, extra: Partial<BackupInfo> = {}): BackupInfo => ({ id: Math.round(dias * 1000 + bytes), op: 'tags', ref: 1, rootId: 1, dir: 'x', files: 3, bytes, createdAt: new Date(AHORA - dias * 86400e3).toISOString(), complete: true, exists: true, trashDir: null, ...extra } as BackupInfo)
  it('los de más de un mes, en su lugar, sumando lo que ocupan; los que se cortaron a la mitad también', () => {
    const respaldos = [respaldo(45, 300e6), respaldo(40, 200e6), respaldo(3, 900e6), respaldo(60, 50e6, { trashDir: 'P' }), respaldo(60, 70e6, { complete: false }), respaldo(60, 20e6, { exists: false })]
    expect(guardaPaila(base({ respaldos }))).toEqual([{ key: 'respaldos', icono: 'history', texto: '**3 respaldos** de hace más de un mes: **570 MB**.', acciones: ['verRespaldos'] }])
    expect(guardaPaila(base({ respaldos: [respaldo(29, 1e6)] }))).toEqual([])
    expect(VIEJO_MS).toBe(30 * 24 * 3600_000)
  })
  it('la carpeta de fábrica, solo si ya hay respaldos al lado de la música y hasta que digas «Así está bien»', () => {
    const respaldos = [respaldo(2, 10e6)], claves = (d: Partial<DatosEspacio>) => guardaPaila(base(d)).map((r) => r.key)
    expect(claves({ carpetaRespaldos: null, respaldos })).toEqual(['carpeta'])
    expect([claves({ carpetaRespaldos: null }), claves({ carpetaRespaldos: null, respaldos, carpetaOk: true }), claves({ respaldos })]).toEqual([[], [], []])
  })
})

describe('el renglón Espacio de «Cómo está tu colección»', () => {
  const sinWav = { count: 0, saving: 0 }
  it('todo: lo que ocupa, como antes', () => {
    expect(renglonEspacio(sinWav, 3e9, peso, { bytes: 3e9, files: 10, sinCopia: 0 })).toMatchObject({ texto: '3000 MB en la papelera', hay: true })
  })
  it('mezcla: solo lo que se borra sin perder nada', () => {
    expect(renglonEspacio(sinWav, 10e9, peso, { bytes: 4e9, files: 200, sinCopia: 300 })).toMatchObject({ texto: '4000 MB de los 10000 MB de la papelera', hay: true })
  })
  it('casi nada: no cuenta como lugar para hacer, y dice por qué', () => {
    expect(renglonEspacio(sinWav, 14.2e9, peso, { bytes: 5e6, files: 1, sinCopia: 1249 })).toMatchObject({ texto: '14200 MB en la papelera, con 1.249 archivos sin otra copia', hay: false })
    ponerIdioma('en')
    expect(renglonEspacio(sinWav, 14.2e9, peso, { bytes: 5e6, files: 1, sinCopia: 1249 }).texto).toBe('14200 MB in the trash, with 1,249 files that have no other copy')
    expect(renglonEspacio(sinWav, 10e9, peso, { bytes: 4e9, files: 200, sinCopia: 300 }).texto).toBe('4000 MB of the 10000 MB in the trash')
    ponerIdioma('es')
  })
  it('vacía o todavía sin saber', () => {
    expect(renglonEspacio(sinWav, 0, peso, null)).toMatchObject({ texto: 'nada grande para liberar', hay: false })
    expect(renglonEspacio(sinWav, 2e9, peso, null)).toMatchObject({ texto: '2000 MB en la papelera', hay: true })
  })
})
