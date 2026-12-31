// NAPIA: cuántos TEMAS bajaste, cuántos no se consiguieron y cuántos son para escuchar, mirando varias entradas del Historial juntas. Es la
// única suma: la usan los totales del Historial (Historial.tsx), el menú de arriba (secciones.ts) y el festejo de la tanda (Bajada.tsx).
// Hasta el 26/12 cada una sumaba los números de cada entrada, y el mismo tema contaba 2 o 3 veces si la lista se cortaba, se pedía de nuevo
// o lo buscaba la vuelta automática (que lo busca con otro nombre: `origen` dice cuál es el tema). La barra, además, miraba solo lo último
// de cada lista: al «Seguir» una cortada se olvidaba de lo que ya había bajado.
// - Un tema es un renglón de una lista: el mismo tema en dos listas son dos (cada una lo baja a su carpeta), y si en la misma lista va dos
//   veces (de dos discos) también son dos.
// - Manda lo mejor que le pasó en cualquiera de sus pasadas: llegó, si no quedó para escuchar, si no falta.
// - Lo que ya estaba en la carpeta y nunca se había avisado (se apagó la PC en plena lista, un archivo en uso que pasó después) lo dice la
//   entrada de la pasada que lo vio (`deAntes`, core/sockseek/de-antes.ts): es un bajado.
// Las entradas de la vuelta automática de antes del 26/12 no traen `origen`: ese tema, con el nombre simplificado, sigue contando aparte.
// Tests: tests/napia-cuantos.test.tsx.
import type { EntradaHistorial, TandaItem } from './napia-tanda'
import { noConseguidosDe } from './napia-en-curso'
import { requestTitle } from './como-se-pide'

type Donde<K extends 'faltan' | 'llegaron'> = { id: string; tema: EntradaHistorial[K][number] }
type Tema = { artist: string; title: string; origen?: { artist: string; title: string } }
/** Sin «Remaster»: se pide así, y desde una lista puede venir escrito con él. */
const claveDe = (lista: string, t: Tema, vez: number) => { const de = t.origen ?? t; return [...[lista, de.artist, requestTitle(de.title)].map(plano), vez].join('\u0000') }
const plano = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

export interface CuentaTemas {
  bajados: number
  paraEscuchar: number
  noConseguidos: number
  /** Los que siguen faltando de cada entrada (por su `id`), cada tema una sola vez: en la entrada más nueva donde faltó. */
  pendientes: Map<string, EntradaHistorial['faltan']>
  /** Los que solo se saben por `deAntes`, por entrada: son bajados, y no figuran como llegados en ninguna. */
  deAntes: Map<string, EntradaHistorial['llegaron']>
}

/** Reconoce cada tema de una entrada: si va dos veces en la misma lista, son dos. */
const numerar = (lista: string) => { const veces = new Map<string, number>(); return (t: Tema) => { const k = claveDe(lista, t, 0), vez = (veces.get(k) ?? 0) + 1; veces.set(k, vez); return claveDe(lista, t, vez) } }

/** De esos temas de una lista, los que ninguna pasada avisó todavía: ni como llegados ni para escuchar (core/sockseek/de-antes.ts). */
export function sinAvisar<T extends Tema>(lista: string, temas: T[], historial: EntradaHistorial[]): T[] {
  const suyas = historial.filter((e) => plano(e.lista) === plano(lista)), avisados = new Set<string>(), cual = numerar(lista)
  for (const e of suyas) { const c = numerar(lista); for (const t of [...e.llegaron, ...(e.deAntes ?? []), ...(e.paraEscuchar ?? [])]) avisados.add(c(t)) }
  // una entrada vieja con más en el número que en los nombres: esos se avisaron, sin saber cuáles son
  const sinNombre = suyas.reduce((n, e) => n + Math.max(0, e.bajados - e.llegaron.length), 0)
  return temas.filter((t) => !avisados.has(cual(t))).slice(sinNombre)
}

/** La cuenta de esas entradas, de la más nueva a la más vieja (como están en el Historial). */
export function contarTemas(entradas: EntradaHistorial[]): CuentaTemas {
  const temas = new Map<string, { vale: number; falta?: Donde<'faltan'>; llego?: boolean; antes?: Donde<'llegaron'> }>()
  let bajados = 0, noConseguidos = 0, paraEscuchar = 0
  for (const e of entradas) {
    const cual = numerar(e.lista)
    const anotar = (t: Tema, vale: number) => {
      const clave = cual(t), x = temas.get(clave) ?? { vale: 0 }
      temas.set(clave, x); x.vale = Math.max(x.vale, vale)
      return x
    }
    for (const t of e.llegaron) anotar(t, 3).llego = true
    for (const t of e.deAntes ?? []) { const x = anotar(t, 3); x.antes ??= { id: e.id, tema: t } }
    for (const t of e.paraEscuchar ?? []) anotar(t, 2)
    for (const t of e.faltan) { const x = anotar(t, 1); x.falta ??= { id: e.id, tema: t } }
    // una entrada vieja con más en el número que en la lista de nombres: lo que sobra se cuenta igual, sin saber de qué tema es
    bajados += Math.max(0, e.bajados - e.llegaron.length)
    noConseguidos += Math.max(0, noConseguidosDe(e) - e.faltan.length)
  }
  const pendientes: CuentaTemas['pendientes'] = new Map(), deAntes: CuentaTemas['deAntes'] = new Map()
  for (const { vale, falta, llego, antes } of temas.values()) {
    if (vale === 3) { bajados++; if (antes && !llego) deAntes.set(antes.id, [...(deAntes.get(antes.id) ?? []), antes.tema]) }
    else if (vale === 2) paraEscuchar++
    else { noConseguidos++; if (falta) pendientes.set(falta.id, [...(pendientes.get(falta.id) ?? []), falta.tema]) }
  }
  return { bajados, paraEscuchar, noConseguidos, pendientes, deAntes }
}

/**
 * La cuenta de las listas que están en la tanda: todas sus pasadas, también las de antes de un corte. Una terminada que no está en el
 * Historial (la sacaste, o todavía no se releyó) entra con su resumen, que es lo que hay.
 */
export function contarTanda(items: TandaItem[], historial: EntradaHistorial[]): Omit<CuentaTemas, 'pendientes' | 'deAntes'> {
  const ids = new Set(items.map((i) => i.id)), suyas = historial.filter((e) => ids.has(e.tandaId)), estan = new Set(suyas.map((e) => e.tandaId))
  // la entrada se borró y otra pasada de la misma lista ya volvió a contar lo que estaba en la carpeta (`deAntes`)
  const deNuevo = (lista: string) => suyas.reduce((k, e) => k + (e.lista === lista ? e.deAntes?.length ?? 0 : 0), 0)
  const { bajados, paraEscuchar, noConseguidos } = contarTemas(suyas), sueltas = items.flatMap((i) => (i.resumen && !estan.has(i.id) ? [{ ...i.resumen, bajados: Math.max(0, i.resumen.bajados - deNuevo(i.list.name)) }] : []))
  return {
    bajados: sueltas.reduce((s, r) => s + r.bajados, bajados), paraEscuchar: sueltas.reduce((s, r) => s + (r.paraEscuchar ?? 0), paraEscuchar),
    noConseguidos: sueltas.reduce((s, r) => s + noConseguidosDe(r), noConseguidos),
  }
}
