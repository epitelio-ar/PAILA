// Qué discos se piden enteros (la carpeta de una sola persona), sin bajar nada: los de una lista común de los que se quieren varios temas
// (`discosDeLista`), con qué otros nombres vale la pena buscarlos (`otrosNombres`) y la lista de «Un disco» para la tanda
// (`listaDeDisco`). Los baja disco-correr.ts, que los vuelve a exportar. Tests: tests/napia-disco.test.ts.
import { artistaJunto, nombreDisco } from './disco'
import { loose } from '../names'
import type { NapiaList, TemaDisco } from '@paila/shared/napia'

/** Un pedido de carpeta entera: el disco, los temas que se quieren de él y cuántos archivos tiene que tener la carpeta ("12" o "5+"). */
export interface PedidoCarpeta { artista: string; titulo: string; temas: TemaDisco[]; cantidad: number | string
  /** Otros nombres del artista para buscar la carpeta si con el primero no llega nada ("Alma fuerte" → "Almafuerte", un seudónimo). */
  otros?: string[] }

/** Los otros nombres con que vale la pena buscar la carpeta: el escrito (si era otro) y el nombre todo junto; sin repetir. */
export function otrosNombres(artista: string, ...mas: (string | null | undefined)[]): string[] {
  const out: string[] = []
  for (const x of [...mas, artistaJunto(artista)]) {
    const y = x?.trim()
    if (y && y.toLowerCase() !== artista.trim().toLowerCase() && !out.some((o) => o.toLowerCase() === y.toLowerCase())) out.push(y)
  }
  // cada nombre es una búsqueda más en Soulseek (y cuentan para el límite): como mucho dos
  return out.slice(0, 2)
}

/**
 * Los discos de una lista común de los que se piden varios temas (el autor, 05/12: "los discos capaz se pueden descargar enteros"):
 * desde `minimo` temas del mismo artista y el mismo disco. Para esos conviene primero la carpeta del disco de una sola persona: es una
 * búsqueda en vez de una por tema, y todos salen de la misma edición (no se mezcla el original con un remaster o un vivo). Lo que no
 * está en la carpeta, o llega trucho, se baja después tema por tema, como siempre.
 */
export function discosDeLista(tracks: { artist: string; title: string; album: string | null; duration: number | null; reemplaza?: unknown }[], minimo = 4): PedidoCarpeta[] {
  const grupos = new Map<string, PedidoCarpeta>()
  for (const t of tracks) {
    if (!t.album?.trim() || !t.artist.trim() || /^various|^varios/i.test(t.artist)) continue
    // el que viene a reemplazar una copia tuya (la lista de mejorar calidad de PAILA) es un tema suelto con su copia a superar: la
    // carpeta de su disco no hace falta, y con 800 temas eran decenas de discos que frenaban la lista entera (el autor, 15/12: «toma
    // como disco entero la lista de PAILA mejorar calidad», «se clava en uno o dos»)
    if (t.reemplaza) continue
    // el artista principal: "Ariana Grande feat. Missy Elliott" es del disco de Ariana Grande
    const artista = t.artist.split(/\s+(?:feat\.?|ft\.?|featuring|con|with|x|&)\s+|\s*,\s*/i)[0].trim() || t.artist
    // el mismo disco aunque unos temas digan «(Deluxe)», «(Remastered 2011)» o «[Expanded]»: sin eso, se partía en grupos de menos de `minimo`
    const k = `${loose(artista)}|${loose(t.album.replace(/\s*[([].*$/, '')) || loose(t.album)}`
    const g = grupos.get(k) ?? { artista, titulo: t.album, temas: [], cantidad: 0 }
    g.temas.push({ n: g.temas.length + 1, artist: t.artist, title: t.title, duration: t.duration })
    grupos.set(k, g)
  }
  // la carpeta tiene que tener por lo menos esos temas (no se sabe cuántos tiene el disco)
  return [...grupos.values()].filter((g) => g.temas.length >= minimo).map((g) => ({ ...g, cantidad: `${g.temas.length}+`, otros: otrosNombres(g.artista) }))
}

/** La lista de un disco para la tanda: los temas oficiales, con el disco y la duración (así se busca mejor tema por tema). */
export function listaDeDisco(disco: NapiaList['disco'] & object, temas: TemaDisco[]): NapiaList {
  return { name: nombreDisco(disco.artista, disco.titulo), source: disco.edicion.fuente === 'musicbrainz' ? 'MusicBrainz' : 'Deezer', skipped: [], disco,
    tracks: temas.map((t) => ({ artist: t.artist, title: t.title, album: disco.titulo, duration: t.duration })) }
}

