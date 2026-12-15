// "Un disco", el primer intento (DECISIONES 07/11): la carpeta entera de una sola persona. sockseek busca el disco y baja la carpeta que
// tiene la cantidad exacta de temas de la edición elegida (disco.ts, filaCarpeta). Lo que llega pasa por el control de calidad de
// siempre (lo trucho va a <lista>/descartados) y por los nombres de la lista; lo bueno queda en la carpeta "Artista - Disco" y se anota
// en el índice de la lista: después NAPIA baja tema por tema solo lo que falta (sockseek saltea lo anotado). Se prueba con el sockseek
// de mentira (tests/napia-disco.test.ts).
import fs from 'node:fs'
import path from 'node:path'
import { AUDIO_EXT } from '../files'
import { anotarBajados, DESCARTADOS, entregar, rutasTrabajo } from './carpetas'
import { artistaJunto, emparejar, filaCarpeta, nombreDisco } from './disco'
import { loose } from '../names'
import type { NapiaList, IntentoCarpeta, TemaDisco, FaseCarpeta, RunStatus, TrackProgress } from '@paila/shared/napia'

export interface CorridaCarpeta { done: Promise<{ cancelled: boolean }>; cancel: () => Promise<unknown> }

export interface CarpetaDeps {
  /** La carpeta de datos de NAPIA (ahí trabaja sockseek). */
  datos: string
  /** Dónde queda la lista ("Música\NAPIA\Plan B - Love and Sex"). */
  carpeta: string
  /**
   * Corre sockseek con ese CSV, esa carpeta de trabajo y ese índice (en la app: los argumentos de siempre más ARGS_CARPETA).
   * `avance`: cada vez que sockseek cuenta algo, sus temas y su problema (el Progress de la corrida), para decir en qué está.
   */
  correr: (csv: string, trabajo: string, indice: string, avance?: (p: AvanceCarpeta) => void) => CorridaCarpeta
  /** La revisión de la calidad (null: sin ffmpeg, pasa sin revisar). `motivo`: por qué es trucho, o null si sirve. */
  revisar?: ((archivo: string) => Promise<{ motivo: string | null }>) | null
  /** El nombre con que llega (los tags de la lista): core/sockseek/nombres.ts. */
  arreglar?: (pedido: { artist: string; title: string }, archivo: string) => Promise<string | null>
  /** Cortar: si vuelve true, no sigue. */
  cortado?: () => boolean
  /** Lo que se va viendo ("Buscando la carpeta entera…", "3 de 12 llegaron"). */
  onCambio?: (i: IntentoCarpeta) => void
}

/** Lo que cuenta la corrida de sockseek de la carpeta (su Progress). */
export interface AvanceCarpeta { tracks: TrackProgress[]; problem: RunStatus['problem'] }

/**
 * En qué está el intento de la carpeta, por lo que contó sockseek (el autor, 14/12: «se clava la búsqueda por uno o dos
 * minutos»: era la cola del único que tenía el disco, sin nada en pantalla). Puro.
 */
export function faseDeCorrida(p: AvanceCarpeta | null, artista: string, otroNombre: boolean): FaseCarpeta {
  const bajando = p?.tracks.filter((t) => t.state === 'bajando') ?? []
  const conBytes = bajando.filter((t) => (t.bytes ?? 0) > 0)
  if (conBytes.length) {
    const total = conBytes.reduce((a, t) => a + (t.total ?? 0), 0), van = conBytes.reduce((a, t) => a + (t.bytes ?? 0), 0)
    return { tipo: 'bajando', archivos: conBytes.length, porcentaje: total ? Math.min(100, Math.round((van / total) * 100)) : 0 }
  }
  if (bajando.length) {
    const a = bajando.find((t) => t.anuncio)?.anuncio
    return { tipo: 'enCola', cola: a?.libre === false && a.cola ? a.cola : null }
  }
  if (p?.problem?.kind === 'pausaBusquedas') return { tipo: 'turno' }
  return { tipo: 'buscando', artista, otroNombre }
}
const igual = (a: FaseCarpeta | null | undefined, b: FaseCarpeta) => JSON.stringify(a) === JSON.stringify(b)

const audios = (dir: string): string[] => {
  try { return (fs.readdirSync(dir, { recursive: true }) as string[]).map((f) => path.join(dir, String(f))).filter((f) => AUDIO_EXT.has(path.extname(f).slice(1).toLowerCase()) && fs.statSync(f).isFile()) } catch { return [] }
}
const CABEZA = 'filepath,artist,album,title,length,tracktype,state,failurereason\n'

