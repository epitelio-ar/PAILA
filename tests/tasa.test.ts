// Los kbps del sonido, y cuándo no se le cree a lo que el archivo dice (core/tasa.ts): la regla sola, con números. Con archivos
// armados de verdad: tests/tasa-archivos.test.ts.
import { describe, expect, it } from 'vitest'
import { FALTA, hayQueContar, loDicho, loQueDura, loQueVale, SOBRA, type Dicho } from '@paila/core/tasa'
import type { Sonda } from '@paila/core/sonda'

const sonido = (bit_rate: number | null, extra: Record<string, unknown> = {}) => ({ codec_type: 'audio', codec_name: 'aac', duration: '200', ...(bit_rate ? { bit_rate: String(bit_rate) } : {}), ...extra })
/** Lo que contestaría ffprobe de un archivo de `mb` megas con esas pistas (la primera de sonido es la que se mira). */
const dicho = (mb: number, streams: Record<string, unknown>[], partido = false): Dicho => {
  const j = { format: { size: String(mb * 1e6), duration: '200', bit_rate: String((mb * 8e6) / 200) }, streams } as Sonda
  return loDicho(j, j.streams!.find((x) => x.codec_type === 'audio')!, partido)
}
const tapa = { codec_type: 'video', codec_name: 'mjpeg' }

describe('cuándo hay que contar los paquetes', () => {
  it('lo de siempre no se cuenta: el dato de la pista entra en el archivo', () => {
    // 200 s a 128 kbps son 3,2 MB
    expect(hayQueContar(dicho(3.25, [sonido(128_000)]))).toBe(false)
    expect(loQueVale(dicho(3.25, [sonido(128_000)]), null)).toBe(128)
    // con una tapa que pesa casi tanto como el sonido, tampoco
    expect(hayQueContar(dicho(6, [sonido(128_000), tapa]))).toBe(false)
    // el redondeo del envase (el dato apenas por arriba de lo que pesa el archivo) no es una contradicción
    expect(hayQueContar(dicho(3.2, [sonido(128_600)]))).toBe(false)
  })
  it('un dato que el archivo no puede tener, por poco o por mucho, sí', () => {
    // el M4A en pedazos: dice 3 kbps y pesa como uno de 130
    expect(hayQueContar(dicho(3.25, [sonido(2_774)]))).toBe(true)
    // dice 320 y el archivo entero no llega a 130
    expect(hayQueContar(dicho(3.25, [sonido(320_000)]))).toBe(true)
    // una tapa que pesa más que el sonido: de afuera no se distingue de un dato falso, y se cuenta
    expect(hayQueContar(dicho(24, [sonido(320_000), tapa]))).toBe(true)
  })
  it('los márgenes son los que dice la regla: 2 % por arriba de lo que pesa, la mitad por abajo', () => {
    // 3,2 MB en 200 s son 128.000 justos
    const con = (bps: number) => hayQueContar(dicho(3.2, [sonido(bps)]))
    expect([SOBRA, FALTA]).toEqual([1.02, 0.5])
    expect([con(128_000 * 1.019), con(128_000 * 1.021), con(128_000 * 1.2)]).toEqual([false, true, true])
    expect([con(128_000 * 0.51), con(128_000 * 0.49)]).toEqual([false, true])
  })
  it('el video que declara cuánto pesa se descuenta: un MP4 con video no se lee entero para nada', () => {
    const video = { codec_type: 'video', codec_name: 'h264', bit_rate: '2000000', duration: '200' }
    expect(hayQueContar(dicho(53.4, [video, sonido(128_000)]))).toBe(false)
    // y si descontado el video el dato del sonido no entra, sí
    expect(hayQueContar(dicho(53.4, [video, sonido(600_000)]))).toBe(true)
  })
  it('sin dato de la pista: solo si es con pérdida y el archivo trae algo más que ese sonido', () => {
    const opus = (extra = {}) => sonido(null, { codec_name: 'opus', ...extra })
    expect(hayQueContar(dicho(3.25, [opus()]))).toBe(false)
    expect(hayQueContar(dicho(3.25, [opus(), tapa]))).toBe(true)
    expect(hayQueContar(dicho(60, [{ codec_type: 'video', codec_name: 'vp9' }, opus()]))).toBe(true)
    // un FLAC con tapa no: ahí los kbps no deciden nada y habría que leer la biblioteca entera
    expect(hayQueContar(dicho(30, [sonido(null, { codec_name: 'flac' }), tapa]))).toBe(false)
    expect(loQueVale(dicho(30, [sonido(null, { codec_name: 'flac' }), tapa]), null)).toBe(1200)
  })
})

