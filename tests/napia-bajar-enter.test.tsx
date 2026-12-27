// Pantalla Bajar de NAPIA (14/12, notas del autor): (1) Enter con un nombre que no es un artista de Deezer no suma nada y ofrece las
// salidas; solo baja lo más escuchado si el artista encontrado es de verdad el escrito. (2) Apenas empieza una lista el panel de la
// bajada ya está, con cada tema «Preparando…» (antes esperaba al primer aviso de sockseek y parecía que no pasaba nada).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { arribaDe, literal, pareceArtista, queBaja, type ArtistaHallado, type Hallazgo } from '@paila/shared/buscar'
import type { RunStatus, TandaEstado } from '@paila/shared/napia'
import Bajada from '../apps/napia/ui/src/Bajada'

const art = (nombre: string): ArtistaHallado => ({ id: '1', nombre, fans: 5, discos: 3, foto: null })
const o = { nombre: 'Temas sueltos', escrito: 'Escrito a mano' }
const res = (mejor: Hallazgo extends infer H ? (H extends { mejor?: infer M } ? M : never) : never): Hallazgo => ({ tipo: 'resultados', temas: [], versiones: [], artistas: [], playlists: [], mejor })

describe('Enter solo busca: sumar es un botón', () => {
  it('lo escrito que parece un artista (sin guion, pocas palabras) es lo que se ofrece buscar directo en Soulseek si Deezer no lo tiene', () => {
    expect(pareceArtista('cufaxx')).toBe(true)
    expect(pareceArtista('Dj Lucas')).toBe(true)
    expect(pareceArtista('Soda Stereo')).toBe(true)
    for (const q of ['dj lucas rmx cumbia edit 2019', 'Virus - Wadu Wadu', 'the journey (cufa edit)', 'a b c d']) expect(pareceArtista(q), q).toBe(false)
  })
  it('sin mejor resultado la línea de arriba es lo escrito tal cual; el botón de sumar la pide como búsqueda libre', () => {
    const a = arribaDe(res(null), 'cufaxx', 10)
    expect(a).toEqual({ tipo: 'literal', texto: 'cufaxx' })
    const x = queBaja(a, { ...o, cambiado: literal('cufaxx') })
    expect(x?.tipo === 'lista' && x.lista.temas[0].title).toBe('cufaxx')
  })
  it('con un artista encontrado, el botón suma lo más escuchado (cuántos: los que se elijan)', () => {
    const a = art('Soda Stereo')
    expect(queBaja(arribaDe(res({ tipo: 'artista', artista: a }), 'soda stereo', 10), o)).toEqual({ tipo: 'artista', artista: a, cuantos: 10 })
  })
})

describe('el panel de la bajada al empezar', () => {
  const lista = { name: 'Mi lista', source: 'x', skipped: [], tracks: [{ artist: 'Virus', title: 'Wadu Wadu' }, { artist: 'Soda Stereo', title: 'Zoom' }] }
  const tanda: TandaEstado = { items: [{ id: 'a', list: lista, estado: 'bajando' } as unknown as TandaEstado['items'][number]], frenada: null }
  const pista = (artist: string, title: string) => ({ artist, title, state: 'espera' as const, percent: null, detail: null, path: null, format: null })
  const status = (extra: Partial<RunStatus>): RunStatus => ({
    running: true, preparando: true, tandaId: 'a', listName: 'Mi lista', folder: 'C:/x', tracks: [pista('Virus', 'Wadu Wadu'), pista('Soda Stereo', 'Zoom')],
    counts: { espera: 2, buscando: 0, bajando: 0, bajado: 0, yaEstaba: 0, noEncontrado: 0, fallo: 0, cancelado: 0 }, peerErrors: 0, problem: null, puerto: null, finished: null, log: [], calidad: null, ...extra,
  })
  const pantalla = (s: RunStatus) => renderToStaticMarkup(<Bajada tanda={tanda} historial={[]} ready info={null} status={s} onStatus={() => {}} onOpenPaila={() => {}} onVerEnPaila={() => {}} onRefresh={() => {}} puerto={null}
    onProbarPuerto={() => {}} onFirewall={() => {}} destino={null} onReintentar={() => {}} onHistorial={() => {}} onCuenta={() => {}} />).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

  it('con la lista en marcha y sockseek sin arrancar, ya están los temas, «Preparando…»', () => {
    const t = pantalla(status({}))
    expect(t).toContain('Wadu Wadu')
    expect(t).toContain('Preparando…')
    expect(t).not.toContain('En espera')
  })
  it('cuando sockseek ya corre, vuelven los estados de siempre', () => {
    const t = pantalla(status({ preparando: false }))
    expect(t).toContain('En espera')
    expect(t).not.toContain('Preparando…')
  })
})
