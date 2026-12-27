// "Un disco" en NAPIA (DECISIONES 07/11): la lista oficial del disco y lo que hace falta para bajarlo entero. Puro salvo `pedir` (el pedido
// a internet, que pone quien llama): se prueba con respuestas guardadas (tests/napia-disco.test.ts).
// - `buscarDisco` / `buscarEdiciones`: MusicBrainz (reintenta si contesta 503) (las ediciones de verdad: país, formato, año) y Deezer (lo que hay en digital), sin repetir.
// - `sugerida` y `claseEdicion`: con varias ediciones, cuál se parece más a lo escrito y cuál es la original, la remasterizada o la de lujo.
// - `temasDe`: la lista oficial de una edición, con la duración (mejora la búsqueda en Soulseek).
// - `filaCarpeta`: el pedido a sockseek de la carpeta entera ("rows without a title are album downloads", con la cantidad exacta de temas).
// - `emparejar`: qué archivo de la carpeta que llegó es cada tema de la lista oficial (por el título, sin número ni artista adelante).
import { temasDiscoDeezer } from '../online/deezer-disco'
import path from 'node:path'
import { loose } from '../names'
import { listFileName } from './args'
import type { BusquedaDisco, EdicionDisco, TemaDisco } from '@paila/shared/napia'

/** Pide un JSON a internet (en la app, con el nombre de PAILA y buenos modales con MusicBrainz). */
export type Pedir = (url: string) => Promise<unknown>

