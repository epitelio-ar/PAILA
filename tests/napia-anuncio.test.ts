// NAPIA usa los datos de cada resultado de Soulseek antes de bajar (core/sockseek/anuncio.ts; DECISIONES 09/12). Lo que cada
// usuario anuncia de un archivo: formato, peso, duración, kbps, frecuencia y bits. Acá: la nota que se espera con eso, lo que no
// cierra (un «320» que pesa como un 192, un FLAC liviano, un WAV con frecuencia de video), lo anunciado contra lo que midió
// PAILA, que NAPIA le pida al sockseek que lo entiende que lo use, y que lea lo que anunciaba cada archivo que empieza a bajar.
// Los mismos números están en los tests del parche de sockseek (apps/napia/sockseek-freno, AnnouncedDataTests.cs): si cambia
// uno, cambia el otro. De dónde salen: docs/pruebas/2026-12-11-napia-sin-truchos.md.
import { describe, expect, it } from 'vitest'
import { anuncioDe, cumplio, dudaDe, kbpsEfectivos, kbpsMedidos, notaAnticipada, sinPerdida } from '@paila/core/sockseek/anuncio'
import { DATOS, DURACION_MAX, buildArgs } from '@paila/core/sockseek/args'
import { aceptaDatos } from '@paila/core/sockseek/config'
import { Progress } from '@paila/core/sockseek/progress'
import { fraseFuentes, subAnuncio, tipFuentes } from '../apps/napia/ui/src/anuncio'
import type { TrackProgress } from '@paila/shared/napia'

/** Un archivo anunciado: lo que pesa sale de los kbps "de verdad" y de la duración. */
const de = (ext: string, kbpsReales: number, duracion: number, extra: { kbps?: number; hz?: number; bits?: number } = {}) =>
  ({ ext, peso: Math.round((kbpsReales * 1000 * duracion) / 8), duracion, kbps: extra.kbps ?? null, hz: extra.hz ?? null, bits: extra.bits ?? null })

