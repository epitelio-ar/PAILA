// Las claves con que se comparan los discos y los artistas al ordenar y al ir a un disco (shared/orden-discos.ts y la columna
// Disco y Artista de shared/trackinfo.ts). Corrida del 16/12 con la biblioteca del autor («Revolver por ej.»): el mismo disco
// tenía temas con «Beatles» y otros con «The Beatles», y dos temas con «Revolver (2022 Mix)» en la misma carpeta que «Revolver».
// Ordenado por artista salían separados, y tocar el disco no los traía a todos. Sin imports: lo usan los dos módulos.

/** "Revolver (2022 Mix)", "Rubber Soul (Super Deluxe)", "Abbey Road [Remastered 2009]": el disco sin la edición. */
const EDICION = /\s*[([][^)\]]*\b(?:remaster(?:ed|izado)?|deluxe|edition|edici[oó]n|expanded|anniversary|aniversario|mix|mono|stereo|est[eé]reo|bonus|reissue|reedici[oó]n)\b[^)\]]*[)\]]\s*$/i

/** El nombre del disco sin la edición del final (todas, si hay varias). Si todo el nombre es la edición, queda como está. */
export function sinEdicion(album: string): string {
  let s = album.trim()
  for (let m = s.match(EDICION); m && m.index! > 0; m = s.match(EDICION)) s = s.slice(0, m.index).trim()
  return s
}

/** Sin mayúsculas ni tildes. */
export const plano = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim() // idioma-ok

/** El artista para comparar: sin mayúsculas, tildes ni el «The» del principio («Beatles» = «The Beatles»). */
export const claveArtista = (a: string | null | undefined) => plano(a ?? '').replace(/^the\s+/, '')
