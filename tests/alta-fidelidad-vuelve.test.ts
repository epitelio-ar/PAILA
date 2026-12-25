// La alta fidelidad que se apaga sola vuelve sola (decisión del autor, 25/12). Lo que la persona eligió (prendida, y con qué aparato)
// se guarda y solo lo cambia ella; lo que pasa ahora es otra cosa: si la salida falla, PAILA la apaga por ahora, avisa y sigue por la
// salida normal, y al abrir PAILA de nuevo vuelve a valer lo elegido. Si al abrir el aparato no está, sigue por la normal sin cartel.
// Acá también, qué hace el reproductor con cada aviso de mpv (`useMpvMotor`) y con un cambio de salida (`useCambioDeSalida`).
// Sin página: React es de mentira (tests/react-de-mentira.ts) y «abrir PAILA de nuevo» es cargar la pantalla de cero con lo guardado.
import fs from 'node:fs'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BitPerfectEvent, BitPerfectInfo } from '@paila/shared/types'

vi.mock('react', async (real) => ({ ...(await real<typeof import('react')>()), ...(await import('./react-de-mentira')).ganchos }))
vi.mock('../apps/paila/ui/src/toast', () => ({ toast: (texto: string, clase: string) => { hecho.push(`cartel (${clase}): ${texto}`) } }))

import { desmontar, pasada } from './react-de-mentira'

const CLAVE = 'paila.bitperfect'
const hecho = vi.hoisted(() => [] as string[])
let guardado: Map<string, string>, info: () => Promise<BitPerfectInfo>, mpvAvisa: (e: BitPerfectEvent) => void
const CON_DAC: BitPerfectInfo = { available: true, devices: [{ id: 'dac', label: 'DAC' }, { id: 'pc', label: 'Parlantes' }] }
const SIN_DAC: BitPerfectInfo = { available: true, devices: [{ id: 'pc', label: 'Parlantes' }] }

/** PAILA recién abierta: la pantalla cargada de cero, con lo que quedó guardado en la compu. */
async function abrir() {
  desmontar(); vi.resetModules()
  const bp = await import('../apps/paila/ui/src/bitperfect')
  // cómo está ahora, visto por una pantalla que se abre y se cierra (saca también al reproductor, si estaba)
  return { ...bp, ahora: () => { desmontar(); const s = pasada(() => bp.useBitPerfect()); desmontar(); return s } }
}
beforeEach(() => {
  hecho.length = 0; guardado = new Map(); info = async () => CON_DAC
  const anota = (que: string) => async (...a: unknown[]) => { hecho.push([que, ...a].join(' ')) }
  vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => { guardado.set(k, v) } })
  vi.stubGlobal('window', Object.assign(new EventTarget(), { paila: {
    bitPerfectInfo: () => { hecho.push('mira los aparatos'); return info() }, onBitPerfect: (f: (e: BitPerfectEvent) => void) => { mpvAvisa = f; return () => {} },
    bitPerfectLoad: anota('carga'), bitPerfectPause: anota('pausa'), bitPerfectSeek: anota('salto'), bitPerfectStop: anota('para'), audioUrl: async (id: number) => `paila://audio/${id}?v=1`,
  } }))
})
afterEach(() => { desmontar(); vi.unstubAllGlobals() })

const ELEGIDA = '{"on":true,"device":"dac"}'
/** El reproductor con un tema por la alta fidelidad, en el segundo 12. */
function reproductor(bp: Awaited<ReturnType<typeof abrir>>, activa = () => true) {
  const r = { sono: (si: boolean) => { hecho.push(si ? 'play' : 'pausa') }, seguir: (manual: boolean) => { hecho.push(`sigue (manual: ${manual})`) }, ahora: () => 12,
    setTime: (t: number) => { hecho.push(`lugar ${t}`) }, setState: (s: string) => { hecho.push(`estado ${s}`) }, setTotal: (d: number) => { hecho.push(`dura ${d}`) }, setFmt: (t: string | null) => { hecho.push(`formato ${t}`) } }
  return pasada(() => bp.useMpvMotor(activa, r))
}

