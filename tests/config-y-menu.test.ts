// Configuración en categorías y el menú repensado (14/12, docs/pruebas/2026-12-14-config-y-menu/plan.md). Sin reloj ni pantalla.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { BLOQUES, CATEGORIAS, bloquesDe, buscarAjustes, categoriaDe } from '../apps/paila/ui/src/cfg-categorias'
import { CONFIG_SECCIONES } from '../apps/paila/ui/src/nav'
import { HERRAMIENTAS, SECCIONES } from '../apps/paila/ui/src/secciones'
import { ALTURA_BAJA, COLECCIONES, EN_LA_BARRA, TOPE_BARRA, renglonesDeLaBarra, vistaDeLaBarra } from '../apps/paila/ui/src/barraLateral'
import { DESTINOS } from '../apps/paila/ui/src/llevarDestino'

const leer = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')
const ajustes = leer('apps/paila/ui/src/Settings.tsx')
/** Lo que hay adentro de cada categoría en la pantalla: el texto entre su <Categoria id="x"> y la siguiente. */
const categoriaEnPantalla = (id: string) => {
  const a = ajustes.indexOf(`<Categoria id="${id}"`)
  return a < 0 ? '' : ajustes.slice(a, ajustes.indexOf('</Categoria>', a))
}

describe('Configuración: categorías por tarea', () => {
  it('son entre 5 y 7, cada una con ícono, nombre y ayuda, y todas están en la pantalla', () => {
    expect(CATEGORIAS.length).toBeGreaterThanOrEqual(5)
    expect(CATEGORIAS.length).toBeLessThanOrEqual(7)
    for (const c of CATEGORIAS) {
      expect(c.icon && c.label && c.help.length > 20, c.id).toBeTruthy()
      expect(categoriaEnPantalla(c.id), c.id).not.toBe('')
    }
  })

  it('ningún ajuste se pierde: cada uno de los que había vive en un bloque de alguna categoría', () => {
    // los ajustes de la página larga de antes (14/12), por el componente o la llamada que los guarda
    const antes: [string, string][] = [
      ['<IdiomaChooser', 'general'], ['<EstiloChooser', 'general'], ['setCabina', 'general'], ['verRecorrido', 'general'], ['<UpdatesSettings', 'general'],
      ['<Respaldos', 'musica'], ['<PasarDeCompu', 'musica'], ['<DiscosPie', 'musica'], ["onGo('trash')", 'musica'],
      ['<OpcionAnalisisSolo', 'sonido'], ['<OpcionFlacNoche', 'sonido'], ['<IntensityPicker', 'sonido'], ['<AudioOutput', 'sonido'],
      ['onlineSetDeezer', 'internet'], ['service="discogs"', 'internet'], ['service="audd"', 'internet'], ['service="acoustidUser"', 'internet'], ['service="acoustid"', 'internet'], ['onlineSetAudd', 'internet'],
      ['setDjTools', 'dj'], ['<BpmRanges', 'dj'],
      ['<Dictionary', 'avanzado'], ['setAtajoG', 'avanzado'], ['setAvanzado', 'avanzado'], ['<PlacaPrueba', 'avanzado'], ['<NotasDeUso', 'avanzado'],
      ['<Chequeo', 'ayuda'], ['<DiagnosticSettings', 'ayuda'],
    ]
    for (const [cosa, cat] of antes) expect(categoriaEnPantalla(cat), `${cosa} en ${cat}`).toContain(cosa)
    // y cada bloque de la lista está una sola vez en la pantalla, adentro de su categoría
    for (const b of BLOQUES) {
      expect(ajustes.split(`<Bloque id="${b.id}"`).length - 1, b.id).toBe(1)
      expect(categoriaEnPantalla(b.cat), b.id).toContain(`<Bloque id="${b.id}"`)
    }
  })

  it('las anclas de siempre siguen llevando: Ctrl+K, el Chequeo y los avisos van a un bloque con categoría', () => {
    for (const id of ['cfg-pantalla', 'cfg-dj', 'cfg-analisis', 'cfg-reproductor', 'cfg-respaldos', 'cfg-internet', 'cfg-diccionario', 'cfg-bpm', 'cfg-mudanza', 'cfg-actualizaciones', 'cfg-chequeo', 'cfg-diagnostico', 'cfg-notas'])
      expect(categoriaDe(id), id).not.toBeNull()
    expect(CONFIG_SECCIONES.map((s) => s.id)).toEqual(BLOQUES.map((b) => b.id))
    expect(leer('apps/paila/ui/src/nav.ts')).toMatch(/irABloque\(id\)/)
  })

  it('cada categoría es corta: pocos bloques (sin la Vista de DJ, la de DJ tiene uno solo)', () => {
    for (const c of CATEGORIAS) expect(bloquesDe(c.id, true).length, c.id).toBeLessThanOrEqual(4)
    expect(bloquesDe('dj', false).map((b) => b.id)).toEqual(['cfg-dj'])
  })
})

