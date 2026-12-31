// Lo elegido en Buscar (NAPIA), que se mantiene al buscar otra cosa, al cambiar de sección y al cerrar NAPIA: temas con su casilla (la misma lógica que en PAILA,
// @paila/shared/elegidos) y listas enteras (un disco, una playlist, lo más escuchado). Elegir no baja nada: lo baja el pie (PieElegidos.tsx).
import { useEffect, useMemo, useState } from 'react'
import { listaDeHallada, type TemaHallado } from '@paila/shared/buscar'
import { enOrden, sacar, tocar, tocarTodos, type Elegidos } from '@paila/shared/elegidos'
import type { NapiaList, NapiaOptions } from '@paila/shared/napia'
import { listRows } from '@paila/core/sockseek/filas'
import { porDisco } from '@paila/core/sockseek/otro-disco'

/** `igual`: ya lo tenías cuando lo elegiste (se baja igual, no se saltea). */
export interface TemaElegido { tema: TemaHallado; igual?: boolean }
/** Una lista elegida entera. `tenes`: lo que ya tenías bien; `no`: lo que quedó sin tildar (de entrada, eso mismo; se tilda a mano). Con la clave de cada tema. */
export interface ListaElegida { lista: NapiaList; tenes: ReadonlySet<string>; no: ReadonlySet<string> }
export interface Elegido { e: Elegidos<string>; temas: ReadonlyMap<string, TemaElegido>; listas: ReadonlyMap<string, ListaElegida> }
export const NADA: Elegido = { e: { ids: new Set(), ancla: null }, temas: new Map(), listas: new Map() }

/** El mismo tema de dos discos es otro archivo; el mismo, dicho dos veces, es uno. */
export const claveDe = (t: { artist: string; title: string; album?: string | null }) => [t.artist, t.title, t.album ?? ''].join('|').toLowerCase()
type Vistos = ReadonlyMap<string, TemaElegido>

/** Lo que queda después de tocar las casillas: cada elegido con sus datos (los que se ven, o los que ya estaban). */
const con = (x: Elegido, e: Elegidos<string>, vistos: Vistos): Elegido => ({ ...x, e, temas: new Map([...e.ids].flatMap((id) => { const t = x.temas.get(id) ?? vistos.get(id); return t ? [[id, t] as const] : [] })) })
export const tocarTema = (x: Elegido, id: string, vistos: Vistos, tramo = false) => con(x, tocar(x.e, id, [...vistos.keys()], tramo), vistos)
export const tocarLosQueSeVen = (x: Elegido, vistos: Vistos) => con(x, tocarTodos(x.e, [...vistos.keys()]), vistos)

/**
 * Suma o saca una lista entera, sin tildar lo que ya tenés bien (`tenes`), como en los resultados. Los temas sueltos que ya están en ella dejan de
 * estar aparte (se bajarían dos veces) y quedan tildados. Si ya tenés todo, no hay nada que elegir: queda como estaba.
 */
export function tocarLista(x: Elegido, id: string, l: NapiaList, tenes: ReadonlySet<string> = new Set()): Elegido {
  const listas = new Map(x.listas)
  if (listas.delete(id)) return { ...x, listas }
  const nombre = (t: { artist: string; title: string }) => `${t.artist}|${t.title}`.toLowerCase(), dentro = new Set(l.tracks.map(nombre))
  const sueltos = [...x.temas].filter(([, t]) => dentro.has(nombre(t.tema))), aMano = new Set(sueltos.map(([, t]) => nombre(t.tema)))
  const no = new Set(l.tracks.filter((t) => tenes.has(claveDe(t)) && !aMano.has(nombre(t))).map(claveDe))
  if (l.tracks.every((t) => no.has(claveDe(t)))) return x
  listas.set(id, { lista: l, tenes, no })
  return { ...con(x, sacar(x.e, sueltos.map(([k]) => k)), new Map()), listas }
}
/** Tilda o destilda un tema de una lista elegida entera; sin ninguno tildado, la lista deja de estar elegida. */
export function tocarDeLista(x: Elegido, id: string, tema: string): Elegido {
  const y = x.listas.get(id)
  if (!y) return x
  const no = new Set(y.no), listas = new Map(x.listas)
  if (!no.delete(tema)) no.add(tema)
  if (y.lista.tracks.every((t) => no.has(claveDe(t)))) listas.delete(id); else listas.set(id, { ...y, no })
  return { ...x, listas }
}

/** Una lista elegida como va a la tanda: sin lo destildado. Lo que ya tenés, con `saltea` (la opción de fábrica) va igual: NAPIA no lo baja, y así la playlist sale entera. */
function comoVa({ lista, tenes, no }: ListaElegida, saltea: boolean): NapiaList {
  if (!no.size && !tenes.size) return lista
  const tracks = lista.tracks.flatMap((t) => { const k = claveDe(t), si = !no.has(k); return si ? [tenes.has(k) ? { ...t, igual: true } : t] : saltea && tenes.has(k) ? [t] : [] })
  const { disco, ...resto } = lista // un disco al que le sacaste temas no va como disco: se bajaría la carpeta entera de alguien, con todos
  return { ...resto, ...(disco && !no.size ? { disco } : {}), tracks }
}

