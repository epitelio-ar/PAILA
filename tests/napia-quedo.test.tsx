// NAPIA (30/12, D254): cómo quedó una lista terminada, tema por tema y contando todas sus pasadas (packages/shared/napia-quedo.ts), y la
// pantalla de lo que terminó (apps/napia/ui/src/Termino.tsx), que la dibuja. Los nombres son inventados.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { EntradaHistorial, NapiaList, TandaItem, TrackProgress } from '@paila/shared/napia'
import { comoQuedo, cuentaDe, listasDeLaTanda, playlistsDelHistorial, quedoDelHistorial } from '@paila/shared/napia-quedo'
import Termino, { vigila } from '../apps/napia/ui/src/Termino'
import Historial from '../apps/napia/ui/src/Historial'
import { estadoDeParada } from '../apps/napia/ui/src/parada'
import { entradaDe } from '@paila/core/sockseek/tanda'
import { avanceDe } from '@paila/shared/napia-en-curso'

const t = (title: string) => ({ artist: 'Vela', title, album: null, duration: null })
const lista: NapiaList = { name: 'Fiesta', source: 'texto', skipped: [], tracks: ['Uno', 'Dos', 'Tres', 'Cuatro'].map(t) }
const item = (x: Partial<TandaItem> = {}): TandaItem => ({ id: 'a', list: lista, estado: 'terminada', aBajar: 4, reintento: false, resumen: null, folder: 'C:\\N\\Fiesta', problema: null, ...x })
const entrada = (x: Partial<EntradaHistorial>): EntradaHistorial => ({ id: 'h', tandaId: 'a', lista: 'Fiesta', inicio: '', fin: '', carpeta: 'C:\\N\\Fiesta', total: 4, bajados: 0, noEncontrados: 0, reintento: false, yaEstaban: 0, yaEnPaila: 0, noSePudieron: 0, sinTerminar: 0, cortada: false, problema: null, llegaron: [], faltan: [], ...x })
const falta = (title: string, mas = {}) => ({ artist: 'Vela', title, estado: 'noEncontrado' as const, detalle: null, ...mas })
const estados = (q: ReturnType<typeof comoQuedo>) => q.temas.map((x) => `${x.title}:${x.estado}`)

