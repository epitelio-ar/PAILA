// NAPIA aprende de cada usuario de Soulseek (core/sockseek/fama.ts; DECISIONES 09/12): a quién evitar porque reparte truchos
// o va lento, y a quién preferir porque entrega bien y rápido. Acá: las reglas (uno solo no veta, las buenas pesan, la lentitud
// se olvida), el archivo de notas que lee sockseek, que se guarda y se vuelve a leer, y de punta a punta con el sockseek de
// mentira: lo aprendido en una lista sirve en la siguiente, sin bajar de nuevo el trucho.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BUENAS_POR_TRUCHA, Fama, LENTO_TIPICO, MAX_ARCHIVOS, MAX_USUARIOS, MEDIA_VIDA_VEL_MS, OLVIDO_CONEXION_MS, RAPIDO, SIN_CONEXION_MS, VETO_TRUCHAS, claseDe, esLento, velocidadDe, velocidadTipica, type Ficha, type Hecho } from '@paila/core/sockseek/fama'
import { LENTITUD, escalar } from '@paila/core/sockseek/lentitud'
import { resumir } from '@paila/core/sockseek/tanda'
import { hacerAudios } from './fixtures/napia-lista'
import { bajarContinua } from './fixtures/napia-continua'

const BUENA: Hecho = { tipo: 'buena', bytes: 19_200_000, ms: 20_000 } // 960 kB por segundo
const con = (hechos: Hecho[], cuando = new Date('2026-12-11T12:00:00Z')) => { const f = new Fama(); for (const h of hechos) f.anotar('ana', h, cuando); return f }
const veces = (n: number, h: Hecho) => Array<Hecho>(n).fill(h)
const AHORA = Date.parse('2026-12-11T12:00:00Z')

describe('a quién prefiere y a quién evita', () => {
  it('uno que entregó bien y rápido es preferido; del que no se sabe nada, nada', () => {
    expect(con([BUENA]).clase('ana', AHORA)).toBe('preferido')
    expect(new Fama().clase('ana')).toBeNull()
    expect(new Fama().clase(null)).toBeNull()
    // entregó bien pero a paso de tortuga: no se lo prefiere (tampoco se lo castiga)
    expect(con([{ tipo: 'buena', bytes: 9_600_000, ms: 600_000 }]).clase('ana', AHORA)).toBeNull()
    // sin saber cuánto tardó (un sockseek viejo), alcanza con que haya entregado bien
    expect(con([{ tipo: 'buena' }]).clase('ana', AHORA)).toBe('preferido')
    expect(velocidadDe(con([BUENA, BUENA]).ficha('ana')!)).toBe(960_000)
    expect(RAPIDO).toBe(100_000)
  })

  it('un trucho solo no veta a nadie: queda dudoso, y con bastantes buenas vuelve a ser uno más', () => {
    expect(con([{ tipo: 'trucha' }]).clase('ana', AHORA)).toBe('dudoso')
    expect(con([{ tipo: 'trucha' }, { tipo: 'trucha' }]).clase('ana', AHORA)).toBe('dudoso')
    // una biblioteca grande con un trucho perdido: 1 de 5 ya no es dudoso, pero tampoco preferido
    expect(con([{ tipo: 'trucha' }, ...veces(BUENAS_POR_TRUCHA - 1, BUENA)]).clase('ana', AHORA)).toBe('dudoso')
    expect(con([{ tipo: 'trucha' }, ...veces(BUENAS_POR_TRUCHA, BUENA)]).clase('ana', AHORA)).toBeNull()
  })

  it('tres truchos y ninguna buena: no se le baja más; con una buena, solo queda al fondo', () => {
    expect(con(veces(VETO_TRUCHAS, { tipo: 'trucha' })).clase('ana', AHORA)).toBe('vetado')
    expect(con([...veces(VETO_TRUCHAS, { tipo: 'trucha' }), BUENA]).clase('ana', AHORA)).toBe('dudoso')
    expect(con(veces(VETO_TRUCHAS - 1, { tipo: 'trucha' })).clase('ana', AHORA)).toBe('dudoso')
  })

  it('la lentitud ya no lo manda al fondo como si fuera trucho: cuenta para su velocidad típica', () => {
    // antes, lento dos veces era «dudoso» (después de todos, aun de un MP3); ahora es «~», después de los de su mismo formato
    const dos = con([{ tipo: 'lenta' }, { tipo: 'lenta' }])
    expect(dos.clase('ana', AHORA)).toBeNull()
    expect(dos.lento('ana', AHORA)).toBe(true)
    expect(con([{ tipo: 'lenta' }]).lento('ana', AHORA)).toBe(false) // una vez puede ser un mal día
    // lento dos veces pero entregó bien muchas: su velocidad típica sube y deja de ser lento
    const muchas = con([{ tipo: 'lenta' }, { tipo: 'lenta' }, ...veces(8, BUENA)])
    expect(muchas.lento('ana', AHORA)).toBe(false)
    expect(muchas.clase('ana', AHORA)).toBe('preferido')
    // los truchos no se olvidan
    expect(con([{ tipo: 'trucha' }]).clase('ana', AHORA + 10 * OLVIDO_CONEXION_MS)).toBe('dudoso')
  })

  it('un archivo dañado puede ser del viaje: recién con dos (y más que buenas) va al fondo', () => {
    expect(con([{ tipo: 'danada' }]).clase('ana', AHORA)).toBeNull()
    expect(con([{ tipo: 'danada' }, { tipo: 'danada' }]).clase('ana', AHORA)).toBe('dudoso')
    expect(con([{ tipo: 'danada' }, BUENA]).clase('ana', AHORA)).toBe('preferido')
  })

  it('avisa solo cuando la clase de alguien cambia', () => {
    const f = new Fama()
    expect(f.anotar('ana', BUENA)).toBe('preferido')
    expect(f.anotar('ana', BUENA)).toBeUndefined()
    expect(f.anotar('ana', { tipo: 'trucha' })).toBe('dudoso') // 1 trucho y 2 buenas
    expect(f.anotar('ana', BUENA)).toBeUndefined()
    expect(f.anotar('ana', BUENA)).toBeNull() // 4 buenas por el trucho: vuelve a ser uno más
    expect(f.anotar(null, BUENA)).toBeUndefined()
    expect(f.anotar('', BUENA)).toBeUndefined()
    expect(f.version).toBe(3)
  })
})