describe('lo que anuncia cada resultado, antes de bajar', () => {
  it('los kbps salen del peso y la duración', () => {
    expect(kbpsMedidos(9_600_000, 240)).toBe(320)
    expect(kbpsMedidos(5_760_000, 240)).toBe(192)
    expect(kbpsMedidos(null, 240)).toBeNull()
    expect(kbpsMedidos(1000, 0)).toBeNull()
  })

  it('un «320» que pesa como un 192 vale 192; uno que pesa lo que dice, 320', () => {
    expect(kbpsEfectivos(de('mp3', 192, 240, { kbps: 320 }))).toBe(192)
    expect(kbpsEfectivos(de('mp3', 320, 240, { kbps: 320 }))).toBe(320)
    // un poco menos (la duración viene en segundos enteros, la tapa del disco no pesa en contra): sigue siendo 320
    expect(kbpsEfectivos(de('mp3', 300, 240, { kbps: 320 }))).toBe(320)
    // sin kbps anunciados (pasa seguido): los que da el peso, al valor de siempre más cercano
    expect(kbpsEfectivos(de('mp3', 318, 240))).toBe(320)
    expect(kbpsEfectivos(de('mp3', 131, 240))).toBe(128)
    expect(kbpsEfectivos(de('mp3', 245, 240))).toBe(245) // un VBR: lo que mide
    // sin duración no se puede saber: se le cree
    expect(kbpsEfectivos({ ext: 'mp3', peso: 5_000_000, duracion: null, kbps: 320 })).toBe(320)
    expect(kbpsEfectivos({ ext: 'mp3', peso: null, duracion: null, kbps: null })).toBeNull()
    // sin pérdida, los anunciados (el peso de un FLAC depende de la música)
    expect(kbpsEfectivos(de('flac', 700, 240, { kbps: 1411 }))).toBe(1411)
  })

  it('lo que pesa muchísimo menos de lo que dice está cortado o mal anunciado', () => {
    expect(dudaDe(de('mp3', 150, 240, { kbps: 320 }))).toBe('cortado')
    // el «320» que pesa como un 192 (justo el 60 %) no está cortado: es un VBR o un 192 mal anunciado, y vale 192
    expect(dudaDe(de('mp3', 192, 240, { kbps: 320 }))).toBeNull()
    expect(dudaDe(de('mp3', 190, 240, { kbps: 320 }))).toBe('cortado')
    expect(dudaDe(de('mp3', 320, 240, { kbps: 320 }))).toBeNull()
    expect(dudaDe(de('mp3', 128, 240))).toBeNull() // sin kbps anunciados no hay con qué comparar
  })

  it('un FLAC muy liviano y un WAV que no pesa lo que tiene que pesar son dudosos', () => {
    // FLAC de 16 bits y 44,1 kHz: sin comprimir son 1411 kbps; la música real medida va de 442 a 1090
    expect(dudaDe(de('flac', 900, 240, { hz: 44100, bits: 16 }))).toBeNull()
    expect(dudaDe(de('flac', 450, 240, { hz: 44100, bits: 16 }))).toBeNull() // un tema tranquilo
    expect(dudaDe(de('flac', 300, 240, { hz: 44100, bits: 16 }))).toBe('liviano')
    expect(dudaDe(de('flac', 300, 240))).toBe('liviano') // sin frecuencia ni bits: se supone el de CD
    // de 24 bits y 96 kHz son 4608: con 900 está cortado
    expect(dudaDe(de('flac', 900, 240, { hz: 96000, bits: 24 }))).toBe('liviano')
    // un WAV no comprime
    expect(dudaDe(de('wav', 1411, 240, { hz: 44100, bits: 16 }))).toBeNull()
    expect(dudaDe(de('wav', 1000, 240, { hz: 44100, bits: 16 }))).toBe('liviano')
    expect(dudaDe(de('aiff', 1411, 240))).toBeNull()
    // sin duración no se sabe
    expect(dudaDe({ ext: 'flac', peso: 1_000_000, duracion: null, kbps: null, hz: null, bits: null })).toBeNull()
  })

  it('un sin pérdida a 48 kHz y 16 bits (o a 32 kHz) casi siempre es el audio de un video', () => {
    expect(dudaDe(de('wav', 1536, 240, { hz: 48000, bits: 16 }))).toBe('deVideo')
    expect(dudaDe(de('flac', 950, 240, { hz: 48000, bits: 16 }))).toBe('deVideo')
    expect(dudaDe(de('flac', 950, 240, { hz: 48000 }))).toBe('deVideo') // sin bits: se supone 16
    expect(dudaDe(de('flac', 600, 240, { hz: 32000, bits: 16 }))).toBe('deVideo')
    // un WAV que no anuncia la frecuencia la dice con su peso: 1536 kbps = 48 kHz y 16 bits
    expect(dudaDe(de('wav', 1536, 240))).toBe('deVideo')
    expect(dudaDe(de('wav', 1411, 240))).toBeNull()
    // 48 kHz y 24 bits es de estudio: bien (0 de 6 medidos estaban mal)
    expect(dudaDe(de('wav', 2304, 240, { hz: 48000, bits: 24 }))).toBeNull()
    expect(dudaDe(de('wav', 2304, 240))).toBeNull()
    expect(dudaDe(de('flac', 2900, 240, { hz: 96000, bits: 24 }))).toBeNull()
    // un MP3 a 48 kHz no dice nada
    expect(dudaDe(de('mp3', 320, 240, { kbps: 320, hz: 48000 }))).toBeNull()
  })

  it('la nota que le daría PAILA si el archivo es lo que dice', () => {
    expect(notaAnticipada(de('flac', 900, 240, { hz: 44100, bits: 16 }))).toBe('A')
    expect(notaAnticipada(de('flac', 2900, 240, { hz: 96000, bits: 24 }))).toBe('A+')
    expect(notaAnticipada(de('wav', 1411, 240))).toBe('A')
    expect(notaAnticipada(de('mp3', 320, 240, { kbps: 320 }))).toBe('B')
    expect(notaAnticipada(de('mp3', 256, 240, { kbps: 256 }))).toBe('B')
    expect(notaAnticipada(de('mp3', 192, 240, { kbps: 192 }))).toBe('C')
    expect(notaAnticipada(de('mp3', 128, 240, { kbps: 128 }))).toBe('D')
    expect(notaAnticipada(de('mp3', 96, 240, { kbps: 96 }))).toBe('F')
    // el «320» que pesa como un 192 es un C, no un B
    expect(notaAnticipada(de('mp3', 192, 240, { kbps: 320 }))).toBe('C')
    expect(notaAnticipada(de('mp3', 150, 240, { kbps: 320 }))).toBe('F') // menos del 60 %: cortado
    // un formato que rinde más que el MP3 vale más: un Opus de 160 es un B
    expect(notaAnticipada(de('opus', 160, 240, { kbps: 160 }))).toBe('B')
    expect(notaAnticipada(de('m4a', 256, 240, { kbps: 256 }))).toBe('B')
    // con una duda, la nota que suele salir
    expect(notaAnticipada(de('wav', 1536, 240, { hz: 48000, bits: 16 }))).toBe('D')
    expect(notaAnticipada(de('flac', 300, 240))).toBe('F')
    // la duda que dijo sockseek manda sobre la cuenta de acá
    expect(notaAnticipada({ ...de('flac', 900, 240), duda: 'deVideo' })).toBe('D')
    // sin datos no se anticipa nada
    expect(notaAnticipada({ ext: 'mp3', peso: null, duracion: null, kbps: null, hz: null, bits: null })).toBeNull()
    expect(notaAnticipada({ ext: null, peso: 1, duracion: 1, kbps: 320, hz: null, bits: null })).toBeNull()
    expect(sinPerdida('FLAC')).toBe(true)
    expect(sinPerdida('mp3')).toBe(false)
  })

  it('lo anunciado contra lo que midió PAILA: ¿era lo que decía?', () => {
    expect(cumplio('B', { nota: 'B', motivo: null })).toBe('buena')
    expect(cumplio('A', { nota: 'A', motivo: null })).toBe('buena')
    // miente, con cualquier nota anticipada
    expect(cumplio('B', { nota: 'F', motivo: 'inflado' })).toBe('trucha')
    expect(cumplio(null, { nota: 'D', motivo: 'sinPerdidaFalso' })).toBe('trucha')
    // un FLAC anunciado bien que mide C (dos escalones menos) no era lo que decía, aunque no llegue a "falso"
    expect(cumplio('A', { nota: 'C', motivo: 'peorQuePedido' })).toBe('trucha')
    expect(cumplio('A', { nota: 'B', motivo: null })).toBe('buena') // un escalón: "como fue grabado"
    // un MP3 de 128 honesto que no llega a lo pedido no es culpa del usuario
    expect(cumplio('D', { nota: 'D', motivo: 'peorQuePedido' })).toBe('buena')
    // ni que no sea mejor que tu copia, ni que sea otra versión
    expect(cumplio('B', { nota: 'B', motivo: 'noEsMejor' })).toBe('buena')
    expect(cumplio('B', { nota: 'B', motivo: 'otraVersion' })).toBe('buena')
    expect(cumplio('B', { nota: 'B', motivo: 'danado' })).toBe('danada')
    // lo que ya se anticipaba malo y salió malo no es una mentira
    expect(cumplio('D', { nota: 'F', motivo: 'peorQuePedido' })).toBe('buena')
  })
})

