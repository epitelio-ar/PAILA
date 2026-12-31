// NAPIA cuenta temas, no listas (packages/shared/napia-cuantos.ts): el mismo tema cuenta una vez aunque la lista se corte, se pida de nuevo
// o lo consiga la vuelta automática (que lo busca con otro nombre), y la barra lateral dice lo mismo que el Historial, también lo de antes
// de un corte. Con NAPIA entera (tests/napia-entera.ts) y el sockseek de mentira: sin red ni sonido.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { EntradaHistorial, NapiaList, TandaItem, TrackProgress } from '@paila/shared/napia'
import { contarTanda, contarTemas } from '@paila/shared/napia-cuantos'
import { Tanda, entradaDe, resumir } from '@paila/core/sockseek/tanda'
import { llegadosSinAvisar } from '@paila/core/sockseek/de-antes'
import { OTRA_VUELTA, siguienteRonda } from '@paila/core/sockseek/otra-vuelta'
import { estadoBajada } from '../apps/napia/ui/src/secciones'
import Historial from '../apps/napia/ui/src/Historial'
import { conOtraBusqueda } from '../apps/napia/ui/src/Reintentar'
import { abrir, guion, hasta, lista } from './napia-entera'

const pedido = (artist: string, title: string) => ({ artist, title, album: null, duration: null })
const fila = (t: { artist: string; title: string }, state: string, mas: object = {}) => ({ artist: t.artist, title: t.title, state, path: state === 'bajado' ? `/m/${t.title}.flac` : null, detail: null, ...mas }) as unknown as TrackProgress
const nadie = { motivo: 'NoSearchResults' }
const numeros = (h: EntradaHistorial[]) => { const { bajados, noConseguidos, paraEscuchar } = contarTemas(h); return { bajados, noConseguidos, paraEscuchar } }

/** Pasadas de listas, como las hace NAPIA: cada una deja su entrada en el Historial (la más nueva primero). */
function pasadas() {
  const tanda = new Tanda(), historial: EntradaHistorial[] = []
  let hora = Date.parse('2026-12-26T10:00:00Z')
  const correr = (it: TandaItem, tracks: TrackProgress[], cortada = false) => {
    tanda.empezar(it.id, '/m'); tanda.terminar(it.id, { resumen: resumir(tracks), cortada })
    historial.unshift(entradaDe(it, tracks, new Date(hora += 60_000).toISOString(), new Date(hora + 1000).toISOString(), false, llegadosSinAvisar(it, tracks, { indice: '', trabajo: '/trabajo', historial }))!)
    return siguienteRonda(it, tracks, it.list.tracks)
  }
  return { tanda, historial, correr, sumar: (l: Partial<NapiaList>, extra = {}) => tanda.sumar({ name: 'Rock', source: 'x', skipped: [], tracks: [], ...l }, extra), barra: () => estadoBajada({ items: tanda.items, frenada: null }, null, historial) }
}

