// La Bandeja nueva (D250), dibujada de verdad: cada botón dice lo que va a pasar y manda justo esos archivos; un disco se abre y se elige
// tema por tema (D231); y escuchar lo que llegó, con la tuya y la nueva en el mismo segundo y sin dos cosas sonando a la vez.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement } from 'react'
import type { ElegidoPlan, InboxResult, InboxWatchState } from '@paila/shared/types'
import type { ResultadoTanda } from '../apps/paila/ui/src/Confirmar'
import { boton, cerrar, dibujar, respirar } from './pantalla-viva'

const v = vi.hoisted(() => ({ pasar: null as { solo?: string[] } | null, sacar: null as { solo?: string[] } | null }))
vi.mock('../apps/paila/ui/src/toast', () => ({ toast: () => {}, avisarError: () => {} }))
vi.mock('../apps/paila/ui/src/jobs', () => ({ useJob: () => null, JobPanel: () => null }))
vi.mock('../apps/paila/ui/src/NapiaBanda', () => ({ NapiaArriba: () => null }))
vi.mock('../apps/paila/ui/src/RastroBajadas', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/AvisoAcoustid', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/ListaLarga', () => ({ useTope: () => ({ tope: 400, Mas: () => null }) }))
vi.mock('../apps/paila/ui/src/MenuMas', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/ficha', () => ({ TemaFicha: (p: { children: unknown }) => p.children, abrirFicha: () => {} }))
vi.mock('../apps/paila/ui/src/InboxPlan', () => ({ InboxPlanModal: (p: { solo?: string[] }) => { v.sacar = p; return null }, InboxAddModal: (p: { solo?: string[] }) => { v.pasar = p; return null } }))
vi.mock('../apps/paila/ui/src/Confirmar', () => ({ Resultado: () => null, ConfirmarBoton: (p: { children: unknown; onSi: () => unknown; pregunta: string; disabled?: boolean }) => <Boton2 {...p} /> }))
const { Boton } = await import('@paila/diseno')
const Boton2 = (p: { children: unknown; onSi: () => unknown; pregunta: string; disabled?: boolean }) => <Boton disabled={p.disabled} onClick={() => p.onSi()}>{`SI ${String(p.children)} ${p.pregunta}`}</Boton>
const { default: Inbox } = await import('../apps/paila/ui/src/Inbox')
const { default: BandejaDisco } = await import('../apps/paila/ui/src/BandejaDisco')
const { VentanaElegidos } = await import('../apps/paila/ui/src/BandejaElegidos')
const { useEscucha } = await import('../apps/paila/ui/src/escuchaBandeja')
const { repartir } = await import('../apps/paila/ui/src/bandejaDiscos')
const { refrescarBandeja } = await import('../apps/paila/ui/src/hooks/useBandeja')

const nada = () => {}
let id = 0
const llego = (rel: string, decision: InboxResult['decision']): InboxResult => ({ path: `/B/${rel}`, name: rel.split('/').pop()!, ext: 'flac', kbps: null, size: 1, duration: 200, artist: 'Miranda!', title: rel.split('/').pop()!.replace(/\.\w+$/, ''), why: '', decision,
  match: decision === 'falta' ? null : { fileId: ++id, rel: 'a/b.flac', ext: 'flac', kbps: null, grade: 'A', kind: 'mismo', by: 'sonido' }, missing: null, check: null }) as unknown as InboxResult
const DISCO = [...[1, 2, 3].map((k) => llego(`2008 - El templo del pop/${k}.flac`, 'falta')), ...Array.from({ length: 17 }, (_, k) => llego(`2008 - El templo del pop/${k + 4}.flac`, 'no-sirve'))]
let hay: InboxResult[] = []
const paila = {
  napiaFolder: async () => null, onInboxUpdate: () => nada, onScanStatus: () => nada, inboxResults: async () => hay,
  inboxState: async () => ({ folder: '/B', watching: true, queue: 0, current: null, auto: false, autoHechos: 0, porRevisar: [], processed: hay.length, error: null }) as unknown as InboxWatchState,
}
const poner = (mas: Record<string, unknown> = {}) => { (globalThis as { window?: unknown }).window = Object.assign(new EventTarget(), { paila: { ...paila, ...mas } }) }
beforeEach(() => { v.pasar = v.sacar = null; (globalThis as { document?: unknown }).document = new EventTarget(); poner() })
afterEach(async () => { cerrar(); hay = []; await refrescarBandeja(); delete (globalThis as { document?: unknown }).document })
const oido = { suena: null, tocar: nada, alCambiarLado: nada, tocarSeguido: nada, audio: null }
const acciones = { comparar: nada, pasar: nada, ignorar: nada, revisar: nada, carpeta: nada }

describe('la pantalla', () => {
  it('pasa los nuevos (los del disco y los sueltos) y saca los que ya tenés: esos y ninguno más', async () => {
    hay = [...DISCO, llego('suelto.flac', 'falta')]
    const en = <Inbox onReplace={nada} onStaged={nada} onApply={async () => ''} />
    const t = await dibujar(en)
    expect(t).toContain('Llegaron 4 temas nuevos.')
    expect(t).toMatch(/El templo del pop\s*· Miranda! · 3 de 20 temas/)
    boton(/^Pasar 4 a tu música$/)!.apretar(); await dibujar(en)
    expect(v.pasar?.solo?.length).toBe(4)
    expect(v.pasar?.solo).toContain('/B/suelto.flac')
    boton(/^Sacarlos de acá/)!.apretar(); await dibujar(en)
    expect(v.sacar?.solo).toEqual(DISCO.slice(3).map((r) => r.path))
  })
  it('el que se parece un poco dice a cuál; el que ya tenés con el mismo nombre no viene tildado y también lo dice', async () => {
    const parecido = llego('Retrida.flac', 'mirar'), ya = llego('Agua.flac', 'sin-pareja')
    Object.assign(parecido.match!, { kind: 'dudoso', otroNombre: true, title: 'Morning Sex Truck' }); Object.assign(ya, { match: null, yaTenes: { fileId: 9, rel: 'a/Agua.flac', title: 'Agua' } })
    hay = [parecido, ya]
    const en = <Inbox onReplace={nada} onStaged={nada} onApply={async () => ''} />
    const t = await dibujar(en)
    expect(t).toContain('Nuevos · 2')
    expect(t).toMatch(/Retrida.*se parece un poco a\s+«Morning Sex Truck»/)
    expect(t).toMatch(/Agua.*ya tenés\s+«Agua»/)
    boton(/^Pasar 1 a tu música$/)!.apretar(); await dibujar(en)
    expect(v.pasar?.solo).toEqual(['/B/Retrida.flac'])
  })
  it('mismo nombre y otra duración: queda en Nuevos, sin tildar, y dice cuánto dura el tuyo', async () => {
    const otra = llego('Cometa.mp3', 'sin-pareja')
    Object.assign(otra, { match: null, yaTenes: { fileId: 9, rel: 'a/Cometa.mp3', title: 'Cometa', dura: 372 } })
    hay = [otra, llego('Juncal.mp3', 'sin-pareja')].map((x) => (x === otra ? x : Object.assign(x, { match: null })))
    const en = <Inbox onReplace={nada} onStaged={nada} onApply={async () => ''} />
    const t = await dibujar(en)
    expect(t).toContain('Nuevos · 2')
    expect(t).toMatch(/Cometa.*ya tenés otra versión, dura 6:12/)
    boton(/^Pasar 1 a tu música$/)!.apretar(); await dibujar(en)
    expect(v.pasar?.solo).toEqual(['/B/Juncal.mp3'])
  })
  it('sin nada, dice que no llegó nada y ofrece conseguir música', async () => {
    const t = await dibujar(<Inbox onReplace={nada} onStaged={nada} onApply={async () => ''} />)
    expect(t).toContain('No llegó nada')
    expect(boton(/^Conseguir música/)).toBeTruthy()
    expect(boton(/^Pasar/)).toBeUndefined()
  })
})

describe('un disco abierto', () => {
  const d = () => repartir(DISCO, '/B').discos[0]
  const abrir = (fuera = new Set<string>(), onIr: (p: string[], c: string[]) => void = nada) => dibujar(<BandejaDisco d={d()} e={oido} a={acciones} fuera={fuera} onFuera={nada} onVolver={nada} onIr={onIr} />)
  it('lo que faltaba viene tildado y lo que ya tenés no; el botón dice el número', async () => {
    const ir = vi.fn(), t = await abrir(new Set(), ir)
    expect(t).toContain('Miranda! · llegaron 20 temas: te faltaban 3 y 17 ya los tenés.')
    expect(t).toMatch(/Te faltaban · 3.*Ya los tenés · 17/)
    boton(/^Pasar 3 a tu música$/)!.apretar()
    expect(ir).toHaveBeenCalledWith(DISCO.slice(0, 3).map((r) => r.path), [])
  })
  it('sin ninguno tildado no hay nada para apretar', async () => {
    await abrir(new Set(DISCO.slice(0, 3).map((r) => r.path)))
    expect(boton(/^Pasar/)?.disabled).toBe(true)
  })
  it('el que parece una copia exacta va con los que se parecen, con su porqué y sin casilla: no es que no se pudo leer', async () => {
    const copia = Object.assign(llego('2008 - El templo del pop/99.flac', 'mirar'), { match: null, copiaExacta: true, why: 'Parece una copia exacta de «Don»' })
    const t = await dibujar(<BandejaDisco d={repartir([...DISCO, copia], '/B').discos[0]} e={oido} a={acciones} fuera={new Set()} onFuera={nada} onVolver={nada} onIr={nada} />)
    expect(t).not.toContain('no se pudo leer')
    expect(t).toMatch(/Ya los tenés o se parecen · 18.*Parece una copia exacta de «Don»/)
    expect(t).toContain('llegaron 21 temas: te faltaban 3 y 18 ya los tenés o se parecen a uno tuyo.')
  })
  it('un disco del que no tenías nada entra entero', async () => {
    const todo = repartir(DISCO.slice(0, 3), '/B').discos[0]
    const t = await dibujar(<BandejaDisco d={todo} e={oido} a={acciones} fuera={new Set()} onFuera={nada} onVolver={nada} onIr={nada} />)
    expect(t).toContain('llegaron 3 temas: no tenías ninguno.')
    expect(t).toContain('El disco · 3')
    expect(t).not.toContain('Ya los tenés ·')
  })
})

describe('la ventana de pasar y reemplazar', () => {
  const x = (path: string, mas: Partial<ElegidoPlan> = {}): ElegidoPlan => ({ path, name: path, fileId: 1, rel: 'a/b.flac', newRel: 'a/b.flac', title: path, tuya: { ext: 'flac', kbps: null, grade: 'A' }, nueva: { ext: 'mp3', kbps: 128, grade: 'D' }, como: 'igual', motivo: null, otroTema: false, inRekordbox: false, noVa: null, huella: 'h', ...mas })
  const plan = [x('Uno'), x('Peor', { como: 'peor' }), x('Tapado', { noVa: 'En esa carpeta ya está «b.flac»' })]
  const items = [1, 2, 3].map((k) => ({ path: `n${k}`, name: `n${k}`, rel: `Recibidos/n${k}`, decision: 'falta', artist: null, title: `Nuevo ${k}`, why: '', disco: null }))
  it('dice los dos números, cuál queda peor y cuál no se puede; un doble clic aplica una sola vez, y solo lo que se podía', async () => {
    const elegidosCambiar = vi.fn(async (p: ElegidoPlan[]) => ({ hechos: p.length, failed: [] })), inboxAddApply = vi.fn(async (_p: unknown, r: string[]) => ({ added: r.length, failed: [], batch: 1, folder: 'R' })), listo = vi.fn()
    poner({ elegidosPlan: async () => plan, inboxAddPlan: async () => ({ root: '/M', folder: '/M/Recibidos', items }), elegidosCambiar, inboxAddApply })
    const t = await dibujar(<VentanaElegidos pasar={['n1', 'n2', 'n3']} cambiar={['Uno', 'Peor', 'Tapado']} onClose={nada} onDone={listo} />)
    expect(t).toContain('Uno quedaría peor que hoy: «Peor».')
    expect(t).toContain('No se pueden reemplazar 1')
    const b = boton(/^SI /)!
    expect(b.texto).toBe('SI Pasar 3 y reemplazar 2 ¿Pasar 3 y reemplazar 2? Uno queda peor.')
    void b.apretar(); void b.apretar(); await respirar()
    expect([elegidosCambiar.mock.calls.length, inboxAddApply.mock.calls.length]).toEqual([1, 1])
    expect(elegidosCambiar.mock.calls[0][0].map((p) => p.path)).toEqual(['Uno', 'Peor'])
    expect(listo).toHaveBeenCalledWith({ hechos: '3 temas pasaron a tu música. 2 temas reemplazados.', fallados: [], deshacer: 'historial' })
  })
  /** Aprieta el sí con esas respuestas del programa: el resultado que se muestra, cómo se lee y qué se pidió. */
  const aplicar = async (elegidosCambiar: () => Promise<unknown>, inboxAddApply: (p: unknown, r: string[]) => Promise<unknown> = async (_p, r) => ({ added: r.length, failed: [], batch: 1, folder: 'R' })) => {
    const pasar = vi.fn(inboxAddApply), listo = vi.fn()
    poner({ elegidosPlan: async () => plan, inboxAddPlan: async () => ({ root: '/M', folder: '/M/Recibidos', items }), elegidosCambiar, inboxAddApply: pasar })
    await dibujar(<VentanaElegidos pasar={['n1', 'n2', 'n3']} cambiar={['Uno', 'Peor', 'Tapado']} onClose={nada} onDone={listo} />)
    void boton(/^SI /)!.apretar(); await respirar()
    const r = listo.mock.calls[0][0] as ResultadoTanda
    cerrar()
    return { r, dice: await dibujar(<>{r.hechos}{r.extra}</>), paso: pasar.mock.calls.length }
  }
  const NO = async () => { throw new Error("Error invoking remote method 'x': Error: El disco no contesta") }
  it('si reemplazar falla entero, lo dice como falla, no pasa los nuevos, y no ofrece deshacer lo que no se hizo', async () => {
    const { r, dice, paso } = await aplicar(NO)
    expect([r.fallados, r.deshacer, paso]).toEqual([[{ name: 'Reemplazar 2', error: 'El disco no contesta' }], undefined, 0])
    expect(dice).toContain('No se cambió nada.')
    expect(dice).toContain('Quedó sin hacer: pasar 3.')
  })
  it('si falla pasar, lo reemplazado se dice y se deshace, y la falla también', async () => {
    const { r, dice } = await aplicar(async () => ({ hechos: 2, failed: [] }), NO)
    expect([r.fallados, r.deshacer]).toEqual([[{ name: 'Pasar 3 a tu música', error: 'El disco no contesta' }], 'historial'])
    expect(dice).toContain('2 temas reemplazados.')
  })
  it('cancelar frena también la segunda parte, y dice qué quedó sin hacer', async () => {
    const { r, dice, paso } = await aplicar(async () => ({ hechos: 1, failed: [], cancelado: true, sinHacer: 1 }))
    expect([r.cancelado, r.deshacer, paso]).toEqual([true, 'historial', 0])
    expect(dice).toContain('Quedó sin hacer: pasar 3 y reemplazar 1.')
  })
  it('de un descartado dice «no es mejor» y por qué; el nuevo que ya tenés con el mismo nombre no pasa si no lo viste', async () => {
    const con = async (aSabiendas?: string[]) => {
      cerrar(); poner({ elegidosPlan: async () => [x('Uno', { motivo: 'hecho de un archivo como el tuyo' })], inboxAddPlan: async () => ({ root: '/M', folder: '/M/R', items: items.map((i, k) => (k ? i : { ...i, tuyo: { fileId: 5, rel: 'a.mp3', title: 'Agua', igual: true } })) }) })
      return dibujar(<VentanaElegidos pasar={['n1', 'n2', 'n3']} cambiar={['Uno']} aSabiendas={aSabiendas} onClose={nada} onDone={nada} />)
    }
    const t = await con()
    expect(t).toMatch(/hecho de un archivo como el tuyo.*no es mejor/)
    expect(t).toContain('Uno no pasa: ya tenés «Agua»')
    expect(t).toContain('Pasan 2')
    expect(await con(['n1'])).toContain('Pasan 3')
  })
})

describe('escuchar', () => {
  /** Un <audio> de mentira, que avisa como el de verdad. */
  class Sonido { src = ''; currentTime = 0; paused = true; ended = false; error = null; play = async () => { this.paused = false }; pause = () => { this.paused = true } }
  let e!: ReturnType<typeof useEscucha>
  const audio = new Sonido()
  const Usa = () => { e = useEscucha(); (e.audio as ReactElement<{ ref: { current: unknown } }>).props.ref.current = audio; return null }
  it('de la tuya a la nueva sigue en el mismo segundo; otra cosa que empieza lo calla', async () => {
    poner({ audioUrl: async (k: number) => `mia-${k}`, escucharLlegada: async (p: string) => `nueva-${p}` })
    const otra = async () => { await respirar(); await dibujar(<Usa />) }
    await dibujar(<Usa />)
    e.tocar({ path: 'a', tuyo: 7 }); await otra()
    expect([audio.src, e.suena, audio.paused]).toEqual(['nueva-a', { path: 'a', lado: 'nueva' }, false])
    audio.currentTime = 42
    e.alCambiarLado({ path: 'a', tuyo: 7 }, 'tuya'); await otra()
    expect([audio.src, audio.currentTime, e.suena?.lado]).toEqual(['mia-7', 42, 'tuya'])
    // otra fila empieza de cero; cambiar el lado de una que no suena no hace sonar nada
    e.tocar({ path: 'b' }); await otra()
    expect([audio.src, audio.currentTime]).toEqual(['nueva-b', 0])
    e.alCambiarLado({ path: 'c', tuyo: 9 }, 'tuya'); await otra()
    expect(audio.src).toBe('nueva-b')
    window.dispatchEvent(new Event('paila:pausar-reproductor')); await otra()
    expect([audio.paused, e.suena]).toEqual([true, null])
  })
  it('un disco suena seguido, y volver a apretar lo para', async () => {
    poner({ escucharLlegada: async (p: string) => `nueva-${p}` })
    const otra = async () => { await respirar(); await dibujar(<Usa />) }
    await dibujar(<Usa />)
    e.tocarSeguido(['1', '2']); await otra()
    expect(audio.src).toBe('nueva-1')
    ;(e.audio as ReactElement<{ onEnded: () => void }>).props.onEnded(); await otra()
    expect(audio.src).toBe('nueva-2')
    e.tocarSeguido(['1', '2']); await otra()
    expect([e.suena, audio.paused]).toEqual([null, true])
  })
})
