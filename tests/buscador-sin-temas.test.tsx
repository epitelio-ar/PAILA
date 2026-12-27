// El buscador de arriba, cuando no encuentra temas, ofrece las pantallas, ajustes y acciones que se llaman así: las mismas de Ctrl+K.
// «escanear» y «expulsar» daban «0 temas» y nada más (revisión del 26/12).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cerrar, dibujar } from './pantalla-viva'

vi.mock('../apps/paila/ui/src/profile', () => ({ useProfile: () => ({ djTools: false, setDjTools: () => {} }) }))
const { default: SinResultados, ENTER } = await import('../apps/paila/ui/src/SinResultados')
afterEach(() => cerrar())

const nada = () => {}, ventana = new EventTarget()
vi.stubGlobal('window', ventana)
const con = (query: string, scanning = false) => dibujar(<SinResultados query={query} onFue={nada} lugares={{ playlists: [], scanning, onPage: nada, onPlaylist: nada, onScan: nada }} />)

describe('sin temas con esa búsqueda', () => {
  it('«escanear» ofrece escanear; «expulsar», dónde están tus discos; «deshacer», el Historial', async () => {
    expect(await con('escanear')).toMatch(/¿Buscabas esto\? Escanear cambios/)
    expect(await con('expulsar')).toMatch(/¿Buscabas esto\? .*Discos/)
    expect(await con('deshacer')).toMatch(/¿Buscabas esto\? Historial/)
  })
  it('mientras analiza, «escanear» sigue estando y dice por qué espera', async () => { expect(await con('escanear', true)).toMatch(/¿Buscabas esto\? Escanear cambios Espera: PAILA está escaneando o analizando/) })
  it('Enter elige la primera opción y vacía la búsqueda; si esa espera, no hace nada', async () => {
    const onScan = vi.fn(), onFue = vi.fn()
    const abrir = (scanning: boolean) => dibujar(<SinResultados query="escanear" onFue={onFue} lugares={{ playlists: [], scanning, onPage: nada, onPlaylist: nada, onScan }} />)
    await abrir(true); ventana.dispatchEvent(new Event(ENTER))
    expect([onScan.mock.calls.length, onFue.mock.calls.length]).toEqual([0, 0])
    cerrar()
    await abrir(false); ventana.dispatchEvent(new Event(ENTER))
    expect([onScan.mock.calls.length, onFue.mock.calls.length]).toEqual([1, 1])
  })
  it('si no hay nada con ese nombre, lo dice y no muestra una lista vacía', async () => {
    const t = await con('zzzz')
    expect(t).toContain('Probá con otra palabra')
    expect(t).not.toContain('¿Buscabas esto?')
  })
})
