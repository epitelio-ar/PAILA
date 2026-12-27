// "Arreglar nombres y tags", paso 2 (parte de tidy-filename.ts): de lo que encajó en el patrón del nombre del archivo,
// arma artista, título, n.º y año con sus arreglos, y decide si está al revés ("Título - Artista") o si es dudoso.
import { ArtistSpelling } from './artists'
import { caseKind, dropOpenParen, fold, gluedNumber, isCatalog, trailingYear, tidySpaces, unbalanced, underscores, versionParens } from './names'
import { FEAT, cleanArtist, knownIn } from './tidy-orden'
import { alRevesSegunLosTags, esElMismoDato } from './nombre-en-disco'
import type { TagField } from './tagio'
import type { TidyRow as Row } from './tidy'
import { textos } from '@paila/shared/idioma'

// los avisos de leer el nombre ("para mirar a mano" y "se proponen con un aviso"); `ordenDuda` también lo usa tidy-filename.ts
export const TN = textos({
  numPegados: { es: 'Tenía números pegados al final del nombre: se sacaron', en: 'It had numbers stuck to the end of the name: they were removed' },
  nombresDosEsp: { es: 'Los nombres estaban separados por dos espacios (ahí había un signo que Windows no deja usar, como "/" o "+"): revisá cómo se unen', en: 'The names were separated by two spaces (there was a symbol there that Windows does not allow, like "/" or "+"): check how they are joined' },
  archivoCortado: { es: 'El nombre del archivo estaba cortado: revisá el título', en: 'The file name was cut off: check the title' },
  alReves: { es: 'Estaba al revés (Título - Artista): se dio vuelta', en: 'It was backwards (Title - Artist): it was flipped' },
  esElDisco: { es: (x: string) => `Decía «(${x})» junto al artista: ¿es el disco?`, en: (x: string) => `It said «(${x})» next to the artist: is that the album?` },
  pareceAlReves: { es: 'Parece estar al revés (Título - Artista), pero no es seguro', en: 'It looks backwards (Title - Artist), but it is not certain' },
  bpm: { es: 'Con el BPM adelante no se sabe si es "Artista - Título" o "Título - Artista", y ninguno de los dos es un artista conocido', en: 'With the BPM at the start, it is not clear whether it is "Artist - Title" or "Title - Artist", and neither one is a known artist' },
  ordenDuda: { es: 'En esta carpeta no se sabe si los nombres son "Artista - Título" o "Título - Artista"', en: 'In this folder it is not clear whether the names are "Artist - Title" or "Title - Artist"' },
  alRevesCarpeta: { es: 'En esta carpeta los nombres están como "Título - Artista": se dio vuelta', en: 'In this folder the names are "Title - Artist": it was flipped' },
  iguales: { es: 'El artista y el título salen iguales del nombre del archivo', en: 'The artist and the title come out the same from the file name' },
  typeBeat: { es: 'Es un "type beat": el nombre que figura no es el del autor', en: 'It is a "type beat": the name shown is not the author\'s' },
  justo30: { es: 'El título tiene justo 30 letras: puede estar cortado (los tags viejos cortaban ahí)', en: 'The title has exactly 30 letters: it may be cut off (old tags cut there)' },
  otroGuion: { es: 'El título quedó con otro guion en el medio: revisá que esté bien cortado', en: 'The title ended up with another dash in the middle: check that it is split right' },
  guionSuelto: { es: 'El artista tiene un guion suelto ("Pity Alvarez- Viejas locas"): revisá si son dos nombres', en: 'The artist has a loose dash ("Pity Alvarez- Viejas locas"): check whether they are two names' },
  marca: { es: 'El título tiene una marca propia ("MASTER", "16bit"…): ¿va en el título?', en: 'The title has your own mark ("MASTER", "16bit"…): does it belong in the title?' },
})

const MARKS = /\b(?:MASTER|MSTRD|MASTERED|16 ?bit|24 ?bit|FINAL)\b/ // marcas propias en el título ("MASTER", "16bit")

