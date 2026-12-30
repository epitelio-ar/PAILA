// La calidad dicha con frases humanas (MASTERPLAN-5, 2.4): en vez de "nota D · lossless falso", "suena como un MP3 de 128 aunque
// diga FLAC". Las usa Sonido de PAILA (lo que suena mal, lo que llegó) y se pueden usar en NAPIA. Puras, con tests
// (tests/sonido-frases.test.ts). Los kbps se redondean a los que conoce cualquiera (128, 192, 256, 320).
// Acá está también qué es cada nota, de A+ a F (el autor, 09/12: "que se entienda bien qué es cada calidad y cada tipo de archivo
// bueno o malo, con sus manoseos"): `nombreNota`, `notaCorta` (la ⓘ de una nota) y `queEsLaNota` / `escalaNotas` (la explicación
// entera). Dicen solo lo que hace core/analysis/grade.ts: si cambia cómo se calcula la nota, se cambian acá (tests/mejorar-calidad.test.ts).
import type { InboxResult, WantedReason } from './types/wanted'
import type { Grade } from './types/library'
import { textos } from './idioma'
import { fraseMezcla } from './canales'

// Qué es cada nota. Los números salen de core/analysis/grade.ts: el corte en ~19,4 kHz separa B de D/F en un sin pérdida; un
// comprimido es B desde 256 kbps reales, C desde 192, D desde 97 y F hasta 96; más de 3 errores al leerlo, F (dañado).
const N = textos({
  nAp: { es: 'Mejor que un CD', en: 'Better than a CD' },
  nA: { es: 'Como un CD', en: 'CD quality' },
  nB: { es: 'Buena', en: 'Good' },
  nC: { es: 'Mala', en: 'Poor' },
  nD: { es: 'Muy mala', en: 'Very poor' },
  nF: { es: 'Pésima', en: 'Awful' },
  cAp: {
    es: 'Hi-Res de verdad: un sin pérdida de más de 48 kHz que guarda más sonido que un CD.',
    en: 'Real Hi-Res: a lossless file above 48 kHz that holds more sound than a CD.',
  },
  cA: {
    es: 'Calidad de CD de verdad: un FLAC, WAV o AIFF completo, sin rastros de compresión.',
    en: 'True CD quality: a complete FLAC, WAV or AIFF file, with no trace of compression.',
  },
  cB: {
    es: 'Buena: un MP3 de 256 o 320 de verdad, o un sin pérdida que suena completo. Para escuchar y para tocar está muy bien.',
    en: "Good: a real 256 or 320 MP3, or a lossless file that sounds complete. Great for listening and for playing out.",
  },
  cC: {
    es: 'Mala: más o menos un MP3 de 192. En el celular casi no se nota; con auriculares o un buen equipo, sí.',
    en: "Poor: roughly a 192 MP3. You can barely tell on a phone; on headphones or good speakers, you can.",
  },
  cD: {
    es: 'Muy mala: más o menos un MP3 de 128, o un sin pérdida que casi seguro viene de un MP3 o de YouTube. Conviene reemplazarlo.',
    en: 'Very poor: roughly a 128 MP3, or a lossless file that almost certainly comes from an MP3 or YouTube. Worth replacing.',
  },
  cF: {
    es: 'Pésima: un MP3 de 96 o menos, un MP3 inflado desde uno flojo, un falso sin pérdida o un archivo dañado. Hay que reemplazarlo.',
    en: 'Awful: a 96 MP3 or lower, an MP3 inflated from a weak one, a fake lossless file or a damaged file. It needs replacing.',
  },
  lAp: {
    es: 'Sin pérdida y de alta resolución (por ejemplo, 96 kHz), con sonido de verdad por encima de lo que entra en un CD: PAILA lo encuentra arriba de los 23 kHz. Si dice ser de alta resolución y ese sonido no está, queda en A con la marca «Hi-Res falso»: ocupa el doble y no suena mejor.',
    en: "Lossless and high resolution (for example, 96 kHz), with real sound above what fits on a CD: PAILA finds it above 23 kHz. If it says it's high resolution and that sound isn't there, it stays at A with the \"Fake Hi-Res\" mark: it takes twice the space and sounds no better.",
  },
  lA: {
    es: 'Sin pérdida (FLAC, WAV, AIFF o ALAC) con todo el sonido de un CD: los agudos llegan hasta arriba, unos 21 kHz, sin cortes de golpe. Para escuchar y para pasar música, no hace falta más.',
    en: "Lossless (FLAC, WAV, AIFF or ALAC) with all the sound of a CD: the highs reach all the way up, about 21 kHz, with no sharp cut. For listening and for playing out, you don't need more.",
  },
  lB: {
    es: 'Un MP3 de 256 o 320 bien hecho, o un AAC, OGG u Opus parecido. También un sin pérdida pasado de un vinilo, un casete o un master viejo, donde los agudos bajan de a poco porque la grabación es así. Casi nadie lo distingue de un CD.',
    en: "A well-made 256 or 320 MP3, or a similar AAC, OGG or Opus. Also a lossless file transferred from a vinyl record, a tape or an old master, where the highs fade out gradually because that's how the recording is. Hardly anyone can tell it from a CD.",
  },
  lC: {
    es: 'Un MP3 de 192 o 224, un AAC de unos 160, o un archivo que alguien volvió a comprimir. Los agudos se cortan antes de tiempo, y en un buen equipo se nota.',
    en: "A 192 or 224 MP3, an AAC of about 160, or a file someone compressed again. The highs cut off early, and on good speakers you can tell.",
  },
  lD: {
    es: 'Un MP3 de 128 o 160, o un archivo que dice ser mejor de lo que es: un 320 inflado desde uno de 192, o un FLAC que casi seguro salió de YouTube o de un MP3. PAILA lo deduce de dónde se cortan los agudos y de otras pistas, como el nombre, los tags o el programa que lo convirtió.',
    en: "A 128 or 160 MP3, or a file that claims to be better than it is: a 320 inflated from a 192, or a FLAC that almost certainly came from YouTube or an MP3. PAILA works it out from where the highs cut off and from other clues, like the name, the tags or the program that converted it.",
  },
  lF: {
    es: 'De 96 kbps o menos, un 320 inflado desde uno de 160 o menos, un falso sin pérdida (un FLAC que casi seguro era un MP3 de 192 o menos), o un archivo dañado que no se lee entero.',
    en: "96 kbps or less, a 320 inflated from a 160 or lower, a fake lossless file (a FLAC that almost certainly was a 192 MP3 or lower), or a damaged file that can't be read all the way through.",
  },
  escala: {
    es: 'La nota dice cuánto del sonido original quedó en el archivo, no si el tema está bien grabado. Convertir no mejora nada: un MP3 pasado a FLAC sigue sonando como el MP3.',
    en: "The grade says how much of the original sound is left in the file, not whether the track is well recorded. Converting doesn't improve anything: an MP3 turned into FLAC still sounds like the MP3.",
  },
})
// la clave de cada nota en N (los textos se leen al usarlos: así salen en el idioma de ese momento)
const CLAVE: Record<Grade, string> = { 'A+': 'Ap', A: 'A', B: 'B', C: 'C', D: 'D', F: 'F' }
const de = (pre: 'n' | 'c' | 'l', g: string) => (Object.hasOwn(CLAVE, g) ? N[`${pre}${CLAVE[g as Grade]}` as keyof typeof N] : '')

