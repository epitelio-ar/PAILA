// El orden de los discos en la tabla (el autor, 15/12: «los discos están desordenados… Revolver por ej.»): un disco se lee
// por número de pista, sus discos por año y los dobles por CD 1, CD 2. Toda columna ordena primero por lo suyo y, cuando
// empata (el mismo artista, el mismo disco, el mismo año, el mismo género, la misma carpeta…), sigue este orden. También
// el filtro exacto de un disco o de un artista («disco:"Revolver"», «artista:"The Beatles"») que usan los enlaces de la app.
// Sin React y sin la base: lo usan la interfaz y el proceso principal (bibliotecas grandes, core/tableindex.ts).
import type { Track } from './types'
import { display, fileName, folder } from './trackinfo'
import { claveArtista, plano, sinEdicion } from './claves-disco'

/** "Lobo suelto (CD 2)", "Estadio 2001, CD1", "Live Era Disc 2": el álbum sin el número de disco, y el número. */
export function albumDisc(album: string): { base: string; disc: number | null } {
  const m = album.match(/^(.*?)[\s,.\-–:]*[([]?\s*(?:cd|dis[ck]o?|disc)\s*0*(\d{1,2})\s*[)\]]?\s*$/i)
  return m && m[1].trim() ? { base: m[1].trim(), disc: Number(m[2]) } : { base: album.trim(), disc: null }
}

/** La carpeta del disco: "Disco/CD2" o "Disco/Volumen 2" es parte de "Disco" (un álbum doble). */
export const discParent = (dir: string) => dir.replace(/\/(?:cd|dis[ck]o?|vol(?:umen|ume)?\.?)\s*0*\d{1,2}(?:\s*[-–].*)?$/i, '')

/** El número de disco por la carpeta del tema ("Disco/CD2/01.mp3" = 2). */
export function discOf(rel: string): number | null {
  const m = rel.match(/(?:^|\/)(?:cd|dis[ck]o?|disc|vol(?:umen|ume)?\.?)\s*0*(\d{1,2})(?:\s*[-–][^/]*)?\/[^/]+$/i)
  return m ? Number(m[1]) : null
}

/**
 * El lugar del tema en su disco, para ordenar: "3", "03/12" = 3; "2-05" = disco 2, tema 5; los lados de un vinilo ("A1", "B2")
 * van A antes que B. Sin número en el tag, el del principio del nombre del archivo ("05 - Taxman.mp3", "1-05 Taxman.flac",
 * "B2 - Tema.mp3"). null = no hay número.
 */
export function lugarEnDisco(track: string | null | undefined, archivo: string): { disc: number | null; n: number } | null {
  const tag = (track ?? '').trim()
  let m = tag.match(/^([A-Za-z])\s*0*(\d{1,2})$/)
  if (m) return { disc: null, n: (m[1].toUpperCase().charCodeAt(0) - 64) * 100 + Number(m[2]) }
  m = tag.match(/^0*(\d{1,2})\s*[-.]\s*0*(\d{1,3})(?:\s*\/\s*\d+)?$/)
  if (m) return { disc: Number(m[1]), n: Number(m[2]) }
  m = tag.match(/^0*(\d{1,4})(?:\s*\/\s*\d+)?$/)
  if (m && Number(m[1]) > 0) return { disc: null, n: Number(m[1]) }
  const base = archivo.replace(/\.[^.]+$/, '')
  m = base.match(/^\(?([A-Da-d])(\d{1,2})\)?(?:[\s._)-]|$)/)
  if (m) return { disc: null, n: (m[1].toUpperCase().charCodeAt(0) - 64) * 100 + Number(m[2]) }
  m = base.match(/^\(?0*(\d{1,2})[-.]0*(\d{2,3})\)?[\s._)-]/)
  if (m) return { disc: Number(m[1]), n: Number(m[2]) }
  m = base.match(/^\(?0*(\d{1,3})\)?(?:[\s._)-]|$)/)
  if (m && Number(m[1]) > 0) return { disc: null, n: Number(m[1]) }
  return null
}

const collator = new Intl.Collator('es', { numeric: true })

