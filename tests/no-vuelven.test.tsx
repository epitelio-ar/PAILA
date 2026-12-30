// «Cuántos no vuelven» en pantalla (D229; apps/paila/ui/src/noVuelven.tsx): se dice antes de deshacer, a la vista y sin pintarlo de
// error, y después, en el resultado; en castellano e inglés. Y la cuenta de lo que se deshace junto. Se arma el HTML sin ventana.
import fs from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ponerIdioma } from '@paila/shared/idioma'
import type { HistoryEntry } from '@paila/shared/types'
import { NoVuelven, borradosAlDeshacer, noVolvieron } from '../apps/paila/ui/src/noVuelven'
import { botonCadena, deshacerVarias, extraResultado, quedanDespues } from '../apps/paila/ui/src/historialCadena'
import { comoDeshacer, vaEn } from '../apps/paila/ui/src/History'

afterEach(() => ponerIdioma('es'))
const src = (f: string) => fs.readFileSync(`apps/paila/ui/src/${f}`, 'utf8')
const e = (x: Partial<HistoryEntry>): HistoryEntry => ({ kind: 'aplicar', id: 1, at: '2026-12-23T10:00:00', files: 2, summary: 'x', undone: false, canUndo: true, whyNot: null, ...x } as HistoryEntry)

