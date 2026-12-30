// El orden de «Los que suenan mal» (ui/src/ArreglarMal.tsx): arriba los discos que se reconocen, por la peor nota; al final, lo de artista desconocido.
import { expect, it } from 'vitest'
import type { WantedItem } from '@paila/shared/types'
import { porDisco } from '../apps/paila/ui/src/ArreglarMal'

const x = (artist: string, album: string | null, grade: string, n = 1): WantedItem[] => Array.from({ length: n }, (_, i) => ({ key: `${artist}${album}${grade}${i}`, artist, album, grade, title: `${i}` }) as WantedItem)
it('primero lo peor de los discos, después los sueltos, y lo desconocido al final; no se pierde ninguno', () => {
  const xs = [...x('', null, 'F', 20), ...x('Kase.O', 'El Círculo', 'B', 17), ...x('Malpaso', 'Para Otro Lado', 'F', 2), ...x('Virus', 'Relax', 'F', 5), ...x('Lali', null, 'F', 9), ...x('Unknown Artist', 'Varios', 'F', 3)]
  const d = porDisco(xs)
  expect(d.map((y) => [y.artista, y.temas.length])).toEqual([['Virus', 5], ['Malpaso', 2], ['Kase.O', 17], ['Lali', 9], ['', 20], ['Unknown Artist', 3]])
  expect(d.flatMap((y) => y.temas)).toHaveLength(xs.length)
})
