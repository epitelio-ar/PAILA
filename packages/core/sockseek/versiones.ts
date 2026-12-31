// NAPIA, «Elegir cuál» (E185, 30/12/2026): un tema terminó en «lo tienen, pero no como lo pediste» y la persona elige una de las versiones
// que hay. No busca de otra manera: usa lo que ya trae «Ver qué hay en la red» (enlared.ts, mirado.ts). Acá, lo puro:
// - `versionesDe`: junta los archivos en versiones (misma calidad y misma duración) y dice en qué se diferencia cada una de lo pedido;
// - `sumarElegida`: la elegida entra a la tanda, primera en la fila, como un reintento de su lista: la lista que baja no se toca ni se
//   frena, y nada más se busca de nuevo. Lo elegido va derecho a ese archivo y a ningún otro (continua.ts, `soloEse`);
// - `opcionesDeElegida`: con lo elegido a mano la calidad pedida ya no manda; que no sea trucho, sí (control.ts lo revisa igual).
// Lo que toca la máquina está en apps/napia/electron/elegir.ts. Tests: tests/napia-versiones.test.ts.
import { buscarPedido, type DeLaLista } from '@paila/shared/como-se-pide'
import { raizDe, type Calidad, type NapiaList, type NapiaOptions, type TandaItem } from '@paila/shared/napia'
import { formatoDe, type Elegido, type Version } from '@paila/shared/napia-versiones'
import { alcanza, enlaceDe, nombreDe, type Candidato } from './mirado'
import { otraVersion } from './otraversion'
import type { Tanda } from './tanda'

/** Hasta cuántos segundos de diferencia es la misma duración (cada programa redondea a su modo). */
const MISMA = 3
/** Cuántas se muestran: más no ayudan a elegir. */
export const MAX_VERSIONES = 6

export const idDe = (c: Pick<Candidato, 'usuario' | 'archivo'>) => `${c.usuario}|${c.archivo}`
const formato = (c: Candidato) => /\.([a-z0-9]{2,5})$/i.exec(c.archivo)?.[1].toUpperCase() ?? ''
const sinPerdida = (c: Candidato) => c.calidad === 'flac' || c.calidad === 'flac24'
/** Los kbps que se dicen: los de siempre, sin decimales raros (un variable de 187 es 187). Un sin pérdida no los dice. */
const kbps = (c: Candidato) => (sinPerdida(c) || !c.kbps ? null : c.kbps)

interface Pedido { artist: string; title: string; duration: number | null; calidad: Calidad; nota?: string | null }

/** Las versiones que hay, la más parecida a lo pedido primero. `sin`: los archivos que ya se probaron y no estaban (idDe). */
export function versionesDe(cands: Candidato[], p: Pedido, sin: ReadonlySet<string> = new Set()): Version[] {
  const grupos: { cs: Candidato[]; duracion: number | null; otra: string | null }[] = []
  for (const c of cands) {
    if (sin.has(idDe(c))) continue
    const duracion = c.duracion ?? null, otra = otraVersion(p, c.archivo, c.archivo)
    const g = grupos.find((x) => x.otra === otra && x.cs[0].calidad === c.calidad && formato(x.cs[0]) === formato(c) && kbps(x.cs[0]) === kbps(c)
      && (x.duracion == null || duracion == null ? x.duracion === duracion : Math.abs(x.duracion - duracion) <= MISMA))
    if (g) g.cs.push(c); else grupos.push({ cs: [c], duracion, otra })
  }
  const orden = ['flac', 'flac24', 'mp3320', 'mp3', 'otro']
  const lejos = (v: Version) => (v.otra ? 10_000 : 0) + (v.segundos == null ? 60 : Math.abs(v.segundos))
  return grupos.map(({ cs, duracion, otra }) => {
    const c = cs.find((x) => x.lugar) ?? cs[0], dif = duracion == null || !p.duration ? null : Math.round(duracion - p.duration)
    const v: Version = {
      id: idDe(c), formato: formato(c), kbps: kbps(c), duracion, segundos: dif == null ? null : Math.abs(dif) <= MISMA ? 0 : dif,
      menosCalidad: !alcanza(c.calidad, p.calidad, p.nota), otra, personas: new Set(cs.map((x) => x.usuario)).size, conLugar: cs.some((x) => x.lugar),
    }
    return { v, c }
  }).sort((a, b) => lejos(a.v) - lejos(b.v) || Number(a.v.menosCalidad) - Number(b.v.menosCalidad) || orden.indexOf(a.c.calidad) - orden.indexOf(b.c.calidad) || (b.v.kbps ?? 0) - (a.v.kbps ?? 0) || b.v.personas - a.v.personas)
    .slice(0, MAX_VERSIONES).map((x) => x.v)
}

