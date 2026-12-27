// El nombre de una carpeta o de un archivo es una versión LIMITADA del dato: Windows no deja / : * ? " < > | ni un punto al final,
// así que "zzoilo / Aitana" vive en la carpeta "zzoilo _ Aitana" y "Boney M." en "Boney M" (las arma Organizar con `cleanName`, y
// otros programas ponen "-", un espacio o nada). Por eso lo que se lee de un nombre nunca reemplaza a un tag que, guardado como
// nombre, daría eso mismo: el tag es el dato entero y el nombre es lo que quedó de él. Pasó de verdad (el autor, 08/12 y 26/12:
// Ordenar proponía, tildado, «zzoilo / Aitana» → «zzoilo _ Aitana» y «Boney M.» → «Boney M», y ya había escrito «Robin S.» →
// «Robin S»). Una sola vara para todo lo que copia un nombre a un tag: las carpetas como forma de escribir un artista
// (artists.ts), los pasos de Arreglar nombres que leen el archivo o la carpeta (tidy.ts), «Nombre → Tags» (tagactions.ts), el
// diccionario de artistas (artistdict.ts) y la carta «¿quién es?» de Ordenar (revision.ts). Puro: solo mira el texto.
import { fold, loose } from './names'

// La regla, entera y en un solo lugar: UN NOMBRE DE CARPETA O DE ARCHIVO PUEDE ENSEÑAR ACENTOS, MAYÚSCULAS, EL ARTÍCULO DE ADELANTE
// Y LOS SIGNOS QUE TIENE; NUNCA SACA NI CAMBIA UN SIGNO DEL TAG (que al nombre le falte uno no dice nada: el disco no los deja). `conLaFormaDe` es lo único que un nombre le puede dar a un tag,
// `esLoQueQuedaEnDisco` reconoce un cambio que sería solo el recorte del disco, y `esElMismoDato` y `alRevesSegunLosTags` comparan
// un pedazo de nombre con un tag como lo recorta el disco (para saber cuál mitad de "A - B.mp3" es el artista).

/** El artículo de adelante no separa formas de un nombre ("Pibes Chorros" = "Los Pibes Chorros", core/artists.ts). */
export const ARTICULO = /^\s*(?:the|los|las|la|el)\s+(?=\S)/i
/** Las letras y números de un dato, sin el artículo: con esto se ve si dos textos son el mismo nombre. */
const letras = (s: string) => { const k = loose(s.replace(ARTICULO, '')); return k.length >= 2 ? k : loose(s) }