describe('cuántos archivos no vuelven', () => {
  it('antes: con la cuenta en negrita y lo demás que sí vuelve; es un dato, no un error', () => {
    const uno = renderToStaticMarkup(<NoVuelven n={1} />), varios = renderToStaticMarkup(<NoVuelven n={1200} />)
    expect(uno).toMatch(/1 archivo no vuelve<\/(b|strong)>: se borró para siempre\. Lo demás vuelve a como estaba\./)
    expect(varios).toMatch(/1\.200 archivos no vuelven<\/(b|strong)>: se borraron para siempre\./)
    expect(uno).not.toMatch(/error|atencion|peligro/)
    ponerIdioma('en')
    expect(renderToStaticMarkup(<NoVuelven n={2} />)).toMatch(/2 files won(&#x27;|')t come back<\/(b|strong)>: they were deleted for good\./)
  })

  it('después: lo que no volvió y la tapa que se quedó sin carpeta; si volvió todo, nada', () => {
    expect(noVolvieron({})).toBe('')
    expect(noVolvieron({ borrados: 0, tapasSinCarpeta: 0 })).toBe('')
    expect(noVolvieron({ borrados: 1 })).toBe(' 1 archivo no volvió: se borró para siempre.')
    expect(noVolvieron({ borrados: 2, tapasSinCarpeta: 1 })).toBe(' 2 archivos no volvieron: se borraron para siempre. 1 tapa de carpeta (cover.jpg) no volvió: su carpeta ya no existe.')
    expect(extraResultado({ borrados: 1 })).toContain('1 archivo no volvió')
    ponerIdioma('en')
    expect(noVolvieron({ borrados: 1, tapasSinCarpeta: 2 })).toBe(" 1 file didn't come back: it was deleted for good. 2 folder covers (cover.jpg) didn't come back: their folders are gone.")
  })

  it('la cuenta suma lo que se deshace junto, y cada tanda una sola vez', () => {
    const vieja = e({ id: 1, borrados: 2, cadena: [{ kind: 'aplicar', id: 2 }, { kind: 'tags', id: 2 }] as HistoryEntry['cadena'] })
    const nueva = e({ id: 2, borrados: 3 }), tags = e({ kind: 'tags', id: 2 }), ajena = e({ id: 9, borrados: 50 })
    const lista = [ajena, tags, nueva, vieja]
    expect(borradosAlDeshacer([nueva], lista)).toBe(3)
    expect(borradosAlDeshacer([vieja], lista)).toBe(5)
    expect(borradosAlDeshacer([vieja, nueva], lista)).toBe(5)
    expect(borradosAlDeshacer([tags], lista)).toBe(0)
  })

  it('cada pantalla que deshace o restaura lo dice antes o después', () => {
    expect(comoDeshacer(e({ borrados: 4 })).noVuelven).toBe(4)
    expect(comoDeshacer(e({})).noVuelven).toBe(0)
    // la línea («Lo último» y el de recién), la ventana antes (lo último ya aplicado) y al terminar
    expect(src('ChangesBar.tsx')).toContain('noVuelven={como.noVuelven}')
    for (const f of ['AplicarAntes.tsx', 'AplicarRecibo.tsx']) expect(src(f), f).toContain('noVuelven={deshacer.como.noVuelven}')
    expect(src('History.tsx').match(/noVuelven=\{/g)).toHaveLength(3) // las elegidas, la de una cadena y la de una sola
    expect(src('HistoryVolver.tsx')).toContain('noVuelven={p.borrados}')
    for (const f of ['ChangesBar.tsx', 'Cleanup.tsx', 'Space.tsx', 'historialCadena.tsx']) expect(src(f), f).toContain('noVolvieron(r)')
  })
})

describe('deshacer varias elegidas en el Historial', () => {
  const es = [e({ id: 3 }), e({ id: 2 }), e({ id: 1 })]
  const correr = async (failed: { rel: string; error: string; tuyo?: boolean }[]) => {
    const hizo: number[] = []
    const r = await deshacerVarias(es, async (x) => { hizo.push(x.id); return { done: 1, renglones: 2, failed: x.id === 3 ? failed : [] } })
    return { hizo, r }
  }
  it('lo que la persona cambió después se dice y no frena a las más viejas (la misma regla del motor)', async () => {
    const { hizo, r } = await correr([{ rel: 'a.mp3', error: 'Después cambiaste el álbum', tuyo: true }])
    expect(hizo).toEqual([3, 2, 1])
    expect(r).toMatchObject({ hechos: 6, fallados: [{ rel: 'a.mp3', tuyo: true }] })
  })
  it('una falla de verdad sí: nada a medias', async () => {
    expect((await correr([{ rel: 'a.mp3', error: 'El disco no está conectado' }])).hizo).toEqual([3])
  })
})

describe('el Historial cuenta lo que hay', () => {
  it('un Aplicar va solo en las pestañas de lo que tuvo', () => {
    const a = e({ partes: [{ kind: 'tags', id: 1 }, { kind: 'papelera', id: 2 }] })
    expect(['all', 'tags', 'moves', 'trash', 'rep', 'pl'].filter((f) => vaEn(a, f))).toEqual(['all', 'tags', 'trash'])
    expect(vaEn(e({ kind: 'organizar' }), 'moves')).toBe(true); expect(vaEn(e({ kind: 'organizar' }), 'tags')).toBe(false)
  })
  it('el botón dice cuántas deshace de verdad, y las otras de después se dicen aparte', () => {
    const vieja = e({ id: 1, cadena: [{ kind: 'aplicar', id: 4 }] as HistoryEntry['cadena'] })
    const lista = [e({ id: 4 }), e({ id: 3 }), e({ id: 2 }), e({ id: 5, undone: true }), vieja, e({ id: 0 })]
    expect(botonCadena(vieja)).toBe('Deshacer esta y la otra que tocó lo mismo después'); expect(quedanDespues(vieja, lista)).toBe(2)
    expect(botonCadena(e({ cadena: [1, 2, 3].map((id) => ({ kind: 'aplicar', id })) as HistoryEntry['cadena'] }))).toBe('Deshacer esta y las 3 que tocaron lo mismo después')
  })
  it('lo deshecho no lleva el sello de «Aplicado»', () => {
    expect(src('History.tsx')).toMatch(/\{e\.undone \? <Pildora[^\n]*\{T\.deshechoSello\}<\/Pildora>\n\s*: <span className=\{`pill/)
  })
})
