// Track ID (core/trackid.ts): qué nombre se propone. Qué nombre no dice qué tema es, cómo se eligen las grabaciones de
// AcoustID, lo que no se propone (lo mismo que ya tiene) o se propone con cuidado (otro artista), y las instrumentales y
// acapellas (oficiales, separadas por PAILA o con la voz sacada por otro programa). Puro, sin audio. Tests: tests/trackid.test.ts.
import { STEMS4_FOLDER, STEMS_FOLDER } from './stems/separar'
import { isPlaceholder, isSite, loose } from './names'
import { bareTitle, creditText, isVarious } from './online/hits'
import { relate } from './official'
import { artistParts, isSeparator } from './artists'
import type { AcoustHit } from './online/sources'
import type { TrackIdGuess } from '@paila/shared/types'

/** Lo que AcoustID tiene que decir para creerle (0 a 1), como en los sets. */
export const ACOUSTID_MIN = 0.6

/** Un título que no dice nada: vacío, de relleno («Track 5») o el nombre de una página («y2mate.com»). */
export const tituloVacio = (t: string | null) => !t?.trim() || isPlaceholder(t.trim()) || isSite(t)
/** Un artista que no dice nada (vacío, «Unknown Artist», «[unknown]» de MusicBrainz, «Various Artists», una página). */
export const artistaVacio = (a: string | null) => tituloVacio(a) || isVarious(a!)
/**
 * ¿El nombre que tiene en la base NO dice qué tema es? Sin título o con uno de relleno («Track 5», «Pista 12», «Unknown»),
 * o sin un artista de verdad («Unknown Artist - I Wish», «[unknown] - Sometimes»). «Las Pastillas del Abuelo - Track 5»
 * tampoco dice cuál es (corrida supervisada del 13/12). Un título que es un número («22», «911», «0800») sí es un nombre:
 * hay temas que se llaman así.
 */
export const sinNombreUtil = (artist: string | null, title: string | null): boolean => tituloVacio(title) || artistaVacio(artist)

/**
 * ¿La propuesta dice lo mismo que el nombre que ya tiene? Mismo título sin contar signos ni mayúsculas, y el mismo artista
 * (o ninguno). Corrida del 13/12: «[unknown] - Mmbl» recibía «MMBL», sin artista: aceptarlo solo cambiaba las mayúsculas.
 */
export const yaLoDice = (hoy: { artist: string | null; title: string | null }, g: Pick<TrackIdGuess, 'artist' | 'title'>) =>
  !!hoy.title && loose(hoy.title) === loose(g.title) && (!g.artist || loose(g.artist) === loose(hoy.artist ?? ''))

/**
 * Un tema que ya tiene un nombre útil («¿Qué tema es?» desde el clic derecho) y por internet dicen que es de otro artista:
 * puede ser que el nombre esté mal, o que AcoustID tenga la huella mal enganchada (corrida del 13/12: «Kinder Malo, Louly,
 * Omar Varela, Zava - Mentira» → «Ana Mena feat. RK - Mentira»). Como mucho «probable», como en «Completar desde internet».
 */
export const conNombreHoy = (hoy: { artist: string | null; title: string | null }, g: TrackIdGuess): TrackIdGuess =>
  g.source !== 'biblioteca' && g.confidence === 'alta' && !sinNombreUtil(hoy.artist, hoy.title) && g.artist && !mismoArtista(hoy.artist!, g.artist) ? { ...g, confidence: 'media' } : g
/** ¿Comparten algún artista? «YSY A, BAXIAN, SPONSOR DIOS» y «Ysy A» sí; «Duki, Khea» y «Duki & KHEA» también. */
const mismoArtista = (a: string, b: string) => {
  const partes = (x: string) => [x, ...artistParts(x).filter((p) => !isSeparator(p))]
  return partes(a).some((x) => partes(b).some((y) => !!relate(x, y)))
}