describe('Configuración: el buscador lleva a la categoría correcta', () => {
  const cat = (q: string, dj = true) => [...new Set(buscarAjustes(q, dj).map((b) => b.cat))]
  it('por palabra, sin tildes ni mayúsculas, en todas las categorías', () => {
    expect(cat('idioma')).toEqual(['general'])
    expect(cat('INGLÉS')).toEqual(['general'])
    expect(cat('respaldo')).toEqual(['musica'])
    expect(cat('expulsar')).toEqual(['musica'])
    expect(cat('alta fidelidad')).toEqual(['sonido'])
    expect(cat('discogs')).toEqual(['internet'])
    expect(cat('Balvin')).toEqual(['avanzado'])
    expect(cat('diagnóstico')).toEqual(['ayuda'])
    expect(buscarAjustes('rango de bpm', true).map((b) => b.id)).toEqual(['cfg-bpm'])
  })
  it('lo de DJ no aparece con la Vista de DJ apagada; vacío no busca', () => {
    expect(buscarAjustes('rekordbox', false)).toEqual([])
    expect(buscarAjustes('   ', true)).toEqual([])
  })
  it('también encuentra por lo que dice adentro del bloque (el texto que se ve)', () => {
    expect(buscarAjustes('wasapi exclusivo', true, () => '').map((b) => b.id)).toEqual(['cfg-reproductor'])
    expect(buscarAjustes('frase rarísima', true, (id) => (id === 'cfg-notas' ? 'una frase rarísima' : '')).map((b) => b.id)).toEqual(['cfg-notas'])
  })
  it('la pantalla usa el buscador de todas las categorías y resalta el bloque al llegar; la última categoría se recuerda', () => {
    expect(ajustes).toMatch(/buscarAjustes\(q, profile\.djTools, texto\)/)
    expect(leer('apps/paila/ui/src/nav.ts')).toMatch(/classList\.add\('cfg-resaltado'\)/)
    expect(leer('apps/paila/ui/src/cfg-categorias.ts')).toMatch(/localStorage\.setItem\(CLAVE, c\)/)
  })
})

describe('el menú: un solo lugar para cada cosa y la barra entra sin scroll', () => {
  const side = leer('apps/paila/ui/src/Sidebar.tsx')
  it('en notebook (Herramientas plegada) ninguna barra pasa del tope, con la Vista de DJ prendida y con muchas playlists', () => {
    const muchas = { djTools: true, playlists: 67, destinos: DESTINOS.length + 1 }
    for (const s of SECCIONES) {
      const v = vistaDeLaBarra(s.partes[0])
      expect(renglonesDeLaBarra(v, muchas), s.id).toBeLessThanOrEqual(TOPE_BARRA)
    }
    expect(renglonesDeLaBarra(vistaDeLaBarra('settings'), muchas)).toBe(CATEGORIAS.length + 1)
    expect(renglonesDeLaBarra(vistaDeLaBarra('library'), muchas)).toBe(2 + 1 + COLECCIONES.length + 1 + EN_LA_BARRA + 1)
    // en una ventana grande Herramientas viene abierta: sus 4 renglones más
    expect(renglonesDeLaBarra(vistaDeLaBarra('library'), { ...muchas, herramientas: true })).toBe(TOPE_BARRA + HERRAMIENTAS.length)
  })
  it('Herramientas viene plegada de fábrica justo en la altura donde la barra se aprieta (layout.css)', () => {
    expect(leer('apps/paila/ui/src/styles/layout.css')).toContain(`@media (max-height: ${ALTURA_BAJA}px)`)
    expect(side).toMatch(/<Group id="herramientas"[^>]*cerradoDeFabrica=\{HERRAMIENTAS_PLEGADAS\(\)\}[^>]*abierto=\{HERRAMIENTAS\.includes\(p\.page\)\}/)
  })
  it('Inicio, Historial, Papelera y las herramientas muestran tu biblioteca; Ordenar, Sonido y Playlists sus partes', () => {
    for (const p of ['home', 'library', 'history', 'trash', 'tracklist', 'separar', 'stats', 'comprimidos'] as const) expect(vistaDeLaBarra(p).tipo, p).toBe('biblioteca')
    for (const p of ['ordenar', 'dups', 'sonido', 'inbox', 'playlists', 'carry'] as const) expect(vistaDeLaBarra(p).tipo, p).toBe('partes')
  })
  it('las herramientas están una sola vez, en la barra lateral (el autor, 14/12: arriba parecían pestañas); se les sigue soltando temas', () => {
    expect(side).toMatch(/HERRAMIENTAS\.map\(\(pg\) => \{ const it = ITEM\.get\(pg\); return it && item\(it\) \}\)/)
    expect(side).toMatch(/soltarParaSeparar\(JSON\.parse/)
    expect(leer('apps/paila/ui/src/Pestanas.tsx')).not.toMatch(/HERRAMIENTAS/)
  })
  it('sin «Escuchando» ni la ayuda larga ni los discos en la barra: están en el reproductor, en la ⓘ de la pestaña y abajo', () => {
    expect(side).not.toMatch(/ITEM\.get\('escuchando'\)|side-seccion-ayuda|<DiscosPie/)
    expect(leer('apps/paila/ui/src/App.tsx')).toMatch(/<DiscosPie enBarra/)
  })
  it('el pie (Historial, Papelera, Configuración) queda fijo: la barra baja ya no lo arrastra con el scroll', () => {
    const css = leer('apps/paila/ui/src/styles/layout.css')
    const baja = css.slice(css.indexOf('@media (max-height: 760px)'))
    expect(baja.slice(0, baja.indexOf('}\n}'))).not.toMatch(/\.side \{ overflow-y: auto/)
  })
})
