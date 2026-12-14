// NAPIA usa los datos de cada resultado de Soulseek (DECISIONES 09/12). Cada usuario anuncia de cada archivo el formato, el
// peso, la duración, los kbps, la frecuencia y los bits. Con eso, antes de bajar nada:
// - se anticipa la nota que le daría PAILA si el archivo es lo que dice (`notaAnticipada`: las mismas reglas que
//   core/analysis/grade.ts, sin el sonido);
// - se ve lo que no cierra (`dudaDe`): un «320» que pesa como un 192 vale 192 (`kbpsEfectivos`), y lo que pesa muchísimo menos
//   de lo que dice, o un sin pérdida con frecuencia de video, es dudoso.
// La elección la hace sockseek, que es quien ve todos los resultados: estas mismas cuentas están en su parche
// (apps/napia/sockseek-freno, AnnouncedData.cs, con --announced-check) y sus tests usan los mismos números que
// tests/napia-anuncio.test.ts. Acá sirven para mostrar la nota esperada, y para comparar después lo anunciado con lo que midió
// PAILA (`cumplio`): de ahí NAPIA aprende qué usuario reparte truchos (fama.ts).
// Lo que NO se puede ver antes de bajar: un MP3 de 128 pasado a 320 pesa igual que un 320 de verdad (medido el 11/12 en la
// biblioteca del autor: 198 de 2.138 MP3 de 320 eran inflados y todos pesaban lo que decían). Eso lo sigue viendo la revisión
// al llegar (calidad.ts) y la muestra mientras baja (muestra.ts); lo nuevo es que el usuario queda anotado.
// Los números salen de 4.583 archivos con nota de esa biblioteca (docs/pruebas/2026-12-11-napia-sin-truchos.md).
import type { Grade } from '../analysis/grade'
import type { Anuncio, Duda, MotivoTrucho } from '@paila/shared/napia'

const ORDEN: Grade[] = ['F', 'D', 'C', 'B', 'A', 'A+']
const PCM = new Set(['wav', 'aiff', 'aif'])
const EMPAQUETADO = new Set(['flac', 'alac', 'ape', 'wv'])
/** Un formato sin pérdida, por la extensión (lo único que se sabe antes de bajar). */
export const sinPerdida = (ext: string | null | undefined) => { const e = (ext ?? '').toLowerCase(); return PCM.has(e) || EMPAQUETADO.has(e) }

/** Un MP3 que anuncia más de lo que deja su peso vale lo que deja su peso (con un 10 % de aire: la duración viene en segundos enteros). */
export const AIRE = 0.9
/** Con pérdida: pesa menos del 60 % de lo que dice. Está cortado o mal anunciado. */
export const CORTADO = 0.6
/** FLAC y parecidos: menos del 28 % de lo que pesa sin comprimir (la música real medida va de 31 % a 77 %). */
export const LIVIANO = 0.28
/** WAV y AIFF no comprimen: menos del 90 % es un archivo cortado (o mono). */
export const LIVIANO_PCM = 0.9

/** Los kbps que dan el peso y la duración, o null si falta alguno. */
export const kbpsMedidos = (peso: number | null | undefined, duracion: number | null | undefined): number | null =>
  peso && peso > 0 && duracion && duracion > 0 ? Math.round((peso * 8) / 1000 / duracion) : null

const NORMALES = [96, 112, 128, 160, 192, 224, 256, 320]
/** Un valor medido a menos del 4 % de uno de los de siempre es ese (318 → 320). */
const redondear = (k: number) => NORMALES.find((n) => Math.abs(k - n) <= n * 0.04) ?? k

/**
 * Los kbps que cuentan. Sin pérdida: los anunciados. Con pérdida: los anunciados, salvo que el archivo sea muy liviano para eso
 * (un «320» que pesa como un 192 es un 192); sin kbps anunciados, los que da el peso.
 */
export function kbpsEfectivos(a: Pick<Anuncio, 'ext' | 'peso' | 'duracion' | 'kbps'>): number | null {
  const anunciados = a.kbps && a.kbps > 0 ? a.kbps : null
  if (sinPerdida(a.ext)) return anunciados
  const medidos = kbpsMedidos(a.peso, a.duracion)
  if (medidos == null) return anunciados
  if (anunciados == null) return redondear(medidos)
  return medidos < anunciados * AIRE ? medidos : anunciados
}

/** Un WAV o AIFF no comprime: sus kbps dicen su frecuencia y sus bits (1411 = 44,1 kHz y 16 bits; 1536 = 48 kHz y 16 bits). */
function formatoPcm(medidos: number, bits: number | null): { hz: number | null; bits: number | null } {
  const formatos: [number, number][] = [[44100, 16], [48000, 16], [44100, 24], [48000, 24], [88200, 24], [96000, 24], [32000, 16]]
  for (const [hz, b] of formatos) {
    const crudo = (hz * b * 2) / 1000
    if ((bits == null || bits === b) && Math.abs(medidos - crudo) <= crudo * 0.01) return { hz, bits: b }
  }
  return { hz: null, bits }
}

