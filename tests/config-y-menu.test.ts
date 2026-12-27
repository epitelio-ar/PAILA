// Configuración en categorías y el menú repensado (14/12, docs/pruebas/2026-12-14-config-y-menu/plan.md). Sin reloj ni pantalla.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { BLOQUES, CATEGORIAS, bloquesDe, buscarAjustes, categoriaDe } from '../apps/paila/ui/src/cfg-categorias'
import { CONFIG_SECCIONES } from '../apps/paila/ui/src/nav'
import { HERRAMIENTAS, HERRAMIENTAS_A_MANO } from '../apps/paila/ui/src/marco'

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

describe('el menú: un solo lugar para cada cosa y el costado siempre igual', () => {
  const side = leer('apps/paila/ui/src/Sidebar.tsx'), css = leer('apps/paila/ui/src/styles/ventana.css')
  it('de fábrica el costado es corto: de las playlists se ve un renglón (y las fijadas), y las colecciones y las vistas guardadas vienen plegadas', () => {
    // Temas, Discos, Artistas, Playlists, Escuchando y Colecciones · las herramientas y Todas (los dos rótulos, aparte)
    expect(6 + HERRAMIENTAS_A_MANO.length + 1).toBeLessThanOrEqual(13) // el tope que ya tenía la barra (14/12)
    expect(side.match(/className="side-rotulo"/g)).toHaveLength(2)
    expect(side).toMatch(/localStorage\.getItem\(key\) === '1'/) // sin nada guardado, cerrado
    expect(side.match(/<Plegable id="(\w+)"/g)).toEqual(['<Plegable id="colecciones"', '<Plegable id="vistas"'])
  })
  it('es el mismo en todas las pantallas: las partes de Arreglar, las categorías de Configuración y los destinos de Llevar van en su columna', () => {
    expect(side).not.toMatch(/CATEGORIAS|DESTINOS|ARREGLAR/)
    expect(leer('apps/paila/ui/src/App.tsx')).toMatch(/enArreglar \? <ColumnaArreglar [^>]*\/> : page === 'settings' \? <CategoriasColumna \/> : page === 'carry' \? <ColumnaLlevar /)
  })
  it('cada herramienta está una sola vez (a mano o en «Todas»); se les sigue soltando temas', () => {
    expect(HERRAMIENTAS.filter((h) => HERRAMIENTAS_A_MANO.includes(h))).toEqual([])
    expect(side).toMatch(/HERRAMIENTAS_A_MANO\.map\(\(pg\) => item\(ITEM\.get\(pg\)!/)
    expect(side).toMatch(/soltarParaSeparar\(JSON\.parse/)
    expect(leer('apps/paila/ui/src/Arriba.tsx')).not.toMatch(/HERRAMIENTAS/)
  })
  it('los discos no ocupan el costado: están en Configuración, y acá solo se avisa el que falta conectar', () => {
    expect(side).not.toMatch(/<DiscosPie/)
    expect(side).toMatch(/p\.roots\.filter\(\(r\) => !r\.available\)/)
    expect(categoriaEnPantalla('musica')).toContain('<DiscosPie')
  })
  it('el pie (Historial, Papelera, Configuración) queda fijo: lo que se desliza es solo lo de arriba', () => {
    expect(side.indexOf('className="side-foot"')).toBeGreaterThan(side.indexOf('</nav>'))
    expect(css).toMatch(/\.side-scroll \{[^}]*overflow-y: auto|\.side-scroll \{[^}]*overflow: (hidden )?auto/)
    expect(css).toMatch(/\.side-foot \{ flex: none/)
    expect(css).not.toMatch(/\.side \{[^}]*overflow-y: auto/)
  })
})