/** Artista y título leídos de un nombre de archivo, ya limpios, con avisos. */
export interface FromName { artist?: string; title?: string; track?: string; year?: string; album?: string; notes: string[]; doubt: string | null; doubtFields?: ('artist' | 'title')[]
  /** El aviso de la marca propia ("MASTER") va aparte: con la regla "marcas" no hace falta (la marca se saca). */
  markNote?: string }

/** "Track01", "Pista 3": el n.º de tema puesto como artista; y el título que lo repite adelante ("Track01 - Billy"). */
export const TRACK_ARTIST = /^(?:track|pista)\s*\d{1,3}$/i
export const TRACK_TITLE = /^(?:track|pista)\s*\d{1,3}\s*[-–]\s*/i

/** Arma artista, título, n.º y año a partir de lo que encajó en el patrón, con los arreglos y las dudas de cada caso. */
export function fromName(x: Partial<Record<TagField, string>>, t: Row, tagArtist: string | null, spell: ArtistSpelling, trackOk: boolean, ambiguous: boolean, order?: 'reversed' | 'unsure', tagTitle: string | null = null): FromName {
  const out: FromName = { notes: [], doubt: null }
  let artist = x.artist?.trim()
  let title = x.title?.trim()
  if (x.track) { const n = parseInt(x.track, 10); if (trackOk && n > 0 && n < 100) out.track = String(n) } // "100 - El Reja…" es un BPM, no el tema 100
  // "no necesito nada401", "etiqueta negra16": en los nombres escritos todo en minúscula, los números pegados al final son basura
  if (caseKind([artist, title].filter(Boolean).join(' ')) === 'lower') {
    const a2 = artist && gluedNumber(artist), t2 = title && gluedNumber(title)
    if (a2 !== artist || t2 !== title) { artist = a2; title = t2; out.notes.push(TN.numPegados) }
  }
  if (artist) {
    if (/\S\s{2,}(?!(?:feat|ft|featuring)\b)\S/i.test(artist.trim())) out.notes.push(TN.nombresDosEsp)
    artist = cleanArtist(artist)
    const y = trailingYear(artist); artist = y.value; if (y.year) out.year = y.year
  }
  if (title) {
    // sobras de n.º de tema ("01 - Tema"), pero no "3.33", "91-DIVOC" ni "2_2=3"
    title = title.replace(/^\d{1,3}\s*[-.)]\s+/, '')
    title = versionParens(title)
    title = tidySpaces(underscores(title, 'title'))
    const y = trailingYear(title); title = y.value; if (y.year && !out.year) out.year = y.year
    // "El martillo de las brujas (Malleus": el nombre se cortó; el paréntesis abierto se va
    if (unbalanced(title)) { title = dropOpenParen(title); out.notes.push(TN.archivoCortado) }
    // "Rocanroles Sin Destino - Rocanroles Sin Destino": el disco y el tema con el mismo nombre
    const twice = title.match(/^(.+?)\s+-\s+(.+)$/)
    if (twice && fold(twice[1]) === fold(twice[2])) title = twice[2]
    // "Fragilidad (Malpaso - Para otro lado)": entre paréntesis vienen el artista y el disco
    const ad = title.match(/^(.+?)\s*\(([^()]+?)\s+-\s+([^()]+)\)$/)
    if (ad && spell.known(ad[2]) && (!artist || fold(artist) === fold(ad[2]))) { title = ad[1].trim(); artist = ad[2].trim(); out.album = ad[3].trim() }
  }
  // "AL046 - KASST - Hope Im Alone": adelante va el n.º de catálogo del sello, el artista es el que sigue
  if (artist && title && isCatalog(artist)) {
    const m = title.match(/^(.+?)\s+-\s+(.+)$/)
    if (m) { artist = m[1].trim(); title = m[2].trim() }
  }
  // "Furz - Gustavo Cerati - Cosas Imposibles (Furz Reworx)": el que figura primero es el del remix, el artista es el otro
  if (artist && title) {
    const m = title.match(/^(.+?)\s+-\s+(.+)$/)
    if (m && [...m[2].matchAll(/\(([^)]*)\)/g)].some((p) => fold(p[1]).includes(fold(artist!)))) { artist = m[1].trim(); title = m[2].trim() }
  }
  // al revés: "Los Del Espacio - LIT killah, Duki, Emilia…", "SOLTERO - ELAGGUME x ECKO ft OMAR VARELA", "100 BPM - Adios - Maria Becerra"
  if (artist && title) {
    let inv = inverted(artist, title, tagArtist, spell, tagTitle)
    // lo que dice la carpeta vale donde el propio archivo no dice nada
    const byFolder = !inv && order === 'reversed'
    if (byFolder) inv = 'sure'
    // con el BPM adelante, si ninguno es un artista conocido, decide el lado que tiene pinta de lista de artistas (feat., comas, " x ", DJ)
    if (ambiguous && !inv) {
      const sig = (s: string) => /\b(?:feat|ft)\b\.?|\sx\s|,|^dj\s/i.test(s)
      if (sig(title) && !sig(artist)) inv = 'sure'
      else if (sig(artist) && !sig(title)) inv = 'keep'
    }
    if (inv === 'sure') {
      [artist, title] = [title, artist]
      out.notes.push(byFolder ? TN.alRevesCarpeta : TN.alReves)
      // "Rehen - Callejeros (Disco Escultura)": lo que va entre paréntesis después del artista no es parte del artista
      const pa = artist.match(/^(.+?)\s*\(([^)]*)\)?$/)
      if (pa && spell.known(pa[1])) { artist = pa[1].trim(); if (pa[2].trim()) out.notes.push(TN.esElDisco(pa[2].trim())) }
    }
    else if (inv === 'doubt' || (ambiguous && inv !== 'keep')) {
      if (inv === 'doubt') [artist, title] = [title, artist]
      out.artist = artist; out.title = title
      out.doubt = inv === 'doubt' ? TN.pareceAlReves : TN.bpm
      return out
    }
  }
  out.artist = artist || undefined
  out.title = title || undefined
  if (artist && title && fold(artist) === fold(title)) { out.doubt = TN.iguales; return out }
  // no se sabe el orden de la carpeta y este archivo tampoco lo dice: no se propone (el n.º de tema sí)
  if (artist && title && order === 'unsure' && !esElMismoDato(artist, tagArtist) && knownIn(artist, spell) === knownIn(title, spell) && FEAT.test(artist) === FEAT.test(title)) {
    out.doubt = TN.ordenDuda; out.doubtFields = ['artist', 'title']; return out
  }
  if (title && /\btype\s*beat\b/i.test(title)) { out.doubt = TN.typeBeat; out.doubtFields = ['artist'] }
  if (title && title.length === 30 && /\p{L}$/u.test(title)) out.notes.push(TN.justo30)
  if (title && /\s-\s/.test(title)) out.notes.push(TN.otroGuion)
  if (artist && /\p{L}- |\s-\p{L}/u.test(artist)) out.notes.push(TN.guionSuelto)
  if (title && MARKS.test(title)) out.markNote = TN.marca
  return out
}

