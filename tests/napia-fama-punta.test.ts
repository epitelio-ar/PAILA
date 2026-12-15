// NAPIA aprende de cada usuario de Soulseek (core/sockseek/fama.ts), de punta a punta con el sockseek de mentira: lo aprendido en
// una lista sirve en la siguiente, sin bajar de nuevo el trucho. Aparte de tests/napia-fama.test.ts (las reglas) por el tope de
// renglones.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Fama } from '@paila/core/sockseek/fama'
import { LENTITUD, escalar } from '@paila/core/sockseek/lentitud'
import { resumir } from '@paila/core/sockseek/tanda'
import { hacerAudios } from './fixtures/napia-lista'
import { bajarContinua } from './fixtures/napia-continua'

describe('de punta a punta: lo aprendido en una lista sirve en la siguiente', () => {
  let dir: string
  let a: (n: string) => string
  const lentitud = escalar(LENTITUD, 0.02), atasco = { espera: 1500 }
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-fama-e2e-')); a = hacerAudios(dir) }, 120_000)
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('el que mandó un trucho queda anotado, y en la lista siguiente su archivo ya no se baja primero', async () => {
    const fama = new Fama()
    fama.anotar('ana', { tipo: 'trucha' }) // ya había mandado uno antes: con el segundo va al fondo (un trucho solo no alcanza)
    // ana anuncia un 320 que pesa lo que dice, pero está inflado: eso no se ve antes de bajar
    const anuncio = { ana: { bitRate: 320, length: 30 }, beto: { bitRate: 320, length: 30 } }
    const uno = await bajarContinua(path.join(dir, 'uno'), 'buena', { Uno: [['ana', a('inflado.mp3')], ['beto', a('m320.mp3')]] }, { jobs: 2, lentitud, atasco, fama, anuncio })
    expect(resumir(uno.tracks)).toMatchObject({ bajados: 1, descartados: 1, reemplazados: 1 })
    expect(uno.porTitulo('Uno').notaAnticipada).toBe('B')
    expect(fama.clase('ana')).toBe('dudoso')
    expect(fama.clase('beto')).toBe('preferido')
    expect(fama.ficha('beto')!.bytes).toBeGreaterThan(0)
    // a sockseek se le pidió usar los datos y se le dio el archivo de notas
    expect(uno.corridas[0]).toEqual(expect.arrayContaining(['--announced-check', '--user-notes']))
    // otra lista, otro tema: ana vuelve a ser la primera que aparece, pero ahora va al fondo → baja directo de beto, sin trucho
    const dos = await bajarContinua(path.join(dir, 'dos'), 'buena', { Dos: [['ana', a('inflado.mp3')], ['beto', a('m320.mp3')]], Tres: [['ana', a('m320.mp3')]] }, { jobs: 2, lentitud, atasco, fama, anuncio })
    expect(resumir(dos.tracks)).toMatchObject({ bajados: 2, descartados: 0, reemplazados: 0 })
    expect(dos.porTitulo('Dos').fuente).toBe('beto')
    expect(dos.corridas).toHaveLength(1) // sin vuelta de otra fuente
    // lo que solo tiene ana se baja igual (dudoso no es vetado), y como estaba bien, le suma
    expect(dos.porTitulo('Tres').fuente).toBe('ana')
    expect(fama.ficha('ana')).toMatchObject({ truchas: 2, buenas: 1 })
  }, 120_000)

  it('lo aprendido en un tema vale para los que siguen en la misma lista (sockseek relee las notas)', async () => {
    const fama = new Fama()
    fama.anotar('ana', { tipo: 'trucha' }) // uno de antes: el de «Uno» es el segundo
    // de a uno, con búsquedas largas: cuando se busca «Dos», el trucho de «Uno» ya se revisó y ana ya está anotada
    const r = await bajarContinua(path.join(dir, 'misma'), 'buena', {
      Uno: [['ana', a('inflado.mp3')], ['beto', a('m320.mp3')]],
      Relleno: [['zoe', a('m320.mp3')]],
      Dos: [['ana', a('inflado.mp3')], ['beto', a('m320.mp3')]],
    }, { jobs: 1, pausa: 2500, lentitud, atasco, fama })
    expect(r.porTitulo('Dos').fuente).toBe('beto')
    expect(r.porTitulo('Dos').calidad?.descartadas ?? 0).toBe(0) // no llegó a bajarle el segundo trucho
    expect(resumir(r.tracks)).toMatchObject({ bajados: 3, descartados: 1 })
    expect(fama.ficha('ana')).toMatchObject({ truchas: 2 })
    expect(fs.readFileSync(path.join(dir, 'misma', 'notas.txt'), 'utf8')).toContain('-ana')
  }, 120_000)

  it('al que ya mandó tres truchos y ninguno bueno no se le baja nada, aunque sea el único que lo tiene', async () => {
    const fama = new Fama()
    for (let i = 0; i < 3; i++) fama.anotar('ana', { tipo: 'trucha' })
    expect(fama.clase('ana')).toBe('vetado')
    const r = await bajarContinua(path.join(dir, 'vetada'), 'buena', { Uno: [['ana', a('m320.mp3')]], Dos: [['ana', a('m320.mp3')], ['beto', a('m320.mp3')]] }, { jobs: 1, lentitud, atasco, fama })
    expect(r.porTitulo('Uno').state).not.toBe('bajado')
    expect(r.porTitulo('Dos').fuente).toBe('beto')
    expect(fama.ficha('ana')).toMatchObject({ truchas: 3, buenas: 0 })
  }, 120_000)

  it('el trucho de un usuario con muchas buenas: ese archivo no se vuelve a bajar, y lo demás de ese usuario sí', async () => {
    const fama = new Fama()
    for (let i = 0; i < 8; i++) fama.anotar('zoe', { tipo: 'buena', bytes: 19_200_000, ms: 20_000 })
    const fuentes = { Uno: [['zoe', a('inflado.mp3')], ['beto', a('m320.mp3')]] as [string, string][], Dos: [['zoe', a('m320.mp3')]] as [string, string][] }
    const uno = await bajarContinua(path.join(dir, 'grande-1'), 'buena', fuentes, { jobs: 1, lentitud, atasco, fama })
    expect(resumir(uno.tracks)).toMatchObject({ bajados: 2, descartados: 1, reemplazados: 1 })
    expect(fama.clase('zoe')).toBeNull() // 9 buenas y 1 trucho: ni dudosa ni preferida
    expect(fama.ficha('zoe')!.archivos).toEqual(['x\\A - Uno.mp3'])
    // la misma lista otra vez (como al volver a pedir lo que faltó): «Uno» ya no se le baja a zoe; «Dos», sí
    const dos = await bajarContinua(path.join(dir, 'grande-2'), 'buena', fuentes, { jobs: 1, lentitud, atasco, fama })
    expect(resumir(dos.tracks)).toMatchObject({ bajados: 2, descartados: 0, reemplazados: 0 })
    expect(dos.porTitulo('Uno').fuente).toBe('beto')
    expect(dos.porTitulo('Dos').fuente).toBe('zoe')
    expect(dos.corridas).toHaveLength(1)
  }, 120_000)

  it('una fuente cortada por lenta queda anotada', async () => {
    const fama = new Fama()
    const r = await bajarContinua(path.join(dir, 'lenta'), 'buena', { Uno: [['ana', a('m320.mp3'), 'lenta'], ['beto', a('m320.mp3')]] }, { jobs: 1, lentitud, atasco, fama })
    expect(r.porTitulo('Uno').fuente).toBe('beto')
    expect(fama.ficha('ana')).toMatchObject({ lentas: 1, buenas: 0 })
    expect(fama.clase('ana')).toBeNull() // una vez sola no alcanza
  }, 120_000)
})
