// Reglas de nombres de Duplicados: texto comparable, el "núcleo" de un título (para juntar versiones), copias "(1)" del
// navegador, y cuándo los nombres de archivo o los títulos dicen temas distintos aunque el resto coincida.
import { discoEnVivo, versionRe } from './versionwords'
import { loose } from './names'

/**
 * "Use Your Illusion I - 01 - Right Next Door to Hell" con ese disco y el tema 1 en los tags (o en el nombre del archivo): el
 * título de verdad y el número. También con el artista adelante. Si el disco o el número no coinciden, null.
 */
export function stripAlbumPrefix(title: string, album: string | null, track: string | null, artist?: string | null, rel?: string): { title: string; track: number } | null {
  const al = loose(album ?? '')
  if (!al) return null
  const m = title.trim().match(/^(.+?)\s+[-–]\s+(\d{1,3})(?:\s+[-–]\s+|\.\s+)(\S.*)$/)
  if (!m || (loose(m[1]) !== al && loose(m[1]) !== loose(artist ?? '') + al)) return null
  const n = parseInt(m[2], 10)
  const own = parseInt(track ?? '', 10) || parseInt((rel?.split('/').pop() ?? '').match(/^\d{1,3}(?!\d)/)?.[0] ?? '', 10)
  return n === own ? { title: m[3].trim(), track: n } : null
}

/** Lo mínimo de un tema que miran estas reglas. */
export interface NamedFile { rel: string; artist: string | null; title: string | null }

/** Texto comparable: sin mayúsculas, tildes, signos, ni cosas como "(Original Mix)". */
export function normalize(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\((original|radio|extended)( mix| edit| version)?\)|\[(hd|hq)\]|\(official[^)]*\)/g, ' ')
    .replace(/\b(feat|ft)\.?\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()
}

/** Títulos que repiten muchos artistas en distintos discos: no alcanzan para decir que son versiones del mismo tema. */
export const GENERIC_TITLES = new Set(['intro', 'outro', 'interludio', 'interlude', 'skit', 'bonus track', 'untitled', 'sin titulo', 'track', 'tema'])

// Las palabras de versión (core/versionwords.ts). Sin "club": se borraría de títulos como "Fight Club" o "Club Tropicana".
const VERSION_WORDS = versionRe(['mezcla', 'vivo', 'grabacion', 'remaster'], { except: ['club'] })

/**
 * El "núcleo" del título, para juntar versiones: sin nada entre paréntesis o corchetes ni un " - Radio Edit" (o remix, en
 * vivo, extended…) al final. "Hola (Swing-Ya-Mix) (Diego Ro-K)" y "Hola" dan lo mismo. Si el título repite el artista
 * adelante ("Tan Bionica - Ella"), se saca; pero lo que va después de " - " sin palabras de versión es parte del título:
 * "Tan Bionica - Ella" y "Tan Bionica - Ciudad Mágica" son temas distintos.
 */
export function titleCore(title: string, artist?: string | null): string {
  let t = title
  const parts = t.split(/\s+[-–]\s+/)
  if (artist && parts.length > 1 && normalize(parts[0]) === normalize(artist)) t = parts.slice(1).join(' - ')
  t = t.replace(/\s*[([{][^)\]}]*[)\]}]/g, ' ')
  t = t.replace(/\s+[-–]\s+([^-–]*)$/, (whole, rest: string) => (VERSION_WORDS.test(rest) ? ' ' : whole))
  // si el título es solo palabras de versión ("Karaoke", "Live"), esas palabras son el título
  return normalize(t.replace(new RegExp(VERSION_WORDS.source, 'gi'), ' ')) || normalize(t)
}

// Palabras de otra grabación que la huella puede no distinguir: un instrumental o una acapella separados del original, otra
// letra sobre la misma base ("Don't Cry [Alternate Lyrics]"), un demo. Con los nombres de los stems de Demucs ("NO_VOCALS_…",
// "VOCALS_…"; los "_" se leen como espacios). Punto 1 real, 24/10: las dos se iban a la papelera como "mismo audio".
const RECORDING = versionRe([], { extra: ['instrumental', 'acapella', 'acappella', 'accapella', 'a cappella', 'cappella', 'karaoke', 'demo', 'alternate', 'outtake', 'alt take', 'no vocals', 'vocals', 'stem', 'stems'], flags: 'g' })

