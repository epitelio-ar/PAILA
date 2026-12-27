// Qué es un disco en Tu música, una sola vez para todos: el número del costado y de Temas (tableview.ts, libraryStats), la grilla de
// Discos, la de Artistas, la página de un disco y la de un artista, la búsqueda exacta `disco:"…"` y «Escuchar el disco» (core/playerqueue.ts).
// D228 (el autor, 22/12): la unidad es el disco como salió. Adentro de un disco nunca se separa por mezcla; aparte van solo otra
// edición (otro nombre: «(Mono)», «(2022 Mix)») o el mismo lugar (disco y número de pista) dos veces, que son dos copias. Por eso:
//   1. los temas de una carpeta (con sus CD 1 y CD 2) y un nombre van juntos; si un lugar se repite, los separa el nombre de la
//      edición y, si es otro disco que se llama igual («Grandes éxitos»), el artista;
//   2. lo mismo en otra carpeta se suma si se completan (un disco repartido) y queda aparte si un lugar se repite (otra copia). El
//      lugar de un tema sin número de pista es su título: una copia suelta de un tema que el disco ya tiene no se mete adentro;
//   3. dos discos que salieron juntos («Lobo suelto/Cordero atado», CD 1 y CD 2) son dos, cada uno con su nombre (D66a); y
//      «TruenoTierra2» al lado de «Trueno Tierra» es su CD 2.
// De acá salen también los discos de Tapas y Discos completos (core/albums.ts) y los que llegaron hace poco (core/inicio.ts).
// Sin React y sin la base: recibe los temas y no depende de en qué orden vengan.
import type { Track } from './types'
import { artistasDelCredito, claveDisco, clavesDe, creditosDe, discParent, esDelArtista, invitadosDelCredito, lugarDeTema } from './orden-discos'
import { albumDisc, claveArtista, claveSalida, isVarious, masComun, nombraDisco, plano, realAlbum, recordar, sinReedicion } from './claves-disco'
import { resumenDisco, type Disco } from './pagina-disco'
import { isPlaceholder } from './relleno'
import { setReason } from './sets'
import { display } from './trackinfo'

/** Lo que hace falta de un tema para saber de qué disco es (la cola del reproductor los lee de la base así). */
export type TemaEnDisco = Pick<Track, 'id' | 'rootId' | 'rel' | 'kind' | 'artist' | 'albumArtist' | 'title' | 'album' | 'track'> & { missing?: Track['missing']; duration?: Track['duration'] }

export interface Grupo<T> { temas: T[]; /** La clave de su artista; '' si es de varios. */ artista: string; /** Se lista y se cuenta. */ listado: boolean
  /** Su nombre, si no es el de los tags («Cordero atado», de «Lobo suelto/Cordero atado (CD 2)»). */ nombre?: string
  /** El CD de los temas que no lo dicen bien (id → CD). */ cds?: ReadonlyMap<number, number> }

/** Desde cuántos temas se cuenta como disco: con uno o dos sueltos de un disco, sus temas van entre los sueltos de su artista. */
export const MINIMO_DISCO = 3

