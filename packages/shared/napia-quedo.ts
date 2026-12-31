// NAPIA: cómo quedó una lista terminada, tema por tema y en su orden (rediseño del 30/12, D254). Una lista puede bajarse en varias pasadas: la
// suya, la búsqueda a fondo que NAPIA hace sola con lo que nadie tenía (con otro nombre: `origen` dice cuál es el tema), lo que se eligió a
// mano, y de nuevo si se cortó. Son las de esa bajada, por su identificador (`raizDe`) y no por el nombre: hay varias «Temas sueltos» por día,
// y la misma playlist se puede bajar dos veces. De cada tema manda lo mejor que le pasó en cualquiera (como napia-cuantos.ts, que cuenta con la misma regla).
// Dos renglones que se llaman igual (dos versiones con el mismo nombre) son dos: cada uno con su archivo. De cuál salió cada tema lo dicen sus
// `renglones` (como-se-pide.ts); en las entradas de antes, el nombre, comparado con la misma limpieza con la que se pidió.
// La usan la pantalla de lo que terminó (Termino.tsx) y la playlist que se le pide a PAILA. Tests: tests/napia-quedo.test.tsx.
import type { NapiaList, TrackProgress } from './napia'
import { raizDe, type EntradaHistorial, type TandaItem } from './napia-tanda'
import { ofrecePlaylist } from './napia-playlist'
import { buscarPedido, claveDeTema as clave, nombresPedidos, type DeLaLista } from './como-se-pide'
import { motivoDe, paraEscuchar, sePuedeElegir, terminoMal, yaLlego } from './napia-en-curso'

export interface TemaQuedo {
  artist: string
  title: string
  album: string | null
  duration: number | null
  tapa: string | null
  /** `tenias`: ya estaba en PAILA y no se buscó. `sinTerminar`: se cortó antes, o todavía espera. */
  estado: 'llego' | 'escuchar' | 'falta' | 'tenias' | 'sinTerminar'
  path: string | null
  nota: string | null
  /** Es la versión que elegiste a mano. */
  elegido?: boolean
  falta: EntradaHistorial['faltan'][number] | null
  /** El mismo tema ya está más arriba en la lista: se pidió una vez y es ese mismo archivo. En la playlist va; en las cuentas, no. */
  repite?: true
  renglones?: number[]
}
export interface ListaQuedo {
  /** Qué bajada es: el identificador de la lista que se pidió. */
  id: string
  nombre: string
  folder: string | null
  /** Las de la tanda que son de esta lista: la pedida y las que salieron de ella. */
  ids: string[]
  /** La lista como se pidió, sin lo que sacaste con la X. */
  temas: TemaQuedo[]
  /** Una de antes, sin la lista guardada: los temas van en el orden en que llegaron. */
  sinOrden?: true
  /** Quedó a medias: la cortaste o se frenó. */
  cortada: boolean
  /** Si se le ofrece armar la playlist en PAILA, y con cuánta fuerza (napia-playlist.ts). */
  playlist: ReturnType<typeof ofrecePlaylist>
}

const VALE = { sinTerminar: 0, falta: 1, tenias: 2, escuchar: 3, llego: 4 } as const

/** Cómo quedó `lista`. `historial`: de la más nueva a la más vieja. `tenias`: lo que PAILA dice que ya tenés (`napia:yaTenes`).
 * `vivo`: los temas de la última corrida, si es de esta lista (el Historial se relee un momento después). */
