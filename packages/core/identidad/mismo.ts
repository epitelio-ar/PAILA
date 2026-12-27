// EL lugar que contesta «estos dos archivos, ¿son el mismo sonido?» (E179, paso 3), con su motivo en palabras. Lo usan Duplicados
// y Ordenar; nadie más decide por parecido (tests/identidad-un-solo-lugar.test.ts). Cuatro respuestas:
//   'identico'  el mismo audio, bit a bit. Es LO ÚNICO QUE PRUEBA que son el mismo.
//   'igual'     suenan igual y nada de lo que PAILA mide los contradice: NO se sabe si es la misma versión. La huella se saca del
//               audio pasado a mono y de los primeros dos minutos: no ve el paneo, ni una palabra tapada, ni otro final, y está
//               hecha para reconocer el tema aunque cambie el máster (medido en la revisión del 26/12 con audio fabricado).
//   'otra'      otra versión: una diferencia que se mide (una mono y la otra estéreo; dos lugares del mismo disco) o que el nombre
//               afirma sin que el sonido lo desmienta.
//   'nose'      lo demás. También lo que suena igual pero algo medido lo contradice (el volumen, el rango, los canales) o falta medir.
// El nombre es una pista: puede bajar la certeza, nunca subirla. Que a un nombre le FALTE una marca («Mono», «Live») no dice nada.
// Qué se hace con cada respuesta (qué se tilda sola y dónde) no se decide acá: core/identidad/grupo.ts, `TILDA_SOLA`.
// Lo que el dueño todavía no contestó (el remaster, el compilado, la que dura unos segundos más, el corte de «claramente igual»)
// cae en «no sé». Solo contesta: no mueve, no renombra y no tira nada.
import { DIFFERENT_SIM, bestAlignment, sameAudioLonger, sameLength, soundRelation, type Alignment } from '../soundmatch'
import { normalize, otraToma } from '../dupnames'
import { versionRe } from '../versionwords'
import { realAlbum } from '../albums'
import { loose } from '../names'
import type { ClaseCanales } from '@paila/shared/canales'
import { TOLERA_CANALES, otraMezcla } from './mezcla'
import { pista } from './disco'
import { T } from './identidad.textos'

/** Lo que se mira de cada archivo. Todo sale de la base: no se lee ningún archivo. */
export interface Tema {
  id: number; rel: string; artist: string | null; title: string | null; album: string | null; track: string | null; duration: number | null
  /** La huella exacta del audio, si vale para el archivo de hoy. */
  md5: string | null
  /** La huella del archivo entero, si se calculó (dos copias byte a byte). */
  sha?: string | null
  /** Mono, casi mono o estéreo, medido (shared/canales.ts); null = no se midió. */
  canales: ClaseCanales | null
  /** Lo medido, para ver si algo contradice a la huella: parecido entre canales (1 = mono; un archivo de un canal vale 1),
   *  volumen (LUFS) y rango de volumen (LRA). null = no se midió. */
  corr?: number | null; lufs?: number | null; lra?: number | null
  /** Su carpeta no está numerada: el número con que empieza el nombre no es una pista (core/identidad/disco.ts). */
  sinNumerar?: boolean
  /** Los códigos de grabación (ISRC) que trae el tag. */
  isrc: string[]
}
/** Lo que dice la huella acústica de un par. */
export interface Sonido {
  /** Suenan igual en todo lo que se superpone y duran lo mismo. */
  igual: boolean
  /** Suenan igual, pero uno dura unos segundos más. */
  masLargo: boolean
  /** Bits iguales de la huella, de 0 a 1. */
  sim: number
}
export type Respuesta = 'identico' | 'igual' | 'otra' | 'nose'
export interface Veredicto { r: Respuesta; motivo: string }

/**
 * Cuánto pueden diferir dos copias de la misma grabación en lo que PAILA mide. Medido con 8 temas y sus copias en MP3 320, MP3 128
 * y AAC 128 (revisión del 26/12): el volumen se movió hasta 0,7; el rango, hasta 0,6; los canales, hasta 0,009 (con más temas,
 * hasta 0,048). Un remaster, otra mezcla o un estéreo más ancho o más angosto movieron el volumen de 1,4 a 7,9, el rango hasta 8,5 y
 * los canales de 0,09 a 0,65.
 * Pasarse de acá no dice que sean otra versión (el mismo tema con otro nivel también se pasa): baja el caso a «no sé».
 */
export const TOLERA = { volumen: 1.5, rango: 1.5, canales: TOLERA_CANALES }

/**
 * Desde acá la huella dice «claramente igual». Sale de la música del dueño (el 5 % más bajo de 1.326 pares que suenan igual
 * queda debajo de 0,895; entre mono y estéreo del mismo disco el máximo fue 0,84): es un corte medido en una sola biblioteca.
 */
export const NITIDO = 0.9