const MB = 'https://musicbrainz.org/ws/2'
const DZ = 'https://api.deezer.com'
const q = (s: string) => s.replace(/"/g, '')

type MbRelease = { id: string; title: string; date?: string; country?: string; status?: string; disambiguation?: string; 'track-count'?: number; media?: { format?: string; 'track-count'?: number }[]
  'artist-credit'?: { name: string }[]; 'release-group'?: { 'primary-type'?: string } }
type DzAlbum = { id: number; title: string; nb_tracks?: number; record_type?: string; artist?: { name: string }; release_date?: string }

/**
 * "Remasterizado 2007", "(Remastered)", "- 2011 Remaster" pegado al final de un título: se saca (del disco y de cada tema; en Soulseek
 * se busca mejor sin eso) y, en el disco, queda dicho en la etiqueta de la edición ("Remasterizada"). Soda Stereo, Canción animal (13/11).
 */
const REMASTER_FIN = /\s*[-–([]?\s*(?:(?:19|20)\d{2}\s+)?remaster(?:ed|izad[oa])?(?:\s+(?:version|versi[oó]n|(?:19|20)\d{2}))*\s*[)\]]?\s*$/i
export const sinRemaster = (t: string) => { const x = t.replace(REMASTER_FIN, '').trim(); return x || t }
/** El título sin el "Remastered" pegado; si lo tenía, la edición es una remasterizada. */
const limpio = (t: string): { titulo: string; clase?: 'remaster' } => { const x = sinRemaster(t); return x === t ? { titulo: t } : { titulo: x, clase: 'remaster' } }

/** MusicBrainz contesta 503 cuando se le pide seguido (también si otra NAPIA o PAILA acaba de preguntar): se espera y se prueba otra vez. */
export async function conReintento(pedir: Pedir, url: string, esperar: (ms: number) => Promise<void>, veces = 3): Promise<unknown> {
  for (let i = 1; ; i++) {
    try { return await pedir(url) } catch (e) { if (i >= veces || !/\b(503|429)\b/.test((e as Error).message)) throw e; await esperar(1500 * i) }
  }
}
export const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** "Alma fuerte" → "Almafuerte": el nombre todo junto (sin espacios, guiones ni puntos), si cambia algo. */
export const artistaJunto = (a: string): string | null => {
  const x = a.replace(/[\s.\-_]+/g, '')
  return x.length >= 3 && x !== a.trim() ? x : null
}

/**
 * Las ediciones de "artista - disco", primero las de MusicBrainz (oficiales, de la más vieja a la más nueva), después las de Deezer.
 * `sinMusicbrainz`: MusicBrainz no contestó (ni reintentando): puede haber más ediciones que las de Deezer, y la pantalla no elige sola.
 * Si con el artista escrito no aparece nada (el autor, 05/12):
 * - prueba el nombre todo junto ("Alma fuerte" no encontraba nada: es "Almafuerte");
 * - y después solo por el nombre del disco, marcando las que están a nombre de otro (`otroArtista`): "Estaba en llamas cuando me
 *   acosté" es de Charly García pero salió a nombre de Casandra Lange.
 */
export async function buscarDisco(artista: string, titulo: string, pedir: Pedir, esperar = dormir): Promise<BusquedaDisco> {
  const primera = await buscarCon(artista, titulo, pedir, esperar)
  if (primera.ediciones.length) return primera
  const junto = artistaJunto(artista)
  if (junto) { const r = await buscarCon(junto, titulo, pedir, esperar); if (r.ediciones.length) return r }
  const solo = await buscarCon(null, titulo, pedir, esperar)
  const a = loose(artista), aj = loose(junto ?? artista)
  const ediciones = solo.ediciones.filter((e) => loose(sinRemaster(e.titulo)) === loose(sinRemaster(titulo)))
    .map((e) => { const x = loose(e.artista); return x.includes(a) || a.includes(x) || x === aj ? e : { ...e, otroArtista: true } })
  return { ediciones, sinMusicbrainz: primera.sinMusicbrainz || solo.sinMusicbrainz }
}

async function buscarCon(artista: string | null, titulo: string, pedir: Pedir, esperar: (ms: number) => Promise<void>): Promise<BusquedaDisco> {
  const out: EdicionDisco[] = []
  let sinMusicbrainz = false
  const mbq = artista ? `artist:"${q(artista)}" AND release:"${q(titulo)}"` : `release:"${q(titulo)}"`
  const dzq = artista ? `artist:"${q(artista)}" album:"${q(titulo)}"` : `album:"${q(titulo)}"`
  try {
    const r = await conReintento(pedir, `${MB}/release/?query=${encodeURIComponent(mbq)}&fmt=json&limit=15`, esperar) as { releases?: MbRelease[] }
    // de la más vieja a la más nueva (la primera suele ser la original)
    for (const x of [...(r.releases ?? [])].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))) {
      if (x.status && x.status !== 'Official') continue
      const temas = x['track-count'] ?? (x.media ?? []).reduce((a, m) => a + (m['track-count'] ?? 0), 0)
      if (!temas) continue
      const formatos = [...new Set((x.media ?? []).map((m) => m.format).filter((f): f is string => !!f))]
      out.push({ fuente: 'musicbrainz', id: x.id, artista: x['artist-credit']?.map((a) => a.name).join(' & ') || artista || '', ...limpio(x.title), anio: x.date?.slice(0, 4) || null,
        pais: x.country ?? null, formato: formatos.join(' + ') || null, temas, tipo: x['release-group']?.['primary-type'] ?? null, nota: x.disambiguation || null })
    }
  } catch { sinMusicbrainz = true /* queda Deezer, y se avisa */ }
  try {
    const r = await pedir(`${DZ}/search/album?q=${encodeURIComponent(dzq)}`) as { data?: DzAlbum[] }
    const dz = (r.data ?? []).slice(0, 8).filter((x) => x.nb_tracks)
    // la búsqueda de Deezer no trae el año: lo dice cada disco
    const anios = await Promise.all(dz.map((x) => (x.release_date ? x.release_date : pedir(`${DZ}/album/${x.id}`).then((d) => (d as DzAlbum).release_date ?? null, () => null))))
    dz.forEach((x, i) => out.push({ fuente: 'deezer', id: String(x.id), artista: x.artist?.name ?? artista ?? '', ...limpio(x.title), anio: anios[i]?.slice(0, 4) || null, pais: null, formato: 'Digital', temas: x.nb_tracks!, tipo: x.record_type ?? null }))
  } catch { /* sin Deezer */ }
  // solo las que se parecen a lo pedido (MusicBrainz trae también los que se llaman parecido), sin los "2 en 1" (dos discos juntos)
  // sin repetidas: Deezer suele tener la misma edición dos veces ("Love And Sex" y "Love and Sex")
  const pedido = loose(sinRemaster(titulo)), vistas = new Set<string>()
  const eds = out.filter((e) => {
    const k = [e.fuente, loose(e.artista), loose(e.titulo), e.anio, e.pais, e.formato, e.temas, e.clase].join('|')
    if (vistas.has(k)) return false
    vistas.add(k)
    if (e.titulo.includes('/') && !titulo.includes('/')) return false
    return loose(e.titulo).includes(pedido) || pedido.includes(loose(e.titulo))
  })
  // con varias, se dice cuál es cuál y cuál se parece más a lo escrito (sin elegirla)
  const s = eds.length > 1 ? sugerida(eds, artista ?? '', titulo) : -1
  return { ediciones: eds.map((e, i) => ({ ...e, clase: e.clase ?? claseEdicion(e, eds), ...(i === s ? { sugerida: true } : {}) })), sinMusicbrainz }
}