describe('cómo quedó una lista', () => {
  it('en el orden de la lista, con lo que llegó, lo que falta y lo que no terminó', () => {
    const q = comoQuedo(lista, [item()], [entrada({ llegaron: [{ artist: 'Vela', title: 'Tres', path: 'x.flac', nota: 'A' }], faltan: [falta('Uno', { elegir: true })] })])
    expect(estados(q)).toEqual(['Uno:falta', 'Dos:sinTerminar', 'Tres:llego', 'Cuatro:sinTerminar'])
    expect([q.temas[0].falta?.elegir, q.temas[2].nota]).toEqual([true, 'A'])
  })
  it('lo que llegó en la búsqueda a fondo, con otro nombre, cuenta como el tema que se pidió', () => {
    const fondo = entrada({ id: 'h2', tandaId: 'b', de: 'a', reintento: true, llegaron: [{ artist: 'Vela', title: 'Uno original', path: 'u.flac', origen: { artist: 'Vela', title: 'Uno' } }] })
    const q = comoQuedo(lista, [item()], [fondo, entrada({ faltan: [falta('Uno')] })])
    expect(q.temas[0]).toMatchObject({ estado: 'llego', path: 'u.flac', falta: null })
  })
  it('lo que ya tenías no entra en «de M»; lo sacado con la X no aparece', () => {
    const q = comoQuedo(lista, [item()], [entrada({ llegaron: [{ artist: 'Vela', title: 'Uno', path: 'u' }], sacados: [{ artist: 'Vela', title: 'Cuatro' }] })], [{ artist: 'Vela', title: 'Dos' }])
    expect(estados(q)).toEqual(['Uno:llego', 'Dos:tenias', 'Tres:sinTerminar'])
    expect(cuentaDe(q)).toMatchObject({ llegaron: 1, total: 2, tenias: 1 })
  })
  it('sin historial todavía, vale la corrida que acaba de terminar', () => {
    const vivo: TrackProgress[] = [{ artist: 'Vela', title: 'Uno', state: 'bajado', percent: 100, detail: null, path: 'u.flac', format: 'flac' }, { artist: 'Vela', title: 'Dos', state: 'noEncontrado', motivo: 'NoSuitableFileFound', percent: null, detail: null, path: null, format: null }]
    const q = comoQuedo(lista, [item()], [], [], vivo)
    expect(estados(q).slice(0, 2)).toEqual(['Uno:llego', 'Dos:falta'])
    expect(q.temas[1].falta?.elegir).toBe(true)
  })
  it('la búsqueda a fondo es de su lista, no otra lista', () => {
    const r = listasDeLaTanda([item(), item({ id: 'b', reintento: true }), item({ id: 'c', list: { ...lista, name: 'Auto' } })])
    expect(r.map((x) => [x.lista.name, x.items.map((i) => i.id)])).toEqual([['Fiesta', ['a', 'b']], ['Auto', ['c']]])
  })
  it('dos listas que se llaman igual son dos: cada una con lo suyo', () => {
    const sueltos = (id: string, ...ts: string[]) => item({ id, list: { ...lista, name: 'Temas sueltos 30-12-2026', tracks: ts.map(t) }, resumen: null })
    const items = [sueltos('a', 'Uno'), sueltos('b', 'Uno', 'Dos')], llego = (title: string) => ({ artist: 'Vela', title, path: `${title}.mp3` })
    const h = [entrada({ id: 'h2', tandaId: 'b', lista: 'Temas sueltos 30-12-2026', bajados: 1, noEncontrados: 1, llegaron: [llego('Uno')], faltan: [falta('Dos')] }), entrada({ id: 'h1', lista: 'Temas sueltos 30-12-2026', bajados: 1, llegaron: [llego('Uno')] })]
    const q = listasDeLaTanda(items).map((l) => comoQuedo(l.lista, l.items, h))
    expect(q.map((x) => [x.id, ...estados(x)])).toEqual([['a', 'Uno:llego'], ['b', 'Uno:llego', 'Dos:falta']])
    expect(q.map(cuentaDe).map((c) => [c.llegaron, c.total])).toEqual([[1, 1], [1, 2]])
  })
  it('lo que pasó con esa playlist otra vez no se mezcla, y lo sacado entonces, si se vuelve a pedir, aparece', () => {
    const antes = entrada({ id: 'h1', tandaId: 'vieja', llegaron: [{ artist: 'Vela', title: 'Uno', path: 'u' }], sacados: [{ artist: 'Vela', title: 'Dos' }] })
    expect(estados(comoQuedo(lista, [item()], [antes]))).toEqual(['Uno:sinTerminar', 'Dos:sinTerminar', 'Tres:sinTerminar', 'Cuatro:sinTerminar'])
    // en la misma bajada, sacado y pedido de nuevo: vale lo último
    const sacado = entrada({ id: 'h1', sacados: [{ artist: 'Vela', title: 'Dos' }] }), llego = entrada({ id: 'h2', llegaron: [{ artist: 'Vela', title: 'Dos', path: 'd' }] })
    expect(estados(comoQuedo(lista, [item()], [llego, sacado]))[1]).toBe('Dos:llego')
    expect(estados(comoQuedo(lista, [item()], [sacado, llego]))).toEqual(['Uno:sinTerminar', 'Tres:sinTerminar', 'Cuatro:sinTerminar'])
  })
  it('lo que ya estaba en la carpeta se sabe por su nombre: sigue contando cuando la corrida ya no está', () => {
    const e = entradaDe(item({ list: { ...lista, de: 'z' } }), [{ artist: 'Vela', title: 'Uno', state: 'yaEstaba', percent: null, detail: null, path: 'u.flac', format: null }], '2026-12-30T00:00:00.000Z', '')!
    expect(e).toMatchObject({ de: 'z', yaEstaban: 1, llegaron: [], estaban: [{ title: 'Uno', path: 'u.flac' }] })
    expect(estados(comoQuedo(lista, [item({ id: 'z' })], [e]))[0]).toBe('Uno:llego')
  })
  it('una lista parada de otra vez se ve igual que cuando bajaba, con la misma cuenta', () => {
    const s = estadoDeParada(comoQuedo(lista, [item({ estado: 'cortada' })], [entrada({ llegaron: [{ artist: 'Vela', title: 'Uno', path: 'u.flac' }], faltan: [falta('Dos')] })]))
    expect(avanceDe(s.tracks)).toMatchObject({ llegaron: 1, total: 4 })
  })
  it('dos renglones que se llaman igual: cada uno con su archivo; si uno no llegó, ese falta', () => {
    const dos = { ...lista, tracks: [{ ...t('Uno'), album: 'Mono' }, t('Dos'), { ...t('Uno'), album: 'Estéreo' }] }, uno = (path: string) => ({ artist: 'Vela', title: 'Uno', path })
    const de = (...e: Partial<EntradaHistorial>[]) => comoQuedo(dos, [item()], e.map(entrada)).temas.filter((x) => x.title === 'Uno').map((x) => x.path ?? x.estado)
    expect(de({ llegaron: [uno('1.flac'), uno('2.flac')] })).toEqual(['1.flac', '2.flac'])
    expect(de({ llegaron: [uno('1.flac')], faltan: [falta('Uno')] })).toEqual(['1.flac', 'falta'])
    expect(de({ llegaron: [uno('1.flac')] }, { faltan: [falta('Uno')] })).toEqual(['1.flac', '1.flac']) // el mismo, pedido dos veces
  })
  it('con 2.000 temas no tarda', () => {
    const tracks = Array.from({ length: 2000 }, (_, i) => t(`T${i}`)), antes = performance.now()
    const q = comoQuedo({ ...lista, tracks }, [item()], [entrada({ llegaron: tracks.map((x) => ({ artist: x.artist, title: x.title, path: 'p' })) })])
    expect(cuentaDe(q).llegaron).toBe(2000)
    expect(performance.now() - antes).toBeLessThan(500)
  })
})