describe('la salida falla con la alta fidelidad prendida', () => {
  it('anota el lugar, avisa con el cartel y queda apagada por ahora: la casilla apagada, el sonido por la salida normal. Lo elegido no se toca', async () => {
    guardado.set(CLAVE, ELEGIDA)
    const bp = await abrir()
    expect(bp.ahora()).toMatchObject({ on: true, device: 'dac', caida: false, active: true })
    reproductor(bp)
    window.addEventListener('paila:bitperfect', () => hecho.push('cambió la salida'))
    mpvAvisa({ type: 'lost', message: 'No pudo usar el aparato.' })
    expect(hecho).toEqual(['lugar 12', 'cartel (error): No pudo usar el aparato.', 'cambió la salida'])
    expect(bp.ahora()).toMatchObject({ on: true, device: 'dac', caida: true, active: false })
    expect(guardado.get(CLAVE)).toBe(ELEGIDA)
  })
  it('al abrir PAILA de nuevo con el aparato: vuelve sola, sin cartel y sin cargar ni hacer sonar nada', async () => {
    guardado.set(CLAVE, ELEGIDA)
    ;(await abrir()).apagarPorAhora()
    hecho.length = 0
    const bp = await abrir()
    await bp.revisarAlAbrir()
    expect(bp.ahora()).toMatchObject({ on: true, device: 'dac', caida: false, active: true })
    expect(hecho).toEqual(['mira los aparatos'])
  })
  it('al abrir de nuevo sin el aparato: por la salida normal, sin cartel, sin cargar nada y sin perder lo elegido; con el aparato otra vez, vuelve', async () => {
    guardado.set(CLAVE, ELEGIDA)
    ;(await abrir()).apagarPorAhora()
    hecho.length = 0; info = async () => SIN_DAC
    const bp = await abrir()
    await bp.revisarAlAbrir()
    expect(bp.ahora()).toMatchObject({ on: true, device: 'dac', caida: true, active: false })
    expect([hecho, guardado.get(CLAVE)]).toEqual([['mira los aparatos'], ELEGIDA])
    info = async () => CON_DAC
    const otraVez = await abrir()
    await otraVez.revisarAlAbrir()
    expect(otraVez.ahora().active).toBe(true)
  })
  it('al abrir sin mpv en esta copia: lo mismo, por la salida normal y sin cartel', async () => {
    guardado.set(CLAVE, ELEGIDA); info = async () => ({ available: false, devices: [] })
    const bp = await abrir()
    await bp.revisarAlAbrir()
    expect([bp.ahora().active, hecho, guardado.get(CLAVE)]).toEqual([false, ['mira los aparatos'], ELEGIDA])
  })
  it('una pantalla que se dibujó y todavía no escucha los cambios no se queda con lo viejo (medido en la app: la revisión de al abrir llega justo ahí, y el reproductor cargaba por mpv)', async () => {
    guardado.set(CLAVE, ELEGIDA)
    const bp = await abrir()
    desmontar()
    expect(pasada(() => { const s = bp.useBitPerfect(); bp.apagarPorAhora(); return s })).toMatchObject({ caida: false, active: true }) // se dibujó prendida, y enseguida se apagó sola
    expect(pasada(() => bp.useBitPerfect())).toMatchObject({ caida: true, active: false })
  })
  it('si al abrir no se pudo mirar los aparatos, queda como estaba (lo dirá la primera carga)', async () => {
    guardado.set(CLAVE, ELEGIDA); info = async () => { throw new Error('no contestó') }
    const bp = await abrir()
    await bp.revisarAlAbrir()
    expect(bp.ahora()).toMatchObject({ caida: false, active: true })
  })
  it('si mientras se miraban los aparatos la persona eligió otra cosa, vale lo que eligió', async () => {
    guardado.set(CLAVE, ELEGIDA)
    let listo!: (i: BitPerfectInfo) => void
    info = () => new Promise((r) => { listo = r })
    const bp = await abrir(), revisa = bp.revisarAlAbrir()
    bp.saveBp({ on: true, device: 'pc' })
    listo(SIN_DAC); await revisa
    expect(bp.ahora()).toMatchObject({ device: 'pc', caida: false, active: true })
  })
})