/** El nombre de la nota en una o dos palabras: C, "Mala". */
export const nombreNota = (g: Grade) => de('n', g)
/** Qué es la nota, en una frase (la ⓘ de una nota en la tabla, el Inicio o la ficha). */
export const notaCorta = (g: string) => de('c', g)
/** Qué es la nota, con ejemplos de archivos y cómo lo nota PAILA. */
export const queEsLaNota = (g: string) => de('l', g)
/** Toda la escala, de A+ a F, con la explicación de qué mide la nota adelante (para una ⓘ larga, en PAILA o en NAPIA). */
export const escalaNotas = (notas: readonly Grade[] = ['A+', 'A', 'B', 'C', 'D', 'F']) =>
  [N.escala, ...notas.map((g) => `${g} · ${de('n', g)}: ${de('l', g)}`)].join('\n\n')
/** Solo lo que mide la nota (sin la escala). */
export const queMideLaNota = () => N.escala

const T = textos({
  // el porqué del nombre «Falso sin pérdida» (core/analysis/grade.ts: marcas fake_lossless y maybe_transcoded)
  falsoSinPerdida: {
    es: 'Un falso sin pérdida dice ser FLAC, WAV o AIFF, pero casi seguro viene de un archivo comprimido, como un MP3: PAILA lo nota por cómo se cortan o se achican los agudos y, a veces, por rastros de la descarga. No suena mejor que ese comprimido y ocupa mucho más.',
    en: 'A fake lossless file says it is FLAC, WAV or AIFF, but it almost certainly comes from a compressed file, such as an MP3: PAILA can tell by how the highs are cut off or thinned out and, sometimes, by traces left by the download. It sounds no better than that compressed file and takes up much more space.',
  },
  falso: {
    es: (k: string, ext: string) => `Suena como un MP3 de ${k} aunque diga ${ext}: pesa como un CD y suena como el MP3`,
    en: (k: string, ext: string) => `Sounds like a ${k} MP3 even though it says ${ext}: it weighs as much as a CD and sounds like the MP3`,
  },
  inflado: {
    es: (dice: number, k: string) => `Dice ${dice} kbps pero suena como un MP3 de ${k}: lo inflaron, pesa más y no suena mejor`,
    en: (dice: number, k: string) => `It says ${dice} kbps but sounds like a ${k} MP3: it was inflated, it weighs more and sounds no better`,
  },
  infladoSin: { es: 'Lo inflaron: pesa más de lo que suena', en: 'It was inflated: it weighs more than it sounds' },
  puedeMp3: { es: 'Suena completo, pero corta justo donde corta un MP3: puede venir de uno', en: 'It sounds complete, but cuts off right where an MP3 does: it may come from one' },
  rekordbox: { es: (ext: string) => `Rekordbox y las CDJ no leen el ${ext}`, en: (ext: string) => `Rekordbox and CDJs can't read ${ext}` },
  malo: {
    es: (que: string) => `Es ${que}: en el auto suena bien, en un equipo bueno se nota`,
    en: (que: string) => `It's ${que}: fine in the car, but you can tell on good speakers`,
  },
  muyMalo: { es: (que: string) => `Es ${que}: suena apagado, se nota hasta en el celular`, en: (que: string) => `It's ${que}: it sounds dull, you can tell even on a phone` },
  danado: { es: 'Está dañado: se corta o hace ruidos', en: "It's damaged: it skips or makes noises" },
  // la C se llama "mala" (el autor, 09/12), pero es la que menos se nota
  aceptable: { es: (que: string) => `Es ${que}: calidad mala, aunque en el celular o en el auto casi no se nota`, en: (que: string) => `It's ${que}: poor quality, though you can barely tell on a phone or in the car` },
  mejorable: { es: 'Se puede conseguir una copia mejor', en: 'A better copy is out there' },
  unMp3: { es: (k: string) => `un MP3 de ${k}`, en: (k: string) => `a ${k} MP3` },
  unFormato: { es: (ext: string, k: string) => `un ${ext} de ${k}`, en: (ext: string, k: string) => `a ${k} ${ext}` },
  unSolo: { es: (ext: string) => `un ${ext} de baja calidad`, en: (ext: string) => `a low-quality ${ext}` },
  falta: { es: 'No lo tenés', en: "You don't have it" },
  faltaDisco: { es: 'Le falta a un disco tuyo', en: "It's missing from one of your albums" },
  deLista: { es: (l: string) => `Está en tu lista «${l}» y no lo tenés`, en: (l: string) => `It's on your list «${l}» and you don't have it` },
  // lo que llegó (Bandeja o NAPIA)
  llegoMejor: { es: (es: string) => `Llegó una copia mejor (${es}): reemplaza a la tuya`, en: (es: string) => `A better copy arrived (${es}): it replaces yours` },
  llegoYTenes: { es: (que: string) => `. También lo tenés en ${que}`, en: (que: string) => `. You also have it in ${que}` },
  llegoNoMejor: { es: (por: string) => `Llegó, pero no es mejor que la tuya${por ? `: ${por}` : ''}`, en: (por: string) => `It arrived, but it's no better than yours${por ? `: ${por}` : ''}` },
  llegoFalta: { es: 'Te faltaba: va a tu Música', en: 'You were missing it: it goes into your Music' },
  llegoMirar: { es: 'Se parece a uno tuyo, pero no es seguro que sea el mismo: miralo vos', en: "It looks like one of yours, but it's not sure it's the same: have a look" },
  llegoSinPareja: { es: 'No se parece a nada tuyo: va a tu Música si querés', en: "It doesn't match anything of yours: it goes into your Music if you want" },
  llegoError: { es: 'No se pudo leer el archivo', en: "The file couldn't be read" },
  trucho: { es: (es: string) => `Llegó trucho: ${es}. NAPIA busca otra copia`, en: (es: string) => `It arrived fake: ${es}. NAPIA looks for another copy` },
  apartada: { es: (es: string) => `${es}. NAPIA busca otra copia`, en: (es: string) => `${es}. NAPIA looks for another copy` },
  paraEscuchar: { es: (es: string) => `Para que escuches: ${es}`, en: (es: string) => `For you to listen to: ${es}` },
  truchoSin: { es: 'Llegó trucho: NAPIA busca otra copia', en: 'It arrived fake: NAPIA looks for another copy' },
  noEsta: { es: 'No está en Soulseek por ahora', en: 'Not on Soulseek for now' },
  otraCopia: { es: 'La primera copia llegó trucha: NAPIA consiguió otra buena, de otra persona', en: 'The first copy arrived fake: NAPIA got a good one from someone else' },
})

