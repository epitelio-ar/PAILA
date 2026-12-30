// El marco nuevo (rediseño, D238 a D240): cuatro solapas arriba, el costado, Arreglar y Herramientas. Que cada pantalla
// tenga UN lugar, que el número de la Bandeja sea el de su pantalla, y que en la tira se diga una sola cosa por vez.
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { InboxResult } from '@paila/shared/types'
import { ponerIdioma } from '@paila/shared/idioma'
import { NAV_ARREGLAR, NAV_AVANZADO, NAV_GROUPS, NAV_HERRAMIENTAS, NAV_HISTORY, NAV_PLAYLISTS, NAV_SETTINGS, NAV_TOP, NAV_TRASH, type PageKey } from '../apps/paila/ui/src/nav'
import { ARREGLAR, AVANZADAS, HERRAMIENTAS, HERRAMIENTAS_A_MANO, SOLAPAS, PUERTA, SOLO_DJ, TAMBIEN, herramientaMarcada, paginaDe, solapaDe } from '../apps/paila/ui/src/marco'
import { esDeArreglar } from '../apps/paila/ui/src/ArreglarPagina'
import { queDice } from '../apps/paila/ui/src/TiraCambios'
import { esperanEnBandeja } from '../apps/paila/ui/src/bandejaDiscos'

const UI = path.join(__dirname, '..', 'apps', 'paila', 'ui', 'src')
const ui = (f: string) => fs.readFileSync(path.join(UI, f), 'utf8')
beforeAll(() => ponerIdioma('es'))

const PARTES = ARREGLAR
const TODAS = [...NAV_TOP, ...NAV_ARREGLAR, ...NAV_GROUPS.flatMap((g) => g.items), ...NAV_AVANZADO, NAV_PLAYLISTS, NAV_HERRAMIENTAS, NAV_HISTORY, NAV_TRASH, NAV_SETTINGS].map((i) => i.page)