describe('lo que elige la persona', () => {
  it('apagada a mano: queda apagada al abrir de nuevo, y ni se miran los aparatos', async () => {
    guardado.set(CLAVE, ELEGIDA)
    const antes = await abrir()
    antes.saveBp({ on: false, device: 'dac' })
    const bp = await abrir()
    await bp.revisarAlAbrir()
    expect([bp.ahora(), hecho]).toEqual([{ on: false, device: 'dac', caida: false, active: false }, []])
  })
  it('se apagó sola y la persona la prende a mano: vuelve a sonar por ahí en el momento', async () => {
    guardado.set(CLAVE, ELEGIDA)
    const bp = await abrir()
    bp.apagarPorAhora()
    bp.saveBp({ on: true, device: 'dac' })
    expect(bp.ahora()).toMatchObject({ caida: false, active: true })
  })
  it('se apagó sola y la persona la prende y la apaga a mano: queda apagada también al abrir de nuevo', async () => {
    guardado.set(CLAVE, ELEGIDA)
    const antes = await abrir()
    antes.apagarPorAhora(); antes.saveBp({ on: true, device: 'dac' }); antes.saveBp({ on: false, device: 'dac' })
    expect((await abrir()).ahora()).toMatchObject({ on: false, caida: false, active: false })
  })
  it('lo que guardó la 1.1.14 se lee igual: prendida sigue prendida; apagada (a mano o por una falla, ahí no se distinguían) queda apagada', async () => {
    guardado.set(CLAVE, '{"on":true,"device":"wasapi/{0.0.0.00000000}.{1b2c}"}')
    expect((await abrir()).ahora()).toEqual({ on: true, device: 'wasapi/{0.0.0.00000000}.{1b2c}', caida: false, active: true })
    guardado.set(CLAVE, '{"on":false,"device":"wasapi/{0.0.0.00000000}.{1b2c}"}')
    expect((await abrir()).ahora()).toEqual({ on: false, device: 'wasapi/{0.0.0.00000000}.{1b2c}', caida: false, active: false })
    guardado.delete(CLAVE)
    expect((await abrir()).ahora()).toEqual({ on: false, device: null, caida: false, active: false })
    guardado.set(CLAVE, 'roto')
    expect((await abrir()).ahora().active).toBe(false)
  })
})

