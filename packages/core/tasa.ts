// Cuántos kbps tiene el sonido de un archivo, y cuándo NO se le cree a lo que el archivo dice de sí mismo (1.1.15).
// ffprobe da tres datos: los kbps que declara la pista de sonido, cuánto pesa el archivo entero y cuánto dura. Hasta la 1.1.14 se le
// creía al primero sin mirar nada más. Hay casos en que ese dato no es una medida del sonido, y se saben con certeza:
// - `partido`: un MP4/M4A partido en pedazos (los de YouTube y otros servicios; core/mp4-partido.ts lo reconoce por su estructura).
//   ffprobe 6.1 hace la cuenta con el primer pedazo solo dividido por lo que dura el tema entero: da 3 kbps donde hay 130 (nota F),
//   o 75 donde hay 128, según cómo caigan los pedazos. No hay error «chico»: ahí el dato no se usa nunca;
// - `nominal`: Vorbis declara la tasa que se le pidió al codificador, no la que salió. Se muestra siempre el promedio real;
// - `imposible`: un MP3 no puede promediar más de 320 kbps ni menos de 32 (160 y 8 si es de 24 kHz o menos): son su cuadro más
//   grande y el más chico. Si dice otra cosa, lo que miente es su encabezado (el «Xing», con otra cantidad de cuadros que la que
//   hay), y con él la duración. Un Xing que miente y deja el promedio dentro de lo posible no se distingue sin leer el archivo
//   entero: ese queda como lo dice.
// En esos tres se CUENTAN los paquetes del sonido (core/sonda.ts, `contarSonido`: lee el archivo entero sin decodificar) y vale lo
// contado. Además, como red de seguridad para lo que todavía no se conoce, también se cuenta cuando el dato de la pista no cabe en
// el archivo (más de lo que pesa, descontado lo que declaran las otras pistas; o menos de la mitad: o hay una tapa o un video que
// pesan más que el sonido, o el dato es falso) y cuando la pista no declara nada y el archivo trae algo más que ese sonido (Opus con
// tapa, WebM con video: antes se usaba el peso del archivo entero). Ahí, si lo contado coincide con lo declarado, queda lo declarado
// tal cual (un MP3 de 320 con una tapa enorme sigue siendo de 320).
// La duración: es lo que el archivo dice durar, y que haya MENOS sonido del que dice es justamente cómo se reconoce un tema cortado
// (core/carry.ts, el análisis): eso no se toca. Si hay MÁS sonido del que dice, lo que dice está mal y vale lo contado.
// Sin pérdida y sin dato de la pista (FLAC) queda el peso del archivo, como siempre: ahí los kbps no deciden la nota, y contar cada
// FLAC con tapa sería leer la biblioteca entera.
// Lo usa core/probe.ts. Tests: tests/tasa.test.ts (la regla) y tests/tasa-archivos.test.ts (con archivos armados).
import type { Pista, Sonda } from './sonda'

/** Cuánto puede pasarse el dato de la pista de lo que pesa el archivo (redondeos del envase) antes de ser imposible. */
export const SOBRA = 1.02
/** Y por debajo de qué parte del archivo hay que contar: más de la mitad no sería este sonido. */
export const FALTA = 0.5
/** Hasta cuánto se apartan lo contado y lo declarado siendo el mismo dato. */
const IGUAL = 0.02
/** Cuánto más sonido del declarado tiene que haber para que la duración declarada esté mal (los rellenos del principio y del final no). */
const MAS_LARGO = { parte: 0.02, segundos: 0.5 }

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null }
const CON_PERDIDA = /^(mp[123]|aac|vorbis|opus|wma(?!lossless)|ac3|eac3|dts|amr|speex)/
/** Entre qué promedios puede estar un MP3, en bits por segundo: su cuadro más chico y el más grande. */
const cabeMp3 = (bps: number, hz: number | null) => (hz != null && hz <= 24000 ? bps >= 8_000 && bps <= 160_000 : bps >= 32_000 && bps <= 320_000)

/** Por qué el dato de la pista no es una medida del sonido (ver arriba). */
export type NoVale = 'partido' | 'nominal' | 'imposible'

