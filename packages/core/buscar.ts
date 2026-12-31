// La caja de búsqueda de NAPIA y de PAILA (DECISIONES 09/12, «Buscar mejor en NAPIA», etapa 1): una sola caja entiende lo que se
// escribe o pega. Puro salvo `pedir` (el pedido a internet, que pone quien llama); se prueba con respuestas guardadas (tests/buscar.test.ts).
// - `queEs`: texto, link de Deezer (playlist, disco, tema o artista; también los cortos), de Spotify (no se lee: Chosic o Exportify) u otro.
// - `buscar`: con texto, temas, artistas y playlists de Deezer (sin cuenta ni clave). Los temas en vivo, remix o acapella van aparte
//   (salvo que se pidan); los artistas, solo los que se llaman como lo escrito (Deezer suma parecidos: "virus" traía a Soda Stereo).
// - `masEscuchado`, `playlistDeezer`: las listas. El disco de un tema, sin los compilados ("Me Verás Volver (Hits & Más)"):
//   en Soulseek se busca mejor sin eso. Sin "Remasterizado 2007" pegado al título.
import { temasDiscoDeezer } from './online/deezer-disco'
import { loose } from './names'
import { spotifyLink } from './listparse'
import { sinRemaster } from './sockseek/disco'
import { elegirMejor, enCatalogos, quisisteDecir } from './quisiste'
import { discoEnVivo, versionRe } from './versionwords'
import { claveDisco } from '@paila/shared/buscar'
import type { ArtistaHallado, DiscoHallado, Hallazgo, ListaHallada, PlaylistHallada, TemaHallado } from '@paila/shared/buscar'
import { textos } from '@paila/shared/idioma'

/** Pide un JSON a internet. */
export type Pedir = (url: string) => Promise<unknown>
/** Sigue un link corto (link.deezer.com/s/…) hasta la dirección de verdad. */
export type Seguir = (url: string) => Promise<string>

const T = textos({
  playlistDe: { es: 'Playlist de Deezer', en: 'Deezer playlist' },
  discoDe: { es: 'Disco de Deezer', en: 'Deezer album' },
  temaDe: { es: 'Tema de Deezer', en: 'Deezer track' },
  masEscuchadoDe: { es: 'Lo más escuchado en Deezer', en: 'Most played on Deezer' },
  masEscuchado: { es: (a: string) => `${a} - lo más escuchado`, en: (a: string) => `${a} - most played` },
  noEsta: { es: 'Deezer no tiene eso (puede ser privado o ya no estar)', en: "Deezer doesn't have that (it may be private or gone)" },
  noContesta: { es: (m: string) => `Deezer no contestó: ${m}`, en: (m: string) => `Deezer didn't answer: ${m}` },
  sinConexion: { es: 'Sin internet: no se puede buscar en Deezer ahora.', en: "No internet: Deezer can't be searched right now." },
})

const DZ = 'https://api.deezer.com'
/** Cuántos temas de una playlist se traen como mucho (una de 5.000 no se baja de una). */
export const TOPE_PLAYLIST = 1000

export type QueEs =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'deezer'; que: 'playlist' | 'album' | 'track' | 'artist'; id: string }
  | { tipo: 'deezerCorto'; url: string }
  | { tipo: 'spotify'; link: string }
  | { tipo: 'otroLink'; sitio: string }

const DEEZER = /https?:\/\/(?:www\.)?deezer\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(playlist|album|track|artist)\/(\d+)/i
const DEEZER_CORTO = /https?:\/\/(?:link\.deezer\.com|deezer\.page\.link|dzr\.page\.link)\/\S+/i
// los nombres de los sitios no se traducen
// idioma-ok
const SITIOS: [RegExp, string][] = [[/youtube\.com|youtu\.be/i, 'YouTube'], [/bandcamp\.com/i, 'Bandcamp'], [/soundcloud\.com/i, 'SoundCloud'], [/music\.apple\.com/i, 'Apple Music'], [/tidal\.com/i, 'Tidal'], [/musicbrainz\.org/i, 'MusicBrainz'], [/beatport\.com/i, 'Beatport'], [/discogs\.com/i, 'Discogs']]