function recordingWords(r: NamedFile): string {
  const text = `${r.title ?? ''} ${(r.rel.split('/').pop() ?? r.rel).replace(/\.[^.]+$/, '')}`.replace(/_/g, ' ')
  return [...new Set((text.match(RECORDING) ?? []).map(normalize))].sort().join('|')
}

/** ¿El título o el nombre dicen otra grabación (instrumental, acapella, otra letra, demo) que el otro no dice? Entonces no son copias, aunque la huella diga que suenan igual. */
export const otherRecording = (a: NamedFile, b: NamedFile) => recordingWords(a) !== recordingWords(b)

/** "Tema (1).mp3", "Tema - copia.mp3": la copia que hizo el navegador o Windows al bajar o copiar dos veces lo mismo. */
export const isCopyName = (rel: string) => /(\s*\(\d\))+$|\s-\s(copia|copy)(\s*\(\d+\))?$/i.test((rel.split('/').pop() ?? rel).replace(/\.[^.]+$/, ''))

// Palabras que no dicen qué tema es (relleno de descargas, versiones, artículos).
const FILLER = new Set(['www', 'com', 'slider', 'kz', 'official', 'oficial', 'video', 'audio', 'letra', 'lyrics', 'hd', 'hq', 'mp3', 'flac',
  'feat', 'ft', 'remix', 'mix', 'version', 'vivo', 'live', 'en', 'original', 'remaster', 'remastered', 'edit', 'extended', 'radio',
  'the', 'el', 'la', 'los', 'las', 'de', 'del', 'y', 'and'])

/** Lo que dice el nombre del archivo además del artista y el título de los tags (sin números ni relleno). */
function nameRest(r: NamedFile): string {
  const tagged = new Set(normalize(`${r.artist ?? ''} ${r.title ?? ''}`).split(' '))
  return normalize((r.rel.split('/').pop() ?? r.rel).replace(/\.[^.]+$/, '')).split(' ')
    .filter((w) => w && !tagged.has(w) && !FILLER.has(w) && !/^\d+$/.test(w)).join('')
}

/**
 * ¿Los nombres de archivo dicen temas distintos aunque los tags coincidan? Pasa con discos que tienen los mismos tags
 * rotos en todos los temas (el AL046 de KASST: artista "AL046" y título "KAS:ST" en cada uno). "07 - Jijiji" y
 * "13 - Jijiji" no: fuera del título solo cambia el número.
 */
export function namesSayDifferent(a: NamedFile, b: NamedFile): boolean {
  let x = nameRest(a), y = nameRest(b)
  // lo que tienen en común al principio o al final (el artista escrito en el nombre, "KASST") no dice nada (si es una
  // palabra: una letra suelta en común no cuenta)
  let p = 0
  while (p < x.length && p < y.length && x[p] === y[p]) p++
  if (p >= 3) { x = x.slice(p); y = y.slice(p) }
  let q = 0
  while (q < x.length && q < y.length && x[x.length - 1 - q] === y[y.length - 1 - q]) q++
  if (q >= 3) { x = x.slice(0, x.length - q); y = y.slice(0, y.length - q) }
  return x.length >= 4 && y.length >= 4 && dice(x, y) < 0.5
}

/**
 * ¿Los tags dicen temas distintos? ("Conjure Drama" y "Conjure Balearia" con el mismo audio: uno de los dos está mal
 * nombrado, y quizás el tema que querías no lo tenés.) No cuentan un título que contiene al otro ("Funkytown (Single
 * Version)") ni los que se escriben casi igual ("El juicio del ganso" / "Ganzo", "Atrévete-Te-Te" / "Atréve-Te-Te").
 */
export function titlesDisagree(items: NamedFile[]): boolean {
  const cores = items.filter((i) => i.title).map((i) => titleCore(i.title!, i.artist).replace(/ /g, '')).filter((c) => c.length >= 3)
  return cores.some((a) => cores.some((b) => !a.includes(b) && !b.includes(a) && dice(a, b) < 0.7))
}

