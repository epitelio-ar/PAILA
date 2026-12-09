// "Artista entero, por discos" (DECISIONES 09/12, «Buscar mejor en NAPIA», etapa 2): los discos de un artista según MusicBrainz,
// separados en estudio (vienen tildados), EP y en vivo (sin tildar) y compilados u otros (ocultos). Cada disco tildado va a NAPIA
// en su carpeta "Artista/Disco": el que no tenés, como "Un disco" (primero la carpeta entera de una persona); el que tenés a medias,
// solo con los temas que faltan. La lógica que pregunta, en @paila/core/sockseek/discografia; la pantalla, @paila/diseno (BuscarDiscos).
import type { Marca } from './buscar'
import type { EdicionDisco, NapiaList, TemaDisco } from './napia'

/** Qué clase de disco es, como lo dice MusicBrainz. */
export type TipoDisco = 'estudio' | 'ep' | 'vivo' | 'compilado' | 'otro'

/** Un disco del artista (un "release group" de MusicBrainz: todas sus ediciones juntas). */
export interface DiscoDelArtista { id: string; titulo: string; anio: string | null; tipo: TipoDisco }

export interface Discografia {
  /** El nombre como lo tiene MusicBrainz ("Soda Stereo"). */
  artista: string
  /** De la más vieja a la más nueva, dentro de cada tipo. */
  discos: DiscoDelArtista[]
  /** MusicBrainz no contestó (o no conoce al artista): no hay discos para elegir. */
  sinMusicbrainz?: boolean
}

/** La edición que se baja de un disco (la original: la más vieja con la cantidad de temas de siempre) y sus temas. */
export interface DiscoConTemas { edicion: EdicionDisco; temas: TemaDisco[] }

export interface DiscografiaApi {
  /** Los discos del artista (MusicBrainz; necesita internet). */
  discografia: (artista: string) => Promise<Discografia>
  /** La edición original y sus temas; null si MusicBrainz no tiene ninguna oficial. */
  temasDeDisco: (d: DiscoDelArtista, artista: string) => Promise<DiscoConTemas | null>
}

/** Los que vienen tildados (DECISIONES 09/12: estudio sí, en vivo no) y los que no se muestran de entrada (compilados). */
export const TILDADO: Record<TipoDisco, boolean> = { estudio: true, ep: false, vivo: false, compilado: false, otro: false }
export const OCULTO: Record<TipoDisco, boolean> = { estudio: false, ep: false, vivo: false, compilado: true, otro: true }

/**
 * Lo que te falta de un disco: lo que no tenés (lo que tenés en mala calidad también va: NAPIA busca uno mejor). Uno parecido (para
 * confirmar en «Lista», casi siempre el mismo tema con otro nombre o duración) cuenta como que lo tenés: no se baja repetido.
 */
export const faltanDe = (temas: TemaDisco[], marcas: (Marca | null)[]) => temas.filter((_, i) => marcas[i] !== 'tenes' && marcas[i] !== 'quizas')

/** Un disco elegido, con lo que ya tenés de cada tema (en el orden de sus temas). */
export interface DiscoElegido { disco: DiscoDelArtista; conTemas: DiscoConTemas; marcas: (Marca | null)[] }

/**
 * Las listas para NAPIA, una por disco, cada una en "Artista/Disco":
 * - el que no tenés: "Un disco" (primero la carpeta entera de una persona, después tema por tema lo que falte);
 * - el que tenés a medias: solo los temas que faltan (sin la carpeta entera, que traería lo que ya tenés);
 * - el que tenés entero: no va.
 */
export function listasDeDiscos(artista: string, elegidos: DiscoElegido[]): NapiaList[] {
  const out: NapiaList[] = []
  for (const { disco, conTemas: { edicion, temas }, marcas } of elegidos) {
    const faltan = faltanDe(temas, marcas)
    if (!faltan.length) continue
    const titulo = edicion.titulo || disco.titulo
    const base = { name: `${artista} - ${titulo}`, source: 'MusicBrainz', skipped: [], carpeta: [artista, titulo] }
    const pista = (t: TemaDisco) => ({ artist: t.artist, title: t.title, album: titulo, duration: t.duration })
    out.push(faltan.length === temas.length
      ? { ...base, tracks: temas.map(pista), disco: { artista: edicion.artista || artista, titulo, edicion } }
      : { ...base, tracks: faltan.map(pista) })
  }
  return out
}