export function comoQuedo(lista: NapiaList, items: TandaItem[], historial: EntradaHistorial[], tenias: { artist: string; title: string }[] = [], vivo: TrackProgress[] = []): ListaQuedo {
  const id = items[0] ? raizDe(items[0], items) : lista.name, ids = new Set([id, ...items.map((i) => i.id)])
  const suyas = historial.filter((e) => ids.has(e.tandaId) || (!!e.de && ids.has(e.de)))
  // cada renglón de la lista: su número (sigue siendo el mismo aunque se haya sacado otro) y los nombres con los que pudo pedirse
  const nombre = lista.tracks.map((t) => { const de = (title: string) => clave({ artist: t.artist, title }), { mismo, estudio } = nombresPedidos(t.title); return { mismo: [...new Set(mismo.map(de))], estudio: estudio.map(de) } })
  const deOtro = new Set(nombre.flatMap((x) => x.mismo)), lugar = new Map(lista.tracks.map((t, i) => [t.renglones?.[0] ?? i, i]))
  // «Uno (En Vivo)» pudo pedirse como «Uno»; si «Uno» también está en la lista, no se sabe: es el suyo
  const nombres = nombre.map((x) => [...x.mismo, ...new Set(x.estudio.filter((k) => !deOtro.has(k)))])
  /** De qué renglones salió. Si el nombre no es el de ninguno de esos, la lista cambió: no se le cree al número. */
  const deCuales = (t: DeLaLista): number[] => { const is = (t.renglones ?? []).flatMap((r) => lugar.get(r) ?? []), k = clave(t.origen ?? t); return is.some((i) => nombre[i].mismo.includes(k) || nombre[i].estudio.includes(k)) ? is : [] }
  // lo que sacaste con la X: vale lo último que pasó con ese tema en esta bajada (si se volvió a pedir, está)
  const ultimo = new Map<string | number, 'sacado' | 'pedido'>(), paso = (t: DeLaLista, que: 'sacado' | 'pedido') => { const is = deCuales(t); for (const k of is.length ? is : [clave(t.origen ?? t)]) if (!ultimo.has(k)) ultimo.set(k, que) }
  type Sabido = Pick<TemaQuedo, 'estado' | 'path' | 'nota' | 'falta' | 'elegido' | 'repite'>
  const porRenglon = new Map<number, Sabido>()
  /** Lo que no dice su renglón, por su nombre: un renglón por archivo (y uno sin archivo), y cuántos renglones con ese nombre tuvo la pasada que más tuvo. */
  const sabido = new Map<string, { xs: Sabido[]; pasada: object | null; van: number; tope: number }>()
  let pasada: object = {}
  const anotar = (t: DeLaLista, x: Partial<TemaQuedo> & Pick<TemaQuedo, 'estado'>) => {
    const nuevo: Sabido = { path: null, nota: null, falta: null, ...x }, is = deCuales(t)
    if (x.estado !== 'tenias') paso(t, 'pedido')
    // el mismo tema dos veces en la lista se pidió una: el segundo renglón es ese mismo archivo
    is.forEach((i, j) => { const hay = porRenglon.get(i); if (!hay || VALE[x.estado] > VALE[hay.estado]) porRenglon.set(i, j ? { ...nuevo, repite: true } : nuevo) })
    if (is.length) return
    const k = clave(t.origen ?? t), hay = sabido.get(k) ?? { xs: [], pasada: null, van: 0, tope: 0 }
    if (hay.pasada !== pasada) { hay.pasada = pasada; hay.van = 0 }
    hay.tope = Math.max(hay.tope, ++hay.van)
    const j = hay.xs.findIndex((y) => y.path === nuevo.path)
    if (j < 0) hay.xs.push(nuevo); else if (VALE[nuevo.estado] > VALE[hay.xs[j].estado]) hay.xs[j] = nuevo
    sabido.set(k, hay)
  }
  for (const t of tenias) anotar(t, { estado: 'tenias' })
  pasada = {}
  const pedido = buscarPedido(items.flatMap((i) => i.list.tracks.filter((t) => t.origen)))
  for (const t of vivo) {
    const x: DeLaLista = { artist: t.artist, title: t.title, origen: pedido({ artist: t.artist, title: t.title })?.origen, renglones: t.renglones }
    if (t.sacado) paso(x, 'sacado')
    else if (yaLlego(t)) anotar(x, { estado: 'llego', path: t.path, nota: t.calidad?.nota ?? null, ...(t.elegido ? { elegido: true } : {}) })
    else if (paraEscuchar(t)) anotar(x, { estado: 'escuchar', path: t.path })
    else if (terminoMal(t)) anotar(x, { estado: 'falta', falta: { ...x, estado: t.calidad?.estado === 'sinMejor' ? 'sinMejor' : t.calidad?.estado === 'soloFalsa' ? 'soloFalsa' : t.state === 'fallo' ? 'fallo' : 'noEncontrado', detalle: motivoDe(t), ...(sePuedeElegir(t) ? { elegir: true } : {}) } })
  }
  for (const e of suyas) {
    pasada = e
    for (const t of e.sacados ?? []) paso(t, 'sacado')
    for (const t of e.llegaron) anotar(t, { estado: 'llego', path: t.path, nota: t.nota ?? null, ...(t.elegido ? { elegido: true } : {}) })
    for (const t of [...(e.estaban ?? []), ...(e.deAntes ?? [])]) anotar(t, { estado: 'llego', path: t.path })
    for (const t of e.paraEscuchar ?? []) anotar(t, { estado: 'escuchar', path: t.path })
    for (const t of e.faltan) anotar(t, { estado: 'falta', falta: t })
  }
  for (const s of sabido.values()) s.xs.sort((a, b) => VALE[b.estado] - VALE[a.estado])
  const usados = new Map<string, number>(), mejor = (a: Sabido, b: Sabido) => (VALE[b.estado] > VALE[a.estado] ? b : a)
  /** Lo que le toca al renglón `i`: lo que se sabe de él y, por el nombre, al próximo que se llame así. Si hay menos que renglones, es el mismo tema pedido dos veces. */
  const toca = (i: number): Sabido => nombres[i].reduce<Sabido>((va, k) => {
    const s = sabido.get(k), j = usados.get(k) ?? 0
    usados.set(k, j + 1)
    return !s ? va : mejor(va, j < s.tope && s.xs[j] ? s.xs[j] : { ...s.xs[0], repite: true })
  }, porRenglon.get(i) ?? { estado: 'sinTerminar', path: null, nota: null, falta: null })
  const sacado = (i: number) => (ultimo.get(i) ?? ultimo.get(nombres[i].find((k) => ultimo.has(k)) ?? '')) === 'sacado'
  const pedida = items.find((i) => !i.reintento)
  return {
    id, nombre: lista.name, folder: (pedida ?? items[0])?.folder ?? suyas[0]?.carpeta ?? null, ids: items.map((i) => i.id), cortada: items.some((i) => i.estado === 'cortada' || i.estado === 'frenada'), playlist: ofrecePlaylist(lista, lista.tracks.length),
    temas: lista.tracks.flatMap((t, i) => (sacado(i) ? [] : [{ artist: t.artist, title: t.title, album: t.album ?? null, duration: t.duration ?? null, tapa: t.tapa ?? null, renglones: t.renglones ?? [i], ...toca(i) }])),
  }
}

