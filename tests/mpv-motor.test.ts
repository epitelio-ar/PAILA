// `MpvMotor` (ui/src/bitperfect.tsx) se maneja como el <audio> del reproductor. Acá, lo que un <audio> hace solo y con mpv hay que
// cuidar (E212, fallas viejas de la alta fidelidad): cargar en un lugar y en pausa, volver a sonar con play cuando el tema ya terminó,
// que la pausa sea la que se pidió y no lo que mpv repite después, y qué hace el reproductor cuando la salida se pierde. El reloj:
// tests/reloj-mpv.test.ts. Lo que manda el proceso principal: tests/bitperfect-avisos.test.ts.
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MpvMotor, cambiarDeSalida } from '../apps/paila/ui/src/bitperfect'
import { Freno } from '../apps/paila/ui/src/freno'

const w = globalThis as unknown as { window?: unknown }
let antes: unknown, pedidos: unknown[][], falla: string | null
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout'] })
  antes = w.window; pedidos = []; falla = null
  const anota = (que: string) => async (...a: unknown[]) => { pedidos.push([que, ...a]); if (falla && que === 'load') throw new Error(`Error invoking remote method 'bp:load': Error: ${falla}`) }
  w.window = { paila: { bitPerfectLoad: anota('load'), bitPerfectSeek: anota('seek'), bitPerfectPause: anota('pause'), bitPerfectStop: anota('stop'), audioUrl: async (id: number) => `paila://audio/${id}?v=1` } }
})
afterEach(() => { vi.useRealTimers(); w.window = antes })

/** Un motor con sus avisos anotados, como los escucha el reproductor. */
function motor() {
  const m = new MpvMotor(), avisos: string[] = []
  for (const k of ['play', 'pause', 'ended', 'error', 'playing']) m.addEventListener(k, () => avisos.push(k))
  m.addEventListener('lost', (e) => avisos.push(`lost: ${(e as CustomEvent<string>).detail}`))
  return { m, avisos }
}
/** El tema 7, de 100 s, sonando desde `t`. */
function sonando(t = 0) {
  const { m, avisos } = motor()
  m.load(7, 'dac', t); m.handle({ type: 'duration', duration: 100 }); m.handle({ type: 'playing' }); m.handle({ type: 'time', time: t, at: Date.now() }); m.handle({ type: 'running', running: true, at: Date.now() })
  pedidos.length = 0; avisos.length = 0
  return { m, avisos }
}

