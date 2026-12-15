// Reglas que dejó la auditoría de diseño del 11/12/2026 (docs/pruebas/2026-12-11-auditoria-diseno.md), para que no vuelvan:
//  1. El tiempo que falta se dice con una frase entera («calculando cuánto falta…», no «falta calculando…»).
//  2. Las pestañas de adentro de una pantalla se arman con <Pestanas> (flechas del teclado, raya por renglón): ninguna a mano.
//  3. «Cargando» se muestra con <Cargando> (la ruedita con su texto), no con una ruedita suelta en un renglón armado a mano.
//  4. Ninguna letra por debajo de la más chica de la escala (--fs-xs, 11 px), salvo los globitos de un solo carácter.
//  5. La tabla de temas arranca compacta en una ventana baja (si la persona no eligió).
//  6. En la barra lateral los números son solo para los pasos en orden (Ordenar y Sonido); la ayuda de cada pantalla no lleva
//     un número propio (decía «1. … 2. … 3. … 4.» con un orden viejo, distinto al de la barra).
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { enCadaIdioma } from '@paila/shared/idioma'
import { faltaText } from '../apps/paila/ui/src/eta'
import { NAV_GROUPS, NAV_TOP } from '../apps/paila/ui/src/nav'
import { SECCIONES, partesNumeradas } from '../apps/paila/ui/src/secciones'
import { compactaDeFabrica } from '../apps/paila/ui/src/hooks/useDensidad'

const ROOT = path.join(__dirname, '..')
const leer = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8')
const archivos = (dir: string, ext: RegExp) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map(String)
  .filter((f) => ext.test(f) && !f.split(path.sep).includes('node_modules')).map((f) => path.join(dir, f).split(path.sep).join('/'))
const PANTALLAS = ['apps/paila/ui/src', 'apps/napia/ui/src', 'packages/diseno/src'].flatMap((d) => archivos(d, /\.tsx$/))
const ESTILOS = ['apps/paila/ui/src/styles', 'apps/napia/ui/src', 'packages/diseno'].flatMap((d) => archivos(d, /\.css$/))