describe('NAPIA le pide a sockseek que use esos datos', () => {
  const args = (datos?: boolean, notas?: string) => buildArgs({ csvPath: 'lista.csv', outputDir: null, options: { calidad: 'buena', sacarRemaster: true, primeros: null, saltearTenes: false }, freno: true, datos, notas })

  it('solo el sockseek 3.1.0-napia.3 (o más nuevo) lo entiende; los demás no arrancarían con esas opciones', () => {
    expect(aceptaDatos('3.1.0-napia.3')).toBe(true)
    expect(aceptaDatos('3.1.0-napia.4')).toBe(true)
    expect(aceptaDatos('3.1.1-napia.1')).toBe(true)
    expect(aceptaDatos('3.1.0-napia.2')).toBe(false) // el de PAILA 1.0.9
    expect(aceptaDatos('3.1.0')).toBe(false)
    expect(aceptaDatos('4.0.0-beta.7-napia.1')).toBe(false)
    expect(aceptaDatos(null)).toBe(false)
  })

  it('con ese sockseek: revisar lo anunciado, descartar lo que dura muy distinto y las notas de usuarios; con otro, nada', () => {
    const con = args(true, 'C:/datos/fuentes-notas.txt')
    expect(con).toEqual(expect.arrayContaining(['--announced-check']))
    expect(con.slice(con.indexOf('--length-tol'), con.indexOf('--length-tol') + 2)).toEqual(['--length-tol', String(DURACION_MAX)])
    expect(con.slice(con.indexOf('--user-notes'), con.indexOf('--user-notes') + 2)).toEqual(['--user-notes', 'C:/datos/fuentes-notas.txt'])
    expect(args(true)).not.toContain('--user-notes')
    for (const o of [...DATOS, '--user-notes']) { expect(args(false, 'x.txt')).not.toContain(o); expect(args()).not.toContain(o) }
    // 30 s: el remix de «Besame» (101 s más) queda afuera y «Anabel» (18 s más) entra
    expect(DURACION_MAX).toBeGreaterThan(18)
    expect(DURACION_MAX).toBeLessThan(101)
  })
})

