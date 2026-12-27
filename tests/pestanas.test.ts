// El marco nuevo (rediseño, D238 a D240): cuatro solapas arriba, el costado, la columna de Arreglar y Herramientas. Que cada pantalla
// tenga UN lugar, que los números sean los del Inicio y la Bandeja, y que en la tira se diga una sola cosa por vez.
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { GRUPOS_ESTADO, type EstadoColeccion, type GrupoCuenta, type GrupoEstado } from '@paila/shared/types/estado'
import type { InboxResult } from '@paila/shared/types'
import { ponerIdioma } from '@paila/shared/idioma'
import { NAV_AVANZADO, NAV_GROUPS, NAV_HERRAMIENTAS, NAV_HISTORY, NAV_PLAYLISTS, NAV_SETTINGS, NAV_TOP, NAV_TRASH, type PageKey } from '../apps/paila/ui/src/nav'
import { ARREGLAR, AVANZADAS, HERRAMIENTAS, HERRAMIENTAS_A_MANO, SOLAPAS, herramientaMarcada, marcaDe, paginaDe, recordarParte, solapaDe } from '../apps/paila/ui/src/marco'
import { renglones } from '../apps/paila/ui/src/Estado.lista'
import { queDice } from '../apps/paila/ui/src/TiraCambios'
import { esperanEnBandeja } from '../apps/paila/ui/src/bandejaDiscos'

const UI = path.join(__dirname, '..', 'apps', 'paila', 'ui', 'src')
const ui = (f: string) => fs.readFileSync(path.join(UI, f), 'utf8')
beforeAll(() => ponerIdioma('es'))

const PARTES = ARREGLAR.flat().map((p) => p.page)
const TODAS = [...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items), ...NAV_AVANZADO, NAV_PLAYLISTS, NAV_HERRAMIENTAS, NAV_HISTORY, NAV_TRASH, NAV_SETTINGS].map((i) => i.page)

describe('cada pantalla tiene un lugar, y uno solo', () => {
  it('las solapas: Inicio, Tu música, Bandeja y Arreglar, sin números de paso', () => {
    expect(SOLAPAS.map((s) => s.label)).toEqual(['Inicio', 'Tu música', 'Bandeja', 'Arreglar'])
  })
  it('ninguna pantalla queda afuera ni en dos lugares', () => {
    const lugares = (p: PageKey) => [
      solapaDe(p) != null, HERRAMIENTAS_A_MANO.includes(p), HERRAMIENTAS.includes(p), AVANZADAS.includes(p), ['herramientas', 'history', 'trash', 'settings'].includes(p),
    ].filter(Boolean).length
    for (const p of TODAS) expect(lugares(p), p).toBe(1)
  })
  it('las de Arreglar no se repiten y todas tienen nombre y pantalla', () => {
    expect(new Set(PARTES).size).toBe(PARTES.length)
    for (const p of PARTES) { expect(TODAS, p).toContain(p); expect(ui('App.tsx'), p).toMatch(new RegExp(`\\b${p}: \\(\\) =>`)) }
  })
  it('la página Herramientas muestra todas, también las que están a mano en el costado', () => {
    const src = ui('Herramientas.tsx')
    for (const x of ['HERRAMIENTAS_A_MANO', 'HERRAMIENTAS', 'NAV_AVANZADO']) expect(src).toContain(x)
  })
  it('una herramienta sin renglón propio marca «Todas»; lo demás no marca ninguna', () => {
    expect(herramientaMarcada('carry')).toBe('carry')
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

describe('tocar Arreglar vuelve a la última parte', () => {
  it('la recuerda, y la primera vez abre «Ordenar todo»', () => {
    const guardado = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) })
    expect(paginaDe('arreglar')).toBe('ordenar')
    recordarParte('albums'); recordarParte('library') // salir a mirar la música no la cambia
    expect(paginaDe('arreglar')).toBe('albums')
    guardado.set('paila.arreglar.ultima', 'una-que-ya-no-existe')
    expect(paginaDe('arreglar')).toBe('ordenar')
    vi.unstubAllGlobals()
  })
})

describe('el número de cada parte es el del Inicio', () => {
  const g = (n: number) => ({ n, filas: [], dejados: 0 })
  const estado = (n: Partial<Record<GrupoEstado, GrupoCuenta>>) => ({ total: 100, escuchados: 100, hayVeredicto: true, grupos: Object.fromEntries(GRUPOS_ESTADO.map((c) => [c, n[c] ?? g(0)])) }) as unknown as EstadoColeccion
  const parte = (page: PageKey) => ARREGLAR.flat().find((p) => p.page === page)!
  it('sin estado, o sin música, no se inventa ninguno', () => {
    expect(marcaDe(parte('dups'), null, [])).toBeNull()
    const e = { ...estado({}), total: 0 }
    expect(marcaDe(parte('dups'), e, renglones(e))).toBeNull()
  })
  it('una parte que el Inicio no cuenta no lleva número', () => {
    const e = estado({})
    for (const p of ['ordenar', 'generos', 'space', 'silencios', 'sonido', 'comprimidos'] as const) expect(marcaDe(parte(p), e, renglones(e)), p).toBeNull()
  })
  it('con algo para hacer dice cuánto (el mismo número que el renglón del Inicio)', () => {
    const e = estado({ tapas: g(22), nombres: g(4) }), lista = renglones(e)
    const m = marcaDe(parte('albums'), e, lista)!
    expect(m).toMatchObject({ n: e.grupos.tapas.n, lista: false })
    expect(m.dice).toBe(lista.find((r) => r.clave === 'tapas')!.texto)
  })
})

describe('la Bandeja cuenta lo que espera que lo mires', () => {
  it('es la cuenta de la pantalla: vacía, cero', () => {
    expect(esperanEnBandeja([] as InboxResult[], null)).toBe(0)
    expect(ui('hooks/useBandeja.ts')).toMatch(/esperanEnBandeja\(x\.llegaron, x\.vigia\?\.folder \?\? null, soltados\.length\)/)
  })
})

describe('la tira de cambios dice una sola cosa por vez', () => {
  const base = { va: null, recibo: null, cambios: 0, temas: 0, otros: 0, malos: 0, sinTildar: 0, hayBoton: false }
  it('sin nada, nada', () => { expect(queDice(base)).toBeNull() })
  it('mientras aplica manda el avance, aunque haya de todo', () => {
    expect(queDice({ ...base, va: { hechos: 3, total: 9, pct: 33, cancelando: false }, cambios: 5, malos: 2, sinTildar: 1 })).toMatchObject({ texto: 'Aplicando: 3 de 9', abre: ['recibo'] })
  })
  it('con cambios para aplicar dice cuántos; si la pantalla ya tiene el botón (Arreglar), se calla', () => {
    expect(queDice({ ...base, cambios: 5, temas: 4 })).toMatchObject({ texto: '5 cambios para aplicar', abre: ['cambios'], tono: 'aplicar' })
    expect(queDice({ ...base, cambios: 5, temas: 4, hayBoton: true })).toBeNull()
  })
  it('lo que no se pudo se avisa igual, también en Arreglar', () => {
    expect(queDice({ ...base, cambios: 5, malos: 2 })).toMatchObject({ icon: 'alert', tono: 'aviso' })
    expect(queDice({ ...base, cambios: 5, malos: 2, hayBoton: true })).toMatchObject({ icon: 'alert', tono: 'aviso', abre: ['cambios', 'malos'] })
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