/** Lo que no cierra en los datos anunciados, o null. Lo dudoso va al fondo: se baja solo si no hay otra cosa. */
export function dudaDe(a: Pick<Anuncio, 'ext' | 'peso' | 'duracion' | 'kbps' | 'hz' | 'bits'>): Duda | null {
  const ext = (a.ext ?? '').toLowerCase()
  const medidos = kbpsMedidos(a.peso, a.duracion)
  const pcm = PCM.has(ext)
  if (!pcm && !EMPAQUETADO.has(ext)) return medidos != null && a.kbps && a.kbps > 0 && medidos < a.kbps * CORTADO ? 'cortado' : null
  let hz = a.hz && a.hz > 0 ? a.hz : null
  let bits = a.bits && a.bits > 0 ? a.bits : null
  if (pcm && medidos != null && hz == null) ({ hz, bits } = formatoPcm(medidos, bits))
  if (medidos != null) {
    const crudo = ((hz ?? 44100) * (bits ?? 16) * 2) / 1000
    if (medidos < crudo * (pcm ? LIVIANO_PCM : LIVIANO)) return 'liviano'
  }
  if ((hz != null && hz <= 32000) || (hz === 48000 && (bits ?? 16) <= 16)) return 'deVideo'
  return null
}

// los mismos que core/analysis/grade.ts (EFFICIENCY): un formato más eficiente que el MP3 "vale" más kbps
const RINDE: Record<string, number> = { opus: 1.6, ogg: 1.25, m4a: 1.25, aac: 1.25 }

/**
 * La nota que le daría PAILA si el archivo es lo que dice. Sin pérdida: A (A+ si anuncia más de 48 kHz). Con pérdida, por los
 * kbps que cuentan: B desde 256, C desde 192, D hasta 97 y F de ahí para abajo. Con una duda, la nota que suele salir: `deVideo`
 * es D (82 de 97 WAV de 48 kHz y 16 bits medidos venían de un video) y un archivo cortado es F. null: no anuncia lo suficiente.
 */
export function notaAnticipada(a: Pick<Anuncio, 'ext' | 'peso' | 'duracion' | 'kbps' | 'hz' | 'bits'> & { duda?: Duda | null }): Grade | null {
  const ext = (a.ext ?? '').toLowerCase()
  if (!ext) return null
  const duda = a.duda === undefined ? dudaDe(a) : a.duda
  if (duda === 'cortado' || duda === 'liviano') return 'F'
  if (sinPerdida(ext)) return duda === 'deVideo' ? 'D' : (a.hz ?? 0) > 48000 ? 'A+' : 'A'
  const k = kbpsEfectivos(a)
  if (k == null) return null
  const vale = Math.min(320, Math.round(k * (RINDE[ext] ?? 1)))
  return vale >= 256 ? 'B' : vale >= 192 ? 'C' : vale > 96 ? 'D' : 'F'
}

/** Cómo le fue a un usuario con un archivo: de esto aprende la fama (fama.ts). */
export type Entrega = 'buena' | 'trucha' | 'danada'

/**
 * Lo anunciado contra lo que midió PAILA: ¿el archivo era lo que decía?
 * - `trucha`: miente (inflado, sin pérdida falso), o la nota real quedó dos escalones o más por debajo de la anticipada;
 * - `danada`: llegó roto (puede ser del usuario o del viaje: pesa menos que una trucha);
 * - `buena`: era lo que decía. Que no sea mejor que tu copia, que sea otra versión o que no llegue a la nota pedida no es culpa
 *   del usuario: su archivo era honesto.
 */
export function cumplio(anticipada: Grade | string | null | undefined, real: { nota: Grade | string; motivo: MotivoTrucho | null }): Entrega {
  if (real.motivo === 'inflado' || real.motivo === 'sinPerdidaFalso') return 'trucha'
  if (real.motivo === 'danado') return 'danada'
  const a = ORDEN.indexOf(anticipada as Grade), r = ORDEN.indexOf(real.nota as Grade)
  return a >= 0 && r >= 0 && a - r >= 2 ? 'trucha' : 'buena'
}

const DUDAS: Record<string, Duda> = { truncated: 'cortado', light: 'liviano', videoRate: 'deVideo' }
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)

/**
 * El anuncio de un aviso `download_start` de sockseek (desde 3.1.0-napia.3 trae los datos; uno más viejo solo el peso y la
 * extensión). La duda la dice sockseek (`doubt`); si no la dice, se calcula acá con las mismas cuentas.
 */
export function anuncioDe(d: Record<string, unknown>): Anuncio {
  const a = {
    ext: typeof d.extension === 'string' && d.extension ? d.extension.toLowerCase() : null,
    peso: num(d.size), duracion: num(d.length), kbps: num(d.bitRate), hz: num(d.sampleRate), bits: num(d.bitDepth),
    libre: typeof d.freeSlot === 'boolean' ? d.freeSlot : null, velocidad: num(d.uploadSpeed), cola: num(d.queueLength),
  }
  return { ...a, duda: typeof d.doubt === 'string' ? DUDAS[d.doubt] ?? null : dudaDe(a) }
}