/**
 * ¿El nombre está como "Título - Artista"? 'sure' si del otro lado hay un artista conocido y de este no; 'keep' si este lado es
 * un artista conocido; 'doubt' si solo hay señales (una lista de nombres del otro lado).
 */
function inverted(artist: string, title: string, tagArtist: string | null, spell: ArtistSpelling, tagTitle: string | null): 'sure' | 'keep' | 'doubt' | null {
  // la mitad que ya es un tag del tema no es el dato que falta; se compara como lo recorta el disco ("AC_DC" es "AC/DC")
  if (alRevesSegunLosTags(artist, title, tagArtist, tagTitle)) return 'sure'
  const known = (s: string) => knownIn(s, spell)
  if (known(artist) || /\b(?:feat|ft)\b\.?/i.test(artist)) return 'keep' // "Sombra India Feat. Eduardo Castillo - Sis": el feat. marca el artista
  // un título corto puede llamarse igual que un artista ("Sis"): ahí no se da vuelta solo
  if (known(title)) return title.replace(/[^\p{L}]/gu, '').length <= 3 ? 'doubt' : 'sure'
  const marks = (s: string) => /\sx\s/i.test(s) || (s.match(/,/g) ?? []).length >= 2
  if (marks(title) && !marks(artist)) return 'doubt'
  if (/^dj\s/i.test(title) && !/\bdj\b/i.test(artist)) return 'doubt'
  return null
}