const carpetaDe = (rel: string) => (rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '')
const artistaDe = (t: TemaEnDisco) => claveArtista(t.albumArtist) || claveArtista(artistasDelCredito(display(t as Track).artist)[0])
/** El artista de un grupo: el del disco; si no lo dice, el de la mayoría de sus temas; si son todos distintos, ninguno. */
function artistaDelGrupo(ts: readonly TemaEnDisco[]): string {
  const delAlbum = masComun(ts.map((t) => claveArtista(t.albumArtist)))
  if (delAlbum) return delAlbum
  const de = ts.map(artistaDe).filter(Boolean)
  return new Set(de).size > Math.max(2, ts.length / 2) ? '' : masComun(de) ?? ''
}
/** Un título para comparar: solo letras y números, sin «(Remastered)»; «(Mono)» y «(2022 Mix)» quedan. */
const tituloLiso = recordar((titulo) => { const s = plano(sinReedicion(titulo)); return s.replace(/[^\p{L}\p{N}]/gu, '') || s })
type Cds = ReadonlyMap<number, number>
const titulo = (t: TemaEnDisco) => tituloLiso(display(t as Track).title)
/** Los lugares que ocupan unos temas en su disco: el CD y la pista de cada uno; el que no tiene número ocupa el de su título. */
class Lugares {
  private pistas = new Set<string>()
  private sinPista: string[] = []
  private temas: TemaEnDisco[] = []
  private losTitulos: Set<string> | null = null
  /** Si adentro hay un lugar dos veces. */
  readonly repite: boolean
  constructor(ts: readonly TemaEnDisco[], cds?: Cds) {
    let repite = false
    const conPista: TemaEnDisco[] = []
    for (const t of ts) {
      const l = lugarDeTema(t)
      if (l.n == null) { this.sinPista.push(titulo(t)); continue }
      const pista = `${cds?.get(t.id) ?? l.disc}|${l.n}`
      if (this.pistas.has(pista)) repite = true
      this.pistas.add(pista); conPista.push(t)
    }
    this.temas.push(...ts)
    if (this.sinPista.length && !repite) {
      const los = new Set(conPista.map(titulo))
      for (const t of this.sinPista) { if (los.has(t)) repite = true; los.add(t) }
    }
    this.repite = repite
  }
  /** Los títulos, solo si hacen falta (alguno sin número): en una biblioteca grande casi nunca. */
  private get titulos() { return this.losTitulos ??= new Set(this.temas.map(titulo)) }
  /** Un mismo lugar en los dos: la misma pista o, si a uno le falta el número, el mismo título. */
  choca(o: Lugares): boolean {
    for (const x of o.pistas) if (this.pistas.has(x)) return true
    return o.sinPista.some((x) => this.titulos.has(x)) || this.sinPista.some((x) => o.titulos.has(x))
  }
  sumar(o: Lugares) { for (const x of o.pistas) this.pistas.add(x); this.sinPista.push(...o.sinPista); this.temas.push(...o.temas); this.losTitulos = null }
}

function partirPor<T>(ts: readonly T[], clave: (t: T) => string): T[][] {
  const m = new Map<string, T[]>()
  for (const t of ts) { const k = clave(t), g = m.get(k); if (g) g.push(t); else m.set(k, [t]) }
  return [...m.values()]
}
/** Los temas de una carpeta con el mismo nombre de disco: uno solo, salvo que un lugar se repita y el nombre o el artista lo expliquen. */
function partir<T extends TemaEnDisco>(ts: T[], cds: Cds): T[][] {
  const seRepite = (x: T[]) => new Lugares(x, cds).repite
  if (!seRepite(ts)) return [ts]
  const ediciones = partirPor(ts, (t) => claveSalida(t.album!))
  if (ediciones.length > 1 && ediciones.length * 2 <= ts.length) return ediciones.flatMap((x) => partir(x, cds))
  const artistas = partirPor(ts, artistaDe)
  return artistas.length > 1 && artistas.length * 2 <= ts.length && !artistas.some(seRepite) ? artistas : [ts]
}

/** «TruenoTierra2»: el 2 pegado al nombre («Vol2» y «Parte2» no: son otro disco). */
const PEGADO = /^(.*\p{L})([2-9])$/u, NO_ES_CD = /(?:vol|volumen|volume|parte|part|pt|lado|side)$/
const segundo = (clave: string) => { const m = clave.match(PEGADO); return m && !NO_ES_CD.test(m[1]) ? { de: m[1].replace(/[^\p{L}\p{N}]/gu, ''), cd: Number(m[2]) } : null }
/** Los nombres que pueden ser de un mismo disco: sin edición, CD ni el 2 pegado (para no leer la biblioteca entera: core/playerqueue.ts). */
export const familiaDeDisco = recordar((album) => { const c = claveDisco(album); return segundo(c)?.de ?? (c.replace(/[^\p{L}\p{N}]/gu, '') || c) })

