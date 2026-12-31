// La caja corrige sola lo escrito y elige qué baja Enter (el autor, 09/12, diseño final). Un error de tipeo no encuentra nada
// ("charly garsia"): se corrige con los nombres que se conocen (los que trae Deezer, los que sugiere MusicBrainz y los artistas
// que ya tenés en tu música, que están bien escritos) y arriba dice «Te muestro…» y deja buscar lo escrito tal cual. El mejor resultado es el tema
// que nombra lo escrito (su título, y lo que sobra es su artista), o el artista escrito solo. Puro: recibe los nombres.
import { plano } from '@paila/shared/tableview'
import type { ArtistaHallado, Mejor, TemaHallado } from '@paila/shared/buscar'
import { versionRe } from './versionwords'

/** Cuántas letras distintas (cambiar, sacar, poner o dar vuelta dos seguidas). */
export function distancia(a: string, b: string): number {
  if (a === b) return 0
  const m = a.length, n = b.length
  if (!m || !n) return m || n
  let ante = new Array<number>(n + 1).fill(0), prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, ante[j - 2] + 1)
      cur[j] = v
    }
    ante = prev; prev = cur
  }
  return prev[n]
}

/** Cuántos errores se aceptan según el largo: nada en nombres cortos (con 4 letras, "soda" y "sola" son otra cosa). */
const tope = (largo: number) => (largo < 5 ? 0 : largo < 9 ? 1 : 2)
const palabras = (s: string) => plano(s).replace(/[^\p{L}\p{N}' ]+/gu, ' ').split(/\s+/).filter(Boolean)

/** Con menos letras, juntar o separar palabras no dice nada («a la» y «Ala» son otra cosa). */
const MINIMO_JUNTAS = 5
/**
 * Cuánto cambia si la diferencia es solo dónde van los espacios («tru la la» y «Trulalá», «lospiojos» y «Los Piojos»): medio punto, menos que
 * una letra; en un nombre largo se acepta además una letra. null: no es eso.
 */
function porEspacios(pedazo: string[], nombre: string[]): number | null {
  const a = pedazo.join(''), b = nombre.join('')
  if (pedazo.length === nombre.length || b.length < MINIMO_JUNTAS || a[0] !== b[0]) return null
  const d = distancia(a, b)
  return d <= (b.length < 9 ? 0 : 1) ? d + 0.5 : null
}

/**
 * ¿Juntar esas palabras parte otra cosa? «una banda na na» no es «una Bandana na»: el pedazo corta una repetición, o junta en una sola palabra algo que
 * ya tiene una palabra entera («banda») cuando se escribió más que eso.
 */
function parteOtraCosa(q: string[], desde: number, n: number, nombre: string[]): boolean {
  if (n <= nombre.length) return false
  const hasta = desde + n
  if (q[hasta] === q[hasta - 1] || (desde > 0 && q[desde - 1] === q[desde])) return true
  return nombre.length === 1 && n < q.length && q.slice(desde, hasta).some((w) => w.length >= MINIMO_JUNTAS)
}

interface Arreglo { desde: number; cuantas: number; nombre: string; d: number }

/**
 * Lo escrito, con los nombres conocidos bien escritos; null si no hay nada que corregir. Corrige pedazos enteros de palabras
 * (un nombre de tres palabras reemplaza tres palabras), también si están juntas o separadas de más, y nunca toca lo que ya coincide
 * con un nombre conocido.
 */
export function quisisteDecir(texto: string, conocidos: Iterable<string>): string | null {
  const orig = texto.trim().split(/\s+/).filter(Boolean)
  const q = orig.map((w) => palabras(w).join(' '))
  if (!orig.length) return null
  const exactos: Arreglo[] = [], arreglos: Arreglo[] = []
  const vistos = new Set<string>()
  for (const nombre of conocidos) {
    const c = palabras(nombre)
    const clave = c.join(' ')
    if (!c.length || vistos.has(clave)) continue
    vistos.add(clave)
    for (let i = 0; i + c.length <= q.length; i++) {
      const pedazo = q.slice(i, i + c.length).join(' ')
      const d = distancia(pedazo, clave)
      if (d === 0) exactos.push({ desde: i, cuantas: c.length, nombre, d })
      // una sola palabra: la primera letra tiene que coincidir (si no, aparecen nombres que no tienen nada que ver)
      else if (d <= tope(clave.length) && (c.length > 1 || pedazo[0] === clave[0])) arreglos.push({ desde: i, cuantas: c.length, nombre, d })
    }
    // palabras juntas o separadas de más: pedazos de otra cantidad de palabras, con las mismas letras
    const letras = c.join('').length
    for (let i = 0; i < q.length; i++) {
      for (let n = 1, largo = 0; i + n <= q.length; n++) {
        largo += q[i + n - 1].length
        if (largo > letras + 1) break
        const d = largo < letras - 1 || parteOtraCosa(q, i, n, c) ? null : porEspacios(q.slice(i, i + n), c)
        if (d != null) arreglos.push({ desde: i, cuantas: n, nombre, d })
      }
    }
  }
  const pisa = (a: Arreglo, b: Arreglo) => a.desde < b.desde + b.cuantas && b.desde < a.desde + a.cuantas
  // primero lo que menos cambia y abarca más; nada que pise a otro arreglo o a un nombre que ya está bien
  arreglos.sort((a, b) => a.d - b.d || b.cuantas - a.cuantas)
  const elegidos: Arreglo[] = []
  for (const a of arreglos) if (!elegidos.some((e) => pisa(a, e)) && !exactos.some((e) => pisa(a, e) && e.cuantas >= a.cuantas)) elegidos.push(a)
  if (!elegidos.length) return null
  const out: string[] = []
  for (let i = 0; i < orig.length;) {
    const e = elegidos.find((x) => x.desde === i)
    if (e) { out.push(e.nombre); i += e.cuantas } else { out.push(orig[i]); i++ }
  }
  const r = out.join(' ')
  // lo mismo con otros signos ("Kase.O - Mitad" y "Kase.O Mitad") no es una corrección
  return palabras(r).join(' ') === palabras(texto).join(' ') ? null : r
}

/** ¿Los catálogos lo tienen? Algún artista o tema encontrado coincide con lo escrito (de un lado o del otro). */
export function enCatalogos(texto: string, temas: TemaHallado[], artistas: string[]): boolean {
  const q = palabras(texto).join(' ')
  if (!q) return false
  const dentro = (n: string) => { const p = palabras(n).join(' '); return !!p && (q.includes(p) || p.includes(q)) }
  return artistas.some(dentro) || temas.some((t) => dentro(t.artist) || dentro(t.title) || dentro(`${t.artist} ${t.title}`))
}

/** ¿Esta palabra escrita es esa? Igual, o con un error si es larga (y la misma primera letra). */
const parecida = (w: string, x: string) => w === x || (w[0] === x[0] && distancia(w, x) <= tope(x.length))
/** Saca de `libres` las palabras del nombre; null si falta alguna. */
function usar(nombre: string[], libres: string[]): string[] | null {
  const resto = [...libres]
  for (const w of nombre) { const i = resto.findIndex((x) => parecida(x, w)); if (i < 0) return null; resto.splice(i, 1) }
  return resto
}
/** El título sin lo que va entre paréntesis ni el "feat.": eso no se escribe al buscar. */
const titulo = (t: string) => palabras(t.replace(/\s*[([].*?[)\]]/g, '').replace(/\s+(?:feat|ft)\.?\s.*$/i, ''))

/** El título entero, con lo que va entre paréntesis ("Robot Rock (Soulwax Remix)"), sin el "feat.". */
const tituloEntero = (t: string) => palabras(t.replace(/\s+(?:feat|ft)\.?\s[^()[\]]*/i, ' '))
/**
 * Las palabras que dicen que lo escrito es otra versión, muchas veces una que no está en ningún catálogo: un edit, un bootleg, el
 * remix de un DJ, un mashup, un VIP, un dub, algo inédito o regalado (el autor, 12/12: «toda la música que sí está en Soulseek
 * pero no está publicada»). Si el resultado del catálogo no las trae, no es lo que se pidió.
 */
const PIDE_VERSION = versionRe(['mezcla', 'vivo', 'grabacion'], { except: ['version', 'radio', 'club', 'original'], extra: ['unreleased', 'inedito', 'inedita', 'white label', 'whitelabel', 'promo', 'dubplate', 'blend', 'free download', 'free dl', 'vinyl only', 'vinyl rip', 'id'], flags: 'g' })
/** Lo que lo escrito trae de más: las palabras de versión y lo que va entre paréntesis o corchetes ("(Cufa Edit)", "[FLIP]"). */
export function pideDeMas(texto: string): string[] {
  const t = plano(texto)
  const out = new Set<string>()
  for (const m of t.matchAll(PIDE_VERSION)) for (const w of palabras(m[0])) out.add(w)
  for (const m of t.matchAll(/[([]([^)\]]*)[)\]]/g)) for (const w of palabras(m[1])) out.add(w)
  return [...out]
}