describe('cada pantalla tiene un lugar, y uno solo', () => {
  it('las solapas: Inicio, Tu música, Bandeja y Arreglar, sin números de paso', () => {
    expect(SOLAPAS.map((s) => s.label)).toEqual(['Inicio', 'Tu música', 'Bandeja', 'Arreglar'])
  })
  it('ninguna pantalla queda afuera ni en dos lugares', () => {
    const lugares = (p: PageKey) => [
      solapaDe(p) != null, HERRAMIENTAS_A_MANO.includes(p), HERRAMIENTAS.includes(p), SOLO_DJ.has(p), AVANZADAS.includes(p), ['herramientas', 'history', 'trash', 'settings'].includes(p),
    ].filter(Boolean).length
    for (const p of TODAS) expect(lugares(p), p).toBe(1)
  })
  it('las de Arreglar no se repiten y todas tienen nombre y pantalla', () => {
    expect(new Set(PARTES).size).toBe(PARTES.length)
    for (const p of PARTES) { expect(TODAS, p).toContain(p); if (!esDeArreglar(p)) expect(ui('App.tsx'), p).toMatch(new RegExp(`\\b${p}: \\(\\) =>`)) }
    expect(PARTES.filter(esDeArreglar)).toEqual(['arreglar', 'guardar', 'repetidos', 'faltan', 'lugar', 'suenan'])
  })
  it('la página Herramientas muestra todas, también las que están a mano en el costado', () => {
    const src = ui('Herramientas.tsx')
    for (const x of ['HERRAMIENTAS_A_MANO', 'HERRAMIENTAS', 'NAV_AVANZADO']) expect(src).toContain(x)
  })
  it('una herramienta sin renglón propio marca «Todas»; lo demás no marca ninguna', () => {
    expect(herramientaMarcada('carry')).toBe('carry')
    for (const p of SOLO_DJ) expect(herramientaMarcada(p), p).toBe(p)
    for (const p of ['stats', 'separar', 'inspector', 'herramientas'] as const) expect(herramientaMarcada(p), p).toBe('herramientas')
    for (const p of ['home', 'library', 'discos', 'dups', 'settings'] as const) expect(herramientaMarcada(p), p).toBeNull()
  })
  it('Ctrl+K sigue encontrando por los nombres viejos', () => {
    const src = ui('palette-buscar.ts')
    for (const v of ['ordenar', 'sonido', 'organize', 'sound']) expect(src.toLowerCase(), v).toContain(v)
  })
  it('no quedan dos menús', () => {
    for (const f of ['Pestanas.tsx', 'secciones.ts', 'barraLateral.ts', 'AplicarLinea.tsx', 'BarraAnalisis.tsx', 'Progress.tsx']) expect(fs.existsSync(path.join(UI, f)), f).toBe(false)
    // M1 (13/12): la pantalla Análisis tampoco volvió
    expect(TODAS as string[]).not.toContain('progress')
    for (const f of fs.readdirSync(UI).filter((x) => /\.tsx?$/.test(x))) expect(ui(f), f).not.toMatch(/['"]progress['"]/)
  })
})

describe('tocar Arreglar abre Arreglar', () => {
  it('siempre la suya, con la propuesta y las puertas: no la última que se abrió', () => {
    expect(paginaDe('arreglar')).toBe('arreglar')
    for (const p of [...Object.values(PUERTA), ...TAMBIEN]) expect(solapaDe(p), p).toBe('arreglar')
  })
  it('adentro de cualquiera de sus pantallas hay cómo volver', () => {
    expect(ui('App.tsx')).toMatch(/<VolverArreglar page=\{page\} onGo=\{setPage\} \/>\s*\{page === 'ficha'/)
  })
})

describe('la Bandeja cuenta lo que espera que lo mires', () => {
  it('es la cuenta de la pantalla: vacía, cero', () => {
    expect(esperanEnBandeja([] as InboxResult[])).toBe(0)
    expect(ui('hooks/useBandeja.ts')).toMatch(/esperanEnBandeja\(x\.llegaron, soltados\.length\)/)
  })
})

describe('la tira de cambios dice una sola cosa por vez', () => {
  const base = { va: null, recibo: null, cambios: 0, temas: 0, otros: 0, malos: 0, sinTildar: 0 }
  it('sin nada, nada', () => { expect(queDice(base)).toBeNull() })
  it('mientras aplica manda el avance, aunque haya de todo', () => {
    expect(queDice({ ...base, va: { hechos: 3, total: 9, pct: 33, cancelando: false }, cambios: 5, malos: 2, sinTildar: 1 })).toMatchObject({ texto: 'Aplicando: 3 de 9', abre: ['recibo'] })
  })
  it('con cambios para aplicar dice cuántos, también en Arreglar (que ya no tiene una columna con ese botón)', () => {
    expect(queDice({ ...base, cambios: 5, temas: 4 })).toMatchObject({ texto: '5 cambios para aplicar', abre: ['cambios'], tono: 'aplicar' })
    expect(ui('App.tsx')).not.toMatch(/hayBoton/)
  })
  it('lo que no se pudo se avisa igual', () => {
    expect(queDice({ ...base, cambios: 5, malos: 2 })).toMatchObject({ icon: 'alert', tono: 'aviso' })
    expect(queDice({ ...base, malos: 2 })).toMatchObject({ icon: 'alert', tono: 'aviso' })
  })
  it('«Listo: 24 de 36» sin nada que haya fallado no alarma; con algo que no se pudo, sí; cancelar no es una falla', () => {
    const recibo = (resultado: string, mas = {}) => ({ tanda: 1, pedidos: 36, aplicados: 24, cancelado: false, tipos: [{ tipo: 'datos', total: 36, hechos: 24, no: [{ resultado, motivo: null, cuantos: 12, temas: 12, rels: [], ids: [] }] }], ...mas }) as never
    const ya = queDice({ ...base, recibo: recibo('conSuTema') })!
    expect(ya).toMatchObject({ icon: 'check', texto: 'Listo: 24 de 36', tono: 'bien' })
    expect(ya.tip).toMatch(/12/) // por qué no son 36, en la ayuda
    for (const mal of ['fallaron', 'cambiaron', 'sinExplicar']) expect(queDice({ ...base, recibo: recibo(mal) }), mal).toMatchObject({ icon: 'alert', tono: 'aviso' })
    const cancelo = queDice({ ...base, recibo: recibo('sinTocar', { cancelado: true }) })!
    expect([cancelo.icon, cancelo.tono]).toEqual(['info', undefined])
    expect(queDice({ ...base, recibo: recibo('conSuTema', { sinPoderBorrar: [{ rel: 'a', error: 'x' }] }) })).toMatchObject({ icon: 'alert' })
  })
  it('lo sin tildar, solo cuando no hay nada más', () => {
    expect(queDice({ ...base, sinTildar: 3 })).toMatchObject({ texto: '3 archivos sueltos', abre: ['cambios', 'sinTildar'] })
  })
})
