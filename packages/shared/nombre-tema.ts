// «Artista - Título» para mostrar, sin la raya sola cuando falta uno de los dos (un audio de WhatsApp sin artista salía
// «— WhatsApp Audio…»: tanda 3, 14/12). Si no hay ninguno, el que se pase como `siNo` (el nombre del archivo, por ejemplo).
export function artistaYTitulo(artist: string | null | undefined, title: string | null | undefined, sep = ' - ', siNo = ''): string {
  const a = artist?.trim() ?? '', t = title?.trim() ?? ''
  return a && t ? `${a}${sep}${t}` : a || t || siNo
}
