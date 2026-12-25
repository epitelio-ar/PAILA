// Los textos de fusionar, limpiar, sacar y borrar playlists (core/playlistops.ts): lo que se ve en la pantalla y en el Historial, en
// castellano y en inglés. Aparte para que ese archivo no pase el tope de renglones.
import { cant, lista, textos } from '@paila/shared/idioma'

/** Lo que se ve en la pantalla y en el Historial (los resúmenes se arman al mostrarlos). 'repetido', 'desaparecido' y 'aMano' son claves. */
export const T = textos({
  dosListas: { es: 'Elegí al menos dos playlists para fusionar', en: 'Choose at least two playlists to merge' },
  noExiste: { es: 'Una de las playlists ya no existe', en: 'One of the playlists no longer exists' },
  carpetas: { es: 'Las carpetas no se fusionan: elegí playlists', en: "Folders can't be merged: choose playlists" },
  borrada: { es: '(playlist borrada)', en: '(deleted playlist)' },
  repetidos: {
    es: (n: number) => (n === 1 ? '1 tema duplicado en otra calidad' : `${n} temas duplicados en otra calidad`),
    en: (n: number) => (n === 1 ? '1 duplicate track in another quality' : `${n} duplicate tracks in another quality`),
  },
  desaparecidos: { es: (n: number) => (n === 1 ? '1 desaparecido' : `${n} desaparecidos`), en: (n: number) => `${n} missing` },
  limpia: {
    es: (pl: string, n: number, partes: string[]) => `De la playlist ${pl} se ${n === 1 ? 'sacó' : 'sacaron'} ${partes.join(' y ')}`,
    en: (pl: string, _n: number, partes: string[]) => `Removed ${lista(partes)} from the playlist ${pl}`,
  },
  aMano: { es: (pl: string, n: number) => `De la playlist ${pl} sacaste ${cant(n, 'tema', 'temas')}`, en: (pl: string, n: number) => `You removed ${cant(n, 'track', 'tracks')} from the playlist ${pl}` },
  sacadoAMano: { es: 'Sacado a mano', en: 'Removed by hand' },
  sacados: { es: (n: number) => cant(n, 'duplicado en otra calidad sacado', 'duplicados en otra calidad sacados'), en: (n: number) => `${n} ${n === 1 ? 'duplicate' : 'duplicates'} in another quality removed` },
  originales: { es: 'las originales se sacaron', en: 'the originals were removed' },
  fusion: {
    es: (srcs: string[], pl: string, kept: number, extra: string) => `Se fusionaron ${srcs.join(', ')} en ${pl} (${cant(kept, 'tema', 'temas')}${extra ? `; ${extra}` : ''})`,
    en: (srcs: string[], pl: string, kept: number, extra: string) => `Merged ${srcs.join(', ')} into ${pl} (${cant(kept, 'track', 'tracks')}${extra ? `; ${extra}` : ''})`,
  },
  yaDeshecho: { es: 'Ya se deshizo', en: 'Already undone' },
  sinPlaylist: { es: 'Esa playlist ya no existe. Si la borraste, deshacé primero el borrado.', en: 'That playlist no longer exists. If you deleted it, undo the deletion first.' },
  // otra playlist quedó con su número: mientras exista, ni esto ni el borrado de la de antes se pueden deshacer (no manda a deshacer el borrado)
  lugarOcupado: {
    es: (otra: string) => `No se puede deshacer mientras exista la playlist ${otra}, que se creó después y quedó en su lugar.`,
    en: (otra: string) => `Can't be undone while the playlist ${otra} exists: it was created later and took its place.`,
  },
  yaNoEsta: { es: '(tema que ya no está)', en: '(track no longer there)' },
  desaparecido: { es: 'Desaparecido', en: 'Missing' },
  repetido: { es: 'Duplicado', en: 'Duplicate' },
  queda: { es: (n: string) => `queda ${n}`, en: (n: string) => `keeps ${n}` },
  borro: {
    es: (pl: string, temas: number, carpeta: boolean) => `Se borró ${carpeta ? 'la carpeta' : 'la playlist'} ${pl} (${temas === 1 ? '1 tema' : `${temas} temas`}; los archivos no se tocan)`,
    en: (pl: string, temas: number, carpeta: boolean) => `Deleted the ${carpeta ? 'folder' : 'playlist'} ${pl} (${cant(temas, 'track', 'tracks')}; the files aren't touched)`,
  },
})