describe('armar la playlist desde el Historial', () => {
  const uno = (title: string, path = `${title}.flac`) => ({ artist: 'Vela', title, path })
  it('se guarda la lista como se pidió, y sale igual que al terminar: en su orden y con lo de todas sus pasadas', () => {
    const tracks = ['Uno', 'Dos', 'Tres', 'Cuatro'].map((title): TrackProgress => ({ artist: 'Vela', title, state: title === 'Tres' ? 'bajado' : 'noEncontrado', percent: null, detail: null, path: title === 'Tres' ? 'Tres.flac' : null, format: null }))
    const e = entradaDe(item(), tracks, '2026-12-30T00:00:00.000Z', '2026-12-30T00:01:00.000Z')!
    expect(e.pedida?.map((x) => x.title)).toEqual(['Uno', 'Dos', 'Tres', 'Cuatro'])
    expect(entradaDe(item({ reintento: true }), tracks, '2026-12-30T00:00:00.000Z', '')?.pedida).toBeUndefined()
    const h = [entrada({ id: 'r', tandaId: 'b', de: 'a', reintento: true, llegaron: [{ ...uno('Uno a fondo'), origen: { artist: 'Vela', title: 'Uno' } }] }), e, entrada({ id: 'x', tandaId: 'otra', llegaron: [uno('Dos', 'de-otra.flac')] })]
    const van = playlistsDelHistorial(h)
    expect([...van.keys()]).toEqual(['r', 'x'])
    const q = quedoDelHistorial(van.get('r')!)
    expect([q.id, q.nombre, ...estados(q)]).toEqual(['a', 'Fiesta', 'Uno:llego', 'Dos:falta', 'Tres:llego', 'Cuatro:falta'])
  })
  it('el botón va una sola vez por bajada, en su entrada más nueva: la que se ve abierta, aunque sea otra búsqueda', () => {
    const nada = () => {}, h = [entrada({ id: 'r', tandaId: 'b', de: 'a', reintento: true, llegaron: [uno('Uno')] }), entrada({ llegaron: [uno('Dos')] })]
    const html = renderToStaticMarkup(<Historial items={h} tanda={{ items: [], frenada: null }} running={false} onCambio={nada} onVerEnPaila={nada} onReintentar={nada} onSeguir={nada} onVerRastro={nada} onArmar={nada} />)
    expect(html.match(/>Armar la playlist</g)).toHaveLength(1)
    expect(playlistsDelHistorial(h).has('r')).toBe(true)
  })
  it('en las de antes, un reintento suelto no es la lista: el botón va solo en ella, y se sabe que el orden no se guardó', () => {
    const lista = entrada({ id: '1', tandaId: 't1', llegaron: [uno('Dos'), uno('Cinco')], faltan: [falta('Tres')] }), suelto = entrada({ id: '2', tandaId: 't2', reintento: true, llegaron: [uno('Tres'), uno('Cuatro')] })
    const van = playlistsDelHistorial([suelto, lista])
    expect([...van.keys()]).toEqual(['1'])
    expect(quedoDelHistorial(van.get('1')!).sinOrden).toBe(true)
    expect(quedoDelHistorial([{ ...lista, pedida: [t('Uno'), t('Dos')] }]).sinOrden).toBeUndefined()
    // si la lista se borró del Historial, lo que quedó de ella tampoco lo es
    expect(playlistsDelHistorial([{ ...suelto, de: 't1' }]).size).toBe(0)
  })
  it('las de antes, sin la lista guardada, también; no se ofrece sin nada que poner, con un tema solo ni en lo que mandó PAILA', () => {
    const vieja = entrada({ llegaron: [uno('Dos'), uno('Uno')], faltan: [falta('Tres')] })
    expect(estados(quedoDelHistorial(playlistsDelHistorial([vieja]).get('h')!))).toEqual(['Dos:llego', 'Uno:llego', 'Tres:falta'])
    expect(playlistsDelHistorial([entrada({ faltan: [falta('Tres'), falta('Uno')] })]).size).toBe(0)
    expect(playlistsDelHistorial([entrada({ total: 1, llegaron: [uno('Uno')] })]).size).toBe(0)
    expect(playlistsDelHistorial([{ ...vieja, lista: 'PAILA - lo que falta' }]).size).toBe(0)
  })
})