describe('MpvMotor: como un <audio>', () => {
  it('carga en un lugar y en pausa («Ver la grilla en grande»): queda ahí, en pausa, y el botón no se prende', () => {
    const { m, avisos } = motor()
    m.load(7, 'dac', 1.5, true)
    expect(pedidos).toEqual([['load', 7, 'dac', 1.5, true]])
    expect([m.paused, m.currentTime, avisos]).toEqual([true, 1.5, ['pause']])
    m.handle({ type: 'playing' }); m.handle({ type: 'time', time: 1.5, at: Date.now() }); vi.advanceTimersByTime(3000)
    expect([m.paused, m.currentTime]).toEqual([true, 1.5])
    void m.play()
    expect([m.paused, pedidos.at(-1)]).toEqual([false, ['pause', false]])
  })

  it('terminado el tema, play lo pone de nuevo desde el principio (mpv ya lo soltó: antes el botón se prendía y no sonaba nada)', () => {
    const { m, avisos } = sonando(99)
    m.handle({ type: 'running', running: false, at: Date.now() }); m.handle({ type: 'ended' })
    m.pause() // lo que hace el reproductor cuando no hay nada más en la lista
    pedidos.length = 0; avisos.length = 0
    void m.play()
    expect(pedidos).toEqual([['load', 7, 'dac', 0, false]])
    expect([m.paused, m.currentTime, avisos]).toEqual([false, 0, ['play']])
  })

  it('terminado el tema, saltar y dar play: arranca desde ahí; a mpv, que no tiene nada cargado, no se le pide el salto', () => {
    const { m } = sonando(99)
    m.handle({ type: 'ended' }); pedidos.length = 0
    m.currentTime = 30
    expect([pedidos, m.currentTime]).toEqual([[], 30])
    void m.play()
    expect(pedidos).toEqual([['load', 7, 'dac', 30, false]])
    m.handle({ type: 'playing' }); m.currentTime = 40
    expect(pedidos.at(-1)).toEqual(['seek', 40]) // cargado de nuevo, los saltos van a mpv como siempre
  })

  it('un tema que no se pudo leer: play lo intenta de nuevo', () => {
    const { m } = motor()
    m.load(7, 'dac'); m.handle({ type: 'error', message: 'x' }); pedidos.length = 0
    void m.play()
    expect(pedidos).toEqual([['load', 7, 'dac', 0, false]])
  })

  it('la pausa es la que se pidió: soltar la onda y volver a apretarla enseguida frena (el eco de la primera pausa llegaba tarde y la daba vuelta)', () => {
    const { m } = sonando(50)
    const freno = new Freno(() => m, () => 7, () => {})
    freno.frenar(100); freno.soltar() // pausa y play, casi juntos
    m.handle({ type: 'pause', paused: true } as never) // lo que mandaba el proceso principal cuando mpv repetía la primera pausa
    expect(m.paused).toBe(false)
    freno.frenar(100)
    expect([m.paused, pedidos.at(-1)]).toEqual([true, ['pause', true]])
    freno.soltar()
    expect([m.paused, pedidos.at(-1)]).toEqual([false, ['pause', false]])
  })

  it('se pierde la salida (el aparato desaparece): queda quieto en su lugar y avisa, para seguir por la salida normal desde ahí', () => {
    const { m, avisos } = sonando(20)
    vi.advanceTimersByTime(300)
    m.handle({ type: 'running', running: false, at: Date.now() }); m.handle({ type: 'lost', message: 'se cortó' })
    vi.advanceTimersByTime(2000)
    expect(avisos).toEqual(['lost: se cortó']) // ni «error» ni «ended»: el reproductor no pasa al tema siguiente
    expect(m.currentTime).toBeCloseTo(20.3, 3)
  })

  it('apagada la alta fidelidad (se soltó mpv), el motor no se acuerda del tema: un play que llegue tarde no lo carga de nuevo por el aparato', () => {
    const { m } = sonando(99)
    m.handle({ type: 'ended' }); m.release(); pedidos.length = 0
    void m.play()
    expect(pedidos.filter((p) => p[0] === 'load')).toEqual([]) // sonarían las dos salidas a la vez
  })

  it('una carga que falla por la salida (el aparato no está conectado) avisa lo mismo, con el lugar donde iba a arrancar', async () => {
    const { m, avisos } = motor()
    falla = 'El aparato no está'
    m.load(7, 'dac', 1.5, true)
    await vi.advanceTimersByTimeAsync(0)
    expect(avisos).toEqual(['pause', 'lost: El aparato no está'])
    expect(m.currentTime).toBe(1.5)
  })
})

/** Un <audio> de mentira: anota lo que le piden. */
function audio() {
  const hecho: string[] = []
  const a = { src: 'paila://audio/7', currentTime: 0, pause: () => { hecho.push('pause') }, load: () => { hecho.push('load') }, removeAttribute: () => { a.src = '' }, play: async () => { hecho.push('play') } }
  return { a: a as unknown as HTMLAudioElement, hecho }
}

describe('cambiar de salida con un tema puesto (a mano, o porque se perdió el aparato)', () => {
  it('de la normal a la alta fidelidad: el <audio> suelta el tema y mpv lo toma en el mismo lugar; sonando, suena', async () => {
    const { m } = motor(), { a, hecho } = audio()
    await cambiarDeSalida(a, m, 'dac', { id: 7, at: 12.5, suena: true })
    expect([hecho, a.src, pedidos, m.paused]).toEqual([['pause', 'load'], '', [['load', 7, 'dac', 12.5, false]], false])
  })
  it('de la normal a la alta fidelidad en pausa: queda en pausa y en su lugar (antes arrancaba solo)', async () => {
    const { m } = motor(), { a } = audio()
    await cambiarDeSalida(a, m, 'dac', { id: 7, at: 12.5, suena: false })
    expect([pedidos, m.paused, m.currentTime]).toEqual([[['load', 7, 'dac', 12.5, true]], true, 12.5])
  })
  it('de la alta fidelidad a la normal: mpv se suelta y el <audio> sigue en el mismo lugar; sonando, suena', async () => {
    const { m } = sonando(30), { a, hecho } = audio()
    await cambiarDeSalida(a, m, null, { id: 7, at: 31, suena: true })
    expect([pedidos, a.src, a.currentTime, hecho]).toEqual([[['stop']], 'paila://audio/7?v=1', 31, ['play']])
  })
  it('de la alta fidelidad a la normal en pausa: queda en pausa y en su lugar (antes arrancaba solo)', async () => {
    const { m } = sonando(30), { a, hecho } = audio()
    await cambiarDeSalida(a, m, null, { id: 7, at: 31, suena: false })
    expect([a.src, a.currentTime, hecho]).toEqual(['paila://audio/7?v=1', 31, []])
  })
  it('sin tema puesto no carga nada', async () => {
    const { m } = motor(), { a, hecho } = audio()
    await cambiarDeSalida(a, m, 'dac', { id: null, at: 0, suena: false })
    await cambiarDeSalida(a, m, null, { id: null, at: 0, suena: false })
    expect([pedidos, hecho]).toEqual([[['stop']], ['pause', 'load']])
  })
})

