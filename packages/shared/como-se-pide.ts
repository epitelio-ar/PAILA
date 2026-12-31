// Con qué nombre se le pide un tema a Soulseek, que no siempre es el de la lista: sin «Remaster» (casi nadie lo usa) y, si la persona lo
// prende, la de estudio. Y al revés: de qué renglón de la lista salió cada tema, para que lo que se pidió con otro nombre no cuente como
// otro (30/12: llegaban 4 de 4 y el final decía 1 de 4). Cada tema lleva sus `renglones` desde que la lista entra a la tanda
// (core/sockseek/tanda.ts) hasta el Historial; las entradas de antes no los tienen y se reconocen por el nombre, con esta misma limpieza.
// Funciones puras, sin Node: las usan el núcleo (core/listnames.ts, core/sockseek/filas.ts) y las pantallas. Tests: tests/napia-renglon.test.ts.
import { versionRe } from './versionwords'

const REMASTER = /^(?:(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?re ?master(?:ed)?(?:\s+(?:version|edition))?(?:\s+\d{4})?|\d{4})$/
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’'`´]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
/**
 * El título para buscarlo (Faltan o suenan mal): sin los remasters ni el año que agrega Spotify, pero con la versión que
 * pide la lista: "Ship of Fools - 2009 - Remaster" → "Ship of Fools"; "Save a Prayer - Single Version" → "Save a Prayer (Single Version)".
 */
export function requestTitle(title: string): string {
  const [head, ...tails] = title.split(/\s+[-–—]\s+/)
  const t = head.replace(/\s*[([]([^)\]]*)[)\]]/g, (m, g: string) => (REMASTER.test(plain(g)) ? '' : m)).trim()
  return [t || head, ...tails.filter((x) => !REMASTER.test(plain(x))).map((x) => `(${x.trim()})`)].join(' ')
}

/**
 * Lo que dice que una grabación no es la de estudio: en vivo, acústico, unplugged, demo, otra toma. No "remix" ni "acapella":
 * esas se piden a propósito. Desde el 23/12 (D233) solo si la persona prende la opción: viene apagada, y una copia en vivo se mejora
 * con ese mismo vivo.
 */
export const NO_ESTUDIO = versionRe(['vivo'], { extra: ['unplugged', 'acoustic', 'acustico', 'acustica', 'demo', 'alternate', 'outtake', 'concierto', 'concert', 'sinfonico', 'orchestral', 'session', 'sessions', 'bbc'] })
/** Un paréntesis o corchete, o lo que va después de " - ", que dice una de esas. */
const PARTE_NO_ESTUDIO = /\s*[([]([^)\]]*)[)\]]/g
/** «De Música Ligera (En Vivo)» → «De Música Ligera». Solo toca lo que está entre paréntesis o después de " - ": «Live Forever» (Oasis) queda igual. */
export function tituloDeEstudio(title: string): string {
  const [head, ...tails] = title.split(/\s+[-–—]\s+/)
  const cabeza = head.replace(PARTE_NO_ESTUDIO, (m, g: string) => (NO_ESTUDIO.test(g) ? '' : m)).trim() || head
  return [cabeza, ...tails.filter((x) => !NO_ESTUDIO.test(x))].join(' - ')
}

type Nombre = { artist: string; title: string }
/** `renglones`: de cuáles de la lista salió (varios si el mismo tema va más de una vez: se pide uno solo). `origen`: cómo se pidió la primera vez, si después se buscó con otro nombre. */
export type DeLaLista = Nombre & { origen?: Nombre; renglones?: number[] }

const plano = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
export const claveDeTema = (t: Nombre) => `${plano(t.artist)}|${plano(t.title)}`
/** Los nombres con los que pudo haberse pedido un título: `mismo`, la misma grabación (como está, sin «Remaster»); `estudio`, la de estudio en vez de la pedida. */
export const nombresPedidos = (title: string): { mismo: string[]; estudio: string[] } => { const r = requestTitle(title); return { mismo: [title, r], estudio: [tituloDeEstudio(title), tituloDeEstudio(r)] } }

/** Cada tema de la lista con el número de su renglón, que no cambia aunque después se saque otro con la X. */
export const conRenglones = <T extends DeLaLista>(tracks: T[]): T[] => (tracks.every((t) => t.renglones) ? tracks : tracks.map((t, i) => ({ ...t, renglones: [i] })))
/** ¿Salieron del mismo renglón? */
export const mismoRenglon = (a: DeLaLista, b: DeLaLista) => !!a.renglones && !!b.renglones && a.renglones.some((r) => b.renglones!.includes(r))

/** Dada una fila del avance, qué tema de esos es: por su renglón; si no se sabe, por el nombre con el que se pidió. */
export function buscarPedido<T extends DeLaLista>(tracks: T[]): (t: DeLaLista) => T | undefined {
  const porRenglon = new Map<number, T>(), exacto = new Map<string, T>(), limpio = new Map<string, T>()
  const poner = <K,>(m: Map<K, T>, k: K, t: T) => { if (!m.has(k)) m.set(k, t) }
  for (const p of tracks) {
    for (const r of p.renglones ?? []) poner(porRenglon, r, p)
    const { mismo, estudio } = nombresPedidos(p.title)
    poner(exacto, claveDeTema(p), p); poner(limpio, claveDeTema({ ...p, title: mismo[1] }), p)
    for (const title of estudio) poner(limpio, claveDeTema({ ...p, title }), p)
  }
  return (t) => t.renglones?.map((r) => porRenglon.get(r)).find(Boolean) ?? exacto.get(claveDeTema(t)) ?? limpio.get(claveDeTema(t))
}
