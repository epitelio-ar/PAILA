// «Ver qué está haciendo» durante un Aplicar solo decía a qué hora empezó (el autor, 23/12: 66 clics en 15 segundos). Ahora dice en qué
// paso va y cuántos cambios faltan (core/aplicar-pasos.ts), con el avance que ya manda core/aplicar.ts.
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { pasosDelAplicar } from '@paila/core/aplicar-pasos'
import { ponerIdioma } from '@paila/shared/idioma'
import type { JobState, PendingChange } from '@paila/shared/types'
import { JobPanel } from '../apps/paila/ui/src/jobs'

afterEach(() => ponerIdioma('es'))
const c = (fileId: number, field: string) => ({ fileId, field }) as Pick<PendingChange, 'fileId' | 'field'>
// 1 a la papelera, 6 cambios de nombre o tags en 2 temas, 2 que se mueven, 1 tapa
const lista = [c(9, 'papelera'), c(1, 'title'), c(1, 'artist'), c(1, 'album'), c(2, 'title'), c(2, 'artist'), c(2, 'filename'), c(1, 'mover'), c(2, 'mover'), c(1, 'cover')]

describe('en qué paso va un Aplicar', () => {
  const { inicio, en } = pasosDelAplicar(lista)
  const va = (done: number) => { const r = en({ done, total: 10 }); return [r.paso, r.done] }
  it('cada paso en su orden, y lo que va cuenta cambios aunque se escriba de a un archivo', () => {
    expect(inicio).toMatchObject({ done: 0, total: 10 })
    expect(va(0)).toEqual(['Mandando a la papelera', 0])
    expect(va(1)).toEqual(['Escribiendo nombres y datos', 1])
    expect(va(2)).toEqual(['Escribiendo nombres y datos', 4]) // terminó el primero de los 2 temas: 3 de sus 6 cambios
    expect(va(3)).toEqual(['Moviendo a su carpeta', 7]) // terminaron los 2: antes decía 3 y saltaba a 7
    expect(va(8)).toEqual(['Moviendo a su carpeta', 8])
    expect(va(9)).toEqual(['Poniendo tapas', 9])
    expect(va(10)).toEqual(['Terminando', 10])
  })
  it('nunca va para atrás', () => {
    const xs = [0, 1, 2, 3, 7, 8, 9, 10].map((d) => en({ done: d, total: 10 }).done!)
    expect(xs).toEqual([...xs].sort((a, b) => a - b))
  })
  it('si el total no es el de esa lista, no inventa un paso', () => { expect(en({ done: 3, total: 12 })).toEqual({}) })
})

describe('el detalle de «Ver qué está haciendo»', () => {
  const job: JobState = { kind: 'apply', label: 'Aplicando', running: true, done: 312, total: 939, current: 'Rock/uno.mp3', paso: 'Escribiendo nombres y datos', found: 0, errors: 0, startedAt: Date.now() - 5000, finishedAt: null, summary: null, cancelling: false, failed: false, problems: [], waiting: null }
  const ver = (j: JobState) => renderToStaticMarkup(<JobPanel job={j} unit="cambios" abierto />).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  it('dice el paso, cuántos faltan y el archivo, no solo a qué hora empezó', () => {
    const t = ver(job)
    expect(t).toContain('Escribiendo nombres y datos · faltan 627 de 939 cambios')
    expect(t).toContain('Ahora: Rock/uno.mp3')
    expect(t).toMatch(/Empezó a las/)
  })
  it('en inglés también', () => { ponerIdioma('en'); expect(ver({ ...job, paso: 'Writing names and details' })).toContain('Writing names and details · 627 of 939 cambios left') })
  it('un trabajo sin pasos dice igual cuántos faltan', () => { expect(ver({ ...job, paso: undefined })).toContain('faltan 627 de 939') })
})