/** Compara dos huellas buscando el mejor corrimiento en ±10 s. null: falta una huella o son muy cortas para decir algo. */
export function compararSonido(fa: Uint32Array | null, fb: Uint32Array | null, durA: number | null, durB: number | null): Sonido | null {
  if (!fa || !fb || fa.length < 80 || fb.length < 80) return null
  let best: Alignment | null = null
  for (let off = -80; off <= 80; off += 4) { const x = bestAlignment(fa, fb, off, 2); if (!best || x.matched > best.matched || (x.matched === best.matched && x.sim > best.sim)) best = x }
  return { igual: soundRelation(best!, durA, durB, fa.length, fb.length) === 'same', masLargo: sameAudioLonger(best!, durA, durB, fa.length, fb.length), sim: best!.sim }
}

const carpeta = (rel: string) => rel.slice(0, rel.lastIndexOf('/') + 1)
const disco = (t: Tema) => (realAlbum(t.album) ? loose(t.album!) : null)
const unCodigo = (a: Tema, b: Tema) => a.isrc.length === 1 && b.isrc.length === 1 && a.isrc[0] === b.isrc[0]

/** La pista del nombre (core/dupnames.ts, la única lista de palabras que mira este módulo): ¿dicen tomas o mezclas distintas? */
export const elNombreDiceOtra: typeof otraToma = (a, b) => otraToma(a, b)

const REMASTER = versionRe(['remaster'])
/** Lo que el título o el nombre del archivo dicen del master, entre paréntesis («remastered 2011»). El sonido no lo distingue. */
function master(t: Tema): string {
  const texto = `${t.title ?? ''} ${(t.rel.split('/').pop() ?? '').replace(/\.[^.]+$/, '')}`
  return [...new Set([...texto.matchAll(/[([]([^)\]]*)[)\]]/g)].map((m) => normalize(m[1])).filter((p) => REMASTER.test(p)))].sort().join('|')
}

const lejos = (x: number | null | undefined, y: number | null | undefined, tope: number) => x != null && y != null && Math.abs(x - y) > tope
/** Lo que PAILA ya mide y contradice a la huella, o la medición que falta para saberlo. null: nada lo contradice. */
function contradice(a: Tema, b: Tema): string | null {
  if (a.corr == null || b.corr == null) return T.sinCanales
  if (otraMezcla(a, b)) return T.canalesDistintos
  if (lejos(a.lufs, b.lufs, TOLERA.volumen) || lejos(a.lra, b.lra, TOLERA.rango)) return T.volumenDistinto
  return null
}

/** ¿Tienen el mismo audio, bit a bit? No mira nada más: ni la huella ni los nombres. */
export const mismoAudio = (a: Tema, b: Tema) => !!((a.md5 && a.md5 === b.md5) || (a.sha && a.sha === b.sha))

/**
 * ¿Estos dos archivos son el mismo sonido? `sonido`: lo que dice la huella del par (`compararSonido`); se pide solo si hace falta
 * (comparar dos huellas cuesta, y el audio idéntico o dos lugares del mismo disco se contestan sin ella).
 */
export function sonElMismo(a: Tema, b: Tema, sonido: () => Sonido | null): Veredicto {
  const da = disco(a), pa = pista(a), pb = pista(b)
  // dos lugares del mismo disco no son repetidos aunque el audio sea idéntico (dos pistas de silencio, un interludio que vuelve).
  // Sin disco en los tags vale igual: dos archivos numerados de la misma carpeta («03 - Comentario» y «05 - Comentario»)
  if (da === disco(b) && carpeta(a.rel) === carpeta(b.rel) && pa != null && pb != null && pa !== pb) return { r: 'otra', motivo: T.lugares }
  if (mismoAudio(a, b)) return { r: 'identico', motivo: T.exacto }
  const s = sonido()
  const suena = !!s && (s.igual || s.masLargo), nitido = !!s && s.sim >= NITIDO
  const mezcla = otraMezcla(a, b)
  if (mezcla === 'mono-estereo' || mezcla === 'estereo-mono') {
    return suena && nitido ? { r: 'nose', motivo: T.monoIgual } : { r: 'otra', motivo: T.monoEstereo }
  }
  const codigo = unCodigo(a, b)
  if (!s) return { r: 'nose', motivo: T.sinHuella }
  if (!suena) return codigo ? { r: 'nose', motivo: T.codigoSinSonido } : s.sim < DIFFERENT_SIM ? { r: 'otra', motivo: T.distinto } : { r: 'nose', motivo: T.aMedias }
  if (elNombreDiceOtra(a, b)) return codigo || nitido ? { r: 'nose', motivo: T.nombres } : { r: 'otra', motivo: T.nombresYSonido }
  if (!sameLength(a.duration, b.duration)) return { r: 'nose', motivo: T.duraMas }
  if (!nitido && !codigo) return { r: 'nose', motivo: T.parecido }
  // suenan igual. Lo que PAILA mide y lo contradice (o no se midió) lo baja a «no sé»
  const contra = contradice(a, b)
  if (contra) return { r: 'nose', motivo: contra }
  const db = disco(b)
  if (da && db && da !== db) return { r: 'nose', motivo: T.discos }
  if (master(a) !== master(b)) return { r: 'nose', motivo: T.master }
  return { r: 'igual', motivo: codigo ? T.codigo : T.igual }
}
