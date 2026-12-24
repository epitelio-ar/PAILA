// Qué no se manda a NAPIA al armar «Mejorar calidad» (y a sockseek): lo que no se puede conseguir así. En la bajada del 14/12 (lista de
// 853 temas) 47 dieron «Nadie lo tiene» y el autor tuvo que esperar a que NAPIA los buscara mal antes de empezar a bajar. Eran de cinco
// clases: sin artista («Oriental Voice Soundscape»), títulos genéricos («Pista 12», «Track11»), artista falso («Efectos de Sonido»,
// «Cumbia y Cuarteto», un usuario), producciones propias («type beat», «Mastered with Aurora») y karaokes. Los que quedan afuera se
// muestran aparte y se pueden mandar a mano igual. Tests: tests/no-se-manda.test.ts.
import type { DatabaseSync } from 'node:sqlite'
import { textos } from '@paila/shared/idioma'
import type { WantedItem } from '@paila/shared/types'
import type { ArtistSpelling } from './artists'
import { artistasDe, sePuedeBuscar } from './buscable'

export type MotivoAfuera = 'coleccion' | 'sinArtista' | 'artistaGenerico' | 'artistaFalso' | 'tituloGenerico' | 'propio' | 'karaoke'

/** Por qué cada clase no se manda (para la pantalla). */
export const MOTIVOS = textos({
  coleccion: { es: 'Son de Producción, Inéditos o Sets: nadie los comparte', en: 'They are in Production, Unreleased or Sets: nobody shares them' },
  sinArtista: { es: 'No tienen artista y no se puede deducir del título', en: "They have no artist and it can't be worked out from the title" },
  artistaGenerico: { es: 'El artista es genérico («Efectos de Sonido», «Varios», un género)', en: 'The artist is generic ("Sound Effects", "Various", a genre)' },
  artistaFalso: { es: 'El «artista» parece un usuario o una lista, no un artista', en: 'The "artist" looks like a user name or a playlist, not an artist' },
  tituloGenerico: { es: 'El título es genérico («Pista 12», «Track11», una fecha)', en: 'The title is generic ("Track 12", "Track11", a date)' },
  propio: { es: 'Parecen producciones o borradores propios («type beat», «Mastered with»)', en: 'They look like your own productions or drafts ("type beat", "Mastered with")' },
  karaoke: { es: 'Son karaokes o instrumentales de otros', en: "They are someone else's karaoke or instrumental versions" },
})

export type Clasificado = { manda: { artist: string; title: string } } | { afuera: MotivoAfuera }

const limpio = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Artistas que no son nadie: etiquetas de efectos, «varios», géneros (lo que pone una carpeta o una biblioteca cuando no sabe). */
const GENERICOS = new Set([
  'efectos de sonido', 'efectos', 'efectos sonoros', 'sound effects', 'sfx', 'varios', 'varios artistas', 'various', 'various artists', 'va', 'unknown', 'unknown artist',
  'desconocido', 'artista desconocido', 'sin artista', 'no artist', 'anonimo', 'anonymous', 'audio', 'track', 'pista', 'cumbia y cuarteto', 'cuarteto', 'cumbia', 'cumbia villera',
  'cumbia argentina', 'cumbia santafesina', 'rock', 'rock nacional', 'pop', 'reggaeton', 'electronica', 'techno', 'house', 'trap', 'hip hop', 'rap', 'folklore', 'tango', 'jazz',
  'clasica', 'musica clasica', 'latin', 'reggae', 'ska', 'punk', 'metal', 'bso', 'ost', 'soundtrack',
])
/** Una lista o un compilado que se coló como artista («Lali, mejores momentos»). */
const COMO_LISTA = /\b(mejores momentos|greatest hits|lo mejor de|best of|playlist|exitos de|éxitos de)\b/i
/** Un nombre de usuario: una sola palabra en minúsculas y larga («rengueravieja»). */
const COMO_USUARIO = /^[a-z][a-z0-9_.]{9,}$/