/** Un tema dentro de su disco, para ordenar: número de disco y de pista, y el nombre del archivo si no hay número. */
export interface EnDisco { rel: string; track: string | null; album: string | null }
const lugarDe = (t: EnDisco) => {
  const archivo = t.rel.slice(t.rel.lastIndexOf('/') + 1)
  const l = lugarEnDisco(t.track, archivo)
  return { disc: l?.disc ?? (t.album ? albumDisc(t.album).disc : null) ?? discOf(t.rel) ?? 1, n: l?.n ?? Number.MAX_SAFE_INTEGER, archivo }
}
/** Ordena los temas de un mismo disco: CD 1 antes que CD 2, por número de pista (también «2-05», «A1» o el del nombre del archivo). */
export function compararEnDisco(a: EnDisco, b: EnDisco): number {
  const x = lugarDe(a), y = lugarDe(b)
  return x.disc - y.disc || x.n - y.n || collator.compare(x.archivo, y.archivo)
}

/** El disco para comparar: sin «(CD 2)», sin la edición («(2022 Mix)», «(Super Deluxe)»), sin mayúsculas ni tildes. */
export const claveDisco = (album: string) => plano(sinEdicion(albumDisc(album).base))
const cmpTexto = (a: string, b: string) => (a === b ? 0 : !a ? 1 : !b ? -1 : collator.compare(a, b))

/** Lo que define el lugar de un tema en el orden de los discos. */
interface Lugar { artista: string; anio: string; disco: string; carpeta: string; disc: number; n: number; archivo: string }

/**
 * Los temas en el orden de los discos: artista del disco, año, disco, carpeta, número de disco y de pista, nombre del archivo.
 * El artista del disco es el del álbum, el que más se repite, o ninguno si es un compilado (varios artistas sin artista del
 * álbum: así sus temas quedan juntos y en orden). Devuelve una lista nueva.
 */
export function ordenDeDiscos(tracks: readonly Track[]): Track[] {
  // los temas de un mismo disco: misma carpeta (los CD 1 y CD 2 juntos) y mismo álbum sin el número de disco
  const grupos = new Map<string, Track[]>()
  const base = new Map<Track, { disco: string; carpeta: string; disc: number | null }>()
  for (const t of tracks) {
    const ad = t.album?.trim() ? albumDisc(t.album) : null
    const carpeta = discParent(folder(t))
    const disco = ad ? plano(sinEdicion(ad.base)) : ''
    base.set(t, { disco, carpeta, disc: ad?.disc ?? discOf(t.rel) })
    if (!disco) continue
    const k = `${carpeta}\u0000${disco}`
    const g = grupos.get(k)
    if (g) g.push(t); else grupos.set(k, [t])
  }
  const artistaDe = new Map<Track, string>(), anioDe = new Map<Track, string>()
  for (const g of grupos.values()) {
    const anio = masComun(g.map((t) => (t.year ?? '').trim().slice(0, 4)), true) // un tema con otro año (una reedición) no se separa del disco; empatados, el primero (Revolver: 7 de 1966 y 7 de 2009)
    for (const t of g) anioDe.set(t, anio)
    const delAlbum = masComun(g.map((t) => claveArtista(t.albumArtist)))
    const artistas = new Set(g.map((t) => claveArtista(display(t).artist)).filter(Boolean))
    const a = delAlbum || (artistas.size > Math.max(2, g.length / 2) ? '' : masComun(g.map((t) => claveArtista(display(t).artist))))
    for (const t of g) artistaDe.set(t, a)
  }
  const lugares: Lugar[] = tracks.map((t) => {
    const b = base.get(t)!
    const l = lugarEnDisco(t.track, fileName(t))
    return {
      artista: artistaDe.get(t) ?? claveArtista(display(t).artist), anio: anioDe.get(t) ?? (t.year ?? '').trim().slice(0, 4), disco: b.disco, carpeta: plano(b.carpeta),
      disc: l?.disc ?? b.disc ?? 1, n: l?.n ?? Number.MAX_SAFE_INTEGER, archivo: plano(fileName(t)),
    }
  })
  // cada texto pasa a ser su puesto (el comparador de idioma, una vez por valor distinto): con 100.000 temas, mucho más rápido
  const rango = (vals: string[]) => {
    const unicos = [...new Set(vals)].sort(cmpTexto), r = new Map(unicos.map((v, i) => [v, i]))
    return Int32Array.from(vals, (v) => r.get(v)!)
  }
  const ar = rango(lugares.map((l) => l.artista)), an = rango(lugares.map((l) => l.anio)), di = rango(lugares.map((l) => l.disco))
  const ca = rango(lugares.map((l) => l.carpeta)), fi = rango(lugares.map((l) => l.archivo))
  const idx = Array.from({ length: tracks.length }, (_, i) => i)
  idx.sort((i, j) => ar[i] - ar[j] || an[i] - an[j] || di[i] - di[j] || ca[i] - ca[j]
    || lugares[i].disc - lugares[j].disc || lugares[i].n - lugares[j].n || fi[i] - fi[j])
  return idx.map((i) => tracks[i])
}