/** «Lobo suelto/Cordero atado» → los dos nombres (con «/» en el medio, cada uno con letras); si no, null. */
export function joinedNames(album: string): string[] | null {
  const parts = album.split(/\s*\/\s*/).map((p) => p.trim())
  return parts.length === 2 && parts.every((p) => p.length >= 2 && /\p{L}{2}/u.test(p)) ? parts : null
}
/** Dos discos que salieron juntos, uno en cada CD: sus dos nombres. La barra del artista («AC/DC en vivo») no cuenta. */
function dosEnUno(temas: readonly TemaEnDisco[], artista: string, cd: (t: TemaEnDisco) => number): string[] | null {
  if (!temas[0].album!.includes('/')) return null
  const nombre = masComun(temas.map((t) => albumDisc(t.album!).base))!, dos = joinedNames(nombre)
  if (!dos || (artista.includes('/') && plano(nombre).includes(artista))) return null
  const hay = new Set(temas.map(cd))
  return hay.size === 2 && hay.has(1) && hay.has(2) ? dos : null
}

const juntado = new WeakMap<readonly TemaEnDisco[], Grupo<TemaEnDisco>[]>()
/** Los temas por carpeta (con sus CD 1 y CD 2) y nombre; «TruenoTierra2» va con «Trueno Tierra», y en `cds` queda que es su CD 2. */
function juntarSegundos<T extends TemaEnDisco>(con: readonly T[], cds: Map<number, number>): Map<string, T[]> {
  const m = new Map<string, T[]>(), segundos = new Map<string, NonNullable<ReturnType<typeof segundo>> & { donde: string }>()
  for (const t of con) {
    const donde = `${t.kind}\u0000${t.rootId}\u0000${discParent(carpetaDe(t.rel))}\u0000`, clave = claveDisco(t.album!), k = donde + clave, g = m.get(k)
    if (g) { g.push(t); continue }
    m.set(k, [t])
    const s = segundo(clave)
    if (s) segundos.set(k, { ...s, donde })
  }
  for (const [k, s] of segundos) {
    const primero = [...m.keys()].find((o) => o !== k && !segundos.has(o) && o.startsWith(s.donde) && o.slice(s.donde.length).replace(/[^\p{L}\p{N}]/gu, '') === s.de)
    if (!primero) continue
    for (const t of m.get(k)!) if (lugarDeTema(t).disc === 1) cds.set(t.id, s.cd)
    m.get(primero)!.push(...m.get(k)!)
    m.delete(k)
  }
  return m
}
/** Todos los temas en sus discos (los que no dicen disco, o ya no están, no van en ninguno). La misma lista no se junta dos veces. */
export function discosDe<T extends TemaEnDisco>(tracks: readonly T[]): Grupo<T>[] {
  const ya = juntado.get(tracks)
  if (ya) return ya as Grupo<T>[]
  const con = tracks.filter((t) => t.album?.trim() && !t.missing)
  // de carpeta en carpeta: lo de adentro, junto, salvo que se repita un lugar
  const cds = new Map<number, number>(), cd = (t: TemaEnDisco) => cds.get(t.id) ?? lugarDeTema(t).disc
  const partes = [...juntarSegundos(con, cds).values()].flatMap((ts) => partir(ts, cds))
    .map((temas) => ({ temas, artista: artistaDelGrupo(temas), nombre: masComun(temas.map((t) => claveSalida(t.album!)))!, donde: temas.reduce((m, t) => (t.rel < m ? t.rel : m), temas[0].rel) }))
  // lo que se llama igual en otra carpeta: se suma al más grande con el que se completa
  const grupos: Grupo<T>[] = []
  for (const iguales of partirPor(partes, (p) => `${p.temas[0].kind}\u0000${p.nombre}\u0000${p.artista}`)) {
    iguales.sort((a, b) => b.temas.length - a.temas.length || (a.donde < b.donde ? -1 : 1))
    const hechos: { temas: T[]; hay: Lugares }[] = []
    for (const p of iguales) {
      const suyos = new Lugares(iguales.length > 1 ? p.temas : [], cds)
      const con = hechos.find((h) => !h.hay.choca(suyos))
      if (con) { con.temas.push(...p.temas); con.hay.sumar(suyos) } else hechos.push({ temas: [...p.temas], hay: suyos })
    }
    for (const { temas } of hechos) {
      const artista = iguales[0].artista, dos = dosEnUno(temas, artista, cd), los = dos ? dos.map((_, i) => temas.filter((t) => cd(t) === i + 1)) : [temas]
      for (const [i, suyos] of los.entries()) {
        const album = dos?.[i] ?? temas[0].album!
        const nombra = realAlbum(album) || (nombraDisco(album) && !!artista)
        // un set o un enganchado no es un disco (shared/sets.ts)
        const listado = temas[0].kind === 'musica' && suyos.length >= MINIMO_DISCO && nombra && !suyos.every((t) => setReason(t.rel, t.duration, t))
        grupos.push({ temas: suyos, artista, listado, ...(dos ? { nombre: album, cds: new Map(suyos.map((t) => [t.id, 1])) } : cds.size ? { cds } : {}) })
      }
    }
  }
  juntado.set(tracks, grupos)
  return grupos
}

