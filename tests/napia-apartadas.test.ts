// Lo que una lista apartó queda guardado (core/sockseek/apartadas.ts): cortada, cerrada de golpe o con la ventana cerrada, al seguirla no
// dice «ya estaba» de una copia que no está en tu carpeta, no la baja otra vez del mismo usuario, y la que es para que escuches llega igual.
// Un archivo dañado que venga después no la tapa. NAPIA entera (tests/napia-entera.ts) con el sockseek de mentira: cada archivo es una
// palabra que dice qué es, y la revisión lee esa palabra. Sin audio, sin red y sin sonido.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DESCARTADOS, rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { archivoApartadas, type Apartada } from '@paila/core/sockseek/apartadas'
import { VUELTAS } from '@paila/core/sockseek/continua'
import type { NapiaList } from '@paila/shared/napia'
import { abrir, guion, hasta } from './napia-entera'

const TUYA = { nota: 'B', kbps: 128, que: 'MP3 128 kbps · nota B', canales: 2, parecido: 1, duracion: 100 } // mono en los dos canales
const QUE: Record<string, object> = {
  buena: { nota: 'A+', effKbps: 1411, canales: 2, parecido: 1 }, estereo: { nota: 'A+', effKbps: 1411, canales: 2, parecido: 0.4 }, estereo320: { nota: 'A', effKbps: 320, canales: 2, parecido: 0.4 },
  trucha: { nota: 'F', effKbps: 128, motivo: 'sinPerdidaFalso', es: 'un MP3 disfrazado' },
}
const D = (...p: string[]) => path.join(guion.datos, ...p), carpeta = (...p: string[]) => D('NAPIA', 'Mejorar', ...p)
const palabra = (f: string) => fs.readFileSync(f, 'utf8').split(' ')[0]
const enCarpeta = (d = carpeta()) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f !== DESCARTADOS).map((f) => palabra(path.join(d, f))).sort() : [])
const apartados = () => enCarpeta(carpeta(DESCARTADOS))
const anotadas = () => { try { return (JSON.parse(fs.readFileSync(archivoApartadas(rutasTrabajo(guion.datos, 'Mejorar').indice), 'utf8')) as Apartada[]).map((x) => [x.title, x.fuente, x.motivo]) } catch { return [] } }
/** Lo que se revisó, en orden: qué era, el tema y de quién. */
/** Los que otro programa tiene tomados: ni se abren ni se mueven. `soltar`: cuántas miradas faltan para que lo suelte. */
let tomados: Record<string, number> = {}
let vistas: string[] = [], traba = '' // `traba`: esa revisión no termina nunca

/** `fuentes`: por tema, quién lo tiene y qué manda. */
function preparar(fuentes: Record<string, [string, string][]>) {
  const src = D('gente'); fs.mkdirSync(src, { recursive: true })
  const F = Object.fromEntries(Object.entries(fuentes).map(([t, l]) => [t, l.map(([u, que]) => { const f = path.join(src, `${t}-${u}.flac`); fs.writeFileSync(f, `${que} ${t} ${u}`); return [u, f] })]))
  Object.assign(guion.env, { FALSO_FUENTES: JSON.stringify(F), FALSO_JOBS: '1' })
}
const LISTA = (...titulos: string[]) => ({ name: 'Mejorar', source: 'x', skipped: [], tracks: titulos.map((title) => ({ artist: 'Virus', title, album: null, duration: null, reemplaza: TUYA })) }) as unknown as NapiaList
type Napia = Awaited<ReturnType<typeof abrir>>
const pedir = (n: Napia, ...titulos: string[]) => { n.pide('sumarATanda', LISTA(...titulos)); n.pide('start') }
const termino = (n: Napia) => hasta(() => { const it = n.tanda().items.at(-1); return !!it && ['terminada', 'cortada'].includes(it.estado) && !n.estado().running }, 25_000)
const tema = (n: Napia, t: string) => n.estado().tracks.find((x) => x.title === t)!
const listo = async (n: Napia) => { await termino(n); await n.napia.cancel() }