describe('en la app (Player.tsx)', () => {
  const player = fs.readFileSync('apps/paila/ui/src/Player.tsx', 'utf8')
  it('con alta fidelidad, un tema se carga en el lugar y con la pausa que se pidió, igual que por la salida normal', () => {
    expect(player).toContain('if (bpRef.current.active) { const i = tomarInicio(currentId); mpv.load(currentId, bpRef.current.device!, i?.desde, i?.pausado) }')
  })
  it('el reproductor y el selector de la salida normal miran lo que pasa ahora (`active`), nunca lo elegido (`on`): si la alta fidelidad se apagó sola, el tema que sigue, repetir, el volumen y el selector van por la salida normal', () => {
    // lo elegido y la caída son cosa de la casilla (bitperfect.tsx); qué hace cada uno con `active`: tests/alta-fidelidad-vuelve.test.ts
    for (const archivo of fs.readdirSync('apps/paila/ui/src').filter((f) => /\.tsx?$/.test(f) && f !== 'bitperfect.tsx')) {
      const texto = fs.readFileSync(`apps/paila/ui/src/${archivo}`, 'utf8')
      if (!texto.includes('useBitPerfect')) continue
      expect(texto, archivo).toContain('const bp = useBitPerfect()')
      expect(texto.match(/\bbp(Ref\.current)?\.(on|caida)\b/g) ?? [], archivo).toEqual([])
      expect(texto.match(/\breadBp\b/g) ?? [], archivo).toEqual([])
    }
    expect(player).toContain('const volumen = bp.active ? <button')
    expect(player).toMatch(/const a = freno\.dejar\(\); if \(bpRef\.current\.active\) mpv\.load\(r\.id/)
  })
  it('lo que avisa el <audio> cuenta solo si se suena por él: con la alta fidelidad sonando ninguno de sus avisos se atiende (ni el de que terminó, que haría pasar de tema)', () => {
    const audio = /\n\s*<audio\r?\n[^]*?\n\s*\/>/.exec(player)![0]
    const avisos = [...audio.matchAll(/^\s*(on[A-Z]\w+)=\{\((?:e)?\) => (.*)\}\s*$/gm)]
    expect(avisos.map((a) => a[1])).toEqual(['onPlay', 'onPause', 'onEnded', 'onTimeUpdate', 'onLoadedMetadata', 'onPlaying', 'onError'])
    expect(audio.match(/\bon[A-Z]\w+=/g)).toHaveLength(avisos.length) // no hay ninguno escrito de otra forma, que acá no se vería
    for (const [, cual, hace] of avisos) expect(hace, cual).toMatch(/^(!bp\.active && |\{ if \(bp\.active\) return; )/)
  })
  it('al cambiar de salida le pasa el tema, el lugar y lo que dice el botón; y a mpv, con qué manejar el reproductor (qué hace con eso: tests/alta-fidelidad-vuelve.test.ts)', () => {
    expect(player).toContain('suenaRef.current = playing')
    expect(player).toContain('useCambioDeSalida(audio, mpv, bp.active ? bp.device : null, () => ({ id: qRef.current.current, at: timeRef.current, suena: suenaRef.current })')
    expect(player).toContain('useMpvMotor(() => bpRef.current.active, { sono: (si) => sono(si), seguir: (manual) => goNextRef.current(manual), ahora: () => freno.ahora(), setTime, setState, setTotal, setFmt })')
  })
})
