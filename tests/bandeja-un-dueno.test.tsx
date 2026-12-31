// Lo que espera en la Bandeja tiene un solo dueño (hooks/useBandeja.ts): el número de la solapa y lo que muestra la pantalla son lo
// mismo. Antes, ignorar lo soltado dejaba la solapa en 9 con 3 adentro, y al salir y volver lo ignorado estaba de nuevo (26/12).
// Con la barra de arriba y la Bandeja dibujadas de verdad, y un proceso principal de mentira que se acuerda de lo ignorado como el real.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InboxItem, InboxResult, InboxWatchState } from '@paila/shared/types'
import { boton, cerrar, dibujar, respirar } from './pantalla-viva'

const plan = vi.hoisted(() => ({ listo: (_r: unknown) => {} }))
vi.mock('../apps/paila/ui/src/toast', () => ({ toast: () => {}, avisarError: () => {} }))
vi.mock('../apps/paila/ui/src/jobs', () => ({ useJob: () => null, JobPanel: () => null }))
vi.mock('../apps/paila/ui/src/NapiaBanda', () => ({ default: () => null, NapiaArriba: () => null, useEstadoNapia: () => null }))
vi.mock('../apps/paila/ui/src/RastroBajadas', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/AvisoAcoustid', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/Buscador', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/escuchaBandeja', () => ({ useEscucha: () => ({ suena: null, tocar: () => {}, alCambiarLado: () => {}, tocarSeguido: () => {}, audio: null }) }))
// el «⋯» siempre abierto, con sus opciones como botones; y la lista larga sin memoria (la de estos dibujos va por orden de pedido)
vi.mock('../apps/paila/ui/src/ListaLarga', () => ({ useTope: () => ({ tope: 400, Mas: () => null }) }))
vi.mock('../apps/paila/ui/src/MenuMas', async () => { const { menuAbierto } = await import('./pantalla-viva'); return { default: menuAbierto } })
vi.mock('../apps/paila/ui/src/InboxPlan', () => ({ InboxPlanModal: () => null, InboxAddModal: (p: { onDone: (r: unknown) => void }) => { plan.listo = p.onDone; return null } }))
vi.mock('../apps/paila/ui/src/ficha', () => ({ TemaFicha: (p: { children: unknown }) => p.children }))
const { default: Inbox } = await import('../apps/paila/ui/src/Inbox')
const { default: Arriba } = await import('../apps/paila/ui/src/Arriba')
const { limpiarSoltados, refrescarBandeja, soltarEnBandeja } = await import('../apps/paila/ui/src/hooks/useBandeja')

const nada = () => {}
const llego = (rel: string, decision: InboxResult['decision']): InboxResult => ({ path: `/B/${rel}`, name: rel.split('/').pop(), decision, artist: null, title: rel, why: '', size: 1, ext: 'mp3', check: null, match: null }) as unknown as InboxResult
const solte = (p: string): InboxItem => ({ path: p, name: p.split('/').pop(), size: 1, ext: 'mp3', artist: null, title: p, check: null, match: null }) as unknown as InboxItem

let hay: InboxResult[] = [], ignorados = new Set<string>(), avisar: (s: InboxWatchState) => void = nada
const estado = (processed = hay.length) => ({ folder: '/B', watching: true, queue: 0, current: null, lastFullScan: null, auto: false, autoHechos: 0, porRevisar: [], processed, error: null }) as unknown as InboxWatchState
beforeEach(() => {
  hay = []; ignorados = new Set()
  ;(globalThis as { window?: unknown }).window = Object.assign(new EventTarget(), { paila: {
    napiaFolder: async () => null, inboxState: async () => estado(), onInboxUpdate: (f: typeof avisar) => { avisar = f; return () => { avisar = nada } }, onScanStatus: () => nada,
    inboxResults: async () => hay.filter((r) => !ignorados.has(r.path)), inboxIgnore: async (p: string) => { ignorados.add(p) },
  } })
})
afterEach(async () => { cerrar(); limpiarSoltados(); hay = []; await refrescarBandeja() })

const solapa = (t: string) => Number(/Bandeja (\d+)/.exec(t)?.[1] ?? 0)
const arriba = (page: 'inbox' | 'home') => <Arriba page={page} onPage={nada} query="" donde={null} onQuery={nada} onPaleta={nada}>{null}</Arriba>
const enBandeja = () => dibujar(<>{arriba('inbox')}<Inbox onReplace={nada} onStaged={nada} onApply={async () => ''} /></>)
const enInicio = () => { cerrar(); return dibujar(arriba('home')) }

describe('la solapa y la Bandeja cuentan lo mismo', () => {
  it('ignorar lo soltado baja el número, y al salir y volver no reaparece', async () => {
    soltarEnBandeja([solte('/x/uno.mp3'), solte('/x/dos.mp3'), solte('/x/tres.mp3')])
    const t = await enBandeja()
    expect(solapa(t)).toBe(3)
    expect(t).toContain('dos.mp3')
    await boton(/^No mostrar más/)!.apretar(); await respirar()
    const u = await enBandeja()
    expect([solapa(u), u.includes('uno.mp3'), u.includes('dos.mp3')]).toEqual([2, false, true])
    expect(solapa(await enInicio())).toBe(2)
    cerrar()
    const v = await enBandeja()
    expect([solapa(v), v.includes('uno.mp3')]).toEqual([2, false])
  })
  it('ignorar algo que llegó a la carpeta, también', async () => {
    hay = [llego('a.mp3', 'falta'), llego('b.mp3', 'falta')]
    expect(solapa(await enBandeja())).toBe(2)
    await boton(/^No mostrar más/)!.apretar(); await respirar()
    expect(solapa(await enBandeja())).toBe(1)
    expect(solapa(await enInicio())).toBe(1)
  })
  it('de un disco cuentan los temas que no tenías, y uno suelto que además se soltó en la ventana no cuenta dos veces', async () => {
    hay = [llego('Disco/1.mp3', 'falta'), llego('Disco/2.mp3', 'falta'), llego('Disco/3.mp3', 'no-sirve'), llego('suelto.mp3', 'falta')]
    expect(solapa(await enBandeja())).toBe(3)
    soltarEnBandeja([solte('/B/suelto.mp3'), solte('/x/otro.mp3')])
    expect(solapa(await enBandeja())).toBe(4)
  })
  it('si se pasan desde otro lado (la playlist que pide NAPIA, Sonido), el número baja en el momento, estés donde estés', async () => {
    hay = [llego('a.mp3', 'falta'), llego('b.mp3', 'falta')]
    expect(solapa(await enInicio())).toBe(2)
    avisar(estado()); hay = [] // el aviso de siempre; después se pasaron los dos, y PAILA avisa que salieron
    avisar({ ...estado(2), salidas: 1 }); await respirar()
    expect(solapa(await dibujar(arriba('home')))).toBe(0)
  })
  it('al pasar uno a tu Música sale del número', async () => {
    hay = [llego('a.mp3', 'falta'), llego('b.mp3', 'falta')]
    expect(solapa(await enBandeja())).toBe(2)
    await boton(/^Pasar 2 a tu música/)!.apretar()
    await enBandeja()
    hay = [hay[1]]
    plan.listo(null); await respirar()
    expect(solapa(await enBandeja())).toBe(1)
  })
  it('mientras mirás otra pantalla, lo que termina de revisarse sube el número', async () => {
    expect(solapa(await enInicio())).toBe(0)
    hay = [llego('a.mp3', 'falta')]
    avisar(estado(1)); await respirar()
    expect(solapa(await dibujar(arriba('home')))).toBe(1)
  })
})
