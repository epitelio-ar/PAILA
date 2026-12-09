// "Artista entero, por discos" (DECISIONES 09/12, etapa 2 de «Buscar mejor en NAPIA»): los discos de un artista y la edición que
// se baja de cada uno, según MusicBrainz, que separa bien estudio, en vivo y compilados (Deezer los mezcla). Puro salvo `pedir`
// (en la app, con el nombre de NAPIA o PAILA y de a un pedido por segundo): se prueba con respuestas guardadas (tests/discografia.test.ts).
// - `discografia`: el artista (el que más se parece por nombre) y sus discos y EP con alguna edición oficial (sin piratas: Daft Punk
//   tenía "Discovery (Beta Version)" y "Leftovers" entre los de estudio), cada uno con su tipo.
// - `temasDeDisco`: de todas las ediciones de un disco, la original (la más vieja con la cantidad de temas de siempre, sin los de
//   lujo), con sus temas y duraciones. Un pedido por disco.
import { loose } from '../names'
import { conReintento, dormir, sinRemaster, type Pedir } from './disco'
import type { DiscoConTemas, DiscoDelArtista, Discografia, TipoDisco } from '@paila/shared/discografia'

const MB = 'https://musicbrainz.org/ws/2'
const q = (s: string) => s.replace(/"/g, '')
/** Hasta cuántos discos y EP se traen (de a 100 por pedido): un artista con más es un caso raro. */
const TOPE = 300

type MbArtista = { id: string; name: string; score?: number; aliases?: { name: string }[] }
type MbGrupo = { id: string; title: string; 'first-release-date'?: string; 'primary-type'?: string; 'secondary-types'?: string[] }
type MbTema = { title: string; length?: number | null; 'artist-credit'?: { name: string; joinphrase?: string }[] }
type MbEdicion = { id: string; title: string; date?: string; country?: string; status?: string; disambiguation?: string
  'artist-credit'?: { name: string; joinphrase?: string }[]; media?: { format?: string; 'track-count'?: number; tracks?: MbTema[] }[] }

const credito = (c: { name: string; joinphrase?: string }[] | undefined) => (c ?? []).map((a) => a.name + (a.joinphrase ?? '')).join('').trim()

/** El tipo, como lo dice MusicBrainz: un compilado en vivo es compilado; un remix, banda de sonido o demo, "otro" (oculto con los compilados). */
export function tipoDe(g: Pick<MbGrupo, 'primary-type' | 'secondary-types'>): TipoDisco {
  const s = g['secondary-types'] ?? []
  if (s.includes('Compilation')) return 'compilado'
  if (s.includes('Live')) return 'vivo'
  if (s.length) return 'otro'
  return g['primary-type'] === 'EP' ? 'ep' : 'estudio'
}

const ORDEN: TipoDisco[] = ['estudio', 'ep', 'vivo', 'compilado', 'otro']

/** Todos los discos de una consulta, de a 100, hasta el tope. */
async function paginas(pedir: Pedir, esperar: (ms: number) => Promise<void>, url: (offset: number) => string, total: 'count' | 'release-group-count'): Promise<MbGrupo[]> {
  const grupos: MbGrupo[] = []
  for (let offset = 0; offset < TOPE; offset += 100) {
    const p = await conReintento(pedir, url(offset), esperar) as { 'release-groups'?: MbGrupo[]; count?: number; 'release-group-count'?: number }
    grupos.push(...(p['release-groups'] ?? []))
    if (!p['release-groups']?.length || grupos.length >= (p[total] ?? 0)) break
  }
  return grupos
}

/** Los discos del artista. Sin MusicBrainz (no contesta, o no lo conoce): `sinMusicbrainz`, sin discos. */
export async function discografia(nombre: string, pedir: Pedir, esperar = dormir): Promise<Discografia> {
  try {
    const r = await conReintento(pedir, `${MB}/artist/?query=${encodeURIComponent(`artist:"${q(nombre)}"`)}&fmt=json&limit=10`, esperar) as { artists?: MbArtista[] }
    const quiero = loose(nombre), todos = r.artists ?? []
    // el que se llama así (o tiene ese otro nombre: "Charly García" y "Charly Garcia"); si ninguno, el primero si es casi seguro
    const a = todos.find((x) => loose(x.name) === quiero) ?? todos.find((x) => x.aliases?.some((y) => loose(y.name) === quiero)) ?? todos.find((x) => (x.score ?? 0) >= 95)
    if (!a) return { artista: nombre, discos: [], sinMusicbrainz: true }
    // los que tienen alguna edición oficial (la búsqueda lo sabe; la lista de siempre, no); si la búsqueda no trae nada, todos
    const oficiales = encodeURIComponent(`arid:${a.id} AND status:official AND (primarytype:album OR primarytype:ep)`)
    let grupos = await paginas(pedir, esperar, (o) => `${MB}/release-group/?query=${oficiales}&fmt=json&limit=100&offset=${o}`, 'count').catch((): MbGrupo[] => [])
    if (!grupos.length) grupos = await paginas(pedir, esperar, (o) => `${MB}/release-group?artist=${a.id}&type=album|ep&fmt=json&limit=100&offset=${o}`, 'release-group-count')
    const discos = grupos.map((g): DiscoDelArtista => ({ id: g.id, titulo: sinRemaster(g.title), anio: g['first-release-date']?.slice(0, 4) || null, tipo: tipoDe(g) }))
      .sort((x, y) => ORDEN.indexOf(x.tipo) - ORDEN.indexOf(y.tipo) || (x.anio ?? '9999').localeCompare(y.anio ?? '9999') || x.titulo.localeCompare(y.titulo))
    return { artista: a.name, discos }
  } catch { return { artista: nombre, discos: [], sinMusicbrainz: true } }
}

const FORMATO = ['CD', 'Digital Media']
const temasDe = (e: MbEdicion) => (e.media ?? []).reduce((n, m) => n + (m['track-count'] ?? m.tracks?.length ?? 0), 0)

/**
 * La edición que se baja: de las oficiales, las que tienen la cantidad de temas más común (las de lujo traen de más; si empatan,
 * la menor), y de esas la más vieja; a igual fecha, CD y después digital. La cantidad se cuenta en CD y digital si hay: el vinilo
 * y el casete a veces parten, juntan o suman temas (un "Yendo de la cama al living" en vinilo de 8, un "Wadu-Wadu" en casete de 15).
 */
export function original(eds: MbEdicion[]): MbEdicion | null {
  const of = eds.filter((e) => (!e.status || e.status === 'Official') && temasDe(e) > 0)
  if (!of.length) return null
  const enCd = of.filter((e) => (e.media ?? []).every((m) => FORMATO.includes(m.format ?? '')))
  const veces = new Map<number, number>()
  for (const e of enCd.length ? enCd : of) veces.set(temasDe(e), (veces.get(temasDe(e)) ?? 0) + 1)
  const comun = [...veces].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]
  const fmt = (e: MbEdicion) => { const f = e.media?.[0]?.format ?? ''; const i = FORMATO.indexOf(f); return i < 0 ? FORMATO.length : i }
  return of.filter((e) => temasDe(e) === comun).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || fmt(a) - fmt(b))[0]
}

