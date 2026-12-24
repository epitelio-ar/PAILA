// Lo que la pantalla Organizar dice de la lista (apps/paila/ui/src/organizarSumado.ts): «ya está en lo que vas a aplicar (N temas)» y
// «ya cuenta los cambios de nombre de N temas» cuentan como la barra de arriba, no todo lo que hay en la lista (revisión de E200, F2).
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { PendingChange } from '@paila/shared/types'
import { moverEnLista } from '../apps/paila/ui/src/organizarSumado'
import { loQueAplicaLaBarra } from '../apps/paila/ui/src/aplicarOpciones'

const mover = (fileId: number, after: string, mas: Partial<PendingChange> = {}) => ({ id: -fileId, fileId, rel: 'x', field: 'mover', before: 'x', after, ...mas }) as PendingChange
const nombre = (fileId: number, field: string, mas: Partial<PendingChange> = {}) => ({ id: 100 + fileId, fileId, rel: 'x', field, before: 'a', after: 'b', ...mas }) as PendingChange
const leer = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')
const VISTA = [{ fileId: 1, to: 'B/Uno.mp3' }, { fileId: 2, to: 'B/Dos.mp3' }, { fileId: 3, to: 'B/Tres.mp3' }]

describe('Organizar: lo que dice de la lista es lo que aplica la barra de arriba', () => {
  it('todo elegido y a los mismos lugares: «ya está», con el número de la barra', () => {
    const lista = [mover(1, 'B/Uno.mp3'), mover(2, 'B/Dos.mp3'), mover(3, 'B/Tres.mp3')]
    const r = moverEnLista(lista, VISTA)
    expect(r).toMatchObject({ elegidos: 3, deOrdenar: 0, sumado: 'elegido', otraForma: 0 })
    expect(r.elegidos).toBe(loQueAplicaLaBarra(lista).filter((p) => p.field === 'mover').length)
  })
  it('todo propuesto por Ordenar sola: no es «lo que vas a aplicar», es lo de Ordenar', () => {
    const lista = [mover(1, 'B/Uno.mp3', { sola: true }), mover(2, 'B/Dos.mp3', { sola: true }), mover(3, 'B/Tres.mp3', { sola: true })]
    expect(moverEnLista(lista, VISTA)).toMatchObject({ elegidos: 0, deOrdenar: 3, sumado: 'ordenar' })
  })
  it('una parte elegida y otra de Ordenar (antes decía «ya está… 3 temas» y la barra aplicaba 1): queda el botón Sumar', () => {
    const lista = [mover(1, 'B/Uno.mp3'), mover(2, 'B/Dos.mp3', { sola: true }), mover(3, 'B/Tres.mp3', { sola: true })]
    const r = moverEnLista(lista, VISTA)
    expect(r).toMatchObject({ elegidos: 1, deOrdenar: 2, sumado: null, otraForma: 0 })
    expect(loQueAplicaLaBarra(lista)).toHaveLength(1)
  })
  it('lo elegido con otra forma de carpetas: no está, y dice cuántos van a otro lugar', () => {
    const lista = [mover(1, 'Rock/Uno.mp3'), mover(2, 'B/Dos.mp3'), mover(3, 'B/Tres.mp3')]
    expect(moverEnLista(lista, VISTA)).toMatchObject({ elegidos: 3, sumado: null, otraForma: 1 })
  })
  it('lo que falló no cuenta en ningún lado', () => {
    expect(moverEnLista([mover(1, 'B/Uno.mp3', { error: 'chocó' })], [VISTA[0]])).toMatchObject({ elegidos: 0, deOrdenar: 0, sumado: null })
  })
  it('la vista previa y el botón Sumar piden la cuenta «solo con lo elegido»; Ordenar, la de todo', () => {
    expect(leer('apps/paila/electron/ipc/cleanup.ts')).toContain("pedido('org:plan', (_e, o: OrganizeOptions) => planes(o, 'elegido', quietosPorPares(lib.db)))")
    expect(leer('apps/paila/electron/ipc/aplicar.ts')).toContain("const plan = await planes(o, 'elegido', quietosPorPares(db))")
    expect(leer('apps/paila/electron/ipc/ordenar.ts')).toContain('const planNuevo = () => planes(reglaElegida(db), true, quietosPorPares(db))')
    expect(leer('packages/core/revision-armar.ts')).toContain('d.organizer.plan(reglaElegida(d.db), true, quietosPorPares(d.db))')
  })
  it('«ya cuenta los cambios de nombre de N temas»: solo los nombres que la barra va a escribir', () => {
    const lista = [nombre(1, 'title'), nombre(1, 'artist'), nombre(2, 'filename', { sola: true }), nombre(3, 'album', { error: 'no se pudo' }), nombre(4, 'cover'), nombre(5, 'bpm'), mover(6, 'B/Seis.mp3')]
    expect(moverEnLista(lista, []).nombres).toBe(1) // el tema 1 (dos datos, un tema); el 2 es de Ordenar sola, el 3 falló, tapa y BPM no mueven
    expect(moverEnLista([nombre(2, 'filename', { sola: true })], []).nombres).toBe(0)
  })
})