const mismo = (a: { artist: string; title: string }, b: { artist: string; title: string }) => a.artist === b.artist && a.title === b.title

/** De qué tema pedido es esa fila (la búsqueda a fondo le cambia el nombre: `origen`), con lo que se sabía de él. */
function pedidoDe(tanda: Tanda, lista: string, tema: DeLaLista): NapiaList['tracks'][number] {
  const suyas = tanda.items.filter((i) => raizDe(i, tanda.items) === lista), todos = suyas.flatMap((i) => i.list.tracks)
  const este = todos.find((t) => mismo(t, tema)) ?? buscarPedido(todos)(tema), nombre = este?.origen ?? { artist: tema.artist, title: tema.title }, renglones = tema.renglones ?? este?.renglones
  // lo que se sabía está en la lista pedida, que puede tenerlo escrito distinto (con «Remaster»); el nombre es el que se pidió la primera vez
  const entero = buscarPedido(todos.filter((t) => !t.origen))({ ...nombre, renglones }) ?? este
  return { album: null, duration: null, ...entero, ...nombre, ...(renglones ? { renglones } : {}) }
}

/** Pone lo elegido en la tanda, primero en la fila. `lista`: el identificador de la que se pidió (`raizDe`); null si ya no está. Elegir otra versión del mismo tema antes de que baje cambia la elección. */
export function sumarElegida(tanda: Tanda, lista: string, tema: DeLaLista, c: Candidato): TandaItem | null {
  const { reemplaza: _, ...pedido } = pedidoDe(tanda, lista, tema)
  const elegido: Elegido = { usuario: c.usuario, archivo: c.archivo, dice: formatoDe({ formato: formato(c), kbps: kbps(c) }) }
  // `igual`: no se saltea aunque PAILA diga que lo tenés; lo elegiste
  const track = { ...pedido, igual: true, origen: pedido.origen ?? { artist: pedido.artist, title: pedido.title }, elegido }
  const esperan = tanda.items.filter((i) => i.eleccion && i.estado === 'espera' && raizDe(i, tanda.items) === lista)
  for (const i of esperan) i.list = { ...i.list, tracks: i.list.tracks.filter((t) => !mismo(t.origen ?? t, track.origen)) }
  for (const i of esperan) if (!i.list.tracks.length) tanda.sacar(i.id)
  // se juntan en una sola pasada; dos archivos que se llaman igual, no: sockseek los nombra por el archivo y no se sabría cuál es cuál
  const junta = esperan.find((i) => i.list.tracks.length && !i.list.tracks.some((t) => t.elegido && nombreDe(t.elegido).toLowerCase() === nombreDe(c).toLowerCase()))
  if (junta) { junta.list = { ...junta.list, tracks: [...junta.list.tracks, track] }; junta.aBajar = junta.list.tracks.length; return junta }
  const suyas = tanda.items.filter((i) => raizDe(i, tanda.items) === lista), dueña = (suyas.find((i) => !i.eleccion) ?? suyas[0])?.list
  if (!dueña) return null // esa lista ya no está en la tanda
  const it = tanda.sumar({ name: dueña.name, source: dueña.source, skipped: [], tracks: [track], de: lista, ...(dueña.carpeta ? { carpeta: dueña.carpeta } : {}) }, { aBajar: 1, reintento: true })
  it.eleccion = true
  tanda.items.pop()
  const i = tanda.items.findIndex((x) => x.estado === 'espera')
  tanda.items.splice(i < 0 ? tanda.items.length : i, 0, it)
  return it
}

/** Con qué se baja lo elegido: cualquier calidad y sin nota mínima (ya se eligió). Lo demás, como siempre. */
export const opcionesDeElegida = (item: Pick<TandaItem, 'eleccion'>, o: NapiaOptions): NapiaOptions => (item.eleccion ? { ...o, calidad: 'cualquiera', notaMinima: null, primeros: null, preferirEstudio: false } : o)

/** Adónde va derecho cada tema de una lista de elegidos: a ese archivo y a ningún otro. */
export function dirigirElegidos(filas: { artist: string; title: string; elegido?: Elegido | null }[]) {
  return (t: { artist: string; title: string }) => {
    const e = filas.find((f) => mismo(f, t))?.elegido
    return e ? { enlace: enlaceDe(e), nombre: nombreDe(e), soloEse: true } : null
  }
}

/** Eligió otra versión que la pedida (un remix, en vivo): se queda con su nombre. Ponerle el del tema pedido diría que es lo que no es. */
export const elegidaEsOtra = (filas: { artist: string; title: string; elegido?: Elegido | null }[], t: { artist: string; title: string }) => {
  const e = filas.find((f) => mismo(f, t))?.elegido
  return !!e && !!otraVersion(t, e.archivo, e.archivo)
}