/** Parecido entre dos textos por pares de letras (0 a 1): tolera una letra cambiada o de más. */
function dice(a: string, b: string): number {
  const pairs = (s: string) => { const m = new Map<string, number>(); for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1); return m }
  const x = pairs(a), y = pairs(b)
  let same = 0
  for (const [k, n] of x) same += Math.min(n, y.get(k) ?? 0)
  return (2 * same) / Math.max(1, a.length - 1 + b.length - 1)
}

// Lo que va entre paréntesis o corchetes y no cambia la grabación: el año, el remaster, "Single Version", el "feat." con su
// nombre, "Clean" o "Explicit", "Official Video".
const NO_CAMBIA = /^(?:(?:19|20)\d\d|remaster(?:ed|izad[oa])?|single|album|lp|mono|stereo|version|versi[oó]n|clean|explicit|official|oficial|video|videoclip|visualizer|music|musica|audio|lyrics?|letra|hd|hq|4k|\d{3,4}p|bonus|track|deluxe|edition|\d+)$/
// Lo que pegan las páginas de descarga: "[www.slider.kz]", "(youtube)", "[descargar]"
const PAGINA = /www|\.(?:com|net|org|kz|ru|to|me|io|co|ar|es|mx)\b|slider|youtu|download|descarg|mp3/i
const CREDITO = /^\s*(?:feat|ft|featuring|with|con|prod|produced)\b/i
// Ediciones que hacen fans o DJs sobre la misma grabación y casi nunca van entre paréntesis: "28Hzandup", "Bass Boosted",
// "Slowed + Reverb", "Sped Up", "Nightcore", "8D".
const EDICION = /\b(?:\d{2}\s?hz\w*|bass ?boost\w*|rebass\w*|slowed|reverb|sped up|nightcore|8d audio)\b/i

/** Lo que dicen los paréntesis del título y del nombre del archivo sobre la grabación, para comparar ("cake mix", "instrumental"). */
function agregados(r: NamedFile): string {
  const stem = (r.rel.split('/').pop() ?? r.rel).replace(/\.[^.]+$/, '').replace(/_/g, ' ')
  const out = new Set<string>()
  for (const t of [r.title ?? '', stem]) {
    for (const m of t.matchAll(/[([]([^)\]]*)[)\]]/g)) {
      if (CREDITO.test(m[1]) || PAGINA.test(m[1])) continue
      const ws = normalize(m[1].replace(/\(original\b/i, 'original')).split(' ').filter((w) => w && !NO_CAMBIA.test(w))
      if (ws.length) out.add(ws.join(' '))
    }
    const e = t.match(EDICION)
    if (e) out.add(normalize(e[0]))
  }
  return [...out].sort().join('|')
}

/** ¿Es de un disco en vivo (el disco de los tags o la carpeta)? */
const enVivo = (r: NamedFile & { album?: string | null }) => discoEnVivo(r.album ?? '') || discoEnVivo(r.rel.split('/').slice(-2, -1)[0] ?? '')

/**
 * ¿Son otra toma del mismo tema, aunque la huella diga que suenan igual o los tags coincidan? Lo que el autor marcó «No son
 * repetidos» en su biblioteca (tropiezos del 14-15/12, 36 grupos): uno de un disco en vivo y el otro de estudio (los
 * Redondos del "Estadio Chateau Carreras 2001" contra sus discos), un remix, un "Cake Mix", un "Extended Version", un
 * instrumental, "(Air Raid Vehicle)" contra "(Urban Assault Vehicle)", "(REBASSED)", "28Hzandup", y temas de artistas y
 * títulos distintos que la huella confunde (techno, psytrance). Van a Versiones, que nunca se tiran.
 */
export function otraToma(a: NamedFile & { album?: string | null }, b: NamedFile & { album?: string | null }): boolean {
  if (otherRecording(a, b) || agregados(a) !== agregados(b) || enVivo(a) !== enVivo(b)) return true
  if (!a.artist || !b.artist || !a.title || !b.title) return false
  const x = normalize(a.artist).replace(/ /g, ''), y = normalize(b.artist).replace(/ /g, '')
  const artistasDistintos = !x.includes(y) && !y.includes(x) && dice(x, y) < 0.5
  return artistasDistintos && titlesDisagree([a, b])
}
