// «Escuchando» sin nada sonando ofrece algo tuyo con su play, y con algo sonando la barra y la pantalla no se pisan (rediseño 1.3, paso 2).
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { intercalar } from '../apps/paila/ui/src/NadaSuena'

const ui = (f: string) => fs.readFileSync(path.join(__dirname, '../apps/paila/ui/src', f), 'utf8')

describe('Escuchando sin nada sonando', () => {
  it('ofrece una playlist y un disco, y así; con una sola clase de cosas, esas', () => {
    expect(intercalar(['p1', 'p2', 'p3'], ['d1'], 7)).toEqual(['p1', 'd1', 'p2', 'p3'])
    expect(intercalar([], ['d1', 'd2'], 7)).toEqual(['d1', 'd2'])
    expect(intercalar(['p1', 'p2', 'p3'], ['d1', 'd2', 'd3'], 4)).toEqual(['p1', 'd1', 'p2', 'd2'])
    expect(intercalar([], [], 7)).toEqual([])
  })
  it('cada cosa que ofrece suena al tocarla, por el mismo camino que en el Inicio', () => {
    expect(ui('NadaSuena.tsx')).toContain('onClick={o.poner}')
    expect(ui('NadaSuena.tsx')).toContain('onClick={ofrece.poner}')
    expect(ui('App.tsx')).toMatch(/<NadaSuena [^]*?onPlaylist=\{playPlaylist\} onDisco=\{playAlbum\}/)
  })
  it('en Escuchando la barra espaciadora pausa lo que suena, aunque en la tabla haya otro tema elegido', () => {
    expect(ui('playerTeclas.ts')).toContain('if (selected && selected !== t.suena() && !(expanded && t.suena() != null)) onPlaySelected(); else toggle()')
  })
  it('la barra de abajo se achica solo si hay algo sonando en grande', () => {
    expect(ui('Player.tsx')).toContain('const expanded = !!enGrande && q.current != null')
  })
})