describe('el mismo tema cuenta una vez', () => {
  it('lo que nadie tenía y consigue la vuelta automática, con el nombre simplificado: bajado, y ya no falta', () => {
    const p = pasadas(), A = pedido('Indio Solari y los Fundamentalistas del Aire Acondicionado', 'Pabellón (2019 Remaster)'), B = pedido('Virus', 'Imágenes Paganas (Remasterizado)')
    let r = p.correr(p.sumar({ tracks: [A, B, pedido('Soda', 'Zoom')] }), [fila(A, 'noEncontrado', nadie), fila(B, 'noEncontrado', nadie), fila(pedido('Soda', 'Zoom'), 'bajado')])!
    expect(numeros(p.historial)).toEqual({ bajados: 1, noConseguidos: 2, paraEscuchar: 0 })
    // la primera ronda trae A; B sigue sin aparecer en ninguna
    for (let v = 0; r; v++) r = p.correr(p.sumar({ source: OTRA_VUELTA, tracks: r.tracks }, { reintento: true, ronda: r.ronda }), r.tracks.map((t) => (t.origen!.artist === A.artist && !v ? fila(t, 'bajado') : fila(t, 'noEncontrado', nadie))))!
    expect(p.historial.length).toBeGreaterThan(2); expect(p.historial.some((e) => e.llegaron[0]?.artist === 'Indio Solari')).toBe(true)
    expect(numeros(p.historial)).toEqual({ bajados: 2, noConseguidos: 1, paraEscuchar: 0 })
    expect(p.barra()).toMatchObject({ tipo: 'termino', bajados: 2, noConseguidos: 1 })
  })
  it('pedida de nuevo: lo que faltó las dos veces cuenta una, y lo que llegó en la segunda ya no falta', () => {
    const p = pasadas(), [A, B, C] = ['A', 'B', 'C'].map((t) => pedido('X', t))
    p.correr(p.sumar({ tracks: [A, B, C] }), [fila(A, 'bajado'), fila(B, 'fallo'), fila(C, 'noEncontrado')])
    p.correr(p.sumar({ tracks: [A, B, C] }), [fila(A, 'yaEstaba'), fila(B, 'bajado'), fila(C, 'noEncontrado')])
    expect(numeros(p.historial)).toEqual({ bajados: 2, noConseguidos: 1, paraEscuchar: 0 })
    expect(p.barra()).toMatchObject({ bajados: 2, noConseguidos: 1 })
  })
  it('buscado de otra forma a mano, y otra vez más: sigue siendo el mismo tema', () => {
    const p = pasadas(), A = pedido('Virus', 'Imágenes Paganas (En Vivo)'), falta = () => p.historial[0].faltan[0]
    p.correr(p.sumar({ tracks: [A] }), [fila(A, 'noEncontrado')])
    for (const [b, state] of [[{ artist: '', title: 'virus imagenes' }, 'noEncontrado'], [{ artist: 'Virus', title: 'Imagenes' }, 'bajado']] as const) p.correr(p.sumar({ tracks: [conOtraBusqueda(falta(), b)] }, { reintento: true }), [fila(b, state)])
    expect(p.historial).toHaveLength(3); expect(numeros(p.historial)).toEqual({ bajados: 1, noConseguidos: 0, paraEscuchar: 0 })
  })
  it('primero para escuchar y después la que se buscaba: es un bajado y nada más', () => {
    const p = pasadas(), A = pedido('X', 'A'), calidad = (estado: string) => ({ calidad: { estado, descartadas: 0, es: 'm' } })
    p.correr(p.sumar({ tracks: [A] }), [fila(A, 'bajado', calidad('paraEscuchar'))])
    expect(numeros(p.historial)).toEqual({ bajados: 0, noConseguidos: 0, paraEscuchar: 1 })
    p.correr(p.sumar({ tracks: [A] }), [fila(A, 'bajado', calidad('buena'))])
    expect(numeros(p.historial)).toEqual({ bajados: 1, noConseguidos: 0, paraEscuchar: 0 })
  })
  it('en dos listas son dos (cada una lo baja a su carpeta), y dos veces en la misma también', () => {
    const p = pasadas(), A = pedido('X', 'A')
    p.correr(p.sumar({ tracks: [A] }), [fila(A, 'bajado')]); p.correr(p.sumar({ name: 'Otra', tracks: [A, A] }), [fila(A, 'bajado'), fila(A, 'bajado')])
    expect(numeros(p.historial)).toEqual({ bajados: 3, noConseguidos: 0, paraEscuchar: 0 })
  })
  it('una entrada vieja con más en el número que en los nombres no pierde nada', () => {
    const e = { id: 'v', tandaId: 'v', lista: 'Vieja', bajados: 5, noEncontrados: 2, noSePudieron: 1, llegaron: [{ artist: 'X', title: 'A', path: null }], faltan: [] } as unknown as EntradaHistorial
    expect(numeros([e])).toEqual({ bajados: 5, noConseguidos: 3, paraEscuchar: 0 })
  })
  it('sin la entrada en el Historial (la sacaste), la barra usa el resumen de la lista', () => {
    const p = pasadas(), A = pedido('X', 'A')
    p.correr(p.sumar({ tracks: [A] }), [fila(A, 'bajado')])
    expect(contarTanda(p.tanda.items, [])).toEqual({ bajados: 1, noConseguidos: 0, paraEscuchar: 0 })
  })
})

it('el Historial dice los mismos números, y «No conseguidos» muestra cada tema una sola vez, donde faltó la última', () => {
  const p = pasadas(), [A, B] = ['Primero', 'Segundo'].map((t) => pedido('X', t))
  for (let i = 0; i < 2; i++) p.correr(p.sumar({ tracks: [A, B] }), [fila(A, i ? 'bajado' : 'fallo'), fila(B, 'noEncontrado')])
  const c = contarTemas(p.historial)
  expect([...c.pendientes].map(([id, l]) => [id, l.map((t) => t.title)])).toEqual([[p.historial[0].id, ['Segundo']]])
  const nada = () => {}
  const html = renderToStaticMarkup(<Historial items={p.historial} tanda={{ items: [], frenada: null }} running={false} onCambio={nada} onVerEnPaila={nada} onReintentar={nada} onSeguir={nada} onVerRastro={nada} onArmar={nada} />)
  expect(html).toContain('2 listas · bajaste 1 tema · 1 no se consiguió')
})