/** Un pedido de carpeta entera: el disco, los temas que se quieren de él y cuántos archivos tiene que tener la carpeta ("12" o "5+"). */
export interface PedidoCarpeta { artista: string; titulo: string; temas: TemaDisco[]; cantidad: number | string
  /** Otros nombres del artista para buscar la carpeta si con el primero no llega nada ("Alma fuerte" → "Almafuerte", un seudónimo). */
  otros?: string[] }

/** Los otros nombres con que vale la pena buscar la carpeta: el escrito (si era otro) y el nombre todo junto; sin repetir. */
export function otrosNombres(artista: string, ...mas: (string | null | undefined)[]): string[] {
  const out: string[] = []
  for (const x of [...mas, artistaJunto(artista)]) {
    const y = x?.trim()
    if (y && y.toLowerCase() !== artista.trim().toLowerCase() && !out.some((o) => o.toLowerCase() === y.toLowerCase())) out.push(y)
  }
  // cada nombre es una búsqueda más en Soulseek (y cuentan para el límite): como mucho dos
  return out.slice(0, 2)
}

/** El primer intento de un disco. Devuelve cuántos llegaron bien y cuántos truchos, de cuántos tiene la edición. */
export async function bajarCarpetaEntera(list: NapiaList, d: CarpetaDeps): Promise<IntentoCarpeta> {
  const disco = list.disco!
  const oficial: TemaDisco[] = list.tracks.map((t, i) => ({ n: i + 1, artist: t.artist, title: t.title, duration: t.duration }))
  const intento: IntentoCarpeta = { llegaron: 0, truchos: 0, de: oficial.length }
  d.onCambio?.(intento)
  await unaCarpeta(list.name, { artista: disco.artista, titulo: disco.titulo, temas: oficial, cantidad: oficial.length, otros: otrosNombres(disco.artista, disco.escrito) }, d, intento)
  return intento
}

/**
 * Los discos de una lista común de los que se piden varios temas (el autor, 05/12: "los discos capaz se pueden descargar enteros"):
 * desde `minimo` temas del mismo artista y el mismo disco. Para esos conviene primero la carpeta del disco de una sola persona: es una
 * búsqueda en vez de una por tema, y todos salen de la misma edición (no se mezcla el original con un remaster o un vivo). Lo que no
 * está en la carpeta, o llega trucho, se baja después tema por tema, como siempre.
 */
export function discosDeLista(tracks: { artist: string; title: string; album: string | null; duration: number | null }[], minimo = 4): PedidoCarpeta[] {
  const grupos = new Map<string, PedidoCarpeta>()
  for (const t of tracks) {
    if (!t.album?.trim() || !t.artist.trim() || /^various|^varios/i.test(t.artist)) continue
    // el artista principal: "Ariana Grande feat. Missy Elliott" es del disco de Ariana Grande
    const artista = t.artist.split(/\s+(?:feat\.?|ft\.?|featuring|con|with|x|&)\s+|\s*,\s*/i)[0].trim() || t.artist
    // el mismo disco aunque unos temas digan «(Deluxe)», «(Remastered 2011)» o «[Expanded]»: sin eso, se partía en grupos de menos de `minimo`
    const k = `${loose(artista)}|${loose(t.album.replace(/\s*[([].*$/, '')) || loose(t.album)}`
    const g = grupos.get(k) ?? { artista, titulo: t.album, temas: [], cantidad: 0 }
    g.temas.push({ n: g.temas.length + 1, artist: t.artist, title: t.title, duration: t.duration })
    grupos.set(k, g)
  }
  // la carpeta tiene que tener por lo menos esos temas (no se sabe cuántos tiene el disco)
  return [...grupos.values()].filter((g) => g.temas.length >= minimo).map((g) => ({ ...g, cantidad: `${g.temas.length}+`, otros: otrosNombres(g.artista) }))
}

/** El primer intento de una lista común: la carpeta entera de cada disco del que se piden varios temas (ver `discosDeLista`). */
export async function bajarCarpetasDeLista(list: NapiaList, discos: PedidoCarpeta[], d: CarpetaDeps): Promise<IntentoCarpeta> {
  const intento: IntentoCarpeta = { llegaron: 0, truchos: 0, de: discos.reduce((a, g) => a + g.temas.length, 0) }
  d.onCambio?.(intento)
  for (const g of discos) {
    if (d.cortado?.()) break
    await unaCarpeta(list.name, g, d, intento)
  }
  return intento
}