describe('la pantalla de lo que terminó', () => {
  const nada = () => {}
  const ver = (historial: EntradaHistorial[], tenias: { artist: string; title: string }[] = []) => renderToStaticMarkup(<Termino listas={[comoQuedo(lista, [item()], historial, tenias)]} vigila onVerEnPaila={nada} onOpenPaila={nada} onArmar={nada} onReintentar={nada} onElegida={nada} />)
  it('dice cuántos llegaron, por qué falta cada uno y la nota de lo que llegó', () => {
    const html = ver([entrada({ llegaron: ['Uno', 'Dos'].map((title) => ({ artist: 'Vela', title, path: `${title}.flac`, nota: 'A' })), faltan: [falta('Tres'), falta('Cuatro', { elegir: true })] })])
    expect(html).toContain('Llegaron 2 de 4.')
    expect(html).toContain('Faltan 2')
    expect(html).toContain('¿Te armo la playlist')
    expect(html).toContain('Los 2 que faltan se suman si llegan.')
    expect(html).toContain('Queda así')
    expect(html).toContain('Hoy no lo tiene nadie conectado')
    expect(html).toContain('Lo tienen, pero no como lo pediste')
    expect(html.match(/llegaron-tapa"/g)).toHaveLength(2)
  })
  it('si no llegó nada, lo dice y no ofrece pasar nada a tu música', () => {
    const html = ver([entrada({ faltan: lista.tracks.map((x) => falta(x.title)) })])
    expect(html).toContain('No llegó ninguno de los 4.')
    expect(html).not.toContain('a mi música')
    expect(html).not.toContain('playlist')
  })
  it('si ya los tenías todos, no dice que faltan', () => {
    const html = ver([], lista.tracks)
    expect(html).toContain('Ya los tenías todos.')
    expect(html).not.toMatch(/Falta/)
  })
  it('sabe si la carpeta es la Bandeja que vigila PAILA', () => {
    expect([vigila('C:\\N', 'c:/n/Fiesta'), vigila('C:\\N', 'C:\\Nueva'), vigila(null, 'C:\\N')]).toEqual([true, false, false])
  })
})
