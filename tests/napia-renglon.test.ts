// NAPIA (30/12, D254): cada tema bajado sabe de qué renglón de la lista salió, aunque se haya pedido con otro nombre (sin «Remaster», la de
// estudio, buscado de otra forma, elegido a mano). El final, el Historial, el menú y la playlist cuentan lo mismo. Los nombres son inventados.
import { describe, expect, it } from 'vitest'
import type { EntradaHistorial, NapiaList, TandaItem, TrackProgress } from '@paila/shared/napia'
import { contarTemas } from '@paila/shared/napia-cuantos'
import { avanceDe } from '@paila/shared/napia-en-curso'
import { temasPedidos } from '@paila/shared/napia-playlist'
import { comoQuedo, cuentaDe, quedoDelHistorial } from '@paila/shared/napia-quedo'
import { enEspera, listRows } from '@paila/core/sockseek/filas'
import { siguienteRonda } from '@paila/core/sockseek/otra-vuelta'
import { Tanda, entradaDe, resumir } from '@paila/core/sockseek/tanda'
import { sumarElegida } from '@paila/core/sockseek/versiones'
import { conOtraBusqueda } from '../apps/napia/ui/src/Reintentar'

const tema = (title: string, x = {}) => ({ artist: 'Vela', title, album: 'D', duration: 200, ...x })
const lista = (...ts: (string | ReturnType<typeof tema>)[]): NapiaList => ({ name: 'Rock', source: 'Spotify', skipped: [], tracks: ts.map((t) => (typeof t === 'string' ? tema(t) : t)) })
const LIMPIA = { sacarRemaster: true, primeros: null }, ESTUDIO = { ...LIMPIA, preferirEstudio: true }
let reloj = 0
/** Baja esa lista como NAPIA: lo que se le pide a sockseek, cómo terminó cada uno (llega si `llega` lo dice) y su entrada del Historial. */
function bajar(i: TandaItem, llega: (title: string) => boolean = () => true, o: Parameters<typeof listRows>[1] = LIMPIA) {
  const rows = listRows(i.list.tracks, o)
  const tracks = rows.map((r): TrackProgress => ({ ...enEspera(r), ...(llega(r.title) ? { state: 'bajado', path: `C:/N/${r.title}.mp3` } : { state: 'noEncontrado', motivo: 'NoSearchResults' }) }))
  i.resumen = resumir(tracks); i.estado = 'terminada'; i.folder = 'C:/N'
  return { rows, tracks, e: entradaDe(i, tracks, new Date(Date.UTC(2026, 11, 30) + ++reloj * 60_000).toISOString(), '')! }
}
const rutas = (q: Parameters<typeof temasPedidos>[0]) => temasPedidos(q).map((t) => t.path?.replace('C:/N/', '') ?? null)
/** Que digan lo mismo: el final (recién terminada y con el Historial ya leído), el Historial y el menú. */
function iguales(l: NapiaList, items: TandaItem[], h: EntradaHistorial[], vivo: TrackProgress[] = []) {
  const final = comoQuedo(l, items, h, [], vivo), hist = quedoDelHistorial(h), c = cuentaDe(final)
  expect(cuentaDe(hist)).toEqual(c)
  expect(temasPedidos(hist)).toEqual(temasPedidos(final))
  expect(contarTemas(h)).toMatchObject({ bajados: c.llegaron, noConseguidos: c.faltan })
  return { final, c }
}