/** Un disco en la grilla: lo justo para dibujarlo. */
export interface DiscoEnLista { /** Un tema suyo: con él se abre su página y de él sale la tapa. */ id: number; titulo: string; artista: string | null; anio: string | null; n: number; ids: number[] }

const orden = new Intl.Collator('es', { numeric: true })
const listas = new WeakMap<readonly Track[], DiscoEnLista[]>()
const resumenes = new WeakMap<Grupo<Track>, Disco>()
/** El resumen de un disco, armado una vez. */
function resumenDe(g: Grupo<Track>): Disco {
  let d = resumenes.get(g)
  if (!d) resumenes.set(g, d = resumenDisco(g.temas, g))
  return d
}
/** Los discos de la Música, por artista (los de varios, al final) y por año. */
export function listaDeDiscos(tracks: readonly Track[]): DiscoEnLista[] {
  const ya = listas.get(tracks)
  if (ya) return ya
  const r = discosDe(tracks).filter((g) => g.listado).map((g) => ({ g, d: resumenDe(g) }))
    .sort((a, b) => +!a.g.artista - +!b.g.artista || orden.compare(a.g.artista, b.g.artista) || orden.compare(a.d.anio ?? '9999', b.d.anio ?? '9999') || orden.compare(a.d.titulo, b.d.titulo) || a.d.temas[0].id - b.d.temas[0].id)
    .map(({ g, d }) => ({ id: d.temas[0].id, titulo: d.titulo, artista: g.artista ? d.artista : null, anio: d.anio, n: d.temas.length, ids: d.temas.map((t) => t.id) }))
  listas.set(tracks, r)
  return r
}

/** ¿El disco se llama así? El nombre propio o el de sus tags, enteros. */
const seLlama = (g: Grupo<TemaEnDisco>, clave: string) => (!!g.nombre && claveSalida(g.nombre) === clave) || g.temas.some((t) => claveSalida(t.album!) === clave)

/** Los temas de los discos que se llaman así (con su edición: «Patio» no trae «Patio (Mono)»), para la búsqueda `disco:"…"`. */
export function temasDelDisco<T extends TemaEnDisco>(tracks: readonly T[], clave: string): Set<T> {
  const si = new Set<T>()
  for (const g of discosDe(tracks)) if (seLlama(g, clave)) for (const t of g.temas) si.add(t)
  for (const t of tracks) if (t.missing && t.album && claveSalida(t.album) === clave) si.add(t) // el que ya no está sigue en la tabla, tachado
  return si
}

/** Qué disco se pidió: el de un tema (lo exacto) o, si solo se sabe cómo se llama, el nombre y su artista. */
export interface PedidoDisco { disco: string; artista: string | null; id: number | null }

/**
 * El disco pedido, entero. Si el tema es una copia suelta (uno o dos temas) de un disco que está entero en otro lado, ese disco. Null:
 * no hay temas de un disco así.
 */