/** La edición original del disco y sus temas (un pedido: todas las ediciones con sus temas); null si no hay ninguna oficial. */
export async function temasDeDisco(d: DiscoDelArtista, artista: string, pedir: Pedir, esperar = dormir): Promise<DiscoConTemas | null> {
  const r = await conReintento(pedir, `${MB}/release?release-group=${d.id}&inc=recordings+artist-credits+media&fmt=json&limit=100`, esperar) as { releases?: MbEdicion[] }
  const e = original(r.releases ?? [])
  if (!e) return null
  const delDisco = credito(e['artist-credit']) || artista
  const formatos = [...new Set((e.media ?? []).map((m) => m.format).filter((f): f is string => !!f))]
  const temas = (e.media ?? []).flatMap((m) => m.tracks ?? []).map((t, i) => ({ n: i + 1, artist: credito(t['artist-credit']) || delDisco, title: sinRemaster(t.title), duration: t.length ? Math.round(t.length / 1000) : null }))
  return {
    edicion: { fuente: 'musicbrainz', id: e.id, artista: delDisco, titulo: sinRemaster(e.title) || d.titulo, anio: e.date?.slice(0, 4) || d.anio, pais: e.country ?? null,
      formato: formatos.join(' + ') || null, temas: temas.length, tipo: d.tipo === 'ep' ? 'EP' : 'Album', nota: e.disambiguation || null, clase: 'original' },
    temas,
  }
}