/** Las tres formas de que una lista quede a medias. Devuelve NAPIA lista para seguirla (ya siguiendo). */
const CORTES: [string, (n: Napia) => Promise<Napia>][] = [
  ['la cortás y la pedís de nuevo', async (n) => { await n.pide<Promise<unknown>>('cancel'); expect(enCarpeta()).toEqual([]); guion.env.FALSO_PAUSA = '0'; pedir(n, 'Uno', 'Dos'); return n }],
  ['cerrás la ventana y la volvés a abrir', async (n) => { await n.napia.pausar(); guion.env.FALSO_PAUSA = '0'; n.napia.alAbrirVentana(); return n }],
  ['se apaga la PC', async (n) => {
    // lo que hay en el disco en ese instante, sin que NAPIA llegue a cerrar nada
    const antes = guion.datos, foto = `${antes}-foto`
    fs.cpSync(antes, foto, { recursive: true })
    await n.napia.cancel(); fs.rmSync(antes, { recursive: true, force: true }); fs.renameSync(foto, antes)
    guion.env.FALSO_PAUSA = '0'
    return abrir()
  }],
]
/** Baja Uno y Dos, y la corta cuando Uno ya apartó la primera y todavía no terminó Dos. */
async function aMedias(corte: (n: Napia) => Promise<Napia>) {
  const n = await abrir()
  guion.env.FALSO_PAUSA = '900'
  pedir(n, 'Uno', 'Dos')
  await hasta(() => apartados().length === 1 && !!n.estado().tracks[0]?.calidad?.motivo)
  return corte(n)
}

beforeEach(() => {
  vistas = []; traba = ''; tomados = {}
  guion.revisar = async (f) => {
    const que = fs.readFileSync(f, 'utf8'), q = palabra(f); vistas.push(que)
    if (tomados[que] > 0) { tomados[que]--; throw new Error(`EBUSY: resource busy or locked, open '${f}'`) }
    if (que === traba) await new Promise(() => {})
    if (q === 'dañada') throw new Error('Invalid data found when processing input')
    return { dice: '', es: '', motivo: null, marcas: [], recortes: 0, lufs: -10, duracion: 100, ms: 1, ...QUE[q] }
  }
})

describe.each(CORTES)('a medias: %s', (_n, corte) => {
  it('la buena que era otra mezcla llega para que la escuches, sin bajarla otra vez ni decir «ya estaba»', async () => {
    await abrir(); preparar({ Uno: [['ana', 'estereo']], Dos: [['caro', 'buena']] })
    const n = await aMedias(corte)
    await listo(n)
    expect(tema(n, 'Uno')).toMatchObject({ state: 'bajado', fuente: 'ana', calidad: { estado: 'paraEscuchar', mezcla: 'mono-estereo', descartadas: 0 } })
    expect(enCarpeta()).toEqual(['buena', 'estereo']); expect(apartados()).toEqual([])
    expect(vistas.filter((v) => v === 'estereo Uno ana')).toHaveLength(1)
    expect(anotadas()).toEqual([])
    // y pedida otra vez, ahora sí ya estaba
    const m = await abrir(); pedir(m, 'Uno', 'Dos'); await listo(m)
    expect(m.estado().tracks.map((t) => t.state)).toEqual(['yaEstaba', 'yaEstaba']); expect(enCarpeta()).toEqual(['buena', 'estereo'])
  }, 60_000)
  it('si al seguirla aparece la misma mezcla, va esa', async () => {
    await abrir(); preparar({ Uno: [['ana', 'estereo'], ['beto', 'buena']], Dos: [['caro', 'buena']] })
    const n = await aMedias(corte)
    await listo(n)
    expect(tema(n, 'Uno')).toMatchObject({ fuente: 'beto', calidad: { estado: 'reemplazado', descartadas: 1 } })
    expect(enCarpeta()).toEqual(['buena', 'buena']); expect(apartados()).toEqual(['estereo']); expect(anotadas()).toEqual([])
  }, 60_000)
  it('una trucha tampoco se da por «ya estaba»: se busca en otro, sin repetir a ese usuario', async () => {
    await abrir(); preparar({ Uno: [['ana', 'trucha'], ['beto', 'buena']], Dos: [['caro', 'buena']] })
    const n = await aMedias(corte)
    await listo(n)
    expect(tema(n, 'Uno')).toMatchObject({ fuente: 'beto', calidad: { estado: 'reemplazado', descartadas: 1 } })
    expect(enCarpeta()).toEqual(['buena', 'buena']); expect(vistas.filter((v) => v.startsWith('trucha'))).toHaveLength(1)
  }, 60_000)
  it('y si después llega una dañada, no tapa a la buena', async () => {
    await abrir(); preparar({ Uno: [['ana', 'estereo'], ['beto', 'dañada']], Dos: [['caro', 'buena']] })
    const n = await aMedias(corte)
    await listo(n)
    expect(tema(n, 'Uno')).toMatchObject({ fuente: 'ana', calidad: { estado: 'paraEscuchar', descartadas: 1 } })
    expect(enCarpeta()).toEqual(['buena', 'estereo']); expect(apartados()).toEqual(['dañada'])
  }, 60_000)
})