describe('cuando se sabe que el dato de la pista no mide el sonido, se cuenta siempre', () => {
  it('un M4A partido en pedazos: aunque el dato «quepa» en el archivo (75 donde hay 128)', () => {
    const d = dicho(3.25, [sonido(75_000)], true)
    expect(dicho(3.25, [sonido(75_000)]).noVale).toBeNull()
    expect(hayQueContar(dicho(3.25, [sonido(75_000)]))).toBe(false) // por peso solo, se escapaba
    expect([d.noVale, hayQueContar(d)]).toEqual(['partido', true])
    expect(loQueVale(d, { bytes: 3_200_000, segundos: 200 })).toBe(128)
    // y aunque lo contado dé casi lo mismo que lo dicho, vale lo contado: ese dato no se usa nunca
    expect(loQueVale(dicho(3.25, [sonido(127_000)], true), { bytes: 3_200_000, segundos: 200 })).toBe(128)
    // el mismo dato en un M4A común se respeta
    expect(loQueVale(dicho(3.25, [sonido(127_000), tapa]), { bytes: 3_200_000, segundos: 200 })).toBe(127)
  })
  it('Vorbis: lo que declara es lo que se le pidió al codificador; vale el promedio, sea menor o mayor', () => {
    const vorbis = (bps: number | null) => dicho(3.25, [sonido(bps, { codec_name: 'vorbis' })])
    expect([vorbis(160_000).noVale, vorbis(100_000).noVale, vorbis(null).noVale]).toEqual(['nominal', 'nominal', 'nominal'])
    expect([vorbis(160_000), vorbis(100_000), vorbis(null)].map(hayQueContar)).toEqual([true, true, true])
    expect(loQueVale(vorbis(160_000), { bytes: 3_200_000, segundos: 200 })).toBe(128)
    expect(loQueVale(vorbis(100_000), { bytes: 3_200_000, segundos: 200 })).toBe(128)
    expect(loQueVale(vorbis(129_000), { bytes: 3_200_000, segundos: 200 })).toBe(128)
  })
  it('un MP3 no puede promediar más de 320 ni menos de 32 (160 y 8 si es de 24 kHz o menos): si lo dice, miente su encabezado', () => {
    const mp3 = (bps: number, hz: number, mb = (bps * 200) / 8e6) => dicho(mb, [sonido(bps, { codec_name: 'mp3', sample_rate: String(hz) })])
    // el archivo cierra con lo que dice (pesa justo eso): por peso no se notaría
    expect([mp3(326_262, 44100), mp3(320_000, 44100), mp3(31_000, 44100), mp3(32_000, 48000)].map((d) => d.noVale)).toEqual(['imposible', null, 'imposible', null])
    expect([mp3(170_000, 22050), mp3(160_000, 24000), mp3(7_000, 16000), mp3(24_000, 22050)].map((d) => d.noVale)).toEqual(['imposible', null, 'imposible', null])
    expect(hayQueContar(mp3(326_262, 44100))).toBe(true)
    expect(loQueVale(mp3(326_262, 44100), { bytes: 307_500, segundos: 30 })).toBe(82)
    // otro formato con ese número no tiene ese tope
    expect(dicho(8.2, [sonido(326_262)]).noVale).toBeNull()
  })
  it('si no se pudo contar por el archivo mismo: el dato que no vale no se usa, queda lo que pesa el archivo', () => {
    expect(loQueVale(dicho(3.25, [sonido(2_774)], true), null)).toBe(130)
    expect(loQueVale(dicho(3.25, [sonido(160_000, { codec_name: 'vorbis' })]), null)).toBe(130)
    // con una tapa adentro no hay mejor dato que ese
    expect(loQueVale(dicho(6, [sonido(75_000), tapa], true), null)).toBe(240)
  })
})

