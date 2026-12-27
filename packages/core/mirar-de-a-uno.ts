// ¿Un nombre que propone internet se puede aceptar de a muchos, o hay que mirarlo? (el autor, 26/12: «Tildar los 19 de título» sumaba
// «Magalenha» → «Magdelenha», «Techno La Droga» → «Tichno La Droga» y «La unica vos» → «La única voz»; «Tildar los 13 de artista»,
// «T78, Dino Maggiorana» → «Dino Maggiorana», que pierde un artista.) Lo que cambia solo acentos, mayúsculas o signos se acepta de
// una; lo que cambia letras o saca un artista es otra palabra u otro crédito: puede estar bien, pero se mira de a uno. Usa la vara
// que ya separa los nombres oficiales seguros de los dudosos (`soloAcentosYSignos`, core/revision-internet.ts). La marca viaja en
// cada renglón de Ordenar (`FilaRevision.mirar`, core/revision.ts) y la pantalla la saca de sus botones. Puro.
import { nameList } from './artists'
import { loose } from './names'
import { soloAcentosYSignos } from './revision-internet'

/** Los datos que son un nombre. El año, el género o el n.º de tema no: ahí no hay letras que comparar. */
const NOMBRES = new Set(['artist', 'albumArtist', 'title', 'album'])

/** Los artistas de un crédito, para comparar ("Tri/xon, Trikk & Dixon feat. X" → cuatro). */
const artistas = (s: string) => nameList(s).map(loose).filter(Boolean)

/**
 * 'artista': lo nuevo saca a alguno de los artistas que había. 'letras': cambian letras o números, no solo acentos, mayúsculas,
 * signos o la forma de juntar a los artistas ("A & B" → "A feat. B" no es un cambio de letras). null: se puede aceptar de una
 * (o no había nada: completar un dato vacío no pisa nada).
 */
export function paraMirar(campo: string, antes: string | null, despues: string | null): 'letras' | 'artista' | null {
  if (!NOMBRES.has(campo) || !antes?.trim() || !despues?.trim() || antes === despues) return null
  if (campo === 'artist' || campo === 'albumArtist') {
    const a = artistas(antes), d = new Set(artistas(despues))
    if (loose(antes) === loose(despues) || (a.length === d.size && a.every((x) => d.has(x)))) return null
    // quedan menos, y alguno de los que había sigue con su nombre entero ("Air, Airbag" → "Airbag": Air se fue): saca un artista
    return d.size < a.length && a.some((x) => d.has(x)) ? 'artista' : 'letras'
  }
  return soloAcentosYSignos(antes, despues) ? null : 'letras'
}