describe('de qué renglón salió cada tema', () => {
  it('«Remaster»: llegan todos y se cuentan todos, en los cuatro lugares', () => {
    const t = new Tanda(), i = t.sumar(lista('Uno - 2011 Remaster', 'Dos (Remastered 2009)', 'Tres - Remastered', 'Cuatro')), { tracks, e } = bajar(i)
    const { final, c } = iguales(i.list, [i], [e], tracks)
    expect(c).toMatchObject({ llegaron: 4, total: 4, faltan: 0, sinTerminar: 0 })
    expect(rutas(final)).toEqual(['Uno.mp3', 'Dos.mp3', 'Tres.mp3', 'Cuatro.mp3'])
    expect(comoQuedo(i.list, [i], [], [], tracks).temas.every((x) => x.estado === 'llego')).toBe(true)
  })
  it('«Buscar la de estudio»: lo mismo', () => {
    const t = new Tanda(), i = t.sumar(lista('Uno (En Vivo)', 'Dos - Live - 2011 Remaster', 'Tres')), { tracks, e } = bajar(i, undefined, ESTUDIO)
    expect(tracks.map((x) => x.title)).toEqual(['Uno', 'Dos', 'Tres'])
    expect(rutas(iguales(i.list, [i], [e], tracks).final)).toEqual(['Uno.mp3', 'Dos.mp3', 'Tres.mp3'])
  })
  it('la búsqueda a fondo, «Buscar de otra forma» y elegir la versión, de un tema con «Remaster»', () => {
    const t = new Tanda(), i = t.sumar(lista('Uno - 2011 Remaster', 'Dos - Remastered', 'Tres (Remastered 2009)', 'Cuatro')), a = bajar(i, (x) => x === 'Cuatro')
    const ronda = siguienteRonda(i, a.tracks, a.rows)!
    expect(ronda.tracks.map((x) => x.duration)).toEqual([200, 200, 200]) // con lo que se sabía de cada uno
    const f = t.sumar({ ...i.list, tracks: ronda.tracks.slice(0, 1).map((x) => ({ ...x, title: 'Uno otra vez' })), de: i.id }, { reintento: true, ronda: 0 }), b = bajar(f)
    const falta = a.e.faltan.find((x) => x.title === 'Dos')!
    const g = t.sumar({ ...i.list, tracks: [conOtraBusqueda(falta, { artist: 'Vela', title: 'Dos corregido (Remastered)' })], de: i.id }, { reintento: true }), c = bajar(g)
    const el = sumarElegida(t, i.id, { artist: 'Vela', title: 'Tres' }, { usuario: 'ana', archivo: 'x\\Tres raro.mp3', calidad: 'mp3', kbps: 128, lugar: true } as never)!
    expect(el.list.tracks[0]).toMatchObject({ title: 'Tres', duration: 200, album: 'D' })
    const d = bajar(el, undefined, { sacarRemaster: true, primeros: null })
    const { final, c: cuenta } = iguales(i.list, [i, f, g, el], [d.e, c.e, b.e, a.e])
    expect(cuenta).toMatchObject({ llegaron: 4, total: 4, faltan: 0 })
    expect(rutas(final)).toEqual(['Uno otra vez.mp3', 'Dos corregido.mp3', 'Tres.mp3', 'Cuatro.mp3'])
  })
  it('el mismo tema dos veces en la lista (uno con «Remaster») se baja una vez y se cuenta una vez; la playlist lleva los dos renglones', () => {
    const t = new Tanda(), i = t.sumar(lista('Uno', 'Dos', 'Uno - 2011 Remaster')), { tracks, e } = bajar(i, (x) => x === 'Uno')
    const { final, c } = iguales(i.list, [i], [e], tracks)
    expect(c).toMatchObject({ llegaron: 1, total: 2, faltan: 1 })
    expect(avanceDe(tracks)).toMatchObject({ llegaron: 1, total: 2 })
    expect(rutas(final)).toEqual(['Uno.mp3', null, 'Uno.mp3'])
  })
  it('sacar uno con la X no corre a los demás de renglón', () => {
    const t = new Tanda(), i = t.sumar(lista('Uno', 'Dos - Remastered', 'Dos - Remastered 2020', 'Tres - Remastered')), { tracks } = bajar(i)
    Object.assign(tracks[0], { sacado: true, state: 'cancelado', path: null }); i.list = { ...i.list, tracks: i.list.tracks.slice(1) }; i.resumen = resumir(tracks)
    const e = entradaDe(i, tracks, '2026-12-30T00:00:00.000Z', '')!
    expect(rutas(iguales(i.list, [i], [e], tracks).final)).toEqual(['Dos.mp3', 'Dos.mp3', 'Tres.mp3'])
  })
  it('las entradas de antes no lo guardan: se compara con la misma limpieza, sin dar por llegado otro tema', () => {
    const de = (o: Parameters<typeof listRows>[1], l: NapiaList, llega?: (t: string) => boolean) => {
      const i = new Tanda().sumar(l), { e } = bajar(i, llega, o), sin = <T extends object>(xs: T[] | undefined) => xs?.map((x) => { const { renglones: _, ...y } = x as T & { renglones?: number[] }; return y as T })
      return { l, e: { ...e, llegaron: sin(e.llegaron)!, faltan: sin(e.faltan)!, pedida: sin(e.pedida) } as EntradaHistorial }
    }
    const a = de(LIMPIA, lista('Uno - 2011 Remaster', 'Dos', 'Tres - Remastered'), (x) => x !== 'Tres')
    expect(quedoDelHistorial([a.e]).temas.map((x) => x.estado)).toEqual(['llego', 'llego', 'falta'])
    const b = de(ESTUDIO, lista('Uno (En Vivo)', 'Dos'))
    expect(rutas(quedoDelHistorial([b.e]))).toEqual(['Uno.mp3', 'Dos.mp3'])
    // «Uno» y «Uno (En Vivo)» son dos pedidos: que llegue uno no dice nada del otro
    const c = de(LIMPIA, lista('Uno', 'Uno (En Vivo)')), solo = { ...c.e, llegaron: c.e.llegaron.filter((x) => x.title === 'Uno') }
    expect(quedoDelHistorial([solo]).temas.map((x) => x.estado)).toEqual(['llego', 'sinTerminar'])
  })
})
