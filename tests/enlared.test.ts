// «Ver qué hay en la red» (NAPIA, DECISIONES 12/12 L y 13/12): leer lo que imprime sockseek cuando solo busca y el orden de las
// consultas (core/sockseek/enlared.ts). La forma de la salida es la de sockseek 3.0.6 con `--song --print json-all`, mirada el
// 13/12 con búsquedas reales (docs/pruebas/2026-12-13-napia-en-la-red/); acá, con personas inventadas y un reloj de mentira.
import { describe, expect, it } from 'vitest'
import { argsRed, ColaRed, leerRed, nivelRed, type DepsRed } from '@paila/core/sockseek/enlared'
import { Presupuesto } from '@paila/core/sockseek/presupuesto'
import { bajaEn, type FaseRed, type RespuestaRed } from '@paila/shared/buscar'

const grupo = (quien: string, libre: boolean, ...archivos: object[]) => ({ User: { Username: quien, UploadSpeed: 1, HasFreeUploadSlot: libre }, Files: archivos })
const f = (nombre: string, mas: object = {}) => ({ Filename: `musica\\${nombre}`, Size: 1, ...mas })

describe('leer lo que imprime sockseek al buscar sin bajar', () => {
  it('cuenta personas (no archivos ni carpetas), las que tienen lugar y las calidades, de mejor a peor', () => {
    const salida = JSON.stringify([
      grupo('ana', true, f('a.flac', { BitDepth: 24, SampleRate: 96000 }), f('a.flac@SynoEAStream')),
      grupo('ana', true, f('otra carpeta\\a.mp3', { Bitrate: 320 })),
      grupo('beto', false, f('b.mp3', { Bitrate: 192 }), f('b.lrc')),
      grupo('caro', true, f('c.flac', { BitDepth: 16 })),
      grupo('dani', true, f('tapa.jpg')), // sin audio: no cuenta
    ])
    expect(leerRed(salida)).toEqual({ personas: 3, conLugar: 2, nivel: 2, calidades: ['flac24', 'flac', 'mp3320', 'mp3'], cuando: 0 })
  })
  it('un WAV vale como sin pérdida, y un M4A o un OGG van como «otros formatos»', () => {
    expect(leerRed(JSON.stringify([grupo('a', true, f('x.wav', { BitDepth: 24 })), grupo('b', true, f('x.wav')), grupo('c', true, f('x.m4a')), grupo('d', true, f('x.ogg'))]))?.calidades).toEqual(['flac24', 'flac', 'otro'])
  })
  it('nadie lo tiene: cero, no un error', () => {
    expect(leerRed('[]\n')).toEqual({ personas: 0, conLugar: 0, nivel: 0, calidades: [], cuando: 0 })
  })
  it('si sockseek no imprimió resultados (no pudo entrar, o cualquier otra cosa), no hay respuesta y no rompe', () => {
    for (const s of ['', 'Login failed', '[error] [soulseek] Failed to ensure Soulseek connection', '[{"User":', '{"a":1}']) expect(leerRed(s)).toBeNull()
  })
  it('lee igual si sockseek escribe algo antes del resultado', () => {
    expect(leerRed(`Logging in...\n${JSON.stringify([grupo('a', true, f('x.mp3', { Bitrate: 320 }))])}\n`)?.personas).toBe(1)
  })
  it('las barras: una o dos personas es difícil; hacen falta 40 para «fácil»', () => {
    expect([0, 1, 2, 3, 9, 10, 39, 40, 250].map(nivelRed)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4])
  })
  it('solo busca: pide imprimir y nunca una carpeta donde bajar', () => {
    const a = argsRed('Virus - Wadu Wadu')
    expect(a).toEqual(['Virus - Wadu Wadu', '--input-type', 'string', '--song', '--print', 'json-all', '--no-progress'])
    expect(a.some((x) => x === '-o' || x === '--path')).toBe(false)
    // con el sockseek que lo entiende (napia.9), lo que perdió respuestas en el freno se busca otra vez: si no, «nadie» en falso
    expect(argsRed('Gilda - No me arrepiento de este amor', true).slice(-3)).toEqual(['--search-gap', '3000', '--retry-starved'])
  })
  it('buscando un tema, cada resultado trae un solo archivo (`File`): se cuenta igual', () => {
    const salida = JSON.stringify([{ User: { Username: 'ana', HasFreeUploadSlot: true }, File: f('a.flac') }, { User: { Username: 'beto', HasFreeUploadSlot: false }, File: f('b.mp3', { Bitrate: 320 }) }])
    expect(leerRed(salida, 77)).toEqual({ personas: 2, conLugar: 1, nivel: 1, calidades: ['flac', 'mp3320'], cuando: 77 })
  })
  it('en qué va a bajar con la calidad elegida: lo mejor que esa calidad acepta, o nada', () => {
    expect(bajaEn('buena', ['flac', 'mp3320', 'mp3'])).toBe('flac')
    expect(bajaEn('cualquiera', ['mp3'])).toBe('mp3')
    expect(bajaEn('buena', ['mp3', 'otro'])).toBeNull()
    expect(bajaEn('sinperdida', ['mp3320', 'mp3'])).toBeNull()
    expect(bajaEn('sinperdida', ['flac24', 'mp3320'])).toBe('flac24')
  })
})

