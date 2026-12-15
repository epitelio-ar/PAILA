// «Completar desde internet»: la huella acústica también corrige un nombre que está mal, no solo completa uno que falta (el autor,
// 15/12: «¿usa la huella acústica también? Debería andar bien y ser más protagonista»). Pero el sonido solo no alcanza: medido
// sobre su biblioteca (bitácora docs/pruebas/2026-12-15-napia-1.1.6/huella.md), de 244 temas con nombre donde AcoustID decía otra
// cosa con seguridad, unos cuantos eran AcoustID equivocado («Metallica - The Unforgiven» → «Duran Duran - The Reflex», «Led
// Zeppelin - Rock And Roll» → «Ayn Rand - Track 01») o el tema de al lado del mismo disco. Por eso se propone solo cuando lo que
// dice el sonido también está en lo que el tema ya dice:
// - `cambiados`: artista y título al revés («Estoy Aqui - Shakira»);
// - `adentro`: el título trae «Artista - Título» y el artista es otra cosa (un canal: «LatinHype», «PeloMusicGroup»);
// - `escrito`: el mismo artista y el título casi igual, mal escrito («El Juicio Del Ganzo» → «ganso», «Hawai» → «Hawaii»).
// Los dos primeros, seguros (salvo que la fuente le cambie un acento a lo tuyo); el último, para mirar (a veces la forma oficial
// es de un disco que no es el tuyo). Siempre por Cambios pendientes. Puro. Tests: tests/official-huella.test.ts.
import { loose } from './names'
import { relate, titleMatch, type Found } from './official'
import { distancia } from './quisiste'
import { bareTitle } from './online/hits'
import { textos } from '@paila/shared/idioma'

export type PorHuella = 'cambiados' | 'adentro' | 'escrito'

const T = textos({
  cambiados: { es: 'por el sonido (AcoustID): el artista y el título estaban al revés', en: 'by its sound (AcoustID): the artist and the title were swapped' },
  adentro: { es: 'por el sonido (AcoustID): el título ya decía artista y tema', en: 'by its sound (AcoustID): the title already said artist and track' },
  escrito: { es: (x: string) => `por el sonido (AcoustID) es «${x}»: casi igual, escrito de otra forma`, en: (x: string) => `by its sound (AcoustID) it's «${x}»: almost the same, spelled differently` },
})

/** Cuánto se parecen dos textos sin signos ni acentos (1: iguales). */
export const parecido = (a: string, b: string) => {
  const x = loose(a), y = loose(b)
  return x && y ? 1 - distancia(x, y) / Math.max(x.length, y.length) : 0
}
const sinAcento = (c: string) => c.normalize('NFD').replace(/\p{M}/gu, '')
/**
 * ¿La forma de la fuente le cambia un acento a lo que el tema ya escribe? Agregar uno donde no había está bien («Aqui» → «aquí»);
 * moverlo o sacarlo, no: «AUTOMÁTICO» → «Autómatico» (corrida del 15/12: la fuente lo escribe mal). Entonces va para mirar.
 */
export function cambiaAcentos(propio: string, fuente: string): boolean {
  const a = [...propio.normalize('NFC').toLowerCase()], b = [...fuente.normalize('NFC').toLowerCase()]
  const i = a.map(sinAcento).join('').indexOf(b.map(sinAcento).join(''))
  return i >= 0 && a.slice(i, i + b.length).some((c, k) => c !== sinAcento(c) && c !== b[k])
}

/** Desde cuánto parecido un título es el mismo mal escrito («Hawai»/«Hawaii» 0,83; «El Bombón»/«Bombón» 0,75). */
export const ESCRITO_MIN = 0.75

/**
 * Lo que la huella corrige de un tema con nombre; vacío si coincide o si nada de lo que el tema dice respalda lo que suena.
 * `g`: la grabación más segura de AcoustID (trackid-nombres.ts, elegirGrabaciones, confianza alta).
 */
export function corregirPorHuella(t: { artist: string; title: string }, g: { artist: string; title: string }): { por: PorHuella; found: Found[] } | null {
  const artista = !!relate(t.artist, g.artist), titulo = !!titleMatch(t.title, g.title)
  if (artista && titulo) return null
  const ambos = (por: 'cambiados' | 'adentro', propio: string) => { const conf: Found['conf'] = cambiaAcentos(propio, bareTitle(g.title)) ? 'media' : 'alta'; return { por, found: [
    ...(loose(t.artist) !== loose(g.artist) ? [{ field: 'artist' as const, to: g.artist, conf, why: T[por], sources: ['acoustid' as const] }] : []),
    ...(loose(t.title) !== loose(g.title) ? [{ field: 'title' as const, to: bareTitle(g.title), conf, why: T[por], sources: ['acoustid' as const] }] : []),
  ] } }
  if (relate(t.title, g.artist) && titleMatch(t.artist, g.title)) return ambos('cambiados', t.artist)
  const lt = loose(t.title)
  if (!artista && lt.includes(loose(g.artist)) && lt.includes(loose(bareTitle(g.title)))) return ambos('adentro', t.title)
  if (artista && parecido(t.title, bareTitle(g.title)) >= ESCRITO_MIN) {
    return { por: 'escrito', found: [{ field: 'title', to: bareTitle(g.title), conf: 'media', why: T.escrito(bareTitle(g.title)), sources: ['acoustid'] }] }
  }
  return null
}