// Hasta el 26/12 «dañada» y «en uso» eran lo mismo: la que se buscaba terminaba en «descartados» y al pedirla otra vez decía «ya estaba»
describe('la que se buscaba llega cuando ya había una de otra mezcla, y justo está en uso', () => {
  const FUENTES: [string, string][] = [['ana', 'estereo'], ['beto', 'buena']], BUENA = 'buena Uno beto'
  const entera = async (n: Napia, fuentes = FUENTES) => { preparar({ Uno: fuentes }); pedir(n, 'Uno'); await termino(n); return n }
  /** En Windows, lo que otro programa tiene tomado tampoco se deja mover. */
  const sinMover = () => { const real = fs.renameSync; return vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (tomados[BUENA] > 0 && String(a).endsWith('.flac') && palabra(String(a)) === 'buena') throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' }); real(a, b) }) }
  afterEach(() => { vi.restoreAllMocks() })

  it.each([['se deja mover', false], ['tampoco se deja mover', true]])('se suelta antes de terminar: se mira de nuevo y llega esa (%s)', async (_n, quieto) => {
    tomados = { [BUENA]: 3 }; if (quieto) { tomados[BUENA] = 5; sinMover() }
    const n = await entera(await abrir())
    expect(tema(n, 'Uno')).toMatchObject({ state: 'bajado', fuente: 'beto', calidad: { estado: 'reemplazado', nota: 'A+', descartadas: 1 } })
    expect(tema(n, 'Uno').calidad!.otraSinMirar).toBeUndefined()
    expect(enCarpeta()).toEqual(['buena']); expect(apartados()).toEqual(['estereo']); expect(anotadas()).toEqual([])
    pedir(n, 'Uno'); await listo(n)
    expect(tema(n, 'Uno').state).toBe('yaEstaba')
  }, 60_000)
  it.each([['se deja mover', false], ['tampoco se deja mover', true]])('sigue en uso: va la otra para escuchar, se dice, y pedida de nuevo no «ya estaba» sino que llega (%s)', async (_n, quieto) => {
    tomados = { [BUENA]: 99 }; if (quieto) sinMover()
    const n = await entera(await abrir())
    expect(tema(n, 'Uno')).toMatchObject({ fuente: 'ana', calidad: { estado: 'paraEscuchar', otraSinMirar: expect.stringMatching(/en uso/) } })
    expect(n.historial()[0].paraEscuchar![0].aviso).toMatch(/^Llegó otra copia.*en uso/) // se lee sin pasar el mouse
    expect(n.historial()[0].paraEscuchar![0].detalle).toMatch(/Llegó otra copia.*no se pudo revisar.*en uso/)
    expect(enCarpeta()).toEqual(['estereo'])
    // otra vez y todavía en uso: no baja nada repetido, y la de escuchar no se duplica
    const antes = vistas.filter((v) => v.startsWith('estereo')).length
    pedir(n, 'Uno'); await termino(n)
    expect(tema(n, 'Uno')).toMatchObject({ calidad: { estado: 'paraEscuchar', otraSinMirar: expect.any(String) } })
    expect(enCarpeta()).toEqual(['estereo']); expect(vistas.filter((v) => v.startsWith('estereo'))).toHaveLength(antes)
    // la soltaron
    tomados = {}
    pedir(n, 'Uno'); await listo(n)
    expect(tema(n, 'Uno')).toMatchObject({ state: 'bajado', fuente: 'beto', calidad: { estado: expect.stringMatching(/buena|reemplazado/) } })
    expect(enCarpeta()).toEqual(['buena', 'estereo']); expect(anotadas()).toEqual([])
  }, 90_000)
  it('al mirarla de nuevo resulta ser otra mezcla mejor: se elige entre las dos', async () => {
    tomados = { 'estereo Uno beto': 3 }
    const n = await entera(await abrir(), [['ana', 'estereo320'], ['beto', 'estereo']])
    expect(tema(n, 'Uno')).toMatchObject({ fuente: 'beto', calidad: { estado: 'paraEscuchar' } })
    expect(enCarpeta()).toEqual(['estereo']); expect(apartados()).toEqual(['estereo320']); await n.napia.cancel()
  }, 60_000)
  it('al mirarla de nuevo resulta ser trucha: queda apartada con su motivo y va la otra', async () => {
    tomados = { 'trucha Uno beto': 3 }
    const n = await entera(await abrir(), [['ana', 'estereo'], ['beto', 'trucha']])
    expect(tema(n, 'Uno')).toMatchObject({ fuente: 'ana', calidad: { estado: 'paraEscuchar', descartadas: 1 } })
    expect(tema(n, 'Uno').calidad!.otraSinMirar).toBeUndefined(); expect(apartados()).toEqual(['trucha'])
    pedir(n, 'Uno'); await listo(n); expect(tema(n, 'Uno').state).toBe('yaEstaba')
  }, 60_000)
  it('se apaga con la que estaba en uso anotada: al seguirla se mira de nuevo', async () => {
    tomados = { [BUENA]: 3 }
    let n = await abrir(); preparar({ Uno: [...FUENTES, ['caro', 'trucha']] }); traba = 'trucha Uno caro'
    pedir(n, 'Uno')
    await hasta(() => vistas.includes(traba), 25_000); expect(anotadas()).toHaveLength(2)
    const antes = guion.datos, foto = `${antes}-foto`
    fs.cpSync(antes, foto, { recursive: true }); fs.rmSync(antes, { recursive: true, force: true }); fs.renameSync(foto, antes)
    traba = ''; preparar({ Uno: [] })
    n = await abrir(); await listo(n)
    expect(tema(n, 'Uno')).toMatchObject({ fuente: 'beto', calidad: { estado: 'reemplazado' } }); expect(enCarpeta()).toEqual(['buena'])
  }, 60_000)
})

describe('sin cortes', () => {
  const entera = async (fuentes: [string, string][]) => { const n = await abrir(); preparar({ Uno: fuentes }); pedir(n, 'Uno'); await termino(n); return n }
  it('una dañada después de la buena no la tapa: la buena va a la Bandeja, y la dañada queda apartada', async () => {
    const n = await entera([['ana', 'estereo320'], ['beto', 'dañada'], ['caro', 'estereo']])
    expect(tema(n, 'Uno')).toMatchObject({ fuente: 'caro', calidad: { estado: 'paraEscuchar', descartadas: 2 } })
    expect(enCarpeta()).toEqual(['estereo']); expect(apartados()).toEqual(['dañada', 'estereo320'])
    await n.napia.cancel()
  }, 40_000)
  it('una dañada sin ninguna buena antes llega sin revisar, como siempre', async () => {
    const n = await entera([['ana', 'dañada'], ['beto', 'estereo']])
    expect(tema(n, 'Uno')).toMatchObject({ fuente: 'ana', calidad: { estado: 'sinRevisar', descartadas: 0 } })
    expect(enCarpeta()).toEqual(['dañada']); expect(apartados()).toEqual([])
    await n.napia.cancel()
  }, 40_000)
  it('terminó y solo había truchas: pedida otra vez se busca de nuevo, desde cero', async () => {
    const n = await entera([['ana', 'trucha']])
    expect(tema(n, 'Uno').calidad).toMatchObject({ estado: 'sinMejor' }); expect(anotadas()).toEqual([])
    preparar({ Uno: [['ana', 'trucha'], ['beto', 'buena']] })
    pedir(n, 'Uno'); await listo(n)
    expect(tema(n, 'Uno').calidad).toMatchObject({ estado: 'reemplazado', descartadas: 1 }); expect(enCarpeta()).toEqual(['buena'])
  }, 60_000)
  it('terminó con una trucha hasta en la última vuelta: el índice no la da por bajada, y pedida otra vez se busca', async () => {
    const truchas = Array.from({ length: VUELTAS.length + 1 }, (_, i): [string, string] => [`u${i}`, 'trucha'])
    const n = await entera(truchas)
    expect(apartados()).toHaveLength(truchas.length)
    preparar({ Uno: [['beto', 'buena']] })
    pedir(n, 'Uno'); await listo(n)
    expect(tema(n, 'Uno')).toMatchObject({ state: 'bajado', calidad: { estado: 'buena' } }); expect(enCarpeta()).toEqual(['buena'])
  }, 60_000)
  it('cortada, y borraste lo apartado: no cuenta, y el tema se busca desde cero', async () => {
    await abrir(); preparar({ Uno: [['ana', 'estereo']], Dos: [['caro', 'buena']] })
    const n = await aMedias(async (x) => { await x.pide<Promise<unknown>>('cancel'); return x })
    fs.rmSync(carpeta(DESCARTADOS), { recursive: true })
    guion.env.FALSO_PAUSA = '0'; pedir(n, 'Uno', 'Dos'); await listo(n)
    expect(tema(n, 'Uno')).toMatchObject({ fuente: 'ana', calidad: { estado: 'paraEscuchar', descartadas: 0 } })
    expect(enCarpeta()).toEqual(['buena', 'estereo'])
  }, 60_000)
  it('un renglón vacío o a medio escribir en lo anotado no frena la lista, y lo demás vale', async () => {
    await abrir(); preparar({ Uno: [['ana', 'estereo']], Dos: [['caro', 'buena']] })
    const n = await aMedias(async (x) => { await x.pide<Promise<unknown>>('cancel'); return x })
    const f = archivoApartadas(rutasTrabajo(guion.datos, 'Mejorar').indice), hay = JSON.parse(fs.readFileSync(f, 'utf8')) as unknown[]
    fs.writeFileSync(f, JSON.stringify([null, 5, { archivo: 'x' }, { artist: 'Virus', title: 'Dos', archivo: 'x' }, ...hay]))
    guion.env.FALSO_PAUSA = '0'; pedir(n, 'Uno', 'Dos'); await listo(n)
    expect(n.tanda().items.at(-1)!.problema).toBeNull()
    expect(tema(n, 'Uno')).toMatchObject({ fuente: 'ana', calidad: { estado: 'paraEscuchar' } }); expect(enCarpeta()).toEqual(['buena', 'estereo'])
    expect(vistas.filter((v) => v === 'estereo Uno ana')).toHaveLength(1)
  }, 60_000)
  it('se apaga con la segunda copia bajada y sin revisar: se revisa esa, no se baja otra vez', async () => {
    const n = await abrir(); preparar({ Uno: [['ana', 'estereo'], ['beto', 'buena']] })
    traba = 'buena Uno beto'
    pedir(n, 'Uno')
    await hasta(() => vistas.includes(traba), 25_000)
    const antes = guion.datos, foto = `${antes}-foto`
    fs.cpSync(antes, foto, { recursive: true }); fs.rmSync(antes, { recursive: true, force: true }); fs.renameSync(foto, antes)
    traba = ''; preparar({ Uno: [['ana', 'estereo']] }) // beto ya no está
    const m = await abrir(); await listo(m)
    expect(tema(m, 'Uno')).toMatchObject({ calidad: { estado: 'reemplazado', descartadas: 1 } })
    expect(enCarpeta()).toEqual(['buena']); expect(apartados()).toEqual(['estereo'])
  }, 60_000)
})