/** Solo las ediciones (ver `buscarDisco`). */
export const buscarEdiciones = async (artista: string, titulo: string, pedir: Pedir, esperar = dormir) => (await buscarDisco(artista, titulo, pedir, esperar)).ediciones

/** La lista oficial de una edición, en orden (con el disco 2 a continuación del 1). */
export async function temasDe(e: EdicionDisco, pedir: Pedir): Promise<TemaDisco[]> {
  if (e.fuente === 'musicbrainz') {
    const r = await pedir(`${MB}/release/${e.id}?inc=recordings+artist-credits&fmt=json`) as { media?: { tracks?: { title: string; length?: number | null; 'artist-credit'?: { name: string }[] }[] }[] }
    const ts = (r.media ?? []).flatMap((m) => m.tracks ?? [])
    return ts.map((t, i) => ({ n: i + 1, artist: t['artist-credit']?.map((a) => a.name).join(' & ') || e.artista, title: sinRemaster(t.title), duration: t.length ? Math.round(t.length / 1000) : null }))
  }
  type DzTema = { title: string; duration?: number; artist?: { name: string } }
  const r = await pedir(`${DZ}/album/${e.id}`) as { nb_tracks?: number; tracks?: { data?: DzTema[] } }
  // todos los temas: adentro vienen solo los primeros 25 (online/deezer-disco.ts)
  const todos = await temasDiscoDeezer(e.id, r, (ruta) => pedir(`${DZ}${ruta}`) as Promise<{ data?: DzTema[] }>)
  return todos.map((t, i) => ({ n: i + 1, artist: t.artist?.name ?? e.artista, title: sinRemaster(t.title), duration: t.duration ?? null }))
}

/** El nombre de la lista y de su carpeta: "Plan B - Love and Sex". */
export const nombreDisco = (artista: string, titulo: string) => listFileName(`${artista} - ${titulo}`)

/** El CSV para pedirle a sockseek la carpeta entera de una persona: una fila sin título es un disco, con la cantidad exacta de temas. */
export const COLUMNA_CANTIDAD = 'TrackCount'
export function filaCarpeta(artista: string, titulo: string, temas: number | string): string {
  const c = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  return `Artist,Title,Album,${COLUMNA_CANTIDAD}\r\n${c(artista)},,${c(titulo)},${temas}\r\n`
}

/** Lo que se le suma a sockseek para la carpeta entera: la columna con la cantidad, y que todos los archivos cumplan la calidad pedida. */
export const ARGS_CARPETA = ['--album-track-count-col', COLUMNA_CANTIDAD, '--strict-album-quality']

/**
 * "07 - Plan B - Si No Le Contesto (Remix).flac" → "sinolecontestoremix": sin número, sin el artista y sin el disco adelante, sin la
 * extensión. También "Soda Stereo - Canción animal - 02 - Un millón de años luz.flac" (artista, disco y número, en cualquier orden):
 * con eso adelante, todos los temas empezaban igual y se emparejaban mal (prueba real del 05/12).
 */
export function tituloDeArchivo(archivo: string, artista: string, disco?: string): string {
  let s = sinInvitado(path.basename(archivo, path.extname(archivo)).trim())
  const prefijos = [artista, disco].filter((x): x is string => !!x?.trim()).map((x) => x.toLowerCase())
  for (let antes = ''; antes !== s;) {
    antes = s
    s = s.replace(/^\s*(?:\d{1,2}[-.]?)?\d{1,2}\s*(?:[-._)]\s*|\s+(?=\D))/, '').replace(/^\s*[-–_.]\s*/, '')
    // solo si después viene un separador y algo más: "Canción animal" (el tema que se llama como el disco) queda
    for (const p of prefijos) if (s.toLowerCase().startsWith(p) && /^\s*[-–_]\s*\S/.test(s.slice(p.length))) s = s.slice(p.length).replace(/^\s*[-–_]\s*/, '')
  }
  return loose(s)
}

/**
 * Sin el artista invitado, que unos escriben y otros no: «My Sins Are My Savior (feat. Stromae)» de la lista oficial es el
 * «13 - My Sins Are My Savior.flac» de la carpeta (el autor, 16/12: el tema no se emparejaba, la carpeta lo tiraba como sobrante y
 * llegaba después suelto, de otra persona). Entre paréntesis o corchetes: feat., ft., featuring, with, con; sin paréntesis, solo
 * feat./ft./featuring hasta el final o hasta el guion («Madonna feat. Stromae - Tema»): «Dancing with Myself» queda entero.
 */
export const sinInvitado = (s: string) => s
  .replace(/\s*[([]\s*(?:feat\.?|ft\.?|featuring|with|con)\s[^)\]]*[)\]]/gi, '')
  .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+[^-–_()[\]]*?(?=\s*[-–_]\s|$)/gi, '')
  .trim()

