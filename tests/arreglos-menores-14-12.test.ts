// Arreglos menores de la 1.1.3 (el autor, 14/12): NAPIA con el buscador siempre a mano, scrolls que no se atrapan ni rebotan,
// y Configuración que se encuentra rápido. Sin reloj: miran el código y la lógica pura.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { coincide } from '../apps/paila/ui/src/cfg-filtro'
import { CONFIG_SECCIONES } from '../apps/paila/ui/src/nav'
import { scrollParaSeguir } from '../apps/napia/ui/src/seguirAvance'

const leer = (p: string) => readFileSync(p, 'utf8')

describe('NAPIA: Bajar', () => {
  // desde el 14/12 el buscador es la sección Buscar (Buscar.tsx) y el logo está en la barra lateral (BarraLateral.tsx)
  const entrada = leer('apps/napia/ui/src/Entrada.tsx'), buscar = leer('apps/napia/ui/src/Buscar.tsx'), app = leer('apps/napia/ui/src/App.tsx'), barra = leer('apps/napia/ui/src/BarraLateral.tsx')
  it('el buscador está siempre arriba y con el cursor, sin «Sumar otra lista» como paso', () => {
    expect(entrada + buscar).not.toMatch(/setSumando|sumarOtra|<Paso/)
    expect(buscar).toMatch(/<BuscarMusica foco /)
    expect(app).toMatch(/vista === 'buscar' && <Buscar /) // una sección propia, siempre en el mismo lugar
  })
  it('lo que se suma avisa qué entró y se puede deshacer', () => {
    expect(buscar).toMatch(/T\.sumadaA\(/)
    expect(buscar).toMatch(/for \(const id of sumada\.ids\) onTanda\(await window\.napia\.sacarDeTanda\(id\)\)/) // todas las que entraron, no solo la primera
  })
  it('el logo lleva al inicio: Buscar, arriba de todo, con foco en el buscador', () => {
    expect(barra).toMatch(/className="napia-logo" onClick=\{onInicio\}/)
    expect(app).toMatch(/onInicio=\{irAlInicio\}/)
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
  // las secciones plegables de una sola página se reemplazaron por categorías el mismo 14/12 (tests/config-y-menu.test.ts)
  it('cada sección del índice de Ctrl+K es un bloque de Configuración, con su ancla', () => {
    for (const s of CONFIG_SECCIONES) expect(ajustes).toContain(`<Bloque id="${s.id}"`)
  })
})

describe('Tabla de temas: las columnas se reparten el ancho', () => {
  const tabla = leer('apps/paila/ui/src/columnasTabla.tsx'), css = leer('apps/paila/ui/src/styles/table.css')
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
    // desde la noche del 14/12 el ancho de kbps se mide con el sello más largo (tests/columnas-reparto.test.ts)
    expect(leer('apps/paila/ui/src/columnasMedir.tsx')).toMatch(/kbps: \[\n\s+\{ ext: 'aiff', kbps: 1411, grade: 'A' \}/)
  })
})