/**
 * Las bajadas del Historial a las que se les puede armar la playlist, aunque NAPIA se haya cerrado: en qué entrada va el botón (la más nueva de
 * esa bajada, aunque sea otra búsqueda: es la que se ve abierta) y sus entradas. Con algo que poner adentro, y no lo que mandó PAILA. Un reintento
 * suelto (los de antes no dicen de qué lista son) no es una lista: ahí no va.
 */
export function playlistsDelHistorial(historial: EntradaHistorial[]): Map<string, EntradaHistorial[]> {
  const por = new Map<string, EntradaHistorial[]>()
  for (const e of historial) { const k = e.de ?? e.tandaId; if (k) por.set(k, [...(por.get(k) ?? []), e]) }
  return new Map([...por.values()].flatMap((es) => {
    const va = es.find((e) => !e.reintento), cuantos = es.find((e) => e.pedida)?.pedida?.length ?? va?.total ?? 0
    return va && ofrecePlaylist({ name: va.lista }, cuantos) && es.some((e) => e.llegaron.length || e.estaban?.length || e.deAntes?.length || e.yaEnPaila) ? [[es[0].id, es] as const] : []
  }))
}

/** Cómo quedó una bajada del Historial (sus entradas, de la más nueva a la más vieja). Sin la lista guardada (las de antes), en el orden en que llegaron. */
export function quedoDelHistorial(es: EntradaHistorial[]): ListaQuedo {
  const va = es.find((e) => !e.reintento) ?? es[0], id = va.de ?? va.tandaId, vistos = new Set<string>()
  const sabidos = [...es].reverse().flatMap((e) => [...e.llegaron, ...(e.estaban ?? []), ...(e.deAntes ?? []), ...(e.paraEscuchar ?? []), ...e.faltan]).map((t): DeLaLista => t.origen ?? { artist: t.artist, title: t.title })
  const tracks = (es.find((e) => e.pedida)?.pedida ?? sabidos.filter((t) => { const k = clave(t); return !vistos.has(k) && !!vistos.add(k) })).map((t) => ({ album: null, duration: null, ...t }))
  const lista: NapiaList = { name: va.lista, source: '', skipped: [], tracks }
  const q = comoQuedo(lista, [{ id, list: lista, estado: 'terminada', aBajar: tracks.length, reintento: false, resumen: null, folder: va.carpeta, problema: null }], es)
  return es.some((e) => e.pedida) ? q : { ...q, sinOrden: true }
}

/** Las listas de la tanda, cada una con lo que salió de ella (la búsqueda a fondo, lo elegido a mano). */
export function listasDeLaTanda(items: TandaItem[]): { id: string; lista: NapiaList; items: TandaItem[] }[] {
  const por = new Map<string, TandaItem[]>()
  for (const i of items) { const k = raizDe(i, items); por.set(k, [...(por.get(k) ?? []), i]) }
  // si la pedida ya no está (se sacó de la tanda), quedan los temas de las otras con su nombre de origen
  return [...por].map(([id, is]) => {
    const pedida = is.find((i) => !i.reintento)
    return { id, items: is, lista: pedida?.list ?? { ...is[0].list, tracks: is.flatMap((i) => i.list.tracks.map((t) => ({ ...t, ...(t.origen ?? {}) }))) } }
  })
}

/** «Llegaron N de M» de una lista terminada: lo que ya tenías en PAILA no entra en la cuenta (como `avanceDe` mientras baja). */
export function cuentaDe(q: Pick<ListaQuedo, 'temas'>): { llegaron: number; total: number; faltan: number; tenias: number; escuchar: number; sinTerminar: number } {
  const temas = q.temas.filter((t) => !t.repite), c = (e: TemaQuedo['estado']) => temas.filter((t) => t.estado === e).length
  const tenias = c('tenias')
  return { llegaron: c('llego'), total: temas.length - tenias, faltan: c('falta'), tenias, escuchar: c('escuchar'), sinTerminar: c('sinTerminar') }
}