describe('la memoria de servicio: si contesta y a qué velocidad (13/12, estrategia 2)', () => {
  const lenta = (kbps: number): Hecho => ({ tipo: 'buena', bytes: kbps * 1000 * 20, ms: 20_000 })
  const en = (dias: number) => new Date(AHORA + dias * 24 * 3600_000)

  it('no conectó dos veces y nunca dio nada: al fondo por 7 días desde la última, y después se olvida', () => {
    const f = new Fama()
    expect(f.anotar('ana', { tipo: 'sinConexion' }, en(0))).toBeUndefined() // una vez no alcanza
    expect(f.clase('ana', AHORA)).toBeNull()
    expect(f.anotar('ana', { tipo: 'sinConexion' }, en(1))).toBe('dudoso')
    expect(f.notas(AHORA + 24 * 3600_000)).toBe('-ana\n')
    expect(f.clase('ana', AHORA + 24 * 3600_000 + SIN_CONEXION_MS - 1)).toBe('dudoso')
    expect(f.clase('ana', AHORA + 24 * 3600_000 + SIN_CONEXION_MS + 1)).toBeNull()
    // dos fallas con más de un mes entre medio no son «dos veces»
    const g = new Fama()
    g.anotar('beto', { tipo: 'sinConexion' }, en(0)); g.anotar('beto', { tipo: 'sinConexion' }, en(40))
    expect(g.clase('beto', AHORA + 40 * 24 * 3600_000)).toBeNull()
    expect(g.ficha('beto')!.sinConexion).toHaveLength(1)
  })

  it('el que alguna vez dio algo no va al fondo por no conectar (pasa: la red cambia de una hora a otra)', () => {
    const f = new Fama()
    f.anotar('ana', BUENA, en(0))
    for (let i = 1; i <= 4; i++) f.anotar('ana', { tipo: 'sinConexion' }, en(i))
    expect(f.clase('ana', AHORA + 4 * 24 * 3600_000)).toBe('preferido')
  })

  it('si cambia el puerto se olvida todo lo de conexiones (no lo de calidad)', () => {
    const f = new Fama()
    f.anotar('ana', { tipo: 'sinConexion' }, en(0)); f.anotar('ana', { tipo: 'sinConexion' }, en(0))
    f.anotar('beto', { tipo: 'trucha' }, en(0))
    const v = f.version
    expect(f.olvidarConexiones()).toBe(true)
    expect(f.version).toBeGreaterThan(v)
    expect(f.clase('ana', AHORA)).toBeNull()
    expect(f.clase('beto', AHORA)).toBe('dudoso')
    expect(f.olvidarConexiones()).toBe(false)
  })

  it('la velocidad típica de cada usuario: la real de sus bajadas, con olvido', () => {
    const f = new Fama()
    f.anotar('ana', lenta(200), en(0)); f.anotar('ana', lenta(800), en(0))
    // el promedio de los logaritmos: 200 y 800 → 400 kB/s
    expect(velocidadTipica(f.ficha('ana')!, AHORA)!.bps).toBeCloseTo(400_000, -3)
    // lo de hace dos semanas pesa la mitad
    expect(velocidadTipica(f.ficha('ana')!, AHORA + MEDIA_VIDA_VEL_MS)!.peso).toBeCloseTo(1, 5)
    const g = new Fama()
    g.anotar('beto', lenta(100), en(0)); g.anotar('beto', lenta(100), en(0))
    g.anotar('beto', lenta(2000), en(28)); g.anotar('beto', lenta(2000), en(28))
    // lo nuevo pesa más que lo de hace un mes: de 100 y 2000 da más cerca de 2000
    expect(velocidadTipica(g.ficha('beto')!, AHORA + 28 * 24 * 3600_000)!.bps).toBeGreaterThan(1_000_000)
  })

  it('lento: velocidad típica bajo 500 kB/s con dos bajadas o más; va con «~» (después de los de su formato), nunca se veta', () => {
    expect(LENTO_TIPICO).toBe(500_000)
    const f = new Fama()
    expect(f.anotar('ana', lenta(300), en(0))).toBe('preferido') // una sola: no se sabe todavía
    expect(f.lento('ana', AHORA)).toBe(false)
    // con la segunda pasa a «~»: cambian las notas (no es dudoso ni preferido)
    expect(f.anotar('ana', lenta(300), en(0))).toBeNull()
    expect(f.lento('ana', AHORA)).toBe(true)
    expect(f.notas(AHORA)).toBe('~ana\n')
    expect(f.cuenta(AHORA)).toMatchObject({ preferidos: 0, dudosos: 0, vetados: 0 })
    // a los 28 días sin saber nada más, se olvida
    expect(esLento(f.ficha('ana')!, AHORA + 29 * 24 * 3600_000)).toBe(false)
    // un dudoso lento sigue siendo «-» (va más al fondo), y el archivo trucho se recuerda igual
    f.anotar('ana', { tipo: 'trucha', archivo: 'x\\a.flac' }, en(0))
    expect(f.notas(AHORA).split('\n')).toEqual(['-ana', '!ana\tx\\a.flac', ''])
  })

  it('se guarda y se vuelve a leer, con lo de conexiones y la velocidad típica', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-servicio-'))
    try {
      const f = new Fama()
      f.anotar('ana', { tipo: 'sinConexion' }, en(0)); f.anotar('ana', { tipo: 'sinConexion' }, en(0))
      f.anotar('beto', lenta(300), en(0)); f.anotar('beto', lenta(300), en(0))
      const archivo = path.join(dir, 'fuentes.json')
      f.guardar(archivo)
      const g = Fama.leer(archivo)
      expect(g.ficha('ana')).toEqual(f.ficha('ana'))
      expect(g.ficha('beto')).toEqual(f.ficha('beto'))
      expect(g.notas(AHORA)).toBe(f.notas(AHORA))
      // datos raros no rompen nada
      fs.writeFileSync(archivo, JSON.stringify({ usuarios: { ana: { sinConexion: ['ayer', 3], vel: { log: 'x' } } } }))
      expect(Fama.leer(archivo).ficha('ana')).not.toHaveProperty('vel')
      expect(Fama.leer(archivo).ficha('ana')!.sinConexion).toEqual([])
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('las notas para sockseek y lo que se guarda', () => {
  let dir: string
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-fama-')) })
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('un usuario por renglón con su signo; los que no dicen nada no van', () => {
    const f = new Fama()
    f.anotar('buena onda', BUENA)
    f.anotar('trucho1', { tipo: 'trucha' })
    for (let i = 0; i < 3; i++) f.anotar('peor', { tipo: 'trucha' })
    f.anotar('nadie', { tipo: 'lenta' })
    f.anotar('raro\nnombre', { tipo: 'trucha' }) // no se puede anotar en un archivo de renglones
    expect(f.notas().split('\n').filter(Boolean).sort()).toEqual(['!peor', '+buena onda', '-trucho1'])
    expect(new Fama().notas()).toBe('')
    expect(f.cuenta()).toEqual({ conocidos: 5, preferidos: 1, dudosos: 2, vetados: 1 })
  })

  it('el archivo que ya se bajó y era trucho se recuerda aparte: no se vuelve a bajar, aunque su usuario siga siendo bueno', () => {
    const f = new Fama()
    for (let i = 0; i < 29; i++) f.anotar('biblioteca grande', BUENA)
    const v = f.version
    // con 29 buenas, un trucho no lo vuelve dudoso; pero las notas cambian (hay que reescribirlas)
    expect(f.anotar('biblioteca grande', { tipo: 'trucha', archivo: '@@abc\\Música\\Soda Stereo\\De Música Ligera.flac' })).toBeNull()
    expect(f.version).toBeGreaterThan(v)
    expect(f.clase('biblioteca grande')).toBeNull()
    expect(f.notas()).toBe('!biblioteca grande\t@@abc\\Música\\Soda Stereo\\De Música Ligera.flac\n')
    // el mismo archivo otra vez no se repite; uno dudoso lleva su signo y sus archivos
    f.anotar('biblioteca grande', { tipo: 'trucha', archivo: '@@abc\\Música\\Soda Stereo\\De Música Ligera.flac' })
    expect(f.ficha('biblioteca grande')!.archivos).toHaveLength(1)
    f.anotar('chico', { tipo: 'trucha', archivo: 'x\\uno.mp3' })
    expect(f.notas().split('\n')).toEqual(expect.arrayContaining(['-chico', '!chico\tx\\uno.mp3']))
    // del vetado no hace falta: no se le baja nada
    for (const a of ['x\\dos.mp3', 'x\\tres.mp3']) f.anotar('chico', { tipo: 'trucha', archivo: a })
    expect(f.clase('chico')).toBe('vetado')
    expect(f.notas().split('\n').filter((l) => l.includes('chico'))).toEqual(['!chico'])
    // un nombre de archivo con tabulación o salto de línea no se puede anotar; sin archivo (un sockseek viejo), nada
    f.anotar('raro', { tipo: 'trucha', archivo: 'x\\con\ttab.mp3' }); f.anotar('raro', { tipo: 'trucha', archivo: null })
    expect(f.ficha('raro')!.archivos).toBeUndefined()
    // se guardan los últimos
    const g = new Fama()
    for (let i = 0; i < MAX_ARCHIVOS + 5; i++) g.anotar('ana', { tipo: 'trucha', archivo: `x\\${i}.mp3` })
    expect(g.ficha('ana')!.archivos).toHaveLength(MAX_ARCHIVOS)
    expect(g.ficha('ana')!.archivos![0]).toBe('x\\5.mp3')
    // y vuelven al leer
    const archivo = path.join(dir, 'con-archivos.json')
    f.guardar(archivo)
    expect(Fama.leer(archivo).notas()).toBe(f.notas())
  })

  it('se guarda y se vuelve a leer igual; un archivo roto o que no está empieza de cero', () => {
    const archivo = path.join(dir, 'fuentes.json')
    const f = new Fama()
    f.anotar('ana', BUENA); f.anotar('beto', { tipo: 'trucha' }); f.anotar('caro', { tipo: 'lenta' })
    expect(f.sucia).toBe(true)
    f.guardar(archivo)
    expect(f.sucia).toBe(false)
    const g = Fama.leer(archivo)
    expect(g.ficha('ana')).toEqual(f.ficha('ana'))
    expect(g.ficha('caro')).toEqual(f.ficha('caro'))
    expect(g.notas()).toBe(f.notas())
    expect(fs.existsSync(archivo + '.tmp')).toBe(false)
    fs.writeFileSync(archivo, '{ roto')
    expect(Fama.leer(archivo).cuenta().conocidos).toBe(0)
    expect(Fama.leer(path.join(dir, 'no-hay.json')).cuenta().conocidos).toBe(0)
    // datos raros en el archivo no rompen nada
    fs.writeFileSync(archivo, JSON.stringify({ usuarios: { ana: { buenas: 'muchas', truchas: -3 }, beto: null } }))
    expect(Fama.leer(archivo).ficha('ana')).toMatchObject({ buenas: 0, truchas: 0 })
  })

  it('no crece sin fin: se quedan los que dicen algo y los más recientes', () => {
    const archivo = path.join(dir, 'muchos.json')
    const fichas: [string, Ficha][] = Array.from({ length: MAX_USUARIOS + 50 }, (_, i) => [`u${i}`, { buenas: 0, truchas: 0, danadas: 0, lentas: 1, bytes: 0, ms: 0, visto: new Date(AHORA + i * 1000).toISOString() }])
    const f = new Fama([...fichas, ['trucho', { buenas: 0, truchas: 1, danadas: 0, lentas: 0, bytes: 0, ms: 0, visto: '2020-01-01T00:00:00.000Z' }]])
    f.guardar(archivo)
    const g = Fama.leer(archivo)
    expect(g.cuenta().conocidos).toBe(MAX_USUARIOS)
    expect(g.clase('trucho')).toBe('dudoso') // viejo, pero dice algo
    expect(g.ficha('u0')).toBeNull() // el más viejo de los que no dicen nada
    expect(g.ficha(`u${MAX_USUARIOS + 49}`)).not.toBeNull()
    expect(claseDe(fichas[0][1])).toBeNull()
  })
})

describe('de punta a punta: lo aprendido en una lista sirve en la siguiente', () => {
  let dir: string
  let a: (n: string) => string
  const lentitud = escalar(LENTITUD, 0.02), atasco = { espera: 1500 }
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-fama-e2e-')); a = hacerAudios(dir) }, 120_000)
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('el que mandó un trucho queda anotado, y en la lista siguiente su archivo ya no se baja primero', async () => {
    const fama = new Fama()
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
    expect(fama.ficha('ana')).toMatchObject({ truchas: 1, buenas: 1 })
  }, 120_000)

  it('lo aprendido en un tema vale para los que siguen en la misma lista (sockseek relee las notas)', async () => {
    const fama = new Fama()
    // de a uno, con búsquedas largas: cuando se busca «Dos», el trucho de «Uno» ya se revisó y ana ya está anotada
    const r = await bajarContinua(path.join(dir, 'misma'), 'buena', {
      Uno: [['ana', a('inflado.mp3')], ['beto', a('m320.mp3')]],
      Relleno: [['zoe', a('m320.mp3')]],
      Dos: [['ana', a('inflado.mp3')], ['beto', a('m320.mp3')]],
    }, { jobs: 1, pausa: 2500, lentitud, atasco, fama })
    expect(r.porTitulo('Dos').fuente).toBe('beto')
    expect(r.porTitulo('Dos').calidad?.descartadas ?? 0).toBe(0) // no llegó a bajarle el segundo trucho
    expect(resumir(r.tracks)).toMatchObject({ bajados: 3, descartados: 1 })
    expect(fama.ficha('ana')).toMatchObject({ truchas: 1 })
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