async function unaCarpeta(lista: string, g: PedidoCarpeta, d: CarpetaDeps, intento: IntentoCarpeta): Promise<void> {
  // con el nombre oficial primero; si no llegó nada, con los otros ("Alma fuerte" → "Almafuerte"; el seudónimo o el nombre de siempre)
  // si con un nombre la encontró pero no llegó (la cola de quien la tiene, sin conexión), otro nombre es la misma búsqueda de nuevo:
  // con «Los Gardelitos» y «LosGardelitos» eran dos vueltas de la misma cola (14/12)
  const nombres = [g.artista, ...(g.otros ?? [])]
  try {
    for (const [i, artista] of nombres.entries()) {
      const r = await unNombre(lista, { ...g, artista }, d, intento, i > 0)
      if (r !== 'vacia' || d.cortado?.()) return
    }
  } finally { delete intento.fase; d.onCambio?.({ ...intento }) }
}

async function unNombre(lista: string, g: PedidoCarpeta, d: CarpetaDeps, intento: IntentoCarpeta, otroNombre = false): Promise<'cortada' | 'vacia' | 'encontrada' | 'llego'> {
  const nombre = `${nombreDisco(g.artista, g.titulo)} - carpeta entera`
  const rt = rutasTrabajo(d.datos, nombre)
  fs.mkdirSync(rt.carpeta, { recursive: true }); fs.mkdirSync(path.dirname(rt.indice), { recursive: true })
  const csv = path.join(d.datos, 'listas', `${nombre}.csv`)
  fs.mkdirSync(path.dirname(csv), { recursive: true })
  fs.writeFileSync(csv, filaCarpeta(g.artista, g.titulo, g.cantidad))
  let encontrada = false
  const fase = (p: AvanceCarpeta | null) => {
    if (p?.tracks.some((t) => t.fuente || t.state === 'bajando')) encontrada = true
    const f = faseDeCorrida(p, g.artista, otroNombre)
    if (!igual(intento.fase, f)) { intento.fase = f; d.onCambio?.({ ...intento }) }
  }
  fase(null)
  const r = d.correr(csv, rt.trabajo, rt.indice, fase)
  const fin = await r.done
  try {
    if (fin.cancelled || d.cortado?.()) return 'cortada'
    const llegados = audios(rt.carpeta)
    if (!llegados.length) return encontrada ? 'encontrada' : 'vacia'
    const pares = emparejar(g.temas, llegados, g.artista, g.titulo)
    const entregados: { artist: string; title: string; album: string; duration: number | null; path: string }[] = []
    for (const tema of g.temas) {
      const f = pares.get(tema.n)
      if (!f || d.cortado?.()) continue
      const rev = d.revisar ? await d.revisar(f).catch(() => ({ motivo: null })) : { motivo: null }
      if (rev.motivo) { entregar(f, path.join(d.carpeta, DESCARTADOS)); intento.truchos++; d.onCambio?.({ ...intento }); continue }
      const como = d.arreglar ? await d.arreglar(tema, f).catch(() => null) : null
      entregados.push({ artist: tema.artist, title: tema.title, album: g.titulo, duration: tema.duration, path: entregar(f, d.carpeta, como) })
      intento.llegaron++; intento.temas = [...(intento.temas ?? []), `${tema.artist}|${tema.title}`.toLowerCase()]; d.onCambio?.({ ...intento })
    }
    // al índice de la lista: tema por tema, sockseek saltea lo que ya llegó
    const indiceLista = rutasTrabajo(d.datos, lista).indice
    if (entregados.length) {
      fs.mkdirSync(path.dirname(indiceLista), { recursive: true })
      if (!fs.existsSync(indiceLista)) fs.writeFileSync(indiceLista, CABEZA)
      anotarBajados(indiceLista, entregados)
    }
    return 'llego'
  } finally {
    // lo que sobró de la carpeta (bonus, tapas, lo que no se pareció a ningún tema) y el pedido: fuera, era solo para este intento
    if (!fin.cancelled) for (const x of [rt.carpeta, rt.indice, csv]) fs.rmSync(x, { recursive: true, force: true })
  }
}

/** La lista de un disco para la tanda: los temas oficiales, con el disco y la duración (así se busca mejor tema por tema). */
export function listaDeDisco(disco: NapiaList['disco'] & object, temas: TemaDisco[]): NapiaList {
  return { name: nombreDisco(disco.artista, disco.titulo), source: disco.edicion.fuente === 'musicbrainz' ? 'MusicBrainz' : 'Deezer', skipped: [], disco,
    tracks: temas.map((t) => ({ artist: t.artist, title: t.title, album: disco.titulo, duration: t.duration })) }
}

