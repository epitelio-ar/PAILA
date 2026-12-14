// Arreglos menores de la 1.1.3 (el autor, 14/12): NAPIA con el buscador siempre a mano, scrolls que no se atrapan ni rebotan,
// y Configuración que se encuentra rápido. Sin reloj: miran el código y la lógica pura.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { coincide, ABIERTAS } from '../apps/paila/ui/src/cfg-filtro'
import { CONFIG_SECCIONES } from '../apps/paila/ui/src/nav'
import { scrollParaSeguir } from '../apps/napia/ui/src/seguirAvance'

const leer = (p: string) => readFileSync(p, 'utf8')

describe('NAPIA: Bajar', () => {
  const entrada = leer('apps/napia/ui/src/Entrada.tsx'), app = leer('apps/napia/ui/src/App.tsx')
  it('el buscador está siempre arriba y con el cursor, sin «Sumar otra lista» como paso', () => {
    expect(entrada).not.toMatch(/setSumando|sumarOtra/)
    expect(entrada).toMatch(/<BuscarMusica foco /)
    expect(entrada).toMatch(/\{arriba\}<Paso/) // con la tanda armada, el buscador va antes que ella
  })
  it('lo que se suma avisa qué entró y se puede deshacer', () => {
    expect(entrada).toMatch(/T\.sumadaA\(/)
    expect(entrada).toMatch(/sacarDeTanda\(sumada\.id\)/)
  })
  it('el logo lleva al inicio: Bajar, arriba de todo, con foco en el buscador', () => {
    expect(app).toMatch(/className="napia-logo" onClick=\{irAlInicio\}/)
    expect(app).toMatch(/scrollTo\(\{ top: 0 \}\)/)
    expect(app).toMatch(/buscar-caja input/)
  })
})

describe('Scrolls: uno por zona', () => {
  const css = leer('apps/paila/ui/src/styles/base.css') + leer('apps/napia/ui/src/napia.css')
  it('lo que tenía un scroll adentro de otro deja el de adentro sin scroll', () => {
    for (const regla of ['.resultado .resultado-fallas', '.job-problems ul', '.ord-cartas .ord-filas']) {
      expect(css).toMatch(new RegExp(`${regla.replace(/[.]/g, '\\.')} \\{ max-height: none; overflow: visible; \\}`))
    }
  })
  it('los paneles con scroll propio no empujan a la página de atrás', () => {
    expect(css).toMatch(/\.palette-list[^{]*\{ overscroll-behavior: contain/)
    expect(css).toMatch(/\.registro[^{]*\{ overscroll-behavior: contain/)
  })
  it('la lista de la bajada nunca es más alta que la ventana', () => { expect(css).toMatch(/\.filas \{ max-height: min\(460px, 55vh\); \}/) })
  it('Ctrl+K: al pasar el mouse la lista no se mueve sola', () => { expect(leer('apps/paila/ui/src/CommandPalette.tsx')).toMatch(/if \(conTeclado\.current\)/) })
  it('la lista de la bajada conserva dónde estás si ya está en su lugar', () => { expect(scrollParaSeguir(100, 400, 0, 1000)).toBeNull() })
})

describe('Configuración se encuentra rápido', () => {
  const ajustes = leer('apps/paila/ui/src/Settings.tsx')
  it('filtra por palabra, sin tildes ni mayúsculas, y el plural encuentra el singular', () => {
    expect(coincide('Respaldos: lo que PAILA guarda antes de cambiar', 'respaldo')).toBe(true)
    expect(coincide('Idioma Español', 'ESPAÑOL idioma')).toBe(true)
    expect(coincide('Idioma', 'claves')).toBe(false)
    expect(coincide('lo que sea', '   ')).toBe(true)
    expect(coincide('Análisis de fondo', 'analisis')).toBe(true)
  })
  it('cada sección del índice es una sección plegable, con su ancla', () => {
    for (const s of CONFIG_SECCIONES) expect(ajustes).toContain(`<Seccion id="${s.id}"`)
  })
  it('arrancan abiertas las que más se tocan, y el índice y el filtro quedan fijos', () => {
    expect([...ABIERTAS]).toEqual(['cfg-pantalla', 'cfg-dj', 'cfg-analisis'])
    expect(leer('apps/paila/ui/src/styles/pages.css')).toMatch(/\.cfg-barra \{ position: sticky;/)
  })
  it('llegar a una sección plegada la abre', () => { expect(leer('apps/paila/ui/src/nav.ts')).toMatch(/el\.open = true/) })
})

describe('Tabla de temas: las columnas se reparten el ancho', () => {
  const tabla = leer('apps/paila/ui/src/TrackTable.tsx'), css = leer('apps/paila/ui/src/styles/table.css')
  it('Tema y Álbum son elásticos con mínimo corto; las numéricas, de ancho fijo y justo', () => {
    expect(tabla).toMatch(/key: 'title', label: T\.tema, width: 'minmax\(1[0-9]0px, [0-9.]+fr\)'/)
    expect(tabla).toMatch(/key: 'album', label: T\.album, width: 'minmax\(\d+px, [0-9.]+fr\)'/)
    expect(tabla).toMatch(/key: 'bpm', label: 'BPM', width: '7\dpx'/)
  })
  it('lo que no se analizó no se muestra como «…» (parece texto cortado): es un ícono', () => {
    expect(tabla).not.toMatch(/sin-analizar"[^>]*>…</)
    expect(tabla).toMatch(/sin-analizar[^>]*><Icon name="activity"/)
  })
  it('lo corto no se recorta con puntos suspensivos y el sello no empuja de más', () => {
    expect(css).toMatch(/\.td\.num, \.td:has\(\.camelot\), \.td:has\(\.fmt\) \{ text-overflow: clip; \}/)
    expect(css).toMatch(/\.td \.sello \{ font-size: 11px;/)
    expect(tabla).toMatch(/c\.key === 'kbps' \? '156px'/)
  })
})