describe('la casilla (Salida de audio, en el reproductor y en Configuración)', () => {
  type Pieza = ReactElement<{ children?: unknown; checked?: boolean; onChange?: (v: boolean) => void; onClick?: () => void; label?: string }>
  /** Todas las piezas de lo que dibuja la pantalla, en orden. */
  const piezas = (x: unknown): Pieza[] => (Array.isArray(x) ? x.flatMap(piezas) : x && typeof x === 'object' && 'props' in x ? [x as Pieza, ...piezas((x as Pieza).props.children)] : [])
  const texto = (x: unknown): string => (Array.isArray(x) ? x.map(texto).join('') : typeof x === 'string' ? x : x && typeof x === 'object' && 'props' in x ? texto((x as Pieza).props.children) : '')
  /** La casilla y lo que se lee abajo, con los aparatos ya mirados. */
  async function panel(bp: Awaited<ReturnType<typeof abrir>>) {
    desmontar()
    pasada(() => bp.BitPerfectOutput()); await Promise.resolve(); await Promise.resolve()
    const p = piezas(pasada(() => bp.BitPerfectOutput()))
    return { casilla: p.find((x) => x.props.label === 'Alta fidelidad')!, avisos: p.filter((x) => (x.type as { name?: string }).name === 'Aviso').map((x) => texto(x)), boton: p.find((x) => x.props.onClick),
      /** Lo que ofrece la lista de aparatos (vacío: «Elegí uno»); null si no se ve. */
      lista: p.some((x) => x.type === 'select') ? p.filter((x) => x.type === 'option').map((x) => (x.props as { value?: string }).value) : null }
  }
  const SE_APAGO = 'Se apagó sola porque el aparato no anduvo o no está conectado. Prendela acá cuando quieras; si no, vuelve sola al abrir PAILA de nuevo.'
  it('se apagó sola: se ve apagada y dice por qué, que se puede prender ahí y que vuelve al abrir PAILA de nuevo', async () => {
    guardado.set(CLAVE, ELEGIDA)
    const bp = await abrir()
    expect((await panel(bp)).casilla.props.checked).toBe(true)
    bp.apagarPorAhora()
    const p = await panel(bp)
    expect([p.casilla.props.checked, p.avisos, p.boton]).toEqual([false, [SE_APAGO], undefined])
  })
  it('prenderla a mano es probar de nuevo con el mismo aparato, aunque no figure en la lista (puede estar vieja): no lo cambia por otro', async () => {
    guardado.set(CLAVE, ELEGIDA); info = async () => SIN_DAC
    const bp = await abrir()
    await bp.revisarAlAbrir()
    ;(await panel(bp)).casilla.props.onChange!(true)
    expect([guardado.get(CLAVE), bp.ahora().active]).toEqual([ELEGIDA, true])
  })
  it('si PAILA no pudo mirar los aparatos lo dice y deja probar de nuevo: no dice que falta mpv ni que el aparato no está, y se puede apagar', async () => {
    guardado.set(CLAVE, ELEGIDA); info = async () => { throw new Error('mpv no contestó') }
    const bp = await abrir()
    let p = await panel(bp)
    expect([p.casilla.props.checked, p.lista, p.avisos]).toEqual([true, null, ['PAILA no pudo mirar tus aparatos de sonido. Probar de nuevo']])
    info = async () => CON_DAC
    p.boton!.props.onClick!()
    p = await panel(bp)
    expect([p.casilla.props.checked, p.lista, p.avisos]).toEqual([true, ['dac', 'pc'], []])
    info = async () => { throw new Error('mpv no contestó') }
    ;(await panel(bp)).casilla.props.onChange!(false)
    expect([guardado.get(CLAVE), bp.ahora().active]).toEqual(['{"on":false,"device":"dac"}', false])
  })
  it('con el aparato sin conectar ofrece usar otro, y eso sí es elegir: queda prendida con el otro', async () => {
    guardado.set(CLAVE, ELEGIDA); info = async () => SIN_DAC
    const bp = await abrir()
    await bp.revisarAlAbrir()
    const p = await panel(bp)
    expect(p.avisos).toEqual([`${SE_APAGO} Usar otro aparato`])
    p.boton!.props.onClick!()
    expect(bp.ahora()).toMatchObject({ on: true, device: 'pc', caida: false, active: true })
  })
  it('apagarla a mano con la casilla la deja apagada, con el aparato elegido guardado', async () => {
    guardado.set(CLAVE, ELEGIDA)
    const bp = await abrir()
    ;(await panel(bp)).casilla.props.onChange!(false)
    expect(guardado.get(CLAVE)).toBe('{"on":false,"device":"dac"}')
    expect((await panel(bp)).avisos).toEqual([])
  })
  const NO_ESTA = 'El aparato que habías elegido no está conectado: suena por la salida normal.'
  it('el aparato elegido lo cambia solo la persona: apagarla o prenderla con la casilla sin el aparato conectado no lo cambia por el primero de la lista', async () => {
    // prendida, y el aparato se desenchufó con PAILA en pausa (ahí nadie avisa): la apaga a mano
    guardado.set(CLAVE, ELEGIDA); info = async () => SIN_DAC
    const bp = await abrir()
    ;(await panel(bp)).casilla.props.onChange!(false)
    expect(guardado.get(CLAVE)).toBe('{"on":false,"device":"dac"}') // antes guardaba «pc», sin decirlo
    // y la prende, todavía sin el aparato: queda con el suyo, lo dice y deja elegir otro
    ;(await panel(bp)).casilla.props.onChange!(true)
    expect(guardado.get(CLAVE)).toBe(ELEGIDA)
    const p = await panel(bp)
    expect([p.casilla.props.checked, p.avisos, p.lista]).toEqual([true, [`${NO_ESTA} Usar otro aparato`], ['', 'pc']])
  })
  it('sin ningún aparato a la vista (mpv no los pudo mirar) lo elegido tampoco se pierde, y lo dice', async () => {
    guardado.set(CLAVE, '{"on":false,"device":"dac"}'); info = async () => ({ available: true, devices: [] })
    const bp = await abrir()
    ;(await panel(bp)).casilla.props.onChange!(true)
    expect(guardado.get(CLAVE)).toBe(ELEGIDA) // antes: «device: null»
    const p = await panel(bp)
    expect([p.casilla.props.checked, p.avisos, p.boton]).toEqual([true, [NO_ESTA], undefined])
  })
  it('el primero de la lista vale solo para quien nunca eligió ninguno; y si no hay ninguno, queda sin aparato, por la salida normal, y lo dice', async () => {
    let bp = await abrir()
    ;(await panel(bp)).casilla.props.onChange!(true)
    expect([guardado.get(CLAVE), (await panel(bp)).avisos]).toEqual([ELEGIDA, []])
    guardado.clear(); info = async () => ({ available: true, devices: [] })
    bp = await abrir()
    ;(await panel(bp)).casilla.props.onChange!(true)
    expect([guardado.get(CLAVE), bp.ahora().active]).toEqual(['{"on":true,"device":null}', false])
    expect((await panel(bp)).avisos).toEqual(['PAILA no encuentra ningún aparato para la alta fidelidad: suena por la salida normal.'])
    info = async () => CON_DAC // aparecen los aparatos y la apaga: apagar no es elegir ninguno
    ;(await panel(bp)).casilla.props.onChange!(false)
    expect(guardado.get(CLAVE)).toBe('{"on":false,"device":null}')
  })
  it('el selector de la salida normal (audioout.tsx): bloqueado mientras suena la alta fidelidad; si se apagó sola se puede usar, que es por donde suena', async () => {
    vi.stubGlobal('HTMLMediaElement', class { setSinkId() {} })
    guardado.set(CLAVE, ELEGIDA)
    const bp = await abrir(), { default: AudioOutput } = await import('../apps/paila/ui/src/audioout')
    const ver = () => { desmontar(); const p = piezas(pasada(() => AudioOutput())); desmontar(); return { bloqueado: (p.find((x) => x.type === 'select')!.props as { disabled?: boolean }).disabled, nota: p.some((x) => x.type === 'p') } }
    expect(ver()).toEqual({ bloqueado: true, nota: false })
    bp.apagarPorAhora()
    expect(ver()).toEqual({ bloqueado: false, nota: true }) // y dice que suena a través de Windows
  })
  it('PAILA lo revisa una vez, al abrir (main.tsx)', () => {
    expect(fs.readFileSync('apps/paila/ui/src/main.tsx', 'utf8')).toMatch(/^void revisarAlAbrir\(\)/m)
  })
})