/** Lo que puede sobrar al final de un título sin que sea otro tema: "(Remastered 2007)", "(Album Version)", "(Bonus Track)". */
const SOBRA = /^(?:(?:19|20)\d\d|remaster(?:ed|izad[oa])?|version|album|mono|stereo|bonus|track|digital|deluxe)*$/

/**
 * Qué archivo es cada tema de la lista oficial: el mismo título, o uno que lo contiene más un "(Remastered)" o parecido. Cada archivo
 * va a un solo tema y cada tema a un solo archivo; lo que no se parece a ninguno (un bonus, una tapa) queda afuera.
 */
export function emparejar(oficial: Pick<TemaDisco, 'n' | 'title'>[], archivos: string[], artista: string, disco?: string): Map<number, string> {
  const out = new Map<number, string>(), usados = new Set<string>()
  const t = archivos.map((f) => ({ f, k: tituloDeArchivo(f, artista, disco) }))
  const parecido = (a: string, b: string) => { const [c, l] = a.length <= b.length ? [a, b] : [b, a]; return c.length >= 4 && l.startsWith(c) && SOBRA.test(l.slice(c.length)) }
  for (const exacto of [true, false]) {
    for (const tema of oficial) {
      if (out.has(tema.n)) continue
      const k = loose(sinInvitado(tema.title))
      const hit = t.find((x) => !usados.has(x.f) && x.k && (exacto ? x.k === k : parecido(x.k, k)))
      if (hit) { out.set(tema.n, hit.f); usados.add(hit.f) }
    }
  }
  return out
}

// Varias ediciones (el autor, 13/11): NAPIA no elige sola. Lista cada una con año y cantidad de temas, marca como sugerida la que más
// se parece a lo que se escribió y no baja nada hasta que la persona elige.
const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const VACIAS = new Set(['the', 'and', 'a', 'el', 'la', 'los', 'las', 'y', 'de', 'of'])
const palabras = (s: string) => sinTildes(s).split(/[^a-z0-9]+/).filter((w) => w && !VACIAS.has(w))
const LUJO = /\b(deluxe|lujo|expanded|special|especial|anniversary|aniversario|super)\b/, REMAS = /\b(remaster(ed|izad[oa])?|reissue|reedicion)\b/
const DE_LUJO = { test: (t: string) => LUJO.test(sinTildes(t)) }, REMASTER = { test: (t: string) => REMAS.test(sinTildes(t)) }

/** El índice de la edición que más se parece a lo escrito (las palabras que faltan pesan más que las de más; si empatan, la más vieja). */
export function sugerida(eds: EdicionDisco[], artista: string, titulo: string): number {
  if (!eds.length) return -1
  const pedidas = new Set(palabras(titulo)), art = loose(artista)
  const puntos = (e: EdicionDisco) => {
    const tiene = new Set(palabras(e.titulo))
    const faltan = [...pedidas].filter((w) => !tiene.has(w)).length, sobran = [...tiene].filter((w) => !pedidas.has(w)).length
    const a = loose(e.artista), otroArtista = art && !(a.includes(art) || art.includes(a)) ? 1 : 0
    return faltan * 3 + sobran + otroArtista * 2
  }
  let mejor = 0
  eds.forEach((e, i) => {
    const b = eds[mejor], d = puntos(e) - puntos(b)
    if (d < 0 || (d === 0 && (e.anio ?? '9999') < (b.anio ?? '9999'))) mejor = i
  })
  return mejor
}

/** Qué clase de edición es, para decirlo en palabras: la original (la más vieja sin agregados), una remasterizada o una de lujo. */
export function claseEdicion(e: EdicionDisco, eds: EdicionDisco[]): 'original' | 'remaster' | 'deLujo' | null {
  if (e.clase === 'remaster' || e.clase === 'deLujo') return e.clase
  if (DE_LUJO.test(e.titulo)) return 'deLujo'
  if (REMASTER.test(e.titulo)) return 'remaster'
  // la primera sin agregados de las más viejas (MusicBrainz ya viene de la más vieja a la más nueva, por fecha entera)
  const lisas = eds.filter((x) => !x.clase && !DE_LUJO.test(x.titulo) && !REMASTER.test(x.titulo) && x.anio)
  if (eds.length < 2 || !lisas.length) return null
  const anio = lisas.reduce((m, x) => (x.anio! < m ? x.anio! : m), lisas[0].anio!)
  return lisas.find((x) => x.anio === anio) === e ? 'original' : null
}
