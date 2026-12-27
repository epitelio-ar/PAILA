// Con Duplicados abierta, PAILA termina de analizar y vuelve a buscar sola: la pantalla muestra lo nuevo sin salir y entrar. La columna de
// Arreglar ya decía 4 y adentro seguían los 2 de antes (27/12).
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Dicho, GrupoAlDia, RepetidosAlDia } from '@paila/shared/types'
import { ayudas, boton, cerrar, dibujar, respirar } from './pantalla-viva'

vi.mock('../apps/paila/ui/src/jobs', async (orig) => ({ ...(await orig<object>()), useJob: () => null }))
const { Duplicates } = await import('../apps/paila/ui/src/Duplicates')
const grupo = (a: number, b: number): GrupoAlDia => ({ level: 'exact', queda: a, van: [{ id: b, por: a, ya: 'sola' }], label: 'Idénticos', why: '', keep: a, similarity: null, warning: null, sola: true, items: [a, b].map((id) => ({ id, rel: `A/${id}.mp3`, ext: 'mp3', size: 1000, kbps: 128, duration: 60, grade: 'B', kind: 'musica', playlists: [] })) } as unknown as GrupoAlDia)

let avisar = () => {}
const base: RepetidosAlDia = { at: '2026-12-27T00:00:00Z', grupos: [grupo(1, 2)], cambiaron: 0 }
const paila = { u: base, pedidos: 0, dichos: [] as [number, Dicho | null][][] }
vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true, paila: new Proxy({}, { get: (_t, k) => ({
  repetidosUltimo: async () => { paila.pedidos++; return paila.u }, analysisInsights: async () => ({ prints: 0 }), inRekordbox: async () => [],
  repetidosDecir: async (c: [number, Dicho | null][]) => { paila.dichos.push(c); return paila.u },
  onEstado: (f: () => void) => { avisar = f; return () => {} },
} as Record<string, unknown>)[k as string] ?? (async () => null) }) })
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
const ver = () => dibujar(<Duplicates total={10} roots={[]} pending={[]} onStaged={() => {}} />)
afterEach(() => cerrar())

describe('Duplicados se pone al día sola', () => {
  it('si PAILA buscó de nuevo, muestra lo nuevo; si avisó por otra cosa, no recarga', async () => {
    expect(await ver()).toMatch(/1 grupo de duplicados.* Sobra 1 archivo/)
    const pedidos = paila.pedidos
    avisar(); await respirar()
    expect(paila.pedidos).toBe(pedidos + 1) // solo miró de cuándo es la última búsqueda
    paila.u = { at: '2026-12-27T00:05:00Z', grupos: [grupo(1, 2), grupo(3, 4)], cambiaron: 0 }
    avisar(); await respirar()
    expect(await ver()).toMatch(/2 grupos de duplicados.* Sobran 2 archivos/)
  })

  // lo elegido vive en la base (tests/repetidos-dicho.test.ts): acá, que la pantalla lo muestre y que cada clic lo guarde
  const conNueva = { ...grupo(1, 2), keep: 2, queda: 2, van: [{ id: 1, por: 2, ya: 'sola' }], espera: true, sola: true, decidir: true, falta: [3], nuevas: [3], elegida: { queda: 2, van: [1] }, items: [1, 2, 3].map((id) => ({ ...grupo(1, 2).items[0], id, rel: `A/${id}.mp3` })) } as unknown as GrupoAlDia
  it('llegó otra copia: sigue lo que elegiste, y la nueva se ve como nueva y no cuenta', async () => {
    paila.u = { at: '2026-12-27T00:10:00Z', grupos: [conNueva], cambiaron: 0 }
    const t = await ver()
    expect(t).toMatch(/Sobra 1 archivo/)
    expect(t.match(/Nueva/g)).toHaveLength(1)
    expect(t).toMatch(/3\.mp3 +Nueva/)
    expect(t).toMatch(/Se queda +· la elegiste vos/)
  })

  it('tocar la recomendada la deja elegida, y elegir otra guarda qué pasa con cada archivo', async () => {
    paila.u = { at: '2026-12-27T00:15:00Z', grupos: [grupo(1, 2)], cambiaron: 0 }
    expect(await ver()).toMatch(/Se queda +· recomendada/)
    await boton(/Se queda/)!.apretar()
    expect(paila.dichos.pop()).toEqual([[1, 'queda'], [2, 'va']])
    await ver(); await boton(/Me quedo con esta/)!.apretar()
    expect(paila.dichos.pop()).toEqual([[2, 'queda'], [1, 'va']])
  })

  it('la elegida cambió: se nota y pregunta de nuevo; y el tilde apagado de «Decidir después» dice por qué', async () => {
    paila.u = { at: '2026-12-27T00:17:00Z', grupos: [{ ...grupo(1, 2), queda: null, keep: null, van: [], sola: undefined, espera: true, decidir: true, elegida: { queda: null, van: [] }, cambiadas: [2] } as unknown as GrupoAlDia], cambiaron: 0 }
    const t = await ver()
    expect(t).toMatch(/2\.mp3 +Cambió/); expect(t.match(/Cambió/g)).toHaveLength(1)
    expect(t).not.toMatch(/Se queda/); expect(t.match(/Me quedo con esta/g)).toHaveLength(2)
    expect(ayudas()).not.toContain('no resuelve este grupo sola') // acá el tilde anda
    paila.u = { at: '2026-12-27T00:18:00Z', grupos: [{ ...grupo(1, 2), level: 'probable', queda: null, keep: null, van: [], sola: undefined, espera: true, decidir: true } as unknown as GrupoAlDia], cambiaron: 0 }
    cerrar(); await ver()
    expect(ayudas()).toContain('PAILA no resuelve este grupo sola')
  })

  it('copias en un disco que no está: dice cuál falta conectar', async () => {
    paila.u = { at: '2026-12-27T00:20:00Z', grupos: [grupo(1, 2)], cambiaron: 0, esperan: { grupos: 2, falta: ['Falta conectar el disco «Viejo»'] } }
    expect(await ver()).toContain('Falta conectar el disco «Viejo». 2 grupos tienen copias ahí: no se proponen ni se cuentan hasta que vuelva.')
  })
})
