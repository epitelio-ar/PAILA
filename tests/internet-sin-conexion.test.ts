// Un corte de internet no dice nada del tema: no queda guardado como "ya preguntado" (revisión del código del 11/12/2026).
// Las búsquedas grandes ya lo hacían (official-run, genres-run); MusicBrainz por tema (tests/musicbrainz.test.ts) y los ISRC
// de Deezer lo guardaban como error y ese tema no se volvía a preguntar hasta apretar "Reintentar".
import { describe, expect, it } from 'vitest'
import { openDb } from '@paila/core/db'
import { isrcsToAsk, lookupIsrcs } from '@paila/core/listdeezer'
import type { Deezer } from '@paila/core/online/sources'

const deezerQue = (falla: () => Error) => ({ byIsrc: async () => { throw falla() } }) as unknown as Deezer

describe('los ISRC de una lista, en Deezer', () => {
  const isrcs = ['ARF411800001', 'ARF411800002']

  it('si se cortó internet, quedan para preguntar de nuevo', async () => {
    const db = openDb(':memory:')
    const r = await lookupIsrcs(db, isrcs, deezerQue(() => new TypeError('fetch failed')))
    expect(r).toEqual({ asked: 2, found: 0 })
    expect(isrcsToAsk(db, isrcs)).toEqual(isrcs)
    db.close()
  })

  it('si Deezer contestó con un error, queda anotado y no se insiste solo', async () => {
    const db = openDb(':memory:')
    await lookupIsrcs(db, isrcs, deezerQue(() => new Error('Deezer respondió 500')))
    expect(isrcsToAsk(db, isrcs)).toEqual([])
    db.close()
  })
})