it('NAPIA entera: se apaga la PC en plena lista, dos veces; al terminar, lo que ya había llegado entra en «bajaste», una sola vez', async () => {
  let n = await abrir()
  const T = ['Uno', 'Dos', 'Tres', 'Cuatro']
  /** Lo que hay en el disco en ese instante, sin que NAPIA llegue a cerrar nada. */
  const apagar = async () => {
    const antes = guion.datos, foto = `${antes}-foto`
    fs.cpSync(antes, foto, { recursive: true })
    await n.napia.cancel(); fs.rmSync(antes, { recursive: true, force: true }); fs.renameSync(foto, antes)
  }
  const src = path.join(guion.datos, 'gente'); fs.mkdirSync(src, { recursive: true })
  const F = Object.fromEntries(T.map((t) => { const f = path.join(src, `${t}.flac`); fs.writeFileSync(f, t); return [t, [['ana', f]]] }))
  Object.assign(guion.env, { FALSO_FUENTES: JSON.stringify(F), FALSO_JOBS: '1', FALSO_PAUSA: '900' })
  n.pide('sumarATanda', lista('Rock', ...T)); n.pide('start')
  await hasta(() => n.estado().tracks[0]?.state === 'bajado'); await apagar()
  n = await abrir(); expect(n.historial()).toEqual([]) // esa pasada no dejó nada anotado
  await hasta(() => n.estado().tracks.some((t) => t.state === 'yaEstaba') && n.estado().tracks.some((t) => t.state === 'bajado'), 20_000); await apagar()
  guion.env.FALSO_PAUSA = '0'
  n = await abrir()
  await hasta(() => n.tanda().items[0]?.estado === 'terminada' && !n.estado().running, 20_000)
  const h = n.historial(), ya = 4 - h[0].bajados
  expect(h).toHaveLength(1); expect(ya).toBeGreaterThan(1); expect(h[0].deAntes).toHaveLength(ya)
  expect(numeros(h)).toEqual({ bajados: 4, noConseguidos: 0, paraEscuchar: 0 })
  expect(estadoBajada(n.tanda(), n.estado(), h)).toMatchObject({ bajados: 4, noConseguidos: 0 })
  const nada = () => {}, html = renderToStaticMarkup(<Historial items={h} tanda={n.tanda()} running={false} onCambio={nada} onVerEnPaila={nada} onReintentar={nada} onSeguir={nada} onVerRastro={nada} onArmar={nada} />)
  expect(html).toContain(`4 bajados (${ya} ya habían llegado antes del corte)`); expect(html).toContain('bajaste 4 temas'); for (const t of T) expect(html).toContain(`>${t}<`)
  // pedida otra vez, lo que ya estaba no vuelve a contar ni queda como «de antes»
  n.pide('deNuevoEnTanda', n.tanda().items[0].id); n.pide('start')
  await hasta(() => n.tanda().items[0].estado === 'terminada' && n.historial().length === 2)
  expect(n.historial()[0].deAntes).toBeUndefined(); expect(numeros(n.historial()).bajados).toBe(4)
  await n.napia.cancel()
}, 80_000)

it('NAPIA se cierra bien en plena lista (esa pasada sí queda anotada): lo de antes no cuenta dos veces', async () => {
  const p = pasadas(), [A, B] = ['A', 'B'].map((t) => pedido('X', t)), it = p.sumar({ tracks: [A, B] })
  p.correr(it, [fila(A, 'bajado'), fila(B, 'cancelado')], true)
  it.retomada = true; p.correr(it, [fila(A, 'yaEstaba'), fila(B, 'bajado')])
  expect(p.historial[0].deAntes).toBeUndefined() // ya se había avisado
  expect(numeros(p.historial)).toEqual({ bajados: 2, noConseguidos: 0, paraEscuchar: 0 })
  expect(contarTemas(p.historial).deAntes.size).toBe(0)
})

it('NAPIA entera: cortás la lista y la seguís; la barra y el Historial cuentan lo de antes y lo de después', async () => {
  const n = await abrir()
  const src = path.join(guion.datos, 'gente'); fs.mkdirSync(src, { recursive: true })
  const T = ['Uno', 'Dos', 'Tres'], F = Object.fromEntries(T.map((t) => { const f = path.join(src, `${t}.flac`); fs.writeFileSync(f, t); return [t, [['ana', f]]] }))
  Object.assign(guion.env, { FALSO_FUENTES: JSON.stringify(F), FALSO_JOBS: '1', FALSO_PAUSA: '700' })
  n.pide('sumarATanda', lista('Rock', ...T)); n.pide('start')
  await hasta(() => n.estado().tracks[0]?.state === 'bajado')
  await n.pide<Promise<unknown>>('cancel')
  const antes = n.historial()[0].bajados
  expect(antes).toBeGreaterThan(0); expect(antes).toBeLessThan(3)
  guion.env.FALSO_PAUSA = '0'
  n.pide('deNuevoEnTanda', n.tanda().items[0].id); n.pide('start')
  await hasta(() => n.tanda().items[0].estado === 'terminada' && !n.estado().running)
  expect(n.tanda().items[0].resumen!.bajados).toBe(3 - antes) // lo de esta pasada
  expect(estadoBajada(n.tanda(), n.estado(), n.historial())).toMatchObject({ tipo: 'termino', bajados: 3, noConseguidos: 0 })
  expect(numeros(n.historial())).toEqual({ bajados: 3, noConseguidos: 0, paraEscuchar: 0 })
  await n.napia.cancel()
}, 40_000)