export function paginaDeDisco(tracks: readonly Track[], p: PedidoDisco): Disco | null {
  const grupos = discosDe(tracks), suyo = p.id != null ? grupos.find((g) => g.temas.some((t) => t.id === p.id)) : undefined
  const abrir = (g: Grupo<Track>) => { const d = resumenDe(g); return g.artista ? d : { ...d, artista: null } }
  if (suyo && suyo.temas.length >= MINIMO_DISCO) return abrir(suyo)
  const clave = claveSalida(p.disco), quien = claveArtista(p.artista)
  const otros = grupos.filter((g) => seLlama(g, clave) && (!quien || g.temas.some((t) => esDelArtista(t, quien))))
    .sort((a, b) => +(b.temas[0].kind === 'musica') - +(a.temas[0].kind === 'musica') || b.temas.length - a.temas.length || a.temas[0].id - b.temas[0].id)
  const mejor = otros[0] && otros[0].temas.length >= MINIMO_DISCO ? otros[0] : suyo ?? otros[0]
  return mejor ? abrir(mejor) : null
}

interface DeArtista { nombre: string; discos: Grupo<Track>[]; sueltos: Track[] }
interface Artistas { /** Por su clave; también los que solo figuran en un crédito compartido. */ de: Map<string, DeArtista>
  /** Los que se listan: uno por nombre, sin «Varios artistas». */ lista: Set<string>
  /** El pedazo de un nombre con comas → el nombre entero («earth» → «earth, wind & fire»). */ entero: Map<string, string> }
const losArtistas = new WeakMap<readonly Track[], Artistas>()
/**
 * Qué es de cada artista, una sola vez para la pantalla Artistas y la página de cada uno: sus discos, enteros, y sus temas sueltos (sin
 * disco, en compilados y discos de otros, o de discos de los que hay uno o dos). Un tema «A feat. B» es de los dos. Una coma separa
 * artistas, salvo que ninguno de los pedazos aparezca en otro lado: ahí es un nombre («Earth, Wind & Fire»).
 */
function artistasDe(tracks: readonly Track[]): Artistas {
  const ya = losArtistas.get(tracks)
  if (ya) return ya
  const estan = tracks.filter((t) => !t.missing)
  // cómo se escribe cada uno (y cuántas veces así), los que van solos en algún crédito y los nombres con comas, con sus pedazos
  const formas = new Map<string, Map<string, number>>(), solos = new Set<string>(), conComas = new Map<string, string[]>(), deMusica = new Set<string>()
  for (const t of estan) {
    const anotar = (nombre: string) => {
      const k = claveArtista(nombre), f = formas.get(k) ?? new Map<string, number>()
      formas.set(k, f.set(nombre, (f.get(nombre) ?? 0) + 1))
      if (t.kind === 'musica') deMusica.add(k)
      return k
    }
    for (const c of creditosDe(t)) {
      anotar(c)
      for (const x of invitadosDelCredito(c)) {
        const partes = artistasDelCredito(x), k = x === c ? claveArtista(x) : anotar(x)
        if (partes.length > 1) conComas.set(k, partes.map(anotar)); else solos.add(k)
      }
    }
  }
  const enCuantos = new Map<string, number>()
  for (const p of [...conComas.values()].flat()) enCuantos.set(p, (enCuantos.get(p) ?? 0) + 1)
  const entero = new Map<string, string>(), lista = new Set(solos)
  for (const [k, partes] of conComas) {
    if (partes.some((p) => solos.has(p) || enCuantos.get(p)! > 1)) for (const p of partes) lista.add(p)
    else { lista.add(k); for (const p of partes) entero.set(p, k) }
  }
  const de = new Map<string, DeArtista>()
  const suyo = (k: string) => { let a = de.get(k); if (!a) de.set(k, a = { nombre: masVeces(formas.get(k)) ?? k, discos: [], sueltos: [] }); return a }
  const enDisco = new Map<Track, string>()
  for (const g of discosDe(tracks)) {
    if (!g.listado || !g.artista) continue
    const k = entero.get(g.artista) ?? g.artista
    suyo(k).discos.push(g)
    for (const t of g.temas) enDisco.set(t, k)
  }
  for (const t of estan) for (const k of clavesDe(t)) if (!entero.has(k) && enDisco.get(t) !== k) suyo(k).sueltos.push(t)
  for (const k of lista) if (!k || !deMusica.has(k) || isVarious(k) || isPlaceholder(k)) lista.delete(k)
  const r = { de, lista, entero }
  losArtistas.set(tracks, r)
  return r
}
/** La forma que más se usa de escribirlo. */
const masVeces = (f?: Map<string, number>) => (f ? [...f].reduce((m, x) => (x[1] > m[1] ? x : m))[0] : null)