/** Lo que el archivo dice de su sonido, en bits por segundo. */
export interface Dicho {
  /** Lo que declara la pista de sonido. */
  pista: number | null
  /** Lo que puede pesar como mucho ese sonido: el archivo entero menos lo que declaran las otras pistas, por cada segundo de sonido. */
  techo: number | null
  /** El archivo entero por cada segundo: lo que se usa si no hay ningún otro dato. */
  archivo: number | null
  /** ¿Trae otras pistas (una tapa, un video, otro sonido)? */
  otras: boolean
  conPerdida: boolean
  /** Si se sabe con certeza que el dato de la pista no mide el sonido, por qué. */
  noVale: NoVale | null
  /** Cuánto dice durar, en segundos. */
  duracion: number | null
}

/** Lo contado paquete por paquete (core/sonda.ts). */
export interface Contado { bytes: number; segundos: number | null }

/** Lo que dice la respuesta de ffprobe (con todas las pistas) de la primera pista de sonido. `partido`: es un MP4 en pedazos. */
export function loDicho(j: Sonda, s: Pista, partido = false): Dicho {
  const f = j.format ?? {}, duracion = num(s.duration) ?? num(f.duration), pesa = num(f.size), pista = num(s.bit_rate)
  const otras = (j.streams ?? []).filter((x) => x !== s)
  const archivo = pesa && duracion ? (pesa * 8) / duracion : num(f.bit_rate)
  // lo que declaran las otras pistas (el video de un MP4), en bytes; la tapa no declara nada
  const ajeno = otras.reduce((n, x) => n + ((num(x.bit_rate) ?? 0) * (num(x.duration) ?? 0)) / 8, 0)
  const techo = pesa && duracion && ajeno < pesa ? ((pesa - ajeno) * 8) / duracion : archivo
  const codec = s.codec_name ?? ''
  const noVale: NoVale | null = partido ? 'partido' : codec === 'vorbis' ? 'nominal'
    : codec === 'mp3' && pista != null && !cabeMp3(pista, num(s.sample_rate)) ? 'imposible' : null
  return { pista, techo, archivo, otras: otras.length > 0, conPerdida: CON_PERDIDA.test(codec), noVale, duracion }
}

/** ¿Hay que contar los paquetes para saber los kbps? Si el dato no vale, siempre; si no, solo si no cierra con lo que pesa el archivo. */
export function hayQueContar(d: Dicho): boolean {
  if (d.noVale) return true
  if (d.pista == null) return d.conPerdida && d.otras && d.archivo != null
  return d.techo != null && (d.pista > d.techo * SOBRA || d.pista < d.techo * FALTA)
}

/**
 * Los kbps que valen. Con lo contado (va sobre el sonido que hay, no sobre lo que el archivo dice durar): eso, salvo que coincida
 * con un dato que puede valer. Sin contar (`null`: no hizo falta, o el archivo mismo no se dejó contar): lo dicho; y si lo dicho no
 * vale, lo que pesa el archivo, que es lo que se usa cuando la pista no declara nada.
 */
export function loQueVale(d: Dicho, contado: Contado | null): number | null {
  let bps = d.noVale === 'partido' || d.noVale === 'nominal' ? d.techo ?? d.archivo : d.pista ?? d.archivo
  if (contado?.segundos && contado.bytes > 0) {
    const c = (contado.bytes * 8) / contado.segundos
    bps = d.pista != null && !d.noVale && Math.abs(c - d.pista) <= d.pista * IGUAL ? d.pista : c
  }
  return bps ? Math.round(bps / 1000) : null
}

/** Cuánto dura: lo que dice el archivo, salvo que se haya contado más sonido que eso (nunca menos: sería tapar un tema cortado). */
export function loQueDura(d: Dicho, contado: Contado | null): number | null {
  const c = contado?.segundos ?? null
  if (c == null || d.duracion == null) return d.duracion ?? c
  return c > d.duracion * (1 + MAS_LARGO.parte) && c - d.duracion > MAS_LARGO.segundos ? c : d.duracion
}
