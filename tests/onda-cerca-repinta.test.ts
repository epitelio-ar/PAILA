// La onda de cerca de Escuchando quedaba vacía (solo la grilla) cuando llegaba después del primer cuadro y el tema estaba en
// pausa: un mix largo («Batalla de cumbias 2024», 18 min) tarda ~5 s en armarse y nadie la volvía a pintar. Cada lienzo que
// pinta con useCuadros tiene que pasarle lo que dibuja (onda, golpes, cues) para pintarse al toque cuando cambia; y si la onda
// no se pudo armar, se dice en vez de dejar el recuadro mudo. Sin DOM en los tests: se controla el código.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { T } from '../apps/paila/ui/src/grilla.textos'

const src = fs.readFileSync('apps/paila/ui/src/GrillaZoom.tsx', 'utf8')

describe('onda de cerca: se repinta cuando llega', () => {
  it('cada lienzo le pasa a useCuadros la onda, los golpes y los cues', () => {
    const usos = [...src.matchAll(/useCuadros\(ahora,[\s\S]*?\n {2}\}, lienzo(, \[[^\]]*\])?\)/g)]
    expect(usos.length).toBe(2)
    for (const u of usos) expect(u[1]).toBe(', [onda, gs, cues]')
  })
  it('los datos nuevos pintan sin esperar un cuadro (con la ventana oculta o en pausa no hay)', () => {
    expect(src).toMatch(/useEffect\(\(\) => \{ if \(listo\) \{ sucio\.current = false; f\.current\(ahora\(\)\) \} \}, \[d0, d1, d2, listo, ahora\]\)/)
  })
  it('si no se pudo armar, lo dice', () => {
    expect(src).toContain('onda === null && <span')
    expect(T.sinOndaCerca).toMatch(/onda de cerca/)
  })
})