/** Qué es lo que se escribió o pegó. */
export function queEs(entrada: string): QueEs {
  const s = entrada.trim()
  const dz = s.match(DEEZER)
  if (dz) return { tipo: 'deezer', que: dz[1].toLowerCase() as 'playlist', id: dz[2] }
  const corto = s.match(DEEZER_CORTO)
  if (corto) return { tipo: 'deezerCorto', url: corto[0] }
  const sp = /spotify/i.test(s) ? spotifyLink(s) : null
  if (sp || /open\.spotify\.com|spotify:/i.test(s)) return { tipo: 'spotify', link: sp ?? s }
  if (/^https?:\/\//i.test(s) || /^www\./i.test(s)) return { tipo: 'otroLink', sitio: SITIOS.find(([re]) => re.test(s))?.[1] ?? s.replace(/^https?:\/\/(?:www\.)?/i, '').split('/')[0] }
  return { tipo: 'texto', texto: s.replace(/\s+/g, ' ') }
}

type DzTrack = { id?: number; title: string; title_version?: string; duration?: number; isrc?: string; preview?: string; artist?: { id?: number; name: string }; album?: { id?: number; title: string; cover_medium?: string } }
type DzAlbum = { id: number; title: string; nb_tracks?: number; cover_medium?: string; artist?: { name: string } }
type DzArtist = { id: number; name: string; nb_fan?: number; nb_album?: number; picture_medium?: string }
type DzPlaylist = { id: number; title: string; nb_tracks?: number; user?: { name: string }; creator?: { name: string }; picture_medium?: string }
type DzLista<X> = { data?: X[]; total?: number; next?: string; error?: { message?: string } }

/** Sin internet: `fetch` falla por la red (sin DNS, sin ruta, cortado, se pasó el tiempo), no porque Deezer diga algo. */
const RED = /fetch failed|network|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|UND_ERR_CONNECT|UND_ERR_SOCKET|ERR_INTERNET_DISCONNECTED/i
export function esSinConexion(e: unknown): boolean {
  const x = e as { name?: string; message?: string; code?: string; cause?: { code?: string; message?: string } } | null
  if (!x) return false
  if (x.name === 'TimeoutError' || x.name === 'SinConexion') return true
  return RED.test([x.message, x.code, x.cause?.code, x.cause?.message].filter(Boolean).join(' '))
}
class SinConexion extends Error { override name = 'SinConexion' }

/** Deezer contesta los errores con 200 y un `error` adentro. */
async function dz<X>(pedir: Pedir, ruta: string): Promise<X> {
  let r: unknown
  try { r = await pedir(`${DZ}${ruta}`) } catch (e) { throw esSinConexion(e) ? new SinConexion(T.sinConexion) : new Error(T.noContesta((e as Error).message)) }
  const err = (r as { error?: { code?: number; message?: string } }).error
  if (err) throw new Error(err.code === 800 ? T.noEsta : T.noContesta(err.message ?? '?'))
  return r as X
}

/** Los compilados: el disco de un tema que salió en uno de estos no sirve para buscarlo (se busca sin disco). */
const COMPILADO = /\b(?:hits|éxitos|exitos|grandes|greatest|best of|lo mejor|lo esencial|esencial|essentials?|obras cumbres|colecci[oó]n|collection|anthology|antolog[ií]a|the very best|serie 2000|20th century masters)\b/i
/** En vivo, remix, acapella, karaoke…: otra versión que no se muestra salvo que se pida. Remaster no cuenta (es la misma grabación). */
const VERSION = versionRe(['mezcla', 'vivo', 'grabacion'], { except: ['version', 'radio', 'club', 'original', 'mix'] })
/** Un cover o un tributo (otro artista): "El Matador (Los Fabulosos Cadillacs Cover)", "Tributo A Los Fabulosos Cadillacs". */
const COVER = /\b(?:cover|covers|tributo|tribute|homenaje a)\b/i
const esVersion = (t: TemaHallado) => !!t.otraVersion
/** Deezer llama "anonymous" (o deja vacío) al dueño de una playlist sin nombre: no se muestra "de anonymous". */
const sinNombre = (n: string | undefined) => (n && !/^(?:anonymous|anonyme|an[oó]nimo|unknown|deezer user)?$/i.test(n.trim()) ? n.trim() : null)

/**
 * ¿Es otra versión? Lo dice el título ("(En Vivo)", "Remix"), o es un cover, o el disco es en vivo aunque el tema no lo diga
 * ("El Último Concierto", "MTV Unplugged", "Gira Me Verás Volver": versionwords.ts, `discoEnVivo`). Deezer no tiene el dato del
 * disco en vivo (su tipo es siempre "album"); MusicBrainz sí, pero a un pedido por segundo por disco (medido el 12/12: no conviene
 * para una caja que busca mientras se escribe; docs/pruebas/2026-12-12-napia-buscar-diseno/).
 */
function otraVersion(x: DzTrack): boolean {
  const disco = x.album?.title ?? ''
  return VERSION.test(x.title) || COVER.test(x.title) || COVER.test(disco) || discoEnVivo(disco) || (!!x.title_version && discoEnVivo(x.title_version))
}

/** Un tema de Deezer como lo usa la caja. */
export function tema(x: DzTrack): TemaHallado {
  const album = x.album?.title ? sinRemaster(x.album.title) : null
  return {
    artist: x.artist?.name ?? '', title: sinRemaster(x.title), album: album && !COMPILADO.test(album) ? album : null, duration: x.duration && x.duration > 0 ? x.duration : null, isrc: x.isrc || null,
    ...(x.id ? { id: String(x.id) } : {}), ...(x.album?.id && album && !COMPILADO.test(album) ? { albumId: String(x.album.id) } : {}), ...(x.album?.cover_medium ? { tapa: x.album.cover_medium } : {}), ...(x.id && x.preview ? { escucha: true } : {}), ...(otraVersion(x) ? { otraVersion: true } : {}),
  }
}

/** El mismo tema dos veces (otro disco, o "Remasterizado"): queda el primero, que Deezer pone más arriba. */
const clave = (t: TemaHallado) => `${loose(t.artist)}|${loose(t.title)}`
function sinRepetidos(ts: TemaHallado[]): TemaHallado[] {
  const vistas = new Map<string, number>(), out: TemaHallado[] = []
  for (const t of ts) {
    const k = clave(t), i = vistas.get(k)
    if (i == null) { vistas.set(k, out.length); out.push(t) }
    // la de estudio le gana a la en vivo que se llama igual ("De Música Ligera" de «El Último Concierto»), aunque Deezer la ponga después
    else if (out[i].otraVersion && !t.otraVersion) out[i] = t
    // el disco de verdad, no el compilado (ni el disco en vivo de otra grabación)
    else if (!out[i].album && t.album && !t.otraVersion) out[i] = { ...out[i], album: t.album, ...(t.tapa ? { tapa: t.tapa } : {}) }
  }
  return out
}

/** ¿El artista se llama como lo escrito? ("Virus" para "virus" o "virus wadu wadu"; no "Soda Stereo" para "virus"). */
const seLlama = (nombre: string, q: string) => { const a = loose(nombre), b = loose(q); return !!a && !!b && (b.includes(a) || a.includes(b)) }
/** Palabras que no alcanzan para decir que un artista está en lo escrito. */
const COMUNES = new Set(['los', 'las', 'the', 'and', 'con', 'del', 'band', 'banda', 'grupo', 'orquesta', 'dj'])
/**
 * El artista de un tema encontrado, si lo escrito lo nombra: entero ("virus wadu wadu") o por una palabra suya que no sea común
 * ("cerati crimen" → Gustavo Cerati). Deezer busca artistas con la frase entera y para "daft punk one more time" trae a un
 * artista que se llama "One More Time": los de los temas lo arreglan.
 */
const nombrado = (nombre: string, q: string) => {
  if (seLlama(nombre, q)) return true
  const palabras = new Set(q.toLowerCase().split(/\s+/).map(loose))
  return nombre.toLowerCase().split(/\s+/).map(loose).some((w) => w.length >= 4 && !COMUNES.has(w) && palabras.has(w))
}

/** Lo escrito o pegado → lo que se encontró. `seguir`: para los links cortos de Deezer (sin eso, se buscan como texto). */
export async function buscar(entrada: string, pedir: Pedir, seguir?: Seguir, extra: Extra = {}): Promise<Hallazgo> {
  let que = queEs(entrada)
  if (que.tipo === 'deezerCorto') {
    let sinRed = false
    const largo = seguir ? queEs(await seguir(que.url).catch((x) => { sinRed = esSinConexion(x); return '' })) : null
    if (sinRed) return { tipo: 'sinConexion' }
    que = largo?.tipo === 'deezer' ? largo : { tipo: 'otroLink', sitio: 'Deezer' }
  }
  if (que.tipo === 'spotify') return { tipo: 'spotify', link: que.link }
  if (que.tipo === 'otroLink') return { tipo: 'otroLink', sitio: que.sitio }
  if (que.tipo === 'deezer') {
    try { return { tipo: 'lista', lista: await deLink(que.que, que.id, pedir) } } catch (x) { if (x instanceof SinConexion) return { tipo: 'sinConexion' }; throw x }
  }
  if (!que.texto) return { tipo: 'resultados', temas: [], versiones: [], artistas: [], playlists: [], mejor: null }
  return buscarTexto(que.texto, pedir, extra, !extra.talCual)
}

/**
 * Texto: temas, artistas y playlists, y lo de la línea de arriba (el mejor resultado). Si lo escrito tenía un error se corrige
 * solo con los nombres de Deezer, de tu música y (si Deezer no lo tiene) de MusicBrainz; si Deezer no lo tenía así, se vuelve a
 * buscar ya corregido. `corregir` = false en esa segunda vuelta, y cuando la persona pide lo escrito tal cual.
 */
async function buscarTexto(q: string, pedir: Pedir, extra: Extra, corregir: boolean): Promise<Hallazgo> {
  const e = encodeURIComponent(q)
  const [ts, as, ps, ds] = await Promise.all([
    // sin internet no es un error: la caja lo dice en una línea (y PAILA muestra igual lo de tu música)
    dz<DzLista<DzTrack>>(pedir, `/search?q=${e}&limit=40`).catch((x) => { if (x instanceof SinConexion) return null; throw x }),
    dz<DzLista<DzArtist>>(pedir, `/search/artist?q=${e}&limit=10`).catch(() => ({ data: [] }) as DzLista<DzArtist>),
    dz<DzLista<DzPlaylist>>(pedir, `/search/playlist?q=${e}&limit=15`).catch(() => ({ data: [] }) as DzLista<DzPlaylist>),
    extra.discos ? dz<DzLista<DzAlbum>>(pedir, `/search/album?q=${e}&limit=12`).catch(() => ({ data: [] }) as DzLista<DzAlbum>) : null,
  ])
  if (!ts) return { tipo: 'sinConexion' }
  // si lo escrito ya dice "en vivo" o "remix", no se esconde nada
  const pideVersion = VERSION.test(q) || COVER.test(q)
  const todos = sinRepetidos((ts.data ?? []).map(tema).filter((t) => t.title))
  const temas = todos.filter((t) => pideVersion || !esVersion(t)).slice(0, 12)
  const versiones = pideVersion ? [] : todos.filter(esVersion).slice(0, 12)
  const artistas = await artistasDe(q, as.data ?? [], ts.data ?? [], pedir)
  // las playlists de usuarios: solo las que tienen algo (3 temas o más), sin repetidas (Deezer arma varias iguales), las más grandes primero
  const vistas = new Set<string>()
  const playlists = (ps.data ?? []).filter((p) => (p.nb_tracks ?? 0) >= 3).filter((p) => { const k = `${loose(p.title)}|${p.nb_tracks}`; if (vistas.has(k)) return false; vistas.add(k); return true })
    .slice(0, 10).sort((a, b) => (b.nb_tracks ?? 0) - (a.nb_tracks ?? 0)).slice(0, 5).map(playlist)
  // los discos: sin los en vivo (salvo que se pidan) ni el mismo dos veces (la edición "Remastered")
  const dVistos = new Set<string>()
  const discos = ds ? (ds.data ?? []).filter((d) => d.title && (pideVersion || !discoEnVivo(d.title))).map(disco).filter((d) => { const k = `${loose(d.artista)}|${loose(d.titulo)}`; if (dVistos.has(k)) return false; dVistos.add(k); return true }).slice(0, 8) : undefined
  const lo = { tipo: 'resultados' as const, temas, versiones, artistas, playlists, ...(discos ? { discos } : {}) }
  const mejor = elegirMejor(q, temas, artistas)
  if (!corregir) return { ...lo, mejor }
  // un error de tipeo se corrige solo, con los nombres de Deezer, los de tu música y (si Deezer no lo tiene) MusicBrainz
  const deDeezer = [...(as.data ?? []).map((a) => a.name), ...todos.map((t) => t.artist)]
  const tiene = enCatalogos(q, todos, deDeezer)
  const deMb = tiene ? [] : await mbArtistas(q, pedir)
  const corregido = quisisteDecir(q, [...(extra.conocidos?.() ?? []), ...deDeezer, ...deMb, ...todos.map((t) => t.title)])
  if (!corregido) return { ...lo, mejor }
  // Una corrección vale si con ella el catálogo encuentra lo pedido. Si no (un edit, un remix que no está publicado: "Rumba Samba
  // Mambo (DJ Mhark Rework)" pasaba a "…Mamba…"), lo escrito queda como está: es lo que se va a buscar tal cual.
  // Deezer ya lo encontró bien (busca aproximado): se muestra lo mismo; si no, se busca de nuevo, ya corregido
  // (si «lo tiene» por una palabra suelta y nada es lo pedido, también: «tru la la» trae temas de cualquiera que se llame «La»)
  if (tiene) { const m = elegirMejor(corregido, temas, artistas); if (m) return { ...lo, corregido, mejor: m }; if (mejor) return { ...lo, mejor } }
  const otra = await buscarTexto(corregido, pedir, extra, false)
  if (otra.tipo !== 'resultados') return otra
  return otra.mejor || (!pideVersion && (otra.temas.length || otra.artistas.length)) ? { ...otra, corregido } : { ...lo, mejor }
}

/** Lo que el programa suma a la búsqueda: los artistas de tu música (bien escritos), para corregir lo escrito. */
export interface Extra { conocidos?: () => Iterable<string>
  /** También los discos que coinciden (un pedido más a Deezer). */
  discos?: boolean
  /** Lo escrito, sin corregir nada («Buscar «tru la la» tal cual»). */
  talCual?: boolean }

const MB = 'https://musicbrainz.org/ws/2'
/** Los artistas que MusicBrainz sugiere para lo escrito (búsqueda aproximada, "~"), solo cuando Deezer no lo tiene. */
async function mbArtistas(q: string, pedir: Pedir): Promise<string[]> {
  const ws = q.split(/\s+/).map((w) => w.replace(/[+\-!(){}[\]^"~*?:\\/&|]/g, '')).filter((w) => w.length > 1)
  if (!ws.length) return []
  // un nombre escrito con espacios de más («tru la la»): también todo junto
  const juntas = ws.length > 1 && ws.length < 5 && ws.join('').length <= 14 ? [ws.join('')] : []
  try {
    const r = await pedir(`${MB}/artist?query=${encodeURIComponent([...ws, ...juntas].map((w) => `${w}~`).join(' '))}&limit=5&fmt=json`) as { artists?: { name: string; score?: number }[] }
    return (r.artists ?? []).filter((a) => (a.score ?? 0) >= 70).map((a) => a.name)
  } catch { return [] }
}

/** Los artistas: los que se llaman como lo escrito y los de los temas que lo escrito nombra (con sus fans y discos), los más conocidos primero. */
async function artistasDe(q: string, buscados: DzArtist[], temas: DzTrack[], pedir: Pedir): Promise<ArtistaHallado[]> {
  const out = new Map<string, DzArtist>()
  for (const a of buscados) if (seLlama(a.name, q)) out.set(String(a.id), a)
  const deTemas = [...new Map(temas.filter((t) => t.artist?.id && t.artist.name && nombrado(t.artist.name, q)).map((t) => [String(t.artist!.id), t.artist!])).entries()]
    .filter(([id]) => !out.has(id)).slice(0, 2)
  const datos = await Promise.all(deTemas.map(([id]) => dz<DzArtist>(pedir, `/artist/${id}`).catch(() => null)))
  for (const a of datos) if (a?.id) out.set(String(a.id), a)
  return [...out.values()].sort((a, b) => (b.nb_fan ?? 0) - (a.nb_fan ?? 0)).slice(0, 4).map(artista)
}

const artista = (a: DzArtist): ArtistaHallado => ({ id: String(a.id), nombre: a.name, fans: a.nb_fan ?? 0, discos: a.nb_album ?? 0, foto: a.picture_medium ?? null })
const playlist = (p: DzPlaylist): PlaylistHallada => ({ id: String(p.id), titulo: p.title, temas: p.nb_tracks ?? 0, de: sinNombre(p.user?.name) ?? sinNombre(p.creator?.name), foto: p.picture_medium ?? null })
const disco = (d: DzAlbum): DiscoHallado => ({ id: String(d.id), titulo: sinRemaster(d.title), artista: d.artist?.name ?? '', temas: d.nb_tracks ?? 0, tapa: d.cover_medium ?? null })

/** Lo más escuchado de un artista en Deezer (hasta 100), sin repetidos ni versiones en vivo o remix (va la de estudio). */
export async function masEscuchado(id: string, nombre: string, cuantos: number, pedir: Pedir): Promise<ListaHallada> {
  const n = Math.max(1, Math.min(100, Math.round(cuantos)))
  // se piden de más: los repetidos (el mismo tema en el disco y en el compilado) se van
  const r = await dz<DzLista<DzTrack>>(pedir, `/artist/${encodeURIComponent(id)}/top?limit=${Math.min(100, n + 15)}`)
  return { nombre: T.masEscuchado(nombre), fuente: T.masEscuchadoDe, temas: sinRepetidos((r.data ?? []).map(tema)).filter((t) => !esVersion(t)).slice(0, n) }
}

/** Una playlist de Deezer entera (de a 100, hasta el tope). */
export async function playlistDeezer(id: string, pedir: Pedir, tope = TOPE_PLAYLIST): Promise<ListaHallada> {
  const p = await dz<DzPlaylist & { tracks?: DzLista<DzTrack> }>(pedir, `/playlist/${encodeURIComponent(id)}`)
  const total = p.nb_tracks ?? 0
  let temas = (p.tracks?.data ?? []).map(tema)
  // la playlist trae los primeros (hasta 400); el resto, de a 100
  while (temas.length < Math.min(total, tope)) {
    const r = await dz<DzLista<DzTrack>>(pedir, `/playlist/${encodeURIComponent(id)}/tracks?index=${temas.length}&limit=100`)
    const mas = (r.data ?? []).map(tema)
    if (!mas.length) break
    temas = temas.concat(mas)
  }
  return { nombre: p.title, fuente: T.playlistDe, temas: temas.slice(0, tope), ...(total > tope ? { cortada: true } : {}) }
}

/** Un disco de Deezer entero (el de un resultado). */
/** Las tapas de los discos de un artista de Deezer, por nombre (`claveDisco`): para «Un disco», cuya lista sale de MusicBrainz. */
export async function tapasDeArtista(id: string, pedir: Pedir): Promise<Record<string, string>> {
  if (!/^\d+$/.test(id)) return {}
  const r = await dz<DzLista<DzAlbum>>(pedir, `/artist/${id}/albums?limit=100`).catch(() => null)
  const tapas: Record<string, string> = {}
  for (const d of r?.data ?? []) { const k = claveDisco(d.title ?? ''), t = d.cover_medium; if (k && t && !tapas[k]) tapas[k] = t }
  return tapas
}
export const discoDeezer = (id: string, pedir: Pedir): Promise<ListaHallada> => deLink('album', id, pedir)

/** La lista de un link de Deezer: una playlist, un disco, un tema solo o lo más escuchado de un artista. */
async function deLink(que: 'playlist' | 'album' | 'track' | 'artist', id: string, pedir: Pedir): Promise<ListaHallada> {
  if (que === 'playlist') return playlistDeezer(id, pedir)
  if (que === 'artist') { const a = await dz<DzArtist>(pedir, `/artist/${id}`); return masEscuchado(id, a.name, 25, pedir) }
  if (que === 'track') { const t = await dz<DzTrack>(pedir, `/track/${id}`); const x = tema(t); return { nombre: `${x.artist} - ${x.title}`, fuente: T.temaDe, temas: [x] } }
  const d = await dz<{ title: string; cover_medium?: string; nb_tracks?: number; artist?: { name: string }; tracks?: DzLista<DzTrack> }>(pedir, `/album/${id}`)
  const titulo = sinRemaster(d.title)
  // todos los temas (adentro vienen solo los primeros 25)
  const todos = await temasDiscoDeezer(id, d, (ruta) => dz<DzLista<DzTrack>>(pedir, ruta))
  // del disco, cada tema con el nombre del disco (aunque parezca compilado: es lo que se pidió)
  return { nombre: `${d.artist?.name ?? ''} - ${titulo}`.replace(/^ - /, ''), fuente: T.discoDe, ...(d.artist?.name ? { disco: { id, artista: d.artist.name, titulo } } : {}), temas: todos.map((x) => ({ ...tema(x), album: titulo, ...(d.cover_medium ? { tapa: d.cover_medium } : {}) })) }
}
