// La caja de PAILA busca primero en tu música (el autor, 09/12: "¿tiene que conectarse a internet sí o sí? ¿prioriza los archivos
// que sí están?"): temas, artistas y discos que ya tenés, al instante y sin internet, como el buscador de Tu música (las mismas
// palabras sin tildes, todas tienen que estar). Lo de internet viene después, abajo (core/buscar.ts). Puro: recibe las filas.
import { plano } from '@paila/shared/tableview'
import type { EnTuMusica, GrupoLocal, TemaLocal } from '@paila/shared/buscar'
import { quisisteDecir } from './quisiste'

/** Lo mínimo de cada tema de la base para buscar (ipc/buscar.ts lo lee de `files`). */
export interface FilaLocal { id: number; artist: string | null; albumArtist: string | null; title: string | null; album: string | null; rel: string; duration: number | null }

export const TOPES = { temas: 8, artistas: 4, discos: 4 }

/** Sin tags, el nombre del archivo (sin carpeta, número ni extensión), como hace la tabla. */
function nombres(f: FilaLocal): { artist: string; title: string } {
  const artist = f.artist || f.albumArtist || ''
  if (f.title && artist) return { artist, title: f.title }
  const base = (f.rel.split('/').pop() ?? f.rel).replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^\(?\d{1,3}\)?\s*[-.)]?\s*/, '')
  const m = base.match(/^(.+?)\s+-\s+(.+)$/)
  if (m && !artist) return { artist: m[1], title: f.title || m[2] }
  return { artist, title: f.title || base }
}

const tiene = (texto: string, palabras: string[]) => palabras.every((w) => texto.includes(w))

/** Más arriba lo que coincide de lleno: el nombre igual a lo escrito, después el que lo tiene entero, después el resto. */
function puntaje(nombre: string, palabras: string[]): number {
  const n = plano(nombre), q = palabras.join(' ')
  return n === q ? 3 : n.startsWith(q) ? 2 : tiene(n, palabras) ? 1 : 0
}

interface Junta { nombre: string; artistas: Map<string, number>; temas: number; puntaje: number }
function juntar(m: Map<string, Junta>, clave: string, nombre: string, artista: string, pts: number) {
  const g = m.get(clave) ?? { nombre, artistas: new Map<string, number>(), temas: 0, puntaje: pts }
  g.temas++
  if (artista) g.artistas.set(artista, (g.artistas.get(artista) ?? 0) + 1)
  m.set(clave, g)
}
/** El artista que más se repite (un disco de varios artistas queda con el de su álbum o el de más temas). */
const elDeMas = (a: Map<string, number>) => [...a].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null
const ordenar = (m: Map<string, Junta>, tope: number, conArtista: boolean): GrupoLocal[] =>
  [...m.values()].sort((a, b) => b.puntaje - a.puntaje || b.temas - a.temas || a.nombre.localeCompare(b.nombre, 'es'))
    .slice(0, tope).map((g) => ({ nombre: g.nombre, artista: conArtista ? elDeMas(g.artistas) : null, temas: g.temas }))

/** Como `buscarEnTuMusica`, pero si con lo escrito no hay nada, prueba con los nombres de tus artistas bien escritos (core/quisiste.ts). */
export function buscarConArreglo(filas: FilaLocal[], texto: string, artistas: Iterable<string>, topes = TOPES): EnTuMusica {
  const r = buscarEnTuMusica(filas, texto, topes)
  if (r.total || r.artistas.length || r.discos.length) return r
  const c = quisisteDecir(texto, artistas)
  return c ? { ...buscarEnTuMusica(filas, c, topes), corregido: c } : r
}

/** Lo escrito → los temas, artistas y discos tuyos que coinciden. `total`: cuántos temas coinciden en todo (para "Ver los N"). */
export function buscarEnTuMusica(filas: FilaLocal[], texto: string, topes = TOPES): EnTuMusica {
  const palabras = plano(texto).split(/\s+/).filter(Boolean)
  if (!palabras.length) return { temas: [], artistas: [], discos: [], total: 0 }
  const temas: (TemaLocal & { pts: number })[] = []
  const artistas = new Map<string, Junta>(), discos = new Map<string, Junta>()
  for (const f of filas) {
    const { artist, title } = nombres(f)
    const albumArtist = f.albumArtist || artist
    if (tiene(plano(`${artist} ${title} ${f.album ?? ''}`), palabras)) {
      temas.push({ id: f.id, artist, title, album: f.album || null, duration: f.duration, pts: puntaje(title, palabras) * 2 + puntaje(`${artist} ${title}`, palabras) })
    }
    if (artist && tiene(plano(artist), palabras)) juntar(artistas, plano(artist), artist, '', puntaje(artist, palabras))
    if (f.album && tiene(plano(`${f.album} ${albumArtist}`), palabras)) juntar(discos, plano(f.album), f.album, albumArtist, puntaje(f.album, palabras))
  }
  temas.sort((a, b) => b.pts - a.pts || a.artist.localeCompare(b.artist, 'es') || a.title.localeCompare(b.title, 'es'))
  return {
    temas: temas.slice(0, topes.temas).map(({ pts: _, ...t }) => t),
    artistas: ordenar(artistas, topes.artistas, false),
    discos: ordenar(discos, topes.discos, true),
    total: temas.length,
  }
}
