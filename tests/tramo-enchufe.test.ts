// Que lo que escribe o mueve archivos esté enchufado al freno del tramo del scratch, con los pedidos de verdad (electron/ipc/dj.ts) y lo
// que rodea a cada operación (electron/sueltos.ts, el `withPaused` de main.ts), sin Electron y con un ffmpeg de mentira: mientras dura la
// operación no se saca ningún tramo, y al terminar (bien o con error) se puede de nuevo. Si esto se desenchufa, o PAILA pisa un archivo
// que ffmpeg tiene tomado, o el scratch queda mudo hasta reiniciar. El freno en sí: tests/tramo-frenar.test.ts y tests/tramo.test.ts.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ctx } from '../apps/paila/electron/context'

const h = vi.hoisted(() => ({ pedidos: new Map<string, (...a: unknown[]) => unknown>(), lanzados: [] as string[] }))
vi.mock('electron', () => ({ dialog: {} }))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: (n: string, f: (...a: unknown[]) => unknown) => { h.pedidos.set(n, f) } }))
vi.mock('../apps/paila/electron/gridengine', () => ({ GridEngine: class { gpu = {} }, MODELS_SETTING: 'x', gridWorkerScript: () => '', modelsFolder: () => null }))
vi.mock('@paila/core/setbuilder', () => ({ SetBuilder: class {}, combinan: () => true }))
// el `unoPorVez` de verdad, con un ffmpeg de mentira que termina enseguida
vi.mock('@paila/core/tramo', async (orig) => {
  const real = await orig<typeof import('@paila/core/tramo')>()
  return { ...real, unoPorVez: (ffmpeg: string | null) => real.unoPorVez(ffmpeg, (_f, archivo) => { h.lanzados.push(archivo); return { listo: Promise.resolve(new Float32Array(8)), cortar() {} } }) }
})
const { registerDj } = await import('../apps/paila/electron/ipc/dj')
const { conTodoSuelto } = await import('../apps/paila/electron/sueltos')

const contexto = () => ({ lib: { db: {}, trackFile: (id: number) => ({ path: `tema-${id}.flac` }) }, rekordbox: { dj: {} }, playlists: {}, ffmpeg: 'ffmpeg', setting: () => null }) as unknown as Ctx
const tramo = (id: number) => Promise.resolve(h.pedidos.get('grilla:tramo')!(null, id, 7, 2, 48000)) as Promise<{ llave: number; numeros: number } | null>
/** El análisis de mentira: anota en `pasos` cuándo se pausa, se espera y se suelta. */
const analisis = (pasos: string[]) => ({ hold: () => { pasos.push('pausa el análisis'); return () => { pasos.push('sigue el análisis') } }, idle: async () => { pasos.push('espera las lecturas') } })

beforeEach(() => { h.pedidos.clear(); h.lanzados.length = 0 })

describe('lo que escribe o mueve archivos, enchufado al tramo del scratch', () => {
  it('mientras dura la operación no se saca ningún tramo; al terminar, sí', async () => {
    const c = contexto()
    registerDj(c, '')
    expect(await tramo(1)).toEqual({ llave: 1, numeros: 8 })
    const adentro = await conTodoSuelto(c, analisis([]), async () => [await tramo(2), [...h.lanzados]])
    expect(adentro).toEqual([null, ['tema-1.flac']])
    expect([await tramo(3), h.lanzados]).toEqual([{ llave: 2, numeros: 8 }, ['tema-1.flac', 'tema-3.flac']])
  })

  it('si la operación falla, el error sale igual y el scratch no queda mudo', async () => {
    const c = contexto()
    registerDj(c, '')
    await expect(conTodoSuelto(c, analisis([]), async () => { expect(await tramo(1)).toBeNull(); throw new Error('no se pudo mover') })).rejects.toThrow('no se pudo mover')
    expect(await tramo(2)).not.toBeNull()
  })

  it('el orden: pausa el análisis, sueltan mpv y el tramo, espera las lecturas, opera y deja todo como estaba; también si falla', async () => {
    for (const falla of [false, true]) {
      const pasos: string[] = []
      const c = {
        soltarReproductor: async () => { pasos.push('mpv suelta'); return async () => { pasos.push('mpv retoma') } },
        soltarTramo: async () => { pasos.push('el tramo frena'); return () => { pasos.push('el tramo sigue') } },
      }
      const r = await conTodoSuelto(c, analisis(pasos), () => { pasos.push('opera'); if (falla) throw new Error('x'); return 7 }).catch((e: Error) => e.message)
      expect([r, pasos]).toEqual([falla ? 'x' : 7, ['pausa el análisis', 'mpv suelta', 'el tramo frena', 'espera las lecturas', 'opera', 'sigue el análisis', 'el tramo sigue', 'mpv retoma']])
    }
  })

  it('si el freno del tramo o el de mpv fallan, o no hay ninguno, la operación se hace igual', async () => {
    const roto = { soltarReproductor: async () => { throw new Error('mpv') }, soltarTramo: async () => { throw new Error('tramo') } }
    expect(await conTodoSuelto(roto, analisis([]), () => 'hecha')).toBe('hecha')
    expect(await conTodoSuelto({}, analisis([]), () => 'hecha')).toBe('hecha')
  })
})