/** Los discos de un artista por año y sus temas sueltos por título. Los discos son los mismos de la grilla, enteros. */
export function paginaDeArtista(tracks: readonly Track[], artista: string): { discos: Disco[]; sueltos: Track[] } {
  const { de, entero } = artistasDe(tracks), quien = claveArtista(artista), a = de.get(entero.get(quien) ?? quien)
  if (!a) return { discos: [], sueltos: [] }
  const discos = a.discos.map(resumenDe).sort((x, y) => (x.anio ?? '9999').localeCompare(y.anio ?? '9999') || orden.compare(x.titulo, y.titulo) || x.temas[0].id - y.temas[0].id)
  return { discos, sueltos: [...a.sueltos].sort((x, y) => orden.compare(display(x).title, display(y).title) || x.id - y.id) }
}
/** De dónde sale la tapa de un artista: sus discos y, si no hay, sus primeros temas. La primera que tenga. */
export const tapasDeArtista = ({ discos, sueltos }: { discos: Disco[]; sueltos: Track[] }) => [...discos.map((d) => d.tapaId!), ...sueltos.slice(0, 3).map((t) => t.id)].slice(0, 6)

/** Un artista en la grilla: lo justo para dibujarlo. */
export interface ArtistaEnLista { clave: string; nombre: string; discos: number; /** Sus temas, los mismos que muestra su página. */ ids: number[]; tapas: number[] }
const listasDeArtistas = new WeakMap<readonly Track[], ArtistaEnLista[]>()
/** Los artistas de la Música, por nombre (sin el «The», como los discos). */
export function listaDeArtistas(tracks: readonly Track[]): ArtistaEnLista[] {
  const ya = listasDeArtistas.get(tracks)
  if (ya) return ya
  const { de, lista } = artistasDe(tracks)
  const r = [...lista].sort(orden.compare).map((clave) => {
    const p = paginaDeArtista(tracks, clave)
    return { clave, nombre: de.get(clave)!.nombre, discos: p.discos.length, ids: [...p.discos.flatMap((d) => d.temas), ...p.sueltos].map((t) => t.id), tapas: tapasDeArtista(p) }
  })
  listasDeArtistas.set(tracks, r)
  return r
}
/** Los que se ven al entrar: con tres temas o más (la mayoría tiene uno solo). Si ninguno llega, todos. */
export function artistasDeEntrada(todos: readonly ArtistaEnLista[]): readonly ArtistaEnLista[] {
  const r = todos.filter((a) => a.ids.length >= MINIMO_DISCO)
  return r.length ? r : todos
}

/** Lo que muestra la pantalla de un disco o de un artista (PaginaDisco.tsx), pedido y contestado: se arma igual acá o en el hilo de la tabla. */
export type PedidoPagina = ({ tipo: 'disco' } & PedidoDisco) | { tipo: 'artista'; artista: string }
export type Pagina = { tipo: 'disco'; disco: Disco | null } | { tipo: 'artista'; discos: Disco[]; sueltos: Track[] }
export const paginaDe = (tracks: readonly Track[], p: PedidoPagina): Pagina =>
  p.tipo === 'disco' ? { tipo: 'disco', disco: paginaDeDisco(tracks, p) } : { tipo: 'artista', ...paginaDeArtista(tracks, p.artista) }