const LOSSLESS = new Set(['flac', 'wav', 'aif', 'aiff', 'alac', 'ape', 'wv'])
const PASOS = [32, 40, 48, 56, 64, 96, 128, 160, 192, 224, 256, 320]
/** 131 → "128 kbps": el más cercano de los que se conocen. */
export const kbpsConocidos = (k: number) => `${PASOS.reduce((a, b) => (Math.abs(b - k) < Math.abs(a - k) ? b : a))} kbps`
const nombreExt = (ext: string | null) => (ext ?? '').toUpperCase().replace(/^AIF$/, 'AIFF')

export interface DatosCalidad {
  ext: string | null
  /** Lo que dice el archivo (kbps del contenedor). */
  kbps?: number | null
  /** La calidad real (1411 = CD). */
  effKbps: number | null
  grade: string | null
  reasons?: WantedReason[]
  /** Las listas que lo piden (cuando no lo tenés). */
  requests?: string[]
  fileId?: number | null
}

/** Cómo suena una copia tuya (o por qué te falta), en una frase. */
export function fraseCalidad(d: DatosCalidad): string {
  const r = new Set(d.reasons ?? [])
  if (d.fileId === null || r.has('falta') || r.has('falta_disco')) return d.requests?.length ? T.deLista(d.requests[0]) : r.has('falta_disco') ? T.faltaDisco : T.falta
  const ext = nombreExt(d.ext), lossless = LOSSLESS.has((d.ext ?? '').toLowerCase())
  const real = d.effKbps && d.effKbps < 1000 ? d.effKbps : null
  // una nota buena (A+, A, B) nunca dice «suena como un MP3»: un FLAC B que corta en 19,5 kHz guarda 256 de calidad real, pero
  // «suena completo» (auditoría del 15/12: Mejorar calidad le decía «suena como un MP3 de 256 aunque diga FLAC»)
  const buena = ['A+', 'A', 'B'].includes(d.grade ?? '')
  if (lossless && (r.has('lossless_falso') || (real && !buena))) return T.falso(kbpsConocidos(real ?? 128), ext || 'FLAC')
  // un MP3 marcado como "sin pérdida falso" es, en palabras, uno inflado
  if (r.has('inflado') || r.has('lossless_falso')) return real && d.kbps && d.kbps > real ? T.inflado(d.kbps, kbpsConocidos(real)) : T.infladoSin
  if (r.has('puede_mp3')) return T.puedeMp3
  if (r.has('rekordbox') && !r.has('nota')) return T.rekordbox(ext)
  const k = real ?? d.kbps ?? null
  const que = !k ? T.unSolo(ext || 'MP3') : ext === 'MP3' || !ext ? T.unMp3(kbpsConocidos(k)) : T.unFormato(ext, kbpsConocidos(k))
  if (d.grade === 'F') return k ? T.muyMalo(que) : T.danado
  if (d.grade === 'D') return T.malo(que)
  if (d.grade === 'C') return T.aceptable(que)
  return T.mejorable
}