describe('lo que anunciaba cada archivo que empieza a bajar', () => {
  const empezar = (p: Progress, data: Record<string, unknown>) => p.stdout(JSON.stringify({ type: 'download_start', data: { artist: 'A', title: 'Tema', username: 'ana', filename: 'x\\A - Tema.mp3', ...data } }))

  it('el sockseek nuevo lo dice todo: queda en el tema con la nota que se espera', () => {
    const p = new Progress([{ artist: 'A', title: 'Tema' }])
    empezar(p, { size: 9_600_000, extension: 'mp3', bitRate: 320, length: 240, sampleRate: 44100, bitDepth: null, vbr: false, freeSlot: true, uploadSpeed: 850_000, queueLength: 0, doubt: null })
    const t = p.tracks[0]
    expect(t.anuncio).toEqual({ ext: 'mp3', peso: 9_600_000, duracion: 240, kbps: 320, hz: 44100, bits: null, libre: true, velocidad: 850_000, cola: 0, duda: null })
    expect(t.notaAnticipada).toBe('B')
  })

  it('lo dudoso que igual se bajó (no había otra cosa) queda dicho', () => {
    const p = new Progress([{ artist: 'A', title: 'Tema' }])
    empezar(p, { size: 46_080_000, extension: 'wav', length: 240, sampleRate: 48000, bitDepth: 16, freeSlot: false, queueLength: 12, doubt: 'videoRate' })
    expect(p.tracks[0].anuncio).toMatchObject({ duda: 'deVideo', libre: false, cola: 12 })
    expect(p.tracks[0].notaAnticipada).toBe('D')
    expect(anuncioDe({ extension: 'mp3', size: 100, doubt: 'truncated' }).duda).toBe('cortado')
    expect(anuncioDe({ extension: 'flac', size: 100, doubt: 'light' }).duda).toBe('liviano')
  })

  it('un sockseek más viejo solo dice el peso y la extensión: no se inventa una nota para un MP3, y no se rompe', () => {
    const p = new Progress([{ artist: 'A', title: 'Tema' }])
    empezar(p, { size: 9_600_000, extension: 'mp3' })
    expect(p.tracks[0].anuncio).toMatchObject({ ext: 'mp3', peso: 9_600_000, duracion: null, kbps: null, libre: null, duda: null })
    expect(p.tracks[0].notaAnticipada).toBeNull()
    expect(p.tracks[0].fuente).toBe('ana')
  })

  it('cuenta cuánto tardó en bajar, y empieza de nuevo con cada fuente', async () => {
    const p = new Progress([{ artist: 'A', title: 'Tema' }])
    empezar(p, { size: 1000, extension: 'mp3' })
    expect(p.tracks[0].msBajada).toBeNull()
    await new Promise((r) => setTimeout(r, 30))
    p.stdout(JSON.stringify({ type: 'track_state', data: { artist: 'A', title: 'Tema', lifecycleState: 'Terminal', terminalOutcome: 'Succeeded', downloadPath: 'C:/x/A - Tema.mp3' } }))
    expect(p.tracks[0].msBajada).toBeGreaterThanOrEqual(20)
    expect(p.tracks[0].msBajada).toBeLessThan(5000)
  })
})

describe('en la pantalla', () => {
  const tema = (x: Partial<TrackProgress>): TrackProgress => ({ artist: 'A', title: 'Tema', state: 'bajando', percent: 10, ...x } as TrackProgress)
  const anuncio = { ext: 'mp3', peso: 9_600_000, duracion: 240, kbps: 320, hz: 44100, bits: null, libre: true, velocidad: null, cola: 0, duda: null }

  it('del tema que está bajando: lo que anunciaba y la nota que se espera', () => {
    expect(subAnuncio(tema({ anuncio, notaAnticipada: 'B' }))).toBe('MP3 · 320 kbps · se espera nota B')
    expect(subAnuncio(tema({ anuncio: { ...anuncio, ext: 'flac', kbps: null }, notaAnticipada: 'A' }))).toBe('FLAC · se espera nota A')
    // lo dudoso que igual se baja: se dice por qué, y que no había otra
    expect(subAnuncio(tema({ anuncio: { ...anuncio, ext: 'wav', duda: 'deVideo' }, notaAnticipada: 'D' }))).toMatch(/^WAV · .*video.*no había otra copia/)
    // sin datos (un sockseek viejo), o cuando ya no está bajando, nada
    expect(subAnuncio(tema({ anuncio: { ...anuncio, kbps: null }, notaAnticipada: null }))).toBe('')
    expect(subAnuncio(tema({}))).toBe('')
    expect(subAnuncio(tema({ state: 'bajado', anuncio, notaAnticipada: 'B' }))).toBe('')
  })

  it('lo que NAPIA aprendió de los usuarios, sin nombres; nada hasta que le bajó a alguno', () => {
    expect(fraseFuentes(null)).toBe('')
    expect(fraseFuentes({ conocidos: 0, preferidos: 0, dudosos: 0, vetados: 0 })).toBe('')
    expect(fraseFuentes({ conocidos: 1, preferidos: 0, dudosos: 0, vetados: 0 })).toBe('NAPIA ya le bajó a 1 usuario de Soulseek.')
    expect(fraseFuentes({ conocidos: 42, preferidos: 18, dudosos: 5, vetados: 1 })).toBe('NAPIA ya le bajó a 42 usuarios de Soulseek: a 18 los busca primero (entregaron bien), a 5 los deja para el final (truchos o muy lentos) y a 1 no le baja más (solo truchos).')
    expect(tipFuentes()).toMatch(/no se manda a ningún lado/)
  })
})
