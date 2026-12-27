// Ordenar dibujado (apps/paila/ui/src/OrdenarGrupos.tsx), sin ventana y con los grupos abiertos: lo que cambia letras o saca un
// artista se ve aparte con su motivo, el botón dice el número que de verdad tilda, y 9 renglones iguales son uno. En castellano y
// en inglés. La cuenta de cada botón está en tests/ordenar-tildar.test.ts; acá se mira que la pantalla la use.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ponerIdioma } from '@paila/shared/idioma'
import type { FilaRevision, RevisionOrdenar } from '@paila/shared/types'

// los grupos nacen cerrados y acá no hay clics: el estado que es un conjunto (los grupos abiertos) arranca con todos adentro
vi.mock('react', async (orig) => {
  const R = await orig<typeof import('react')>()
  return { ...R, useState: (inicial: unknown) => (inicial instanceof Set ? [new Set(['rep', 'nom', 'net', 'tap', 'mov']), () => {}] : [inicial, () => {}]) }
})
vi.mock('../apps/paila/ui/src/ficha', () => ({ TemaFicha: (p: { children: unknown }) => p.children }))
const { GruposOrdenar } = await import('../apps/paila/ui/src/OrdenarGrupos')

afterEach(() => ponerIdioma('es'))
const fila = (id: number, campo: string, antes: string | null, despues: string | null, mas: Partial<FilaRevision> = {}): FilaRevision =>
  ({ clave: `k${id}`, id, fileId: id, rel: `A/tema ${id}.mp3`, campo, antes, despues, on: false, ...mas })
const rev = (): RevisionOrdenar => ({
  grupos: {
    rep: [], tap: [], mov: [],
    nom: Array.from({ length: 9 }, (_, i) => fila(100 + i, 'bpm', '0', null, { on: true })),
    net: [fila(1, 'title', 'Paso', 'Pasó'), fila(2, 'title', 'Magalenha', 'Magdelenha', { mirar: 'letras' }), fila(3, 'title', 'Uno', 'Úno'),
      fila(4, 'artist', 'T78, Dino Maggiorana', 'Dino Maggiorana', { mirar: 'artista' })],
  },
  decidir: [], listos: 9, carpetas: 'no', regla: {}, formaHoy: null, enRekordbox: 0, internet: { elegido: true, buscando: false }, nuevos: 0,
} as unknown as RevisionOrdenar)
const dice = () => renderToStaticMarkup(<GruposOrdenar rev={rev()} onTildar={() => {}} onCambiarCarpetas={() => {}} />)
  .replace(/<[^>]+>/g, ' ').replaceAll('&#x27;', "'").replaceAll('&quot;', '"').replace(/\s+/g, ' ').trim()

describe('Ordenar, «De internet»: lo que hay que mirar va aparte', () => {
  it('el botón dice 2 de título (no 3), no hay botón de artista, y lo otro se anuncia y se ve con su motivo', () => {
    const t = dice()
    expect(t).toContain('Tildar los 2 de título')
    expect(t).not.toContain('Tildar los 3 de título')
    expect(t).not.toMatch(/Tildar (el|los \d+) de artista/)
    expect(t).toContain('y 2 para mirar de a uno, abajo')
    expect(t).toContain('Para mirar de a uno (2): cambian letras o sacan un artista')
    expect(t).toMatch(/Magalenha → Magdelenha cambia letras/)
    expect(t).toMatch(/T78, Dino Maggiorana → Dino Maggiorana saca un artista/)
    // aparte de verdad: después de los que se tildan juntos
    expect(t.indexOf('Para mirar de a uno (2)')).toBeGreaterThan(t.indexOf('Uno → Úno'))
    expect(t.indexOf('Magalenha → Magdelenha')).toBeGreaterThan(t.indexOf('Para mirar de a uno (2)'))
  })
  it('en inglés también', () => {
    ponerIdioma('en')
    const t = dice()
    expect(t).toContain('and 2 to check one by one, below')
    expect(t).toContain('To check one by one (2): they change letters or drop an artist')
    expect(t).toContain('changes letters')
    expect(t).toContain('drops an artist')
    expect(t).toContain('9 tracks')
  })
})

describe('Ordenar, «Nombres y datos»: el mismo cambio en 9 temas es un renglón', () => {
  it('dice «9 temas» una vez, con el antes y el después una sola vez', () => {
    const t = dice()
    expect(t).toContain('9 temas ver cuáles')
    expect(t.match(/0 → \(vacío\)/g)).toHaveLength(1)
    expect(t).not.toContain('tema 100.mp3') // los temas, recién al abrirlo
  })
})