/** Qué pasó con algo que llegó a la Bandeja (de NAPIA o de donde sea), en una frase. */
export function fraseLlegada(r: Pick<InboxResult, 'decision' | 'check' | 'ext' | 'otra'>): string {
  switch (r.decision) {
    case 'reemplazar': return T.llegoMejor(r.check?.newLabel || nombreExt(r.ext)) + (r.otra ? T.llegoYTenes(`${nombreExt(r.otra.ext)}${r.otra.grade ? ` (${r.otra.grade})` : ''}`) : '')
    case 'no-sirve': return T.llegoNoMejor(r.check?.problems[0]?.replace(/\.$/, '') ?? '')
    case 'falta': return T.llegoFalta
    case 'mirar': return r.check?.mezcla ? fraseMezcla(r.check.mezcla) : T.llegoMirar
    case 'sin-pareja': return T.llegoSinPareja
    default: return T.llegoError
  }
}

/** Lo que NAPIA dice de un tema que terminó: trucho (con lo que es en realidad) o que no estaba. */
export const fraseTrucho = (es: string | null | undefined, apartada = false) => (es ? (apartada ? T.apartada : T.trucho)(es.replace(/\.$/, '')) : T.truchoSin)
/** Quedó en la Bandeja para que lo escuches (NAPIA, core/sockseek/para-escuchar.ts). */
export const fraseParaEscuchar = (es: string | null | undefined) => T.paraEscuchar((es ?? '').replace(/\.$/, ''))
export const porQueFalsoSinPerdida = () => T.falsoSinPerdida
export const fraseNoEsta = () => T.noEsta
export const fraseOtraCopia = () => T.otraCopia
