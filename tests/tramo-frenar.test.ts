// El freno del tramo del scratch antes de que PAILA escriba o mueva archivos (`unoPorVez(...).frenar`, core/tramo.ts), con un ffmpeg de
// mentira que cierra cuando el test quiere (o nunca): que cuente desde el primer momento, que espere a todos los que siguen vivos, que
// con uno que no cierra (un disco que dejó de responder) la operación siga a los 5 s sin dejar un temporizador vivo, que de ese archivo
// no se saque otro tramo mientras tanto, y que una falla al matar no deje el scratch mudo. Con ffmpeg de verdad: tests/tramo.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TOPE_FRENO_MS, unoPorVez, type TramoEnCurso } from '@paila/core/tramo'

interface Lanzado { archivo: string; cortado: boolean; /** ffmpeg termina del todo. */ cierra(datos?: Float32Array | null): void }
/** Un ffmpeg de mentira: `cortar` solo lo anota (o tira, con `mataMal`); cerrar, cuando el test lo diga. */
function deMentira(mataMal = false) {
  const lanzados: Lanzado[] = []
  const decodificar = (_ffmpeg: string, archivo: string): TramoEnCurso => {
    let cierra!: (d: Float32Array | null) => void
    const l: Lanzado = { archivo, cortado: false, cierra: (d = null) => cierra(d) }
    lanzados.push(l)
    return { listo: new Promise((r) => { cierra = r }), cortar: () => { l.cortado = true; if (mataMal) throw new Error('kill EPERM') } }
  }
  return { lanzados, t: unoPorVez('ffmpeg', decodificar) }
}
const P = { desde: 7, segundos: 2, hz: 48000 }, DATOS = new Float32Array(8)
/** ¿Ya se cumplió? (sin esperarla) */
const cumplida = async (p: Promise<unknown>) => { let si = false; void p.then(() => { si = true }); await vi.advanceTimersByTimeAsync(0); return si }

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('frenar el tramo del scratch antes de escribir o mover archivos', () => {
  it('cuenta desde el primer momento: un pedido que llega mientras espera a que ffmpeg cierre no lanza otro', async () => {
    const { lanzados, t } = deMentira()
    const primero = t.pedir('a.flac', P), freno = t.frenar()
    expect([lanzados.length, lanzados[0].cortado]).toEqual([1, true])
    expect(await t.pedir('b.flac', P)).toBeNull()
    expect([lanzados.length, await cumplida(freno)]).toEqual([1, false])
    lanzados[0].cierra()
    const seguir = await freno
    expect([await primero, vi.getTimerCount()]).toEqual([null, 0]) // y no quedó ningún temporizador vivo
    expect(await t.pedir('b.flac', P)).toBeNull() // hasta que avise
    seguir(); seguir() // avisar dos veces no cuenta doble
    const otro = t.frenar(); (await otro)()
    const despues = t.pedir('b.flac', P)
    lanzados[1].cierra(DATOS)
    expect(await despues).toEqual({ llave: 1, numeros: 8 })
  })

  it('espera a todos los que siguen vivos, también al que cortó un pedido más nuevo: no alcanza con que cierre uno', async () => {
    for (const [antes, despues] of [[1, 0], [0, 1]]) { // cierren en el orden que cierren
      const { lanzados, t } = deMentira()
      void t.pedir('a.flac', P); void t.pedir('b.flac', P) // el segundo corta al primero, que todavía no cerró
      const freno = t.frenar()
      lanzados[antes].cierra()
      expect([lanzados.map((l) => l.cortado), await cumplida(freno)]).toEqual([[true, true], false])
      lanzados[despues].cierra()
      expect(await cumplida(freno)).toBe(true)
    }
  })

  it(`si ffmpeg no cierra (un disco que dejó de responder), a los ${TOPE_FRENO_MS / 1000} s la operación sigue; no queda un temporizador vivo`, async () => {
    const { lanzados, t } = deMentira()
    void t.pedir('colgado.flac', P)
    const freno = t.frenar()
    await vi.advanceTimersByTimeAsync(TOPE_FRENO_MS - 1)
    expect(await cumplida(freno)).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    const seguir = await freno
    expect([TOPE_FRENO_MS, vi.getTimerCount(), lanzados.length]).toEqual([5000, 0, 1])
    expect(await t.pedir('otro.flac', P)).toBeNull() // la operación está en marcha: no se saca nada
    seguir()
    // terminó la operación, pero ese ffmpeg sigue ahí con su archivo: de ese tema no se saca otro tramo; de los demás, sí
    expect([await t.pedir('colgado.flac', P), lanzados.length]).toEqual([null, 1])
    const otro = t.pedir('otro.flac', P)
    expect(lanzados.map((l) => l.archivo)).toEqual(['colgado.flac', 'otro.flac'])
    lanzados[1].cierra(DATOS)
    expect(await otro).not.toBeNull()
    // la operación siguiente no lo espera de nuevo: sigue en el momento
    const segundo = t.frenar()
    expect([await cumplida(segundo), vi.getTimerCount()]).toEqual([true, 0]);
    (await segundo)()
    // cuando por fin cierra, ese tema vuelve a tener sonido
    lanzados[0].cierra()
    await vi.advanceTimersByTimeAsync(0)
    const vuelve = t.pedir('colgado.flac', P)
    expect(lanzados.length).toBe(3)
    lanzados[2].cierra(DATOS)
    expect(await vuelve).not.toBeNull()
  })

  it('si matar a ffmpeg tira un error, ni el pedido siguiente ni frenar fallan, y al terminar la operación el scratch vuelve a tener sonido', async () => {
    const { lanzados, t } = deMentira(true)
    const primero = t.pedir('a.flac', P), segundo = t.pedir('a.flac', P) // el segundo intenta matar al primero
    expect(lanzados.length).toBe(2)
    const freno = t.frenar() // e intenta matar al segundo
    lanzados[0].cierra(); lanzados[1].cierra()
    const seguir = await freno
    expect([await primero, await segundo, vi.getTimerCount()]).toEqual([null, null, 0])
    seguir()
    const despues = t.pedir('a.flac', P)
    expect(lanzados.length).toBe(3)
    lanzados[2].cierra(DATOS)
    expect(await despues).not.toBeNull()
  })
})