/** Una parte de lo elegido, como entra a la tanda: los sueltos (`temas`, sus claves) o una lista entera (`id`). */
export interface Parte { lista: NapiaList; temas?: string[]; id?: string }
/** Lo que va a la tanda: los sueltos juntos en una lista (con ese nombre, el de su carpeta), y cada lista por su lado. */
export function partesParaBajar(x: Elegido, nombre: string, fuente: string, saltea = true): Parte[] {
  const ids = enOrden(x.e, []), sueltos = ids.map((id) => x.temas.get(id)!), enteras = [...x.listas].map(([id, l]): Parte => ({ id, lista: comoVa(l, saltea) }))
  if (!sueltos.length) return enteras
  const l = listaDeHallada({ nombre, fuente, temas: sueltos.map((s) => s.tema) })
  return [{ temas: ids, lista: { ...l, tracks: l.tracks.map((t, i) => (sueltos[i].igual ? { ...t, igual: true } : t)) } }, ...enteras]
}
export const listasParaBajar = (...a: Parameters<typeof partesParaBajar>) => partesParaBajar(...a).map((p) => p.lista)
/** Suelta solo esa parte: lo que se eligió mientras tanto queda. */
export function soltarParte(x: Elegido, p: Parte): Elegido {
  const listas = new Map(x.listas)
  if (p.id != null) listas.delete(p.id)
  return { ...con(x, sacar(x.e, p.temas ?? []), new Map()), listas }
}
/** Suma cada parte a la tanda y la suelta recién cuando entró. Devuelve las que no pudieron entrar: siguen elegidas. */
export async function sumarPartes(partes: Parte[], sumar: (l: NapiaList) => Promise<void>, soltar: (p: Parte) => void): Promise<string[]> {
  const fallaron: string[] = []
  for (const p of partes) { try { await sumar(p.lista) } catch { fallaron.push(p.lista.name); continue } soltar(p) }
  return fallaron
}

/** Los temas que de verdad se bajan: lo tildado, sin repetidos y con tus opciones, contado como lo cuenta la tanda (core/sockseek/filas.ts). */
export const losQueBajan = (x: Elegido, o: Pick<NapiaOptions, 'sacarRemaster' | 'primeros'> = { sacarRemaster: true, primeros: null }) => listasParaBajar(x, '', '', false).flatMap((l) => porDisco(l, o)).flatMap((l) => listRows(l.tracks, o))

// Lo elegido se guarda en esta PC: cerrar NAPIA no lo pierde.
const GUARDADO = 'napia.elegidos'
export const aTexto = (x: Elegido) => JSON.stringify({ temas: [...x.temas], listas: [...x.listas].map(([id, l]) => [id, { lista: l.lista, tenes: [...l.tenes], no: [...l.no] }]) })
type Suelto = { artist?: unknown; title?: unknown } | null | undefined
const esTema = (t: unknown) => typeof (t as Suelto)?.artist === 'string' && typeof (t as Suelto)?.title === 'string'
const pares = (v: unknown) => (Array.isArray(v) ? v.filter((p): p is [string, Record<string, unknown>] => Array.isArray(p) && typeof p[0] === 'string' && !!p[1] && typeof p[1] === 'object') : [])
const claves = (v: unknown) => new Set(Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : [])
/** Lo guardado, si se entiende: lo roto se deja afuera. */
export function deTexto(texto: string | null): Elegido {
  const g = ((): { temas?: unknown; listas?: unknown } | null => { try { return JSON.parse(texto || 'null') } catch { return null } })()
  const temas = new Map(pares(g?.temas).filter(([, t]) => esTema(t.tema)).map(([id, t]) => [id, t as unknown as TemaElegido]))
  const listas = new Map(pares(g?.listas).flatMap(([id, l]): [string, ListaElegida][] => {
    const lista = l.lista as NapiaList | undefined
    return typeof lista?.name === 'string' && Array.isArray(lista.tracks) && lista.tracks.length && lista.tracks.every(esTema) ? [[id, { lista: { ...lista, skipped: [] }, tenes: claves(l.tenes), no: claves(l.no) }]] : []
  }))
  return { e: { ids: new Set(temas.keys()), ancla: null }, temas, listas }
}
const leerGuardado = () => { try { return deTexto(localStorage.getItem(GUARDADO)) } catch { return NADA } }

export function useLoElegido() {
  const [x, setX] = useState<Elegido>(leerGuardado)
  useEffect(() => { try { localStorage.setItem(GUARDADO, aTexto(x)) } catch { /* sin lugar: vale hasta cerrar */ } }, [x])
  return useMemo(() => ({
    x,
    tiene: (id: string) => x.e.ids.has(id), tieneLista: (id: string) => x.listas.has(id), enLista: (id: string, tema: string) => !!x.listas.get(id) && !x.listas.get(id)!.no.has(tema),
    tocar: (id: string, vistos: Vistos, tramo?: boolean) => setX((y) => tocarTema(y, id, vistos, tramo)),
    tocarTodos: (vistos: Vistos) => setX((y) => tocarLosQueSeVen(y, vistos)),
    tocarLista: (id: string, l: NapiaList, tenes?: ReadonlySet<string>) => setX((y) => tocarLista(y, id, l, tenes)),
    tocarDeLista: (id: string, tema: string) => setX((y) => tocarDeLista(y, id, tema)),
    soltar: () => setX(NADA), soltarParte: (p: Parte) => setX((y) => soltarParte(y, p)),
  }), [x])
}
export type LoElegido = ReturnType<typeof useLoElegido>
