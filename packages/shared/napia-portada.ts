// Buscar, en NAPIA: lo que le pide al programa sobre tu música y, para la portada, lo que se cuenta del Historial. Todo sale de datos de verdad:
// una puerta sin nada lo dice, y un número que no se puede saber no se muestra. Lo usa apps/napia/ui/src/Portada.tsx.
import type { Marca, TemaHallado } from './buscar'
import type { EntradaHistorial } from './napia-tanda'

export type TemaPedido = Pick<TemaHallado, 'artist' | 'title' | 'album' | 'duration'>
/** Lo que tenés de un tema y su nota en PAILA. */
export interface TuCopia { marca: Marca; nota: string | null }

export interface PortadaApi {
  /** Cuántos temas de tu música conviene conseguir mejor: el mismo número que dice PAILA (core/sockseek/suenan-mal.ts). null: no se pudo leer su base. */
  suenanMal: () => Promise<number | null>
  /** Abre PAILA en «Algunos suenan mal»: ahí se eligen, y vuelven a NAPIA como una lista. */
  verSuenanMal: () => Promise<'abierto' | 'noEsta'>
  /** Qué tenés de cada resultado, en el mismo orden (null: no se pudo leer la base de PAILA). */
  loTuyo: (temas: TemaPedido[]) => Promise<(TuCopia | null)[]>
  /** Cuántos temas tenés de cada disco. */
  tuyosPorDisco: (discos: { artista: string; titulo: string }[]) => Promise<number[]>
}

/** La tapa que trae adentro un archivo que bajó NAPIA (apps/napia/electron/tapas.ts). `sello`: algo que cambie si el archivo cambia. */
export const dirTapa = (archivo: string) => `napia://tapa/?p=${encodeURIComponent(archivo)}`

/** `entrada`: la del Historial, para ver en PAILA dónde quedó. */
export interface Llegado { artist: string; title: string; path: string | null; entrada: string }
const plano = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

/** Los últimos temas que llegaron, del más nuevo al más viejo, cada uno una vez (el Historial viene así ordenado). */
export function llegaronHacePoco(historial: EntradaHistorial[], cuantos: number): Llegado[] {
  const out: Llegado[] = [], vistos = new Set<string>()
  for (const e of historial) {
    for (const t of [...e.llegaron].reverse()) {
      const { artist, title } = t.origen ?? t, k = `${plano(artist)}|${plano(title)}`
      if (vistos.has(k)) continue
      vistos.add(k); out.push({ artist, title, path: t.path, entrada: e.id })
      if (out.length >= cuantos) return out
    }
  }
  return out
}
