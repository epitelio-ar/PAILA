// Cómo mira el emparejador de listas (core/listmatch.ts) los nombres: el título partido en base, partes y versión; los nombres
// sueltos de un artista; los artistas para lo exacto; el mismo artista escrito más corto ("Lali" y "Lali Espósito"), y el
// título para buscar un tema que falta. Funciones puras, sin la biblioteca.
import { artistParts, isSeparator, nameList, splitFeat } from './artists'
import { fold, loose } from './names'
import { stripJunk } from './tagactions'
import { versionRe } from './versionwords'

/** Lo único que se saca antes de comparar: la remasterización y el año ("- 2015 Remaster", "(Remastered 2009)"). Nunca "Single Version", "Live" ni "Mix": son otras versiones (decidido el 20/10). */
const NOISE = /^(?:(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?(?:stereo\s+)?re ?master(?:ed)?(?:\s+(?:version|edition))?(?:\s+\d{4})?|\d{4}|explicit|clean)$/
// Las palabras de versión (core/versionwords.ts): otra grabación del mismo tema, u otra mezcla o forma de publicarlo.
const KIND = versionRe(['vivo', 'grabacion'])
const REMIXISH = versionRe(['mezcla', 'tipo'])
const LIVE = versionRe(['vivo'])

/** El título partido: lo de base, las partes que son del nombre ("(Forget About Me)") y las que dicen otra versión. */
export interface TitleParts { base: string; full: string; versions: string[] }
export function titleParts(title: string): TitleParts {
  const t = stripJunk(title)
  const groups: string[] = []
  // "Ship of Fools - 2009 - Remaster": cada " - " de más es un agregado; lo entre paréntesis o corchetes también
  // " / " también separa ("Main Titles (Film Version) / Prologue" es lo mismo que "Main Titles (film version, prologue)"; 08/12)
  const [head, ...tails] = t.split(/\s+[-–—/]\s+/)
  const base = head.replace(/\s*[([{]([^)\]}]*)[)\]}]/g, (_, g: string) => { groups.push(g); return ' ' })
  // lo que va entre paréntesis en una cola también es aparte ("Main Titles / Prologue (Film Version)")
  for (const tail of tails) { const resto = tail.replace(/\s*[([{]([^)\]}]*)[)\]}]/g, (_, g: string) => { groups.push(g); return ' ' }).trim(); if (resto) groups.push(resto) }
  const part: string[] = [], versions: string[] = []
  // dentro de un agregado, la coma, el punto y coma y la barra separan partes: cada una cuenta sola (salvo un feat., que va entero)
  const piezas = groups.flatMap((g) => (/^\s*(?:feat|ft|featuring|with|con)\b/.test(fold(g)) ? [g] : g.split(/\s*[,;/]\s*/)))
  for (const g of piezas) {
    const f = fold(g).replace(/[^\p{L}\p{N}"\s]/gu, ' ').replace(/\s+/g, ' ').trim()
    if (!f || NOISE.test(f) || /^(?:feat|ft|featuring|with|con)\b/.test(f)) continue
    if (KIND.test(f)) versions.push(LIVE.test(f) ? 'en vivo' : f.match(KIND)![0])
    else if (REMIXISH.test(f)) versions.push(f.replace(/"/g, ''))
    else part.push(g)
  }
  return { base: loose(base), full: loose([base, ...part.sort((a, b) => loose(a).localeCompare(loose(b)))].join(' ')), versions: [...new Set(versions)].sort() }
}

/** Los nombres sueltos de un artista ("Tears For Fears, Oleta Adams", "Emilia feat. TINI"), sin "The" adelante. */
export const artistNames = (artist: string): string[] => {
  const out = new Set<string>()
  const add = (s: string) => { const k = loose(s.replace(/^\s*the\s+/i, '')); if (k) out.add(k) }
  add(artist)
  for (const p of artistParts(artist)) if (!isSeparator(p)) add(p)
  for (const p of nameList(artist)) add(p)
  return [...out]
}

/**
 * Los artistas de un tema, nombre por nombre y en orden alfabético, para la coincidencia exacta: "Bad Bunny feat. Drake",
 * "Bad Bunny, Drake" y "Bad Bunny" con "Song (feat. Drake)" dan lo mismo. Sin alias ni diccionario ("Balvin" no es "J Balvin").
 */
export function strictArtists(artist: string, title: string): string {
  const feat = splitFeat(title).feat
  const all = [...nameList(artist), ...(feat ? nameList(feat) : [])].map((n) => loose(n.replace(/^\s*the\s+/i, ''))).filter(Boolean)
  return [...new Set(all)].sort().join('|')
}

/**
 * El mismo artista escrito más corto: el nombre de pila o el apellido solo ("Lali" y "Lali Espósito", "Balvin" y "J Balvin",
 * "Indio Solari" e "Indio Solari y los Fundamentalistas del Aire Acondicionado"). Las palabras del corto tienen que ser el
 * principio o el final del largo, nombre por nombre, y sumar 4 letras o más. Solo para lo probable (se confirma a mano, con el
 * mismo título y la misma duración): nunca para lo exacto.
 */
export function artistaCorto(a: string, b: string): boolean {
  const ps = (x: string) => x.split(/\s*(?:,|;|\s\/\s|\s+(?:feat\.?|ft\.?|featuring|x|vs\.?)\s+)\s*/i)
    .map((n) => fold(n).replace(/^the\s+/, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean)).filter((w) => w.length)
  for (const x of ps(a)) for (const y of ps(b)) {
    const [corto, largo] = x.length <= y.length ? [x, y] : [y, x]
    if (corto.length === largo.length || corto.join('').length < 4) continue
    const igual = (desde: number) => corto.every((w, i) => largo[desde + i] === w)
    if (igual(0) || igual(largo.length - corto.length)) return true
  }
  return false
}

const REMASTER = /^(?:(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?re ?master(?:ed)?(?:\s+(?:version|edition))?(?:\s+\d{4})?|\d{4})$/
const plain = (s: string) => fold(s).replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
/**
 * El título para buscarlo (Faltan o suenan mal): sin los remasters ni el año que agrega Spotify, pero con la versión que
 * pide la lista: "Ship of Fools - 2009 - Remaster" → "Ship of Fools"; "Save a Prayer - Single Version" → "Save a Prayer (Single Version)".
 */
export function requestTitle(title: string): string {
  const [head, ...tails] = title.split(/\s+[-–—]\s+/)
  const t = head.replace(/\s*[([]([^)\]]*)[)\]]/g, (m, g: string) => (REMASTER.test(plain(g)) ? '' : m)).trim()
  return [t || head, ...tails.filter((x) => !REMASTER.test(plain(x))).map((x) => `(${x.trim()})`)].join(' ')
}