/**
 * Lo que baja Enter. Un tema cuyo título está en lo escrito y lo que sobra es su artista (o no sobra nada: se escribió solo el
 * tema); entre varios, el que trae el artista entero y su disco, y si no el primero de Deezer (que ya viene sin en vivo ni
 * compilados). Si lo escrito es solo un artista, el artista. Si no, null: se baja tal como se escribió.
 * El catálogo nunca le saca información a lo escrito: si pedís "robot rock soulwax remix" o "the journey (cufa edit)", arriba va
 * ese mismo remix si el catálogo lo tiene (con su título entero) y, si no, lo escrito tal cual; nunca el original.
 */
export function elegirMejor(texto: string, temas: TemaHallado[], artistas: ArtistaHallado[]): Mejor | null {
  const q = palabras(texto)
  if (!q.length) return null
  const deMas = pideDeMas(texto)
  let tema: { t: TemaHallado; pts: number } | null = null
  for (const t of temas) {
    const aw = palabras(t.artist), entero = tituloEntero(t.title)
    // lo que se pidió de más tiene que estar, letra por letra, en ese título (o ser parte del nombre del artista)
    if (deMas.length) { const tiene = new Set([...entero, ...aw]); if (!deMas.every((w) => tiene.has(w))) continue }
    // primero con el título entero ("Robot Rock (Soulwax Remix)": la versión pedida); si no, sin lo de los paréntesis
    let pts = -1
    const base = titulo(t.title)
    for (const [tw, mas] of [[entero, 20], [base, 0]] as const) {
      if (mas && entero.length <= base.length) continue // sin nada entre paréntesis: es el mismo título
      const resto = tw.length ? usar(tw, q) : null
      if (!resto || (resto.length && !usar(resto, aw))) continue
      pts = mas + (resto.length ? 10 : 0) + (resto.length && resto.length === aw.length ? 5 : 0) + (t.album ? 1 : 0)
      break
    }
    if (pts < 0) continue
    if (!tema || pts > tema.pts) tema = { t, pts }
  }
  if (tema && tema.pts >= 10) return { tipo: 'tema', tema: tema.t }
  // entre los que coinciden ("virus" es Virus y también Vîrus), el escrito igual y si no el más conocido
  const igual = (a: ArtistaHallado) => (a.nombre.toLowerCase() === texto.trim().toLowerCase() ? 1 : 0)
  const artista = artistas.filter((a) => usar(palabras(a.nombre), q)?.length === 0 && palabras(a.nombre).length === q.length)
    .sort((a, b) => igual(b) - igual(a) || b.fans - a.fans)[0]
  if (artista && !deMas.length) return { tipo: 'artista', artista }
  return tema ? { tipo: 'tema', tema: tema.t } : null
}