// lo que un nombre no puede llevar adentro, y el punto con que no puede empezar ni terminar
const PROHIBIDO = /[<>:"/\\|?*\x00-\x1f]/g
const PUNTA = /^\.+|\.+$/g

/** Los signos de un dato que no entran en un nombre, en orden ("Tri/xon" → "/", "Boney M." → ".", "¿Qué?" → "?"). */
const queNoEntra = (s: string) => { const t = s.trim(); return [...(t.match(PROHIBIDO) ?? []), ...(t.match(PUNTA) ?? []).map(() => '.')].join('') }

/** ¿El dato lleva algo que un nombre de archivo o de carpeta no puede llevar? */
export const noEntraEnUnNombre = (dato: string | null | undefined) => !!dato && queNoEntra(dato) !== ''

/**
 * ¿`nuevo` es lo que queda de `dato` al guardarlo como nombre? Sí, cuando el dato lleva signos que un nombre no puede llevar,
 * lo nuevo tiene las mismas letras y números, y esos signos ya no están como estaban ("zzoilo _ Aitana", "zzoilo - Aitana" y
 * "zzoilo Aitana" son lo que queda de "zzoilo / Aitana"; "Boney M" de "Boney M."). Cambiar el dato por eso solo lo empeora.
 * Un cambio que conserva los signos ("BONEY M." → "Boney M.") o cambia las letras ("Balvin" → "J Balvin") no es esto.
 */
export function esLoQueQuedaEnDisco(nuevo: string | null | undefined, dato: string | null | undefined): boolean {
  if (!nuevo || !dato || nuevo === dato || !noEntraEnUnNombre(dato)) return false
  return letras(nuevo) === letras(dato) && queNoEntra(nuevo) !== queNoEntra(dato)
}

const pedazos = (s: string) => s.normalize('NFD').match(/\P{M}\p{M}*/gu) ?? []
const esLetra = (p: string) => /[\p{L}\p{N}]/u.test(p[0])
/** Un texto como letras, cada una con lo que lleva adelante (signos y espacios), más lo que queda al final. */
function porLetras(s: string): { antes: string[]; letras: string[]; fin: string } {
  const antes: string[] = [], letras: string[] = []
  let hueco = ''
  for (const p of pedazos(s)) if (esLetra(p)) { antes.push(hueco); letras.push(p); hueco = '' } else hueco += p
  return { antes, letras, fin: hueco }
}
/**
 * Lo único que un nombre le puede dar a un tag: `dato` con los acentos y las mayúsculas de `nombre`, letra por letra, con su
 * artículo adelante si el dato no lo trae, y con los signos que el nombre tiene donde el dato no tiene ninguno (alguien los
 * escribió: "KONGA" + "La K'onga" → "La K'onga"). Cada signo del dato queda como estaba: el nombre no lo saca ni lo cambia, porque
 * que a un nombre le falte un signo no dice nada ("Babasonicos." + "Babasónicos" → "Babasónicos."; "Dr. Dre" + "Dr Dre" → "Dr. Dre";
 * "Boney M." + "The Boney M" → "The Boney M."). `soloLetras`: sin sumar signos (para un pedazo de una lista de artistas: que haya
 * una carpeta "Fire!" no dice que el "Fire" de "Earth, Wind & Fire" lleve el signo). null si no son las mismas letras.
 */
export function conLaFormaDe(dato: string, nombre: string, soloLetras = false): string | null {
  const art = ARTICULO.test(dato) ? null : nombre.match(ARTICULO)
  const d = porLetras(dato), n = porLetras(art ? nombre.slice(art[0].length) : nombre)
  if (d.letras.length !== n.letras.length || d.letras.some((p, i) => p[0].toLowerCase() !== n.letras[i][0].toLowerCase())) return null
  // un hueco del dato que tiene un signo manda; uno vacío o de espacios toma el del nombre solo si ese trae un signo de verdad
  // (el "_" no: es lo que el disco pone en lugar de otro signo)
  const hueco = (mio: string, suyo: string) => (soloLetras || /\S/.test(mio) || !/[^\s_]/.test(suyo) ? mio : suyo)
  const out = d.letras.map((_, i) => hueco(d.antes[i], n.antes[i]) + n.letras[i]).join('') + hueco(d.fin, n.fin)
  return ((art ? art[0].trimStart() : '') + out).normalize('NFC')
}

/** ¿Ese pedazo de un nombre de archivo es este tag? Igual (sin mirar acentos ni mayúsculas) o lo que el disco dejó de él ("AC_DC" es "AC/DC"). */
export const esElMismoDato = (pedazo: string | null | undefined, tag: string | null | undefined) =>
  !!pedazo && !!tag && (fold(pedazo) === fold(tag) || esLoQueQuedaEnDisco(pedazo, tag))

/**
 * "A - B.mp3" leído como artista A y título B: ¿está al revés, según el tag que el tema ya tiene? Sí, cuando el título del tema
 * es A y no B ("Highway - Pulp.mp3" con título «Highway»: el artista es Pulp) o el artista del tema es B y no A ("Thunderstruck -
 * AC_DC.mp3" con artista «AC/DC»). La mitad que ya es un tag no es el dato que falta.
 */
export function alRevesSegunLosTags(artista: string, titulo: string, tagArtista: string | null, tagTitulo: string | null): boolean {
  return (esElMismoDato(titulo, tagArtista) && !esElMismoDato(artista, tagArtista)) || (esElMismoDato(artista, tagTitulo) && !esElMismoDato(titulo, tagTitulo))
}

/** Los pasos de Arreglar nombres que leen el nombre del archivo o de la carpeta: lo que proponen es un nombre, no el dato entero. */
const DE_UN_NOMBRE = new Set(['filename', 'folder'])
/**
 * El freno de Arreglar nombres (core/tidy.ts, por donde pasa toda propuesta): ¿este paso lee nombres y lo que propone es solo lo que
 * quedó del tag de hoy? Vale para los pasos de hoy y para lo que se les agregue: ninguno tiene que acordarse de preguntarlo.
 */
export const quedaDelNombre = (paso: string, nuevo: string, hoy: string | null) => DE_UN_NOMBRE.has(paso) && esLoQueQuedaEnDisco(nuevo, hoy)

/**
 * Completa un dato cortado con lo que sigue en el nombre del archivo, sin tocar lo que el dato ya tenía: "What Is Love? (Extended
 * Mix) [R" + "What Is Love_ (Extended Mix) [Remastered]" → "What Is Love? (Extended Mix) [Remastered]". Lo del nombre vale solo
 * para lo que falta. null si el nombre no empieza con las mismas letras.
 */
export function completarDesdeNombre(cortado: string, nombre: string): string | null {
  const quiero = loose(cortado).length
  if (!quiero || !loose(nombre).startsWith(loose(cortado))) return null
  let i = 0
  while (i < nombre.length && loose(nombre.slice(0, i)).length < quiero) i++
  return cortado.trimEnd() + nombre.slice(i)
}
