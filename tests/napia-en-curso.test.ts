// NAPIA, la bajada: lo que ya terminó mal sale de «en curso» y se agrupa por motivo (el autor, 14/12). Sin reloj.
import { describe, expect, it } from 'vitest'
import { motivoDe, separarEnCurso, terminoMal } from '@paila/shared/napia-en-curso'
import type { TrackProgress } from '@paila/shared/napia'

const t = (title: string, state: TrackProgress['state'], extra: Partial<TrackProgress> = {}): TrackProgress => ({ artist: 'X', title, state, percent: null, detail: null, path: null, format: null, ...extra })
const cal = (estado: string) => ({ calidad: { estado } as TrackProgress['calidad'] })

describe('separar lo que sigue de lo que terminó mal', () => {
  const lista = [
    t('bajando', 'bajando'), t('espera', 'espera'), t('buscando', 'buscando'), t('listo', 'bajado'), t('ya', 'yaEstaba'),
    t('revisando', 'bajado', cal('revisando')), t('espera otra fuente', 'bajado', cal('otraFuente')),
    t('nadie1', 'noEncontrado', { detail: 'Nadie lo tiene compartido (o con otro nombre).' }), t('nadie2', 'noEncontrado', { detail: 'Nadie lo tiene compartido (o con otro nombre).' }),
    t('otra versión', 'noEncontrado', { detail: 'Lo tienen, pero no en la calidad pedida o con otra duración.' }),
    t('cola', 'fallo', { detail: 'Lo encontró, pero quien lo tiene no empezó a mandarlo: tiene gente en cola antes. Probá más tarde.' }),
    t('conexión', 'fallo', { detail: 'Lo encontró, pero no se pudo conectar con ninguno de los que lo tienen.' }),
    t('trucho', 'bajado', cal('soloFalsa')), t('peor', 'bajado', cal('sinMejor')),
  ]
  it('lo que baja, espera o se revisa sigue en curso; lo que terminó mal sale', () => {
    const r = separarEnCurso(lista)
    expect(r.siguen.map((x) => x.title)).toEqual(['bajando', 'espera', 'buscando', 'listo', 'ya', 'revisando', 'espera otra fuente'])
    expect(r.nMal).toBe(7)
    expect(terminoMal(t('x', 'cancelado'))).toBe(false)
  })
  it('los que terminaron mal van agrupados por motivo, el grupo más grande primero', () => {
    const g = separarEnCurso(lista).mal
    expect(g[0]).toMatchObject({ motivo: 'Nadie lo tiene compartido (o con otro nombre).' })
    expect(g[0].temas.map((x) => x.title)).toEqual(['nadie1', 'nadie2'])
    expect(g).toHaveLength(6)
    expect(motivoDe(t('trucho', 'bajado', cal('soloFalsa')))).toMatch(/falsas/)
    expect(motivoDe(t('peor', 'bajado', cal('sinMejor')))).toMatch(/mejor que la tuya/)
    expect(motivoDe(t('sin detalle', 'noEncontrado'))).toMatch(/Nadie lo tiene/)
  })
})
