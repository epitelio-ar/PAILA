// ¿La grabación que encontró internet es del artista del tema? Una sola vara para Completar desde internet (medición del 21/12,
// docs/pruebas/2026-12-21-identificar-temas/informe.md): por el sonido llegaban canciones de OTRO artista con el mismo título
// («So Good» de Anfisa Letyago → la de Fade, 1995; «Cashmere» de Hidden Empire → la de Fransis Derelle) y su disco, su año y su
// número quedaban escritos. La usan sonido-mb.ts (qué grabaciones de la huella se usan), musicbrainz.ts (qué se propone de cada
// respuesta guardada), mb-resultado.ts (de qué grabaciones sale el año original) y mb-anio.ts (la corrección del año). Puro.
import { isPlaceholder, loose } from './names'
import { artistParts, isSeparator } from './artists'
import { isVarious } from './online/hits'

/**
 * Las letras escritas con un signo ("Ke$ha" = "Kesha", "P!nk" y "P!NK" = "Pink"). El «!» seguido de un nombre que empieza con
 * mayúscula no es una letra: es el final de un nombre pegado al siguiente ("Miranda!Lali", "Wham!George Michael").
 */
const signos = (s: string) => s.replace(/\$/g, 's').replace(/(?<=\p{L})!(?=\p{L})(?!\p{Lu}\p{Ll})/gu, 'i')
/** Un nombre para comparar: sin mayúsculas, acentos, espacios ni signos. */
const clave = (s: string) => loose(signos(s))
/**
 * Dónde termina una palabra y empieza otra: un espacio, una coma, un «&», una barra ("Dua Lipa/Calvin Harris"), un paréntesis; y
 * donde dos nombres quedaron pegados, que es como Completar desde internet guarda el crédito ("ShakiraMaluma", "MATHAMELyke",
 * "Maroon 5Cardi B"), también después de un «!», un punto o un «?» seguidos de mayúscula ("Miranda!Lali", "Boney M.Bobby Farrell",
 * "R.E.M.KRS‐One"). El guion, el apóstrofo y el punto seguido de minúscula no cortan: "Jay-Z" y "will.i.am" son una palabra.
 */
const CORTE = /[\s,;&/()[\]]+|(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|(?<=[!.?])(?=\p{Lu})|(?<=\p{L})(?=\p{N})|(?<=\p{N})(?=\p{L})/u
/**
 * Dónde empiezan los invitados: "A feat. B", "A ft B", "A (featuring B)". Tiene que seguir un nombre: "Little Feat" es una banda, y
 * en "Little Feat & Bob Seger" lo que sigue es otro artista, no su invitado.
 */
const INVITADOS = /\s*[([]?\s*\b(?:feat|ft|featuring)\b\.?(?=\s+(?!(?:feat|ft|featuring)\b)[^\s&,;+/)\]])/i
const sueltos = (a: string) => artistParts(a).filter((p) => !isSeparator(p))

/** Un crédito para comparar: el texto pegado, dónde empieza o termina una palabra en él, y sus artistas principales. */
interface Credito { texto: string; cortes: Set<number>; principales: string[] }

/**
 * Parte un crédito: `texto` es el crédito entero pegado (los principales y los invitados, sin las palabras que los unen) y
 * `principales`, cada artista de antes del «feat.» suelto y todos juntos ("Simon & Garfunkel" es uno solo, "Duki & Khea" son dos:
 * no se puede saber, van las dos lecturas). Un invitado no alcanza para decir que es el mismo artista: la parodia "Katy Desesperry
 * feat. Nicki Minaj" no es "Katy Perry feat. Nicki Minaj".
 */
function credito(a: string): Credito {
  const corte = a.search(INVITADOS)
  const antes = corte > 0 ? a.slice(0, corte) : a
  const nombres = [...sueltos(antes), ...(corte > 0 ? sueltos(a.slice(corte).replace(INVITADOS, ' ')) : [])]
  const cortes = new Set([0])
  let texto = ''
  for (const p of nombres.flatMap((n) => signos(n).split(CORTE)).map(loose).filter(Boolean)) {
    texto += p
    cortes.add(texto.length)
  }
  return { texto, cortes, principales: [...new Set([sueltos(antes).map(clave).join(''), ...sueltos(antes).map(clave)])].filter(Boolean) }
}

/**
 * Un nombre adentro del otro crédito, como palabras enteras: "Miley" está en "Miley Cyrus" y "Maluma" en "ShakiraMaluma", pero
 * "Sia" no está en "Asia", ni "Ye" en "Yello", ni "Emilia" en "Emiliana Torrini" (revisión del 22/12). Una sola letra ("M") no cuenta.
 */
function adentro(nombre: string, c: Credito): boolean {
  if (nombre.length < 2) return false
  for (let i = c.texto.indexOf(nombre); i >= 0; i = c.texto.indexOf(nombre, i + 1)) if (c.cortes.has(i) && c.cortes.has(i + nombre.length)) return true
  return false
}

/**
 * ¿Es el mismo artista? `tema`: el artista que dice el tema. `mb`: el crédito de la grabación, con sus separadores ("J Balvin
 * feat. Farruko", AcoustID) o pegado como lo guarda Completar desde internet ("J BalvinFarruko", "ShakiraMaluma"). Sí, cuando un
 * artista principal de uno está, con sus palabras enteras, en el crédito del otro: "Dixon, Trikk & Tri/xon" / "Tri/xon", "Chino y
 * Nacho" / "Chino & Nacho", "Beyoncé feat. Jay-Z" / "Jay-Z", "Indio Solari" / "Indio Solari y los Fundamentalistas…", "Pointer
 * Sisters" / "The Pointer Sisters"; o cuando los dos créditos enteros son iguales ("Fergie feat. will.i.am" / "Fergiewill.i.am").
 * Sin artista, o con uno de relleno ("Unknown Artist", "Various Artists", "[unknown]"), no se puede saber: no.
 * Límites conocidos, a propósito:
 * - no hay lista de alias ni tolerancia a otra escritura: "Ye" / "Kanye West", "Puff Daddy" / "Diddy", "2Pac" / "Tupac" y un
 *   nombre en otro alfabeto dan que no (ese tema se busca por el nombre);
 * - un nombre que es una palabra entera de otro sigue pasando: "Rodrigo" / "Olivia Rodrigo", "Prince" / "Prince Royce", las bandas
 *   tributo ("The Real ABBA Gold") y una parte de un nombre con coma o «&» ("Tyler, the Creator" / "Bonnie Tyler");
 * - en un crédito pegado, un nombre que empieza en minúscula no se distingue del anterior ("Fergiewill.i.am" no es "Fergie" sola,
 *   ni "Kaskadedeadmau5" es "Kaskade"), y dos nombres todos en mayúsculas tampoco ("TINILALI").
 */
export function mismoArtista(tema: string | null | undefined, mb: string | null | undefined): boolean {
  if (!tema?.trim() || !mb?.trim() || [tema, mb].some((x) => isPlaceholder(x) || isVarious(x))) return false
  const a = credito(tema), b = credito(mb)
  if (!a.texto || !b.texto) return false
  return a.texto === b.texto || a.principales.some((n) => adentro(n, b)) || b.principales.some((n) => adentro(n, a))
}