const PISTA = /^(?:audio\s*)?(?:track|pista|tema|title|t[ií]tulo)\s*[-_#.]?\s*\d+$/i
/** Fechas y horas de grabación: «1_1_21, 6.32 PM», «2024-09-13», «Nueva grabación 12». */
const FECHA = /^\d{1,2}[_./-]\d{1,2}[_./-]\d{2,4}\b|^\d{4}[_./-]\d{2}[_./-]\d{2}\b|\b\d{1,2}[.:]\d{2}\s*(?:am|pm)\b|^(?:nueva grabaci[oó]n|new recording|grabaci[oó]n|recording|voice|voz)\s*\d*$/i
const PROPIO = /\btype\s*beat\b|\bmastered\s+with\b|\bfree\s+beat\b|\bunmastered\b|\bbounce\s*\d*$|\bmaster\s*v?\d+$/i
const KARAOKE = /\bkaraoke\b|\bkaraoké\b/i

/** El artista, sin forma de artista. */
export const artistaGenerico = (a: string) => GENERICOS.has(limpio(a))
const artistaDeLista = (a: string) => COMO_LISTA.test(a) || COMO_USUARIO.test(a.trim())

/**
 * «Luis Miguel Será que no me amas (HOUSE REMIX)» → «Luis Miguel» / «Será que no me amas (HOUSE REMIX)», si el principio es un artista que
 * tu biblioteca conoce (hasta cuatro palabras, el más largo). También «Artista - Título» y un número de pista adelante («2) Natalia
 * Lafourcade   Nunca es suficiente»). null: no se puede saber.
 */
export function separarArtista(titulo: string, spell: ArtistSpelling | null): { artist: string; title: string } | null {
  const t = titulo.replace(/^\d{1,3}\s*[).\-]\s*/, '').replace(/\s+/g, ' ').trim()
  // un título de YouTube («… | Official Video», «… LETRA»): no se sabe dónde termina el artista
  if (!spell || /\||\b(?:letra|lyrics?|official|oficial|visualizer|video)\b/i.test(t)) return null
  // el artista tiene que ser uno que tu biblioteca conoce (con una sola palabra, uno de verdad frecuente: «Rei» no alcanza)
  const conocido = (a: string) => /[\p{L}\p{N}]$/u.test(a) && spell.known(a) && (a.includes(' ') || spell.count(a) >= 5)
  const rayas = t.split(/\s+[-–]\s+/)
  if (rayas.length >= 2 && conocido(rayas[0])) return { artist: rayas[0], title: rayas.slice(1).join(' - ') }
  const ps = t.split(' ')
  for (let k = Math.min(4, ps.length - 1); k >= 1; k--) {
    const a = ps.slice(0, k).join(' ')
    if (conocido(a)) return { artist: a, title: ps.slice(k).join(' ').replace(/^[-–:,|\s]+/, '') }
  }
  return null
}

/**
 * ¿Se manda a NAPIA? Sí (con el artista y el título tal como van, ya separados si venían juntos) o no, y por qué. `kind`: la colección
 * del archivo, si se sabe (los temas de Producción, Inéditos y Sets no se mandan).
 */
export function clasificar(i: { artist: string | null; title: string | null }, spell: ArtistSpelling | null = null, kind?: string | null): Clasificado {
  const a = (i.artist ?? '').trim(), t = (i.title ?? '').trim()
  if (kind === 'produccion' || kind === 'proyectos' || kind === 'sets') return { afuera: 'coleccion' }
  if (!t) return { afuera: 'tituloGenerico' }
  if (PROPIO.test(t)) return { afuera: 'propio' }
  if (KARAOKE.test(t)) return { afuera: 'karaoke' }
  if (PISTA.test(t) || FECHA.test(t)) return { afuera: FECHA.test(t) ? 'propio' : 'tituloGenerico' }
  if (a) {
    if (artistaGenerico(a)) return { afuera: 'artistaGenerico' }
    if (artistaDeLista(a)) return { afuera: 'artistaFalso' }
    return sePuedeBuscar({ artist: a, title: t }) ? { manda: { artist: a, title: t } } : { afuera: 'tituloGenerico' }
  }
  const s = separarArtista(t, spell)
  return s && s.title && !artistaGenerico(s.artist) ? { manda: s } : { afuera: 'sinArtista' }
}

/** La lista con `noSeManda` puesto en lo que NAPIA no va a recibir: así «Mejorar calidad» y Sonido dicen el mismo número (E206).
 *  En todos, estén como estén: si le cambiás el estado a uno, la pantalla ya sabe si va. */
export function marcarLoQueNoVa(db: DatabaseSync, items: WantedItem[]): WantedItem[] {
  const no = new Set(partirLista(items, artistasDe(db)).afuera.map((a) => a.item.key))
  return items.map((i) => (no.has(i.key) ? { ...i, noSeManda: true } : i))
}

/** Parte una lista: lo que va (con el artista separado si hacía falta) y lo que queda afuera con su motivo. */
export function partirLista<T extends { artist: string | null; title: string | null }>(items: T[], spell: ArtistSpelling | null, kindDe?: (i: T) => string | null | undefined): { van: T[]; afuera: { item: T; motivo: MotivoAfuera }[] } {
  const van: T[] = [], afuera: { item: T; motivo: MotivoAfuera }[] = []
  for (const item of items) {
    const c = clasificar(item, spell, kindDe?.(item))
    if ('manda' in c) van.push(c.manda.artist === (item.artist ?? '').trim() && c.manda.title === (item.title ?? '').trim() ? item : { ...item, ...c.manda })
    else afuera.push({ item, motivo: c.afuera })
  }
  return { van, afuera }
}
