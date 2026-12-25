// Un salto que el <audio> no pudo hacer no es un tema roto (`vigilarSaltos`, ui/src/audioCambio.ts): Chromium no llega a ciertos lugares
// pegados al final de un FLAC y deja el reproductor en error; el de abajo pasaba al tema siguiente y lo hacía sonar aunque estuviera en
// pausa. Acá, qué se hace con ese error y con los que no son un salto; y, en Player.tsx, que un tema en pausa nunca arranque solo el
// siguiente. Sin DOM: el <audio> y el documento son de mentira en lo justo. Cómo le llega el aviso en una página de verdad:
// tests/audio-saltos-pagina.test.ts. Cuándo pasa solo al tema que sigue: tests/sigue-solo.test.ts.
import fs from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { vigilarSaltos } from '../apps/paila/ui/src/audioCambio'

/** Un <audio> con un tema cargado: anota cada vez que le cargan algo y cada play. */
function audio(src = 'paila://audio/7?v=1') {
  const hecho: string[] = []
  let puesto = src
  const a = {
    currentTime: 0, seeking: false, paused: true, error: null as null | { code: number },
    get src() { return puesto }, set src(u: string) { puesto = u; a.paused = true; a.seeking = false; a.error = null; hecho.push('carga') },
    getAttribute: (n: string) => (n === 'src' ? puesto : null),
    play: async () => { a.paused = false; hecho.push('play') },
  }
  return { a, hecho }
}
type Audio = ReturnType<typeof audio>['a']

let documento: EventTarget, llegaron: Event[], dejar: () => void
/** Un aviso del <audio>, como lo ve quien escucha en el documento antes que nadie. Devuelve si después le llegó a los demás. */
function avisa(a: object, tipo: string) {
  const e = new Event(tipo)
  Object.defineProperty(e, 'target', { value: a })
  const antes = llegaron.length
  documento.dispatchEvent(e)
  return llegaron.length > antes
}
/** El reproductor no pudo saltar a `s`: queda saltando, en ese lugar y con el error de lectura de Chromium. */
const fallaElSalto = (a: Audio, s = a.currentTime) => { Object.assign(a, { currentTime: s, seeking: true, error: { code: 2 } }); return avisa(a, 'error') }

beforeEach(() => {
  documento = new EventTarget(); llegaron = []
  dejar = vigilarSaltos(documento as never)
  documento.addEventListener('error', (e) => llegaron.push(e), true) // los demás: el reproductor de abajo, que lo tomaría por un archivo roto
})

describe('un salto que el reproductor no pudo hacer', () => {
  it('en pausa: carga el tema de nuevo un poco antes del lugar pedido, queda en pausa y el error no le llega a nadie', () => {
    const { a, hecho } = audio()
    expect(fallaElSalto(a, 19.85)).toBe(false)
    expect([hecho, a.currentTime.toFixed(2), a.paused]).toEqual([['carga'], '19.80', true])
  })
  it('sonando: sigue sonando desde ahí', () => {
    const { a, hecho } = audio()
    a.paused = false
    expect(fallaElSalto(a, 19.85)).toBe(false)
    expect([hecho, a.currentTime.toFixed(2), a.paused]).toEqual([['carga', 'play'], '19.80', false])
  })
  it('si un poco antes tampoco llega, prueba cada vez más atrás del lugar que se pidió (0,05, 0,1, 0,2… s), no del último intento', () => {
    const { a } = audio(), lugares: string[] = []
    fallaElSalto(a, 19)
    for (let i = 0; i < 5; i++) { lugares.push(a.currentTime.toFixed(2)); expect(fallaElSalto(a)).toBe(false) }
    lugares.push(a.currentTime.toFixed(2))
    expect(lugares).toEqual(['18.95', '18.90', '18.80', '18.60', '18.20', '17.40'])
  })
  it('si ni 1,6 s antes llega, no insiste más: el error le llega al reproductor, y no se carga nada de nuevo', () => {
    const { a, hecho } = audio()
    fallaElSalto(a, 19)
    for (let i = 0; i < 5; i++) fallaElSalto(a)
    hecho.length = 0
    expect(fallaElSalto(a)).toBe(true)
    expect(hecho).toEqual([])
  })
  it('cuando llega, la cuenta no sigue: otro salto fallido después empieza de nuevo', () => {
    const { a } = audio()
    fallaElSalto(a, 19.85); fallaElSalto(a); a.seeking = false
    fallaElSalto(a, 10)
    expect(a.currentTime.toFixed(2)).toBe('9.95')
  })
  it('en medio de los intentos piden otro lugar, o ponen otro tema en el mismo reproductor: es un salto nuevo, con su propia cuenta', () => {
    const { a } = audio()
    fallaElSalto(a, 19.85)
    fallaElSalto(a, 12) // no es el intento que se había hecho (19,80)
    expect(a.currentTime.toFixed(2)).toBe('11.95')
    fallaElSalto(a) // ese sí: va el segundo, 0,1 s antes de lo pedido
    expect(a.currentTime.toFixed(2)).toBe('11.90')
    a.src = 'paila://audio/8?v=1'
    fallaElSalto(a, 11.9) // el mismo lugar del intento, pero en otro tema: es el primero
    expect(a.currentTime.toFixed(2)).toBe('11.85')
  })
  it('una falla que no es un salto corta la cuenta: si después falla un salto en ese mismo lugar, es uno nuevo', () => {
    const { a } = audio()
    fallaElSalto(a, 19.85); fallaElSalto(a) // dos intentos: quedó en 19,75
    Object.assign(a, { seeking: false, error: { code: 4 } })
    expect(avisa(a, 'error')).toBe(true) // el archivo dejó de servir: sigue su camino
    fallaElSalto(a)
    expect(a.currentTime.toFixed(2)).toBe('19.70') // 0,05 s antes de donde estaba; siguiendo la cuenta vieja habría ido a 19,65
  })
  it('agotados los intentos, la cuenta se olvida: un salto que falle después en ese mismo lugar se prueba de nuevo desde el principio', () => {
    const { a } = audio()
    fallaElSalto(a, 19)
    for (let i = 0; i < 5; i++) fallaElSalto(a)
    expect(fallaElSalto(a)).toBe(true) // agotados: quedó en 17,40 y el error siguió su camino
    expect(fallaElSalto(a)).toBe(false)
    expect(a.currentTime.toFixed(2)).toBe('17.35')
  })
  it('pegado al principio no hay más atrás: el error sigue su camino', () => {
    const { a, hecho } = audio()
    expect(fallaElSalto(a, 0.03)).toBe(true)
    expect(hecho).toEqual([])
  })
})