/** El valor que más se repite; con `menor`, entre los empatados el menor (el año de la edición original). */
function masComun(xs: string[], menor = false): string {
  const c = new Map<string, number>()
  let mejor = '', max = 0
  for (const x of xs) if (x) { const n = (c.get(x) ?? 0) + 1; c.set(x, n); if (n > max || (menor && n === max && x < mejor)) { max = n; mejor = x } }
  return mejor
}

// ── El filtro exacto de un disco o de un artista ──────────────────────────────────────────────────────────────────────

/** Lo que va entre comillas: sin comillas adentro (un disco con comillas en el nombre se busca igual, sin ellas). */
const entre = (s: string) => `"${s.replace(/"/g, ' ').replace(/\s+/g, ' ').trim()}"`

/** La búsqueda que muestra solo ese disco (y, si se sabe, solo el de ese artista: hay muchos «Grandes éxitos»). */
export const busquedaDeDisco = (disco: string, artista?: string | null, en = false) =>
  `${en ? 'album' : 'disco'}:${entre(sinEdicion(albumDisc(disco).base))}${artista?.trim() ? ` ${en ? 'artist' : 'artista'}:${entre(artista)}` : ''}`

/** La búsqueda que muestra solo los temas de ese artista (como artista del tema o del disco). */
export const busquedaDeArtista = (artista: string, en = false) => `${en ? 'artist' : 'artista'}:${entre(artista)}`

/**
 * Los artistas que figuran en un crédito: «Aaron Smith feat. Luvli» → Aaron Smith y Luvli; «A*S*Y*S, Kai Tracid, Tom Wax» → los
 * tres. Solo parte por «feat./ft./featuring» y por comas: «&», «y» o «x» suelen ser parte del nombre («Simon & Garfunkel»). Un
 * crédito sin nada de eso es un solo artista. (Ir al artista desde el menú de un tema llevaba al crédito entero: prueba del 16/12.)
 */
export function artistasDelCredito(credito: string | null | undefined): string[] {
  const partes = (credito ?? '').split(/\s*(?:,|\(?\b(?:feat|ft|featuring)\b\.?)\s*/i).map((x) => x.replace(/[()]/g, '').trim()).filter(Boolean)
  return [...new Map(partes.map((x) => [claveArtista(x), x])).values()]
}

export interface Exactos { disco: string | null; artista: string | null; resto: string }

/** Separa de lo buscado los filtros exactos `disco:"…"` y `artista:"…"` (o album:/artist:); lo demás se busca como siempre. */
export function filtrosExactos(q: string): Exactos {
  let disco: string | null = null, artista: string | null = null
  const resto = q.replace(/(?:^|\s)(disco|album|álbum|artista|artist):"([^"]*)"?/gi, (_m, k: string, v: string) => {
    if (/^(?:disco|album|álbum)$/i.test(k)) disco = claveDisco(v); else artista = claveArtista(v)
    return ' '
  })
  return { disco, artista, resto: resto.trim() }
}

/** ¿El tema es de ese disco / de ese artista? (sin mayúsculas ni tildes; el disco sin «(CD 2)» ni la edición; el artista sin «The», o uno de su crédito) */
export function cumpleExactos(t: Track, e: Exactos): boolean {
  if (e.disco != null && (!t.album || claveDisco(t.album) !== e.disco)) return false
  // el artista del tema o del disco, o uno de los que figuran en el crédito («Aaron Smith feat. Luvli» es de Aaron Smith y de Luvli)
  if (e.artista != null && ![t.artist, t.albumArtist, display(t).artist].some((a) => a && (claveArtista(a) === e.artista || artistasDelCredito(a).some((x) => claveArtista(x) === e.artista)))) return false
  return true
}