describe('lo que avisa mpv le llega al reproductor (useMpvMotor)', () => {
  it('con la alta fidelidad prendida: el tema que no se pudo leer queda en error, el que terminó pasa al que sigue, y el resto como con un <audio>', async () => {
    const bp = await abrir(), m = reproductor(bp)
    mpvAvisa({ type: 'error', message: 'x' }); mpvAvisa({ type: 'ended' }); mpvAvisa({ type: 'playing' })
    mpvAvisa({ type: 'duration', duration: 100 }); mpvAvisa({ type: 'duration', duration: NaN }); mpvAvisa({ type: 'time', time: 5, at: Date.now() })
    expect(hecho).toEqual(['estado error', 'sigue (manual: false)', 'estado idle', 'dura 100', 'lugar 12'])
    hecho.length = 0
    m.load(7, 'dac'); m.pause()
    expect(hecho.filter((x) => x === 'play' || x === 'pausa')).toEqual(['play', 'pausa'])
  })
  it('apagada, lo que mpv avise tarde no toca el reproductor (vaciaba la barra); el formato y la salida que falla, siempre', async () => {
    const bp = await abrir(), m = reproductor(bp, () => false)
    mpvAvisa({ type: 'error', message: 'x' }); mpvAvisa({ type: 'ended' }); mpvAvisa({ type: 'playing' }); mpvAvisa({ type: 'duration', duration: 100 }); mpvAvisa({ type: 'time', time: 5, at: Date.now() })
    m.load(7, 'dac'); m.pause()
    expect(hecho.filter((x) => !/^(carga|pausa false|pausa true)/.test(x))).toEqual([])
    hecho.length = 0
    mpvAvisa({ type: 'format', in: null, out: null, same: null }); mpvAvisa({ type: 'lost', message: 'se cortó' })
    expect(hecho).toEqual(['formato null', 'lugar 12', 'cartel (error): se cortó'])
  })
})

describe('prender o apagar la salida con un tema puesto (useCambioDeSalida)', () => {
  /** Un <audio> de mentira y el reproductor con el tema 7 en el segundo 31, sonando. */
  async function armado() {
    const bp = await abrir(), m = new bp.MpvMotor()
    const a = { src: '', currentTime: 0, pause: () => { hecho.push('audio: pausa') }, load: () => {}, removeAttribute: () => {}, play: async () => { hecho.push('audio: play') } }
    const con = (salida: string | null) => pasada(() => bp.useCambioDeSalida({ current: a as unknown as HTMLAudioElement }, m, salida, () => ({ id: 7, at: 31, suena: true }), () => { hecho.push('borra el formato') }))
    return { a, con }
  }
  it('al abrir no cambia nada: ni carga en mpv ni lo para (no hay de qué salida pasar)', async () => {
    const { con } = await armado()
    con('dac'); con('dac')
    expect(hecho).toEqual([])
  })
  it('se apaga (a mano o porque falló): borra el formato que se mostraba, para mpv y el tema sigue por el <audio> donde iba', async () => {
    const { a, con } = await armado()
    con('dac'); con(null)
    await vi.waitFor(() => expect(hecho).toContain('audio: play'))
    expect([hecho, a.src, a.currentTime]).toEqual([['borra el formato', 'para', 'audio: play'], 'paila://audio/7?v=1', 31])
  })
  it('se prende: el <audio> suelta el tema y mpv lo carga en el mismo lugar, sonando', async () => {
    const { con } = await armado()
    con(null); con('dac')
    expect(hecho).toEqual(['audio: pausa', 'carga 7 dac 31 false'])
  })
})