describe('las fallas que no son un salto siguen su camino', () => {
  it('un archivo que no se puede reproducir (no estaba saltando), o que deja de leerse por otra cosa en medio de un salto', () => {
    const { a, hecho } = audio()
    Object.assign(a, { currentTime: 5, seeking: false, error: { code: 2 } })
    expect(avisa(a, 'error')).toBe(true)
    Object.assign(a, { seeking: true, error: { code: 4 } }) // 4: no lo pudo abrir (no está, o no es audio)
    expect(avisa(a, 'error')).toBe(true)
    Object.assign(a, { seeking: true, error: { code: 3 } }) // 3: no lo pudo decodificar
    expect(avisa(a, 'error')).toBe(true)
    expect(hecho).toEqual([])
  })
  it('una imagen que no cargó (el mismo aviso, de otra cosa)', () => {
    expect(avisa({ getAttribute: () => 'tapa.png' }, 'error')).toBe(true)
    expect(avisa({}, 'error')).toBe(true)
  })
  it('después de dejar de mirar, ya no toca nada', () => {
    const { a, hecho } = audio()
    dejar()
    expect(fallaElSalto(a, 19.85)).toBe(true)
    expect(hecho).toEqual([])
  })
})

describe('en la app', () => {
  const lee = (f: string) => fs.readFileSync(`apps/paila/ui/src/${f}`, 'utf8')
  it('se prende una sola vez, para todos los <audio>', () => {
    expect(lee('main.tsx')).toContain('vigilarSaltos()')
  })
  // qué hace con cada cosa: tests/sigue-solo.test.ts (pasar o no al que sigue) y tests/alta-fidelidad-vuelve.test.ts (los avisos de mpv).
  // Acá, solo que el reproductor le avise a ese gancho todo lo que tiene que saber, que sin una página no se puede probar andando
  it('un tema en pausa que falla no hace arrancar el siguiente: el reproductor avisa cómo cargó el tema y cada play o pausa, y el cartel dice si sigue', () => {
    const player = lee('Player.tsx')
    expect(player).toContain("const { pasa: sigueSolo, cargado, sono, pausaDelAudio } = useSigueSolo(state === 'error', goNext, alDia)")
    expect(player).toContain('cargado(!!i?.pausado); return i }') // cómo se lo cargó, por las dos salidas
    expect(player).toContain('useMpvMotor(() => bpRef.current.active, { sono: (si) => sono(si),') // play y pausa de mpv
    expect(player).toContain('onPlay={() => !bp.active && sono(true)}') // los del <audio>…
    expect(player).toContain('onPause={(e) => !bp.active && pausaDelAudio(e.currentTarget)}') // …y su pausa, que puede ser la de la falla
    expect(player).toContain("{state === 'error' && <span className=\"error small\">{sigueSolo ? T.noSePudo : T.noSePudoQuieto}</span>}")
  })
  it('un tema cargado en pausa mientras sonaba otro apaga el botón (si no, «en pausa» no se sabría)', () => {
    expect(lee('Player.tsx')).toMatch(/cargarAudio\(a, url, i\?\.desde\)\n\s*if \(i\?\.pausado\) alDia\(\)[^\n]*\n\s*else a\.play\(\)/)
  })
})