/** Un mundo de mentira: el reloj avanza solo cuando alguien duerme, y cada consulta «tarda» lo que se le diga. */
function mundo(mas: Partial<DepsRed> = {}) {
  const m = { t: 1_000_000, estado: 'listo' as ReturnType<DepsRed['estado']>, corridas: [] as { texto: string; a: number }[], fases: [] as string[], tarda: 5000, salida: JSON.stringify([grupo('ana', true, f('a.flac'))]), alDormir: null as null | (() => void) }
  const presupuesto = new Presupuesto()
  const dormir: DepsRed['dormir'] = async (ms, corte) => { await Promise.resolve(); if (corte.aborted) throw new Error('cortada'); m.t += ms; m.alDormir?.(); if (corte.aborted) throw new Error('cortada') }
  const cola = new ColaRed({
    ahora: () => m.t, dormir, presupuesto, estado: () => m.estado, avisar: (texto, fase: FaseRed) => m.fases.push(`${texto}:${fase.fase}`),
    correr: async (texto, corte) => { m.corridas.push({ texto, a: m.t }); await dormir(m.tarda, corte); return m.salida },
    ...mas,
  })
  return { m, cola, presupuesto }
}
const error = (r: RespuestaRed) => ('error' in r ? r.error : null)

describe('el orden de las consultas a la red', () => {
  it('una consulta: pregunta, contesta con la hora y descuenta una búsqueda del mismo presupuesto de las bajadas', async () => {
    const { m, cola, presupuesto } = mundo()
    const r = await cola.ver('Virus - Wadu Wadu')
    expect(r).toMatchObject({ personas: 1, cuando: 1_005_000 })
    expect(presupuesto.usadas(m.t)).toBe(1)
    expect(m.fases).toEqual(['Virus - Wadu Wadu:buscando'])
  })
  it('lo que ya se miró no se vuelve a preguntar por un rato (ni gasta búsquedas); «volver a mirar» sí pregunta', async () => {
    const { m, cola, presupuesto } = mundo()
    const a = await cola.ver('Virus - Wadu Wadu'), b = await cola.ver('  virus - wadu wadu ')
    expect(b).toBe(a)
    expect(m.corridas).toHaveLength(1)
    await cola.ver('Virus - Wadu Wadu', { deNuevo: true })
    expect([m.corridas.length, presupuesto.usadas(m.t)]).toEqual([2, 2])
    m.t += 11 * 60_000 // pasado el rato, lo guardado ya no vale
    expect(cola.sabida('Virus - Wadu Wadu')).toBeNull()
  })
  it('de a una y con respiro: la segunda espera en fila y arranca 8 segundos después de que terminó la primera', async () => {
    const { m, cola } = mundo()
    const [a, b] = await Promise.all([cola.ver('uno'), cola.ver('dos')])
    expect([error(a), error(b)]).toEqual([null, null])
    expect(m.corridas.map((c) => c.texto)).toEqual(['uno', 'dos'])
    expect(m.corridas[1].a - m.corridas[0].a).toBe(5000 + 8000)
    expect(m.fases).toEqual(['dos:cola', 'uno:buscando', 'dos:pausa', 'dos:buscando'])
  })
  it('pedir dos veces lo mismo mientras está en curso es una sola consulta', async () => {
    const { m, cola } = mundo()
    const [a, b] = await Promise.all([cola.ver('uno'), cola.ver('UNO')])
    expect(a).toBe(b)
    expect(m.corridas).toHaveLength(1)
  })
  it('mientras NAPIA baja no pregunta (cortaría la bajada): lo dice enseguida y no gasta nada', async () => {
    const { m, cola, presupuesto } = mundo()
    m.estado = 'bajando'
    expect(error(await cola.ver('uno'))).toBe('ocupado')
    expect([m.corridas.length, presupuesto.usadas(m.t)]).toEqual([0, 0])
  })
  it('«mirar cuando termine»: espera a que termine la bajada y recién ahí pregunta', async () => {
    const { m, cola } = mundo()
    m.estado = 'bajando'
    let vueltas = 0
    m.alDormir = () => { if (++vueltas === 3) m.estado = 'listo' }
    const r = await cola.ver('uno', { esperarBajada: true })
    expect(error(r)).toBeNull()
    expect(m.fases.filter((x) => x === 'uno:bajando')).toHaveLength(3)
    expect(m.corridas).toHaveLength(1)
  })
  it('si la bajada arranca mientras la consulta esperaba su turno, no pregunta', async () => {
    const { m, cola } = mundo()
    const a = cola.ver('uno')
    const b = cola.ver('dos')
    m.alDormir = () => { m.estado = 'bajando' } // arranca una bajada durante la primera consulta
    expect(error(await a)).toBeNull()
    expect(error(await b)).toBe('ocupado')
    expect(m.corridas.map((c) => c.texto)).toEqual(['uno'])
  })
  it('sin búsquedas disponibles espera sola a que vuelva a haber, sin pasarse nunca de las 34', async () => {
    const { m, cola, presupuesto } = mundo()
    presupuesto.anotar(m.t - 100_000, 34) // una bajada recién usó todas
    const r = await cola.ver('uno')
    expect(error(r)).toBeNull()
    expect(m.fases).toEqual(['uno:cupo', 'uno:buscando'])
    expect(m.corridas[0].a).toBeGreaterThan(1_000_000 + 119_000)
    expect(presupuesto.usadas(m.corridas[0].a)).toBeLessThanOrEqual(34)
  })
  it('cancelar: corta la que está preguntando y la que espera; la siguiente sigue', async () => {
    const { m, cola } = mundo()
    const a = cola.ver('uno'), b = cola.ver('dos'), c = cola.ver('tres')
    cola.cancelar('dos')
    m.alDormir = () => { cola.cancelar('uno'); m.alDormir = null }
    expect([error(await a), error(await b), error(await c)]).toEqual(['cancelada', 'cancelada', null])
    expect(cola.sabida('uno')).toBeNull()
  })
  it('sin sockseek o sin cuenta lo dice sin intentar; si la red no contesta, tampoco rompe ni guarda nada', async () => {
    const { m, cola } = mundo()
    m.estado = 'sinSockseek'
    expect(error(await cola.ver('uno'))).toBe('sinSockseek')
    m.estado = 'sinCuenta'
    expect(error(await cola.ver('uno'))).toBe('sinCuenta')
    m.estado = 'listo'; m.salida = '[error] [soulseek] Failed to ensure Soulseek connection'
    expect(error(await cola.ver('uno'))).toBe('sinRespuesta')
    expect(cola.sabida('uno')).toBeNull()
    expect(m.corridas).toHaveLength(1)
  })
})
