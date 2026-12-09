// "Arreglar nombres y tags": de qué lado está el artista en los nombres "NN - A - B". Hay carpetas armadas como "NN - Título -
// Artista", así que se decide por carpeta. Lo usa el paso del nombre del archivo (core/tidy-filename.ts).
import { ArtistSpelling, nameList } from './artists'
import { VERSION_WORD, fold, tidySpaces, underscores } from './names'
import type { TagField } from './tagio'
import type { TidyRow as Row } from './tidy'

/** El artista leído del nombre, sin restos de n.º ("1. Plan B") y con los espacios dobles como separador de nombres. */
export function cleanArtist(a: string): string {
  return tidySpaces(underscores(a.trim().replace(/^\d{1,3}\s*[-.)_]\s*/, ''), 'artist')
    .replace(/\s+(?=(?:feat|ft|featuring)\b)/gi, ' ') // "La Factoria  ft. Eddy Lover": antes del feat. no hay un nombre perdido
    .replace(/(\S)\s{2,}(?=[^\s(])/g, '$1 & '))
}

export const FEAT = /\b(?:feat|ft)\b\.?/i
/** ¿Algún nombre de ese lado es un artista conocido? (sin "(Disco Escultura)") */
export const knownIn = (s: string, spell: ArtistSpelling) => nameList(s.replace(/\s*\([^)]*\)?/g, '')).some((n) => spell.known(n))
/** "(Club Mix)", "(En vivo)": solo un título dice qué versión es. */
const hasVersion = (s: string) => (s.match(/[([][^)\]]*[)\]]/g) ?? []).some((p) => VERSION_WORD.test(p.slice(1, -1).trim()))

/**
 * El orden de una carpeta con varios "NN - A - B" ("02 - Doble Vida - Koli Arce"): 'reversed' (Título - Artista) o 'unsure'.
 * Sin entrada = lo de siempre (Artista - Título). Pesan los artistas conocidos (tags y carpetas), el "feat.", la versión entre
 * paréntesis y el nombre que se repite de un lado mientras el otro cambia. Sin una mayoría clara no se adivina. Un archivo solo
 * en su carpeta no se juzga.
 */
export function folderOrders(byDir: Map<string, Row[]>, parsed: Map<number, Partial<Record<TagField, string>>>, spell: ArtistSpelling): Map<string, 'reversed' | 'unsure'> {
  const out = new Map<string, 'reversed' | 'unsure'>()
  for (const [dir, targets] of byDir) {
    const pairs = targets.flatMap((t) => {
      const x = parsed.get(t.id)
      return x?.track && x.artist && x.title ? [{ a: cleanArtist(x.artist), b: x.title.trim() }] : []
    })
    if (pairs.length < 2) continue
    let straight = 0, reversed = 0
    for (const { a, b } of pairs) {
      const ka = knownIn(a, spell), kb = knownIn(b, spell)
      if (ka !== kb) { if (ka) straight++; else reversed++; continue }
      const sa = FEAT.test(a) || hasVersion(b), sb = FEAT.test(b) || hasVersion(a)
      if (sa !== sb) { if (sa) straight++; else reversed++ }
    }
    // "Koli Arce" al final de casi todos y adelante cada vez algo distinto: el de atrás es el artista
    const repeats = (side: string[]) => { const n = new Map<string, number>(); for (const s of side) n.set(fold(s), (n.get(fold(s)) ?? 0) + 1); return Math.max(...n.values()) }
    const ra = repeats(pairs.map((p) => p.a)), rb = repeats(pairs.map((p) => p.b))
    if (ra === 1 && rb >= 2 && rb * 2 >= pairs.length) reversed += rb
    if (rb === 1 && ra >= 2 && ra * 2 >= pairs.length) straight += ra
    if (straight > 0 && straight >= reversed * 2) continue
    // para dar vuelta toda una carpeta, una sola pista no alcanza (salvo que sean dos o tres archivos)
    out.set(dir, reversed >= straight * 2 && (reversed >= 2 || (reversed === 1 && pairs.length <= 3)) ? 'reversed' : 'unsure')
  }
  return out
}
