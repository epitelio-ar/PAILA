// Las ventanas de la Bandeja con React de verdad (tests/dom-minimo.ts): la del disco es la misma hasta terminar, aunque el disco se quede sin
// nada nuevo en el medio; las listas largas se pueden ver enteras; el globito del nombre dice cuánto pesa y por qué se emparejó; y la de
// pasar no tilda lo que ya tenés con el mismo nombre.
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import type { ReactElement } from 'react'
import type { ApplyResult, ElegidoPlan, InboxItem, InboxResult } from '@paila/shared/types'
import { apretar, nodos, pagina, ventanaDe, type Nodo } from './dom-minimo'

vi.mock('../apps/paila/ui/src/jobs', () => ({ useJob: () => null, JobPanel: () => null }))
vi.mock('../apps/paila/ui/src/NapiaBanda', () => ({ NapiaArriba: () => null }))
vi.mock('../apps/paila/ui/src/RastroBajadas', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/AvisoAcoustid', () => ({ default: () => null }))

const nada = () => {}
let doc: ReturnType<typeof pagina>, hay: InboxResult[] = [], salir: (() => Promise<void>) | null = null
const elegido = (path: string, mas: Partial<ElegidoPlan> = {}): ElegidoPlan => ({ path, name: path, fileId: 1, rel: 'a/b.flac', newRel: 'a/b.flac', title: path, tuya: null, nueva: null, como: 'igual', motivo: null, otroTema: false, inRekordbox: false, noVa: null, huella: 'h', ...mas })
const nuevo = (path: string, mas = {}) => ({ path, name: path, rel: `Recibidos/${path}`, decision: 'falta', artist: 'A', title: path, why: '', disco: null, ...mas })
const paila: Record<string, unknown> = {
  napiaFolder: async () => null, onInboxUpdate: () => nada, onScanStatus: () => nada, inboxResults: async () => hay,
  inboxState: async () => ({ folder: '/B', watching: true, queue: 0, current: null, auto: false, autoHechos: 0, porRevisar: [], processed: hay.length, error: null }),
}
beforeAll(() => {
  doc = pagina()
  vi.stubGlobal('window', ventanaDe(doc, paila)); vi.stubGlobal('document', doc); vi.stubGlobal('HTMLElement', class {}); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
})
afterEach(async () => { await salir?.(); salir = null })
afterAll(() => vi.unstubAllGlobals())

async function montar(que: ReactElement) {
  const { act } = await import('react'), { createRoot } = await import('react-dom/client')
  const caja = (doc.createElement as (t: string) => Nodo)('div'), raiz = createRoot(caja as unknown as HTMLElement)
  await act(async () => { raiz.render(que) })
  salir = async () => { await act(async () => { raiz.unmount() }) }
  const todos = () => [...nodos(caja), ...nodos(doc.body as Nodo)]
  return {
    texto: () => caja.textContent + (doc.body as Nodo).textContent, todos, act,
    tocar: async (dice: RegExp) => { const b = todos().find((x) => x.nodeName === 'BUTTON' && dice.test(x.textContent)); await act(async () => { await apretar(b) }) },
  }
}
const llego = (rel: string, decision: InboxResult['decision'], id = 0) => ({ path: `/B/${rel}`, name: rel.split('/').pop(), ext: 'flac', kbps: null, size: 3_100_000, duration: 200, artist: 'Los Inventados', title: rel.split('/').pop()!.replace('.flac', ''), why: '', decision, missing: null, check: null,
  match: id ? { fileId: id, rel: 'a/b.flac', ext: 'flac', kbps: null, grade: 'A', kind: 'mismo', by: 'sonido' } : null }) as unknown as InboxResult

it('si mientras se aplica el disco se queda sin nada nuevo, la ventana sigue siendo la misma hasta terminar', async () => {
  hay = [llego('Disco/Uno.flac', 'falta'), llego('Disco/Dos.flac', 'no-sirve', 7), llego('Disco/Tres.flac', 'no-sirve', 8)]
  let termina!: (r: unknown) => void
  const elegidosPlan = vi.fn(async () => [elegido('/B/Disco/Dos.flac')]), inboxAddApply = vi.fn(async () => ({ added: 1, failed: [], batch: 1, folder: 'R' }))
  Object.assign(paila, { elegidosPlan, inboxAddPlan: async () => ({ root: '/M', folder: '/M/R', items: [nuevo('/B/Disco/Uno.flac')] }), elegidosCambiar: () => new Promise((si) => { termina = si }), inboxAddApply })
  const { default: Inbox } = await import('../apps/paila/ui/src/Inbox'), { refrescarBandeja } = await import('../apps/paila/ui/src/hooks/useBandeja')
  await refrescarBandeja()
  const p = await montar(<Inbox onReplace={nada} onStaged={nada} onApply={async () => ''} />)
  await p.tocar(/^Elegir temas$/)
  const casillas = p.todos().filter((x) => x.nodeName === 'INPUT')
  await p.act(async () => { apretar(casillas[1], 'onChange') })
  await p.tocar(/^Pasar 1 y reemplazar 1$/)
  expect(elegidosPlan).toHaveBeenCalledTimes(1)
  const deLaVentana = p.todos().filter((x) => x.nodeName === 'BUTTON' && /^Pasar 1 y reemplazar 1$/.test(x.textContent)).at(-1)
  await p.act(async () => { apretar(deLaVentana) })
  await p.tocar(/^Sí, hacerlo$/)
  expect(p.texto()).toContain('Un momento…')
  // reemplazó uno: en la carpeta queda un solo tema, y ya no es un disco
  hay = [hay[0]]
  await p.act(async () => { await refrescarBandeja() })
  expect(p.texto()).toContain('Un momento…')
  expect(elegidosPlan).toHaveBeenCalledTimes(1)
  await p.act(async () => { termina({ hechos: 1, failed: [] }) })
  expect(inboxAddApply).toHaveBeenCalledTimes(1)
  expect(p.texto()).toContain('1 tema pasó a tu música. 1 tema reemplazado.')
})

it('más de 400: las tres listas de la ventana del disco dicen cuántos faltan y se pueden ver', async () => {
  const cambian = [...Array.from({ length: 450 }, (_, k) => elegido(`v${k}`)), ...Array.from({ length: 420 }, (_, k) => elegido(`n${k}`, { noVa: 'no se puede' }))]
  Object.assign(paila, { elegidosPlan: async () => cambian, inboxAddPlan: async () => ({ root: '/M', folder: '/M/R', items: Array.from({ length: 410 }, (_, k) => nuevo(`p${k}`)) }) })
  const { VentanaElegidos } = await import('../apps/paila/ui/src/BandejaElegidos')
  const p = await montar(<VentanaElegidos pasar={['x']} cambiar={['y']} onClose={nada} onDone={nada} />)
  for (const k of [50, 10, 20]) expect(p.texto()).toContain(`… y ${k} más.`)
  await p.tocar(/^Ver 10 más$/)
  expect(p.texto()).toContain('p409')
  expect(p.texto()).not.toContain('… y 10 más.')
  expect(p.texto()).toContain('… y 50 más.')
})

it('el globito del nombre dice cuánto pesa y, en lo que soltaste, por qué se emparejó con el tuyo', async () => {
  const { Soltados } = await import('../apps/paila/ui/src/BandejaMismo'), { YaEstan } = await import('../apps/paila/ui/src/BandejaResto')
  const e = { suena: null, tocar: nada, alCambiarLado: nada, tocarSeguido: nada, audio: null }, a = { comparar: nada, pasar: nada, ignorar: nada, revisar: nada, carpeta: nada }
  const suelto = (by: string) => ({ ...llego(`${by}.flac`, 'mirar', 3), decision: undefined, match: { fileId: 3, rel: 'a/b.flac', ext: 'flac', kbps: null, grade: 'A', by } }) as unknown as InboxItem
  const xs = ['tags', 'nombre', 'sonido'].map(suelto); for (const x of xs) delete (x as { decision?: unknown }).decision
  const p = await montar(<><Soltados xs={xs} e={e} a={a} /><YaEstan rs={[llego('Ya.flac', 'no-sirve', 4)]} e={e} a={a} onSacar={nada} /></>)
  await p.tocar(/1 que ya tenés/)
  const globitos = p.todos().map((x) => x.getAttribute?.('title') ?? '').filter((t) => t.startsWith('/B/'))
  expect(globitos).toHaveLength(4)
  for (const g of globitos) expect(g).toMatch(/3,\d MB|3\.\d MB/)
  expect(globitos.slice(0, 3).map((g) => g.split('por ').at(-1))).toEqual(['los tags', 'el nombre del archivo', 'cómo suena'])
})

it('«Sacarlos de acá…» no promete el Historial (ahí no queda): dice dónde están y cómo traer uno de vuelta', async () => {
  const listo = vi.fn()
  Object.assign(paila, { inboxPlan: async () => ({ replace: [], reject: [{ path: 'z', name: 'z.mp3', reason: 'no es mejor' }], rekordbox: 0 }), inboxApply: async () => ({ replaced: 0, rejected: 1, failed: [] }) })
  const { InboxPlanModal } = await import('../apps/paila/ui/src/InboxPlan'), { Resultado } = await import('../apps/paila/ui/src/Confirmar')
  const p = await montar(<InboxPlanModal onClose={nada} onDone={listo} />)
  await p.tocar(/^Sacar 1 archivo$/)
  expect(p.texto()).toContain('movelo de «no-sirvió» a la Bandeja')
  await p.tocar(/^Sí, hacerlo$/)
  await salir!()
  const t = (await montar(<Resultado r={listo.mock.calls[0][0]} />)).texto()
  expect(t).toContain('está en «no-sirvió». No queda en el Historial')
  expect(t).not.toContain('Se puede deshacer')
})

it('«Cambiar»: si ninguna se pudo, no ofrece deshacer', async () => {
  const listo = vi.fn()
  Object.assign(paila, { pendingChanges: async () => [{ id: 1, fileId: 1, rel: 'a/b.mp3', field: 'reemplazo', oldValue: '', newValue: '', error: null }] })
  const { VentanaMejores } = await import('../apps/paila/ui/src/CopiasMejores')
  const p = await montar(<VentanaMejores onApply={async () => ({ applied: 0, failed: [{ rel: 'a/b.mp3', error: 'está abierto' }] }) as unknown as ApplyResult} onClose={nada} onDone={listo} />)
  await p.tocar(/^Cambiar 1 tema$/); await p.tocar(/^Sí, hacerlo$/)
  expect(listo.mock.calls[0][0].deshacer).toBeUndefined()
})

it('la ventana de pasar no tilda el que ya tenés con el mismo nombre, y dice cuál; si lo tildaste viéndolo, sí', async () => {
  const tuyo = { fileId: 5, rel: 'a/Agua.mp3', title: 'Agua', igual: true }
  Object.assign(paila, { inboxAddPlan: async () => ({ root: '/M', folder: '/M/R', items: [nuevo('uno', { tuyo }), nuevo('dos', { tuyo: { ...tuyo, title: 'Otro', igual: false } })] }) })
  const { InboxAddModal } = await import('../apps/paila/ui/src/InboxPlan')
  const p = await montar(<InboxAddModal solo={['uno', 'dos']} onClose={nada} onDone={nada} />)
  expect(p.texto()).toMatch(/ya tenés «Agua».*se parece un poco a «Otro».*Pasar 1 tema a tu música/)
  await salir!()
  expect((await montar(<InboxAddModal solo={['uno', 'dos']} aSabiendas={['uno']} onClose={nada} onDone={nada} />)).texto()).toContain('Pasar 2 temas a tu música')
})