describe('cuánto dura', () => {
  const d = dicho(3.25, [sonido(128_000)])
  it('lo que dice el archivo; si se contó MENOS sonido, también (así se reconoce un tema cortado)', () => {
    expect(loQueDura(d, null)).toBe(200)
    expect(loQueDura(d, { bytes: 1, segundos: 100 })).toBe(200)
    expect(loQueDura(d, { bytes: 1, segundos: 199.9 })).toBe(200)
  })
  it('si se contó MÁS sonido del que dice, vale lo contado; los rellenos del principio y del final no cuentan', () => {
    expect(loQueDura(d, { bytes: 1, segundos: 800 })).toBe(800)
    expect(loQueDura(d, { bytes: 1, segundos: 200.3 })).toBe(200)
    expect(loQueDura(d, { bytes: 1, segundos: 203 })).toBe(200) // menos del 2 %
    expect(loQueDura(d, { bytes: 1, segundos: 205 })).toBe(205)
    // un tema de 2 s con medio segundo de más: es más del 2 %, pero no llega al medio segundo de margen
    const corto = loDicho({ format: { size: '32000', duration: '2' }, streams: [sonido(128_000, { duration: '2' })] } as Sonda, sonido(128_000, { duration: '2' }))
    expect(loQueDura(corto, { bytes: 1, segundos: 2.4 })).toBe(2)
    expect(loQueDura(corto, { bytes: 1, segundos: 2.6 })).toBe(2.6)
  })
  it('si el archivo no dice cuánto dura, lo contado', () => {
    const sinDuracion = loDicho({ format: {}, streams: [{ codec_type: 'audio', codec_name: 'aac' }] } as Sonda, { codec_type: 'audio', codec_name: 'aac' })
    expect(loQueDura(sinDuracion, { bytes: 1, segundos: 61.2 })).toBe(61.2)
    expect(loQueDura(sinDuracion, null)).toBeNull()
  })
})

describe('qué vale después de contar', () => {
  it('lo contado manda cuando contradice lo dicho', () => {
    expect(loQueVale(dicho(3.25, [sonido(2_774)]), { bytes: 3_200_000, segundos: 200 })).toBe(128)
    // sin dato de la pista, un Opus con una tapa enorme: lo del sonido, no lo del archivo
    expect(loQueVale(dicho(6, [sonido(null, { codec_name: 'opus' }), tapa]), { bytes: 3_200_000, segundos: 200 })).toBe(128)
  })
  it('si lo contado coincide con lo dicho, queda lo dicho tal cual: un 320 con una tapa enorme sigue siendo 320', () => {
    expect(loQueVale(dicho(24, [sonido(320_000), tapa]), { bytes: 7_985_000, segundos: 200 })).toBe(320)
  })
  it('lo contado va sobre lo que dura el sonido que hay: un archivo que dice durar cuatro veces más (o uno cortado) conserva sus kbps', () => {
    const j = { format: { size: '3200000', duration: '800', bit_rate: '32000' }, streams: [sonido(128_000, { duration: '800', codec_name: 'mp3' })] } as Sonda
    const d = loDicho(j, j.streams![0])
    expect(hayQueContar(d)).toBe(true)
    expect(loQueVale(d, { bytes: 3_199_000, segundos: 200.02 })).toBe(128)
  })
  it('si había que contar por las dudas (el dato podía valer) y el archivo no se dejó, queda lo dicho', () => {
    expect(loQueVale(dicho(3.25, [sonido(320_000)]), null)).toBe(320)
    expect(loQueVale(dicho(3.25, [sonido(2_774)]), null)).toBe(3)
    expect(loQueVale(dicho(3.25, [sonido(2_774)]), { bytes: 0, segundos: null })).toBe(3)
  })
})