/** La parte de un tema que es un archivo: sin voz o solo la voz. */
export type Parte = 'instrumental' | 'acapella'
const SUFIJO: Record<Parte, string> = { instrumental: 'Instrumental', acapella: 'Acapella' }
/**
 * ¿El texto dice que es la instrumental o la acapella? «Esto No Para (Instrumental)», «El Circulo (Instrumentales)»,
 * «Shadow (Acappella)», «Karaoke», y las pistas separadas con otro programa («NO_VOCALS_…», «VOCALS_…»).
 * «Liquid Instrumentalism» no.
 */
export function parteDe(texto: string | null | undefined): Parte | null {
  const t = (texto ?? '').replace(/_+/g, ' ')
  if (/^\s*no ?vocals?\b|\binstrumental(?:es)?\b|\bkaraoke\b|\bsin voz\b/i.test(t)) return 'instrumental'
  if (/^\s*vocals?\b|\ba ?cap+el+as?\b|\bvocals? only\b|\bsolo (?:la )?voz\b/i.test(t)) return 'acapella'
  return null
}
/** La parte que dice el archivo: su título, si no su nombre, si no su carpeta. */
export const parteDelArchivo = (ruta: string, title: string | null): Parte | null => {
  const partes = ruta.split(/[\\/]/)
  return parteDe(title) ?? parteDe(partes[partes.length - 1].replace(/\.[^.]+$/, '')) ?? (partes.length > 1 ? parteDe(partes[partes.length - 2]) : null)
}
/** Cómo nombra PAILA lo que separa: «Artista - Tema (Acapella) 130 BPM Em». */
const NOMBRE_DE_PAILA = /\((?:Acapella|Instrumental|Batería|Bajo)\) \d+ BPM\b/
/** ¿La ruta es de una separación hecha por PAILA? (su carpeta de fábrica o su forma de nombrar) */
export const separadaPorPailaRuta = (ruta: string): boolean => {
  const partes = ruta.split(/[\\/]/)
  return partes.some((x) => x === STEMS_FOLDER || x === STEMS4_FOLDER) || NOMBRE_DE_PAILA.test(partes[partes.length - 1])
}

/**
 * Las propuestas para una instrumental o una acapella (decisión del autor, 13/12: hay artistas que publican sus discos
 * también así, como Kase.O con «El Círculo»):
 * 1. si la huella encuentra la grabación oficial instrumental o acapella (en tu biblioteca o en AcoustID, que son las de
 *    MusicBrainz), se propone tal como se publicó, con el disco de esa edición, y va primero;
 * 2. (las separaciones hechas por PAILA no llegan acá: se quedan con su nombre);
 * 3. si el archivo dice que es instrumental o acapella y lo que se encontró es la versión con voz, se propone el nombre
 *    del tema con «(Instrumental)» o «(Acapella)», como mucho «probable» y sin disco (ese disco es el de la versión con voz).
 * Sin parte, el disco no se propone (un compilado no es «el disco» del tema).
 */
export function ajustarParte(guesses: TrackIdGuess[], parte: Parte | null): TrackIdGuess[] {
  const oficial = (g: TrackIdGuess) => parteDe(g.title) != null
  const out = guesses.map((g): TrackIdGuess => {
    const gp = parteDe(g.title)
    if (gp) return parte && gp !== parte ? { ...g, confidence: 'baja' } : g
    const base = { source: g.source, fileId: g.fileId, ...(g.rel !== undefined ? { rel: g.rel } : {}), artist: g.artist }
    if (!parte) return { ...base, title: g.title, confidence: g.confidence }
    return { ...base, title: `${g.title} (${SUFIJO[parte]})`, confidence: g.confidence === 'alta' ? 'media' : g.confidence }
  })
  const orden = (g: TrackIdGuess, i: number) => (parte && oficial(guesses[i]) && parteDe(guesses[i].title) === parte ? 0 : 1)
  // la versión con voz con «(Instrumental)» agregado dice lo mismo que la oficial: queda la oficial (corrida del 13/12,
  // «Black or White (instrumental)» y «Black or White» de otros discos)
  const visto = new Set<string>()
  return out.map((g, i) => ({ g, k: orden(g, i), i })).sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.g)
    .filter((g) => { const k = `${loose(g.artist ?? '')}|${loose(g.title)}`; if (visto.has(k)) return false; visto.add(k); return true })
}

