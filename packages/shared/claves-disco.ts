// Las claves con que se comparan los discos y los artistas al ordenar y al ir a un disco (shared/orden-discos.ts y la columna
// Disco y Artista de shared/trackinfo.ts). Corrida del 16/12 con la biblioteca del autor («Revolver por ej.»): el mismo disco
// tenía temas con «Beatles» y otros con «The Beatles», y dos temas con «Revolver (2022 Mix)» en la misma carpeta que «Revolver».
// Ordenado por artista salían separados, y tocar el disco no los traía a todos. Qué temas forman un disco: shared/discos.ts.
import { isPlaceholder } from './relleno'

/** "Revolver (2022 Mix)", "Rubber Soul (Super Deluxe)", "Abbey Road [Remastered 2009]": el disco sin la edición. */
const EDICION = /\s*[([][^)\]]*\b(?:remaster(?:ed|izado)?|deluxe|edition|edici[oó]n|expanded|anniversary|aniversario|mix|mono|stereo|est[eé]reo|bonus|reissue|reedici[oó]n)\b[^)\]]*[)\]]\s*$/i

/** Lo de arriba que suena distinto: con esto en el nombre es otro disco, no el mismo vuelto a editar (D228). */
const OTRA_MEZCLA = /\b(?:mix|mono|stereo|est[eé]reo)\b/i

function sacar(album: string, sirve: (edicion: string) => boolean): string {
  let s = album.trim()
  for (let m = s.match(EDICION); m && m.index! > 0 && sirve(m[0]); m = s.match(EDICION)) s = s.slice(0, m.index).trim()
  return s
}
/** El nombre del disco sin la edición del final (todas, si hay varias). Si todo el nombre es la edición, queda como está. */
export const sinEdicion = (album: string) => sacar(album, () => true)
/** El nombre sin lo que no cambia el disco («(Deluxe)», «[Remastered 2009]»); «(Mono)» y «(2022 Mix)» quedan: son otro. */
export const sinReedicion = (album: string) => sacar(album, (e) => !OTRA_MEZCLA.test(e))

/** Los mismos nombres se comparan miles de veces en una biblioteca grande: la cuenta de cada texto se hace una sola vez. */
export function recordar<R>(cuenta: (texto: string) => R): (texto: string) => R {
  const ya = new Map<string, R>()
  return (texto) => {
    let r = ya.get(texto)
    if (r === undefined) { r = cuenta(texto); if (ya.size >= 200_000) ya.clear(); ya.set(texto, r) }
    return r
  }
}

/** "Lobo suelto (CD 2)", "Estadio 2001, CD1", "Live Era Disc 2": el álbum sin el número de disco, y el número. */
export const albumDisc = recordar((album): Readonly<{ base: string; disc: number | null }> => {
  const m = album.match(/^(.*?)[\s,.\-–:]*[([]?\s*(?:cd|dis[ck]o?|disc)\s*0*(\d{1,2})\s*[)\]]?\s*$/i)
  return m && m[1].trim() ? { base: m[1].trim(), disc: Number(m[2]) } : { base: album.trim(), disc: null }
})

// Álbumes que no son un disco: lo que ponen los programas cuando no saben, o nombres de colecciones sueltas.
const GENERIC_ALBUM = /^(?:unknown(?: album)?|(?:[aá]lbum )?desconocido(?: \(.*\))?|album|[aá]lbum|sin (?:album|álbum|titulo|título)|untitled|youtube|soundcloud|spotify|singles?|sueltos?|temas sueltos|varios|misc(?:elaneous)?|mix(?:es)?|playlist|descargas?|downloads?|\[non-album tracks\]|non-album tracks|new folder|nueva carpeta|music|música|musica|audio|mp3|track|tracks|otros|others?|\d{1,4})$/i
/** ¿Este álbum del tag sirve para agrupar un disco? ("Álbum desconocido (03/05/2006 16:34:34)" no: relleno.ts, isPlaceholder) */
export const realAlbum = (album: string | null | undefined) => !!album && !!album.trim() && !GENERIC_ALBUM.test(album.trim()) && !isPlaceholder(album)
/** Un número solo («21», «1984») puede ser un disco si sus temas son de un mismo artista; lo que lo llama lo comprueba. */
export const nombraDisco = (album: string) => realAlbum(album) || /^\d{1,4}$/.test(album.trim())

/** El valor que más se repite (sin los vacíos); empatados, el primero que apareció o, con `menor`, el menor (el año de la edición original). */
export function masComun(xs: readonly (string | null | undefined)[], menor = false): string | null {
  const c = new Map<string, number>()
  let mejor: string | null = null, max = 0
  for (const x of xs) {
    const v = x?.trim()
    if (!v) continue
    const n = (c.get(v) ?? 0) + 1
    c.set(v, n)
    if (n > max || (menor && n === max && v < mejor!)) { max = n; mejor = v }
  }
  return mejor
}

/** Sin mayúsculas ni tildes. */
export const plano = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim() // idioma-ok

const artistaPlano = recordar((a) => plano(a).replace(/^the\s+/, ''))
/** "Various Artists" y parecidos nunca son el artista de un tema. */
export const isVarious = (s: string) => /^(various( artists)?|varios( artistas)?|va|artistas varios|v\.a\.)$/i.test(s.trim())

/** El artista para comparar: sin mayúsculas, tildes ni el «The» del principio («Beatles» = «The Beatles»). */
export const claveArtista = (a: string | null | undefined) => (a ? artistaPlano(a) : '')

/** El disco como salió, para comparar: sin «(CD 2)», mayúsculas ni tildes, y con su mezcla («patio (mono)» no es «patio»). */
export const claveSalida = recordar((album) => plano(sinReedicion(albumDisc(album).base)))