describe('auditoría de diseño (11/12)', () => {
  it('cuánto falta: una frase entera en los dos idiomas, también cuando todavía no se sabe', () => {
    expect(enCadaIdioma(() => faltaText(12))).toEqual({ es: 'falta 12 min', en: '12 min left' })
    expect(enCadaIdioma(() => faltaText(0.4))).toEqual({ es: 'falta menos de 1 min', en: 'less than 1 min left' })
    const sinDato = enCadaIdioma(() => faltaText(null))
    expect(sinDato.es).toBe('calculando cuánto falta…')
    expect(sinDato.en).not.toMatch(/^calculating… left|left$/)
    expect(enCadaIdioma(() => faltaText(30, true)).es).toMatch(/^no se puede calcular cuánto falta/)
  })

  it('la tabla de temas, sin elección: compacta con muchos temas o con la ventana baja', () => {
    expect(compactaDeFabrica(3000, 824)).toBe(false) // una pantalla común
    expect(compactaDeFabrica(3000, 538)).toBe(true) // notebook de 1366×768 con Windows al 125 %
    expect(compactaDeFabrica(5000, 824)).toBe(true)
    expect(compactaDeFabrica(0, 640)).toBe(false)
  })

  it('la barra lateral numera solo donde hay un orden que seguir', () => {
    const numeradas = (dj: boolean) => SECCIONES.filter((s) => partesNumeradas(s, dj)).map((s) => s.id)
    expect(numeradas(true)).toEqual(['ordenar', 'sonido']) // Inicio y DJ: sin orden; Llevar: una sola parte
    expect(numeradas(false)).toEqual(['ordenar', 'sonido'])
    const conNumero = [...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items)].filter((i) => /^\d\. /.test(i.help)).map((i) => i.page)
    expect(conNumero).toEqual([])
  })

  it('las pestañas de adentro de una pantalla usan <Pestanas>, ninguna se arma a mano', () => {
    const aMano = PANTALLAS.filter((f) => !f.endsWith('/Pestanas.tsx') && /className=(["{`]+)tabs["` ]/.test(leer(f)))
    expect(aMano).toEqual([])
  })

  it('«cargando» con <Cargando>: ninguna ruedita suelta al lado de un texto armado a mano', () => {
    const sueltas = PANTALLAS.filter((f) => /<div className="row"><div className="spinner" \/>/.test(leer(f)))
    expect(sueltas).toEqual([])
  })

  it('ninguna letra por debajo de 11 px, salvo los globitos de un carácter', () => {
    /** Los que van a 9 px a propósito: un número o una letra adentro de un globito o de una tapa de 26 px. */
    const GLOBITOS = ['.pbtn-one', '.pbtn-n', '.tapa-fila span', '.figu-plaq small']
    const chicas: string[] = []
    for (const f of ESTILOS) {
      for (const regla of leer(f).split('}')) {
        const m = /font(?:-size)?:[^;]*?\b(\d+(?:\.\d+)?)px/.exec(regla)
        if (!m || Number(m[1]) >= 11) continue
        const selector = regla.slice(0, regla.indexOf('{')).replace(/\/\*[\s\S]*?\*\//g, '').trim()
        if (!GLOBITOS.some((g) => selector.includes(g))) chicas.push(`${f}: ${selector} (${m[1]} px)`)
      }
    }
    expect(chicas).toEqual([])
  })
})

describe('lo que encontró el recorrido automático del 11/12', () => {
  const ui = (f: string) => leer(`apps/paila/ui/src/${f}`)
  it('ningún botón ofrece 0: «Seguir buscando (0 pendientes)» y «Guardar 0 playlists…»', () => {
    // con 0 quedan apagados y dicen por qué, sin el número
    expect(ui('DiscoAnioPista.tsx')).toContain('st?.pending === 0 ? T.nadaPorBuscar :')
    expect(ui('OfficialNames.tsx')).toContain('st && left === 0 ? T.nadaPorBuscar :')
    expect(ui('AlbumsComplete.tsx')).toMatch(/\(job\?\.running \|\| pending > 0\) && <Boton/)
    const guardar = /guardarN: \{ es: \(k: number\) => \(k \? `[^`]+` : '([^']+)'\)/.exec(ui('Carry.tsx'))
    expect(guardar?.[1]).toBe('Guardar playlists…')
    expect(ui('Carry.tsx')).toContain('{chosen.size === 0 ? T.tildaUna : T.elegidas(chosen.size)}')
  })
  it('la manito es solo de los encabezados de la tabla que ordenan: la celda vacía de las tapas no la tiene', () => {
    expect(leer('apps/paila/ui/src/styles/table.css')).toMatch(/\.th:not\(button\) \{ cursor: default; \}/)
    expect(ui('TrackTable.tsx')).toContain('{tapas && <div className="th" />}')
  })
  it('en la notebook: el paso que sigue del Inicio va en la cabecera, y no se cortan rótulos ni frases de PAILA', () => {
    const estado = ui('Estado.tsx')
    expect(estado).toMatch(/head=\{<>[\s\S]*\{sig && <span className="push-right"><Boton size="sm" onClick=\{\(\) => ir\(sig\)\}>\{T\.seguir\(sig\.titulo\)\}<\/Boton><\/span>\}/)
    expect(estado.match(/T\.seguir\(/g)).toHaveLength(1)
    // «NOTA ⓘ» entra en su columna (Tu música) y «NOTA» y «DURACIÓN» en la tabla de Duplicados con la ventana angosta
    expect(ui('columnasTabla.tsx')).toContain("key: 'grade', label: T.nota, width: '66px'")
    const listas = leer('apps/paila/ui/src/styles/listas.css')
    expect(listas).toContain('.dup-filas col:nth-child(3) { width: 66px !important; }')
    expect(listas).toContain('.dup-filas col:nth-child(5) { width: 76px !important; }')
    expect(listas).toContain('.dup-filas th, [data-estilo="historieta"] .dup-filas th { letter-spacing: 0; }')
    // en Sonido, la frase de por qué suena mal baja de renglón en vez de cortarse
    expect(leer('apps/paila/ui/src/styles/sonido.css')).toContain('.son-lista li > .muted.ellipsis { white-space: normal; overflow: visible; text-overflow: clip; }')
  })
})