/** Una grabación de AcoustID que dura esto más o menos que el audio es otra versión (como en «Completar desde internet»). */
const MISMA_DURACION_S = 7

/**
 * Las propuestas de AcoustID, como las arma «Completar desde internet» (core/official.ts, decideByPrint): una huella suele
 * venir con decenas de grabaciones del mismo tema (cada compilado tiene la suya) y el orden en que llegan no dice nada.
 * Corrida del 13/12: «Dawn Penn - You Don't Love Me (No, No, No)» trajo 49, y PAILA proponía las tres primeras: una con
 * el apóstrofo perdido («You Dont Love Me») y una «(original radio mix)». Se agrupan las que se escriben igual sin contar
 * signos ni mayúsculas, se descartan las que duran otra cosa (si queda alguna), y gana el grupo de un disco de verdad (no
 * solo compilados), después el más repetido; se propone su forma más común. Lo que viene en el mismo resultado que el
 * primero con la mitad o menos de grabaciones va como dudoso. El crédito, como lo escribe PAILA («feat.»
 * siempre igual) y sin «Various Artists» ni «[unknown]».
 */
export function elegirGrabaciones(res: AcoustHit[], seconds: number): TrackIdGuess[] {
  const todas = res.filter((x) => x.score >= ACOUSTID_MIN).flatMap((h, cual) => h.recordings.map((r) => ({ r, score: h.score, cual })))
  const cerca = todas.filter(({ r }) => r.length != null && Math.abs(r.length - seconds) <= MISMA_DURACION_S)
  const grupos = new Map<string, { artist: string | null; formas: Map<string, number>; discos: Map<string, number>; n: number; score: number; odd: boolean; en: Set<number> }>()
  for (const { r, score, cual } of cerca.length ? cerca : todas) {
    const credit = r.credit.filter((c) => !artistaVacio(c.name))
    const artist = credit.length ? creditText(credit) : null, title = bareTitle(r.title)
    const k = `${loose(artist ?? '')}|${loose(title)}`
    const g = grupos.get(k) ?? { artist, formas: new Map<string, number>(), discos: new Map<string, number>(), n: 0, score: 0, odd: true, en: new Set<number>() }
    if (r.release) g.discos.set(r.release, (g.discos.get(r.release) ?? 0) + (r.odd ? 1 : 3)) // el disco de verdad pesa más que un compilado
    g.en.add(cual); g.n++; g.score = Math.max(g.score, score); g.odd = g.odd && !!r.odd
    g.formas.set(title, (g.formas.get(title) ?? 0) + 1)
    grupos.set(k, g)
  }
  // un resultado claramente más seguro va primero; entre parecidos, el de un disco de verdad y el más repetido
  const orden = (a: { score: number; odd: boolean; n: number }, b: typeof a) =>
    Math.abs(a.score - b.score) > 0.1 ? b.score - a.score : Number(a.odd) - Number(b.odd) || b.n - a.n || b.score - a.score
  // una grabación suelta al lado de un tema con muchas, en el mismo resultado de AcoustID, suele estar mal enganchada ahí
  // (corrida del 13/12: «Crazy in Love» traía «Bonnie Tyler - Lost in France»; «September», «The Daily Pravda»): dudosa
  const ranked = [...grupos.values()].sort(orden).slice(0, 3)
  return ranked.map((g, i) => ({
    source: 'acoustid' as const, fileId: null, artist: g.artist, title: [...g.formas].sort((a, b) => b[1] - a[1])[0][0],
    ...(g.discos.size ? { album: [...g.discos].sort((a, b) => b[1] - a[1])[0][0] } : {}),
    confidence: i > 0 && 2 * g.n <= ranked[0].n && [...g.en].some((x) => ranked[0].en.has(x)) ? 'baja' as const : g.score >= 0.85 ? 'alta' as const : 'media' as const,
  }))
}
