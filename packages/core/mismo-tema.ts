// ¿Este archivo es ESE tema? El único lugar que lo decide cuando un tema ya no está donde estaba y aparece un archivo sin fila
// (movido o renombrado a mano). La fila de un tema es su historia (playlists, análisis, tags, notas, reemplazos): pasa a un archivo
// solo con evidencia de que es ese archivo. Lo usan el escaneo (core/scan-reconectar.ts) y la pasada de las llegadas de la
// Bandeja (core/scan-llegadas.ts): un solo criterio, y cada uno dice qué evidencias acepta. De la más barata a la más cara:
//
//   evidencia                                              ¿alcanza?   cuesta
//   el mismo lugar (ruta, sin mirar mayúsculas ni acentos)  sí          nada (lo resuelve core/scan.ts antes de llegar acá)
//   VERSIÓN: mismo tamaño y misma fecha exactos             sí          nada. Mover o renombrar en el mismo disco no los cambia;
//                                                                       copiar con el Explorador tampoco. No se vuelve a leer.
//   NOMBRE: mismo nombre de archivo y mismo tamaño, con     sí          leer el archivo (se lee igual, porque cambió la fecha).
//     otra fecha, si además dura lo mismo y tiene los                   Es el tema pasado a otro disco por un programa que no
//     mismos tags que los guardados                                     conserva la fecha. El escaneo sí; las llegadas no (así es
//                                                                       también la copia del mismo tema que bajó NAPIA).
//   SONIDO: el audio decodificado es el mismo, bit a bit    sí          decodificar el archivo entero. Solo si el desaparecido
//     (huella del análisis, vigente para ese archivo)                   tiene huella y dura lo mismo (±0,05 s). Sirve aunque le
//                                                                       hayan cambiado el nombre, la fecha y los tags.
//   mismo tamaño y misma duración                           NO          dos MP3 de bitrate fijo o dos WAV del mismo largo pesan y
//                                                                       duran igual: así un tema se quedaba con la historia de otro.
//   mismo nombre y tamaño, sin nada más                     NO
//   mismos tags · huella acústica parecida (chromaprint)    NO          dicen «la misma grabación», no «el mismo archivo» (otra
//                                                                       copia, otra calidad: eso es un reemplazo, no una mudanza)
//
// Siempre de a pares sin duda: un solo archivo para un solo tema. Si dos temas piden el mismo archivo, o dos archivos el mismo
// tema, se desempata por lo que tengan además en común (la misma carpeta, el mismo nombre); si sigue la duda, ninguno. Un tema
// disputado en una evidencia fuerte no se resuelve con una más débil. Sin evidencia no se reconecta: el tema queda
// «desaparecido» con su historia intacta y el archivo entra como nuevo; no se pierde nada. Puro: no lee el disco ni la base.
// Tests: tests/mismo-tema.test.ts (con audio), tests/mismo-tema-criterio.test.ts, tests/llegada-filas.test.ts.
import path from 'node:path'
import { claveDeVersion } from './fecha-archivo'
import { clave } from './llegada'

/** Un archivo sin fila (o el que está hoy en el lugar de una fila que cambió). */
export interface Archivo { rootId: number; rel: string; size: number; mtime: number }
/** Un tema que no está donde estaba: su fila, con lo último que se supo de su archivo. `md5`: la huella del sonido, si vale para ese archivo. */
export interface Falta extends Archivo { id: number; duration?: number | null; md5?: string | null }
/** Los tags que guarda la fila (y los mismos, leídos de un archivo). */
export const TAGS = ['artist', 'albumArtist', 'title', 'album', 'track', 'year', 'genre'] as const
export type Tags = Partial<Record<(typeof TAGS)[number], string | null>>

/** Dos duraciones «iguales»: el contenedor las redondea distinto según cómo se lea. */
export const CERCA = 0.05
export const duraIgual = (a: number | null | undefined, b: number | null | undefined) => a != null && b != null && Math.abs(a - b) < CERCA

const nombre = (rel: string) => clave(path.posix.basename(rel))
const carpeta = (x: Archivo) => `${x.rootId}|${clave(path.posix.dirname(x.rel))}`

/**
 * Los pares sin duda según una llave: una falta y un archivo con la misma llave, y nadie más con esa llave de ninguno de los dos
 * lados. `null` = sin llave (no participa). No depende del orden en que vienen.
 */
export function unicos<F, A>(faltas: Iterable<F>, archivos: Iterable<A>, deF: (f: F) => string | null, deA: (a: A) => string | null): Map<A, F> {
  const fs = new Map<string, F[]>(), as = new Map<string, A[]>(), out = new Map<A, F>()
  for (const f of faltas) { const k = deF(f); if (k != null) fs.set(k, [...(fs.get(k) ?? []), f]) }
  for (const a of archivos) { const k = deA(a); if (k != null && fs.has(k)) as.set(k, [...(as.get(k) ?? []), a]) }
  for (const [k, l] of as) if (l.length === 1 && fs.get(k)!.length === 1) out.set(l[0], fs.get(k)![0])
  return out
}

export interface Pares<F, A> { pares: Map<A, F>; /** Faltas con algún archivo de su misma versión que no se pudieron desempatar. */ disputadas: Set<F> }

/**
 * VERSIÓN: el mismo tamaño y la misma fecha. Con varios iguales de un lado o del otro (duplicados exactos, copias), se desempata
 * por la misma carpeta y después por el mismo nombre; lo que siga en duda queda `disputado`.
 */
export function porVersion<F extends Archivo, A extends Archivo>(faltas: F[], archivos: A[]): Pares<F, A> {
  const pares = new Map<A, F>(), hechas = new Set<F>()
  const paso = (llave: (x: Archivo) => string) => {
    for (const [a, f] of unicos(faltas.filter((f) => !hechas.has(f)), archivos.filter((a) => !pares.has(a)), llave, llave)) { pares.set(a, f); hechas.add(f) }
  }
  paso(claveDeVersion)
  paso((x) => `${claveDeVersion(x)}|${carpeta(x)}`)
  paso((x) => `${claveDeVersion(x)}|${nombre(x.rel)}`)
  const libres = new Set(archivos.filter((a) => !pares.has(a)).map(claveDeVersion))
  return { pares, disputadas: new Set(faltas.filter((f) => !hechas.has(f) && libres.has(claveDeVersion(f)))) }
}

/**
 * NOMBRE, la primera mitad: el mismo nombre de archivo y el mismo tamaño (la fecha es otra: si no, era VERSIÓN). Es solo un
 * candidato: vale recién cuando `confirmaNombre` dice que sí con el archivo leído.
 */
export function porNombre<F extends Archivo, A extends Archivo>(faltas: F[], archivos: A[]): Map<A, F> {
  const llave = (x: Archivo) => `${x.size}|${nombre(x.rel)}`
  return unicos(faltas, archivos, llave, llave)
}

/** NOMBRE, la segunda mitad: leído el archivo, dura lo mismo y tiene los mismos tags que guarda la fila. */
export function confirmaNombre(guardado: { duration?: number | null } & Tags, leido: { duration?: number | null } & Tags): boolean {
  return duraIgual(guardado.duration, leido.duration) && TAGS.every((t) => (guardado[t] ?? null) === (leido[t] ?? null))
}

/** SONIDO, antes de decodificar: ¿hay algún desaparecido con huella que dure lo mismo? Si no, no vale la pena decodificar. */
export const puedeSonarIgual = (faltas: Falta[], duration: number | null | undefined) => faltas.some((f) => !!f.md5 && duraIgual(f.duration, duration))

/**
 * Los desaparecidos con huella, ordenados para preguntar muchas veces sin recorrerlos todos (con 20.000 desaparecidos, recorrerlos
 * por cada archivo leído eran 20 ms por archivo): cuáles duran lo mismo que un archivo y cuáles tienen cierto sonido.
 */
export function conHuella<F extends Falta>(faltas: Iterable<F>) {
  const celdas = new Map<number, Set<F>>(), sonidos = new Map<string, Set<F>>()
  const celda = (d: number) => Math.floor(d / CERCA)
  const en = <K>(m: Map<K, Set<F>>, k: K) => m.get(k) ?? m.set(k, new Set()).get(k)!
  for (const f of faltas) if (f.md5 && f.duration != null) { en(celdas, celda(f.duration)).add(f); en(sonidos, f.md5).add(f) }
  return {
    /** Lo mismo que `puedeSonarIgual`: ¿alguno dura lo mismo? (las celdas vecinas alcanzan: son del ancho de la tolerancia) */
    hay(d: number | null | undefined): boolean {
      if (d == null) return false
      for (const c of [celda(d) - 1, celda(d), celda(d) + 1]) for (const f of celdas.get(c) ?? []) if (duraIgual(f.duration, d)) return true
      return false
    },
    deSonido: (md5: string): F[] => [...(sonidos.get(md5) ?? [])],
    /** Ya no falta (se reconectó). */
    sacar(f: F) { if (f.md5 && f.duration != null) { celdas.get(celda(f.duration))?.delete(f); sonidos.get(f.md5)?.delete(f) } },
  }
}

/**
 * SONIDO: el audio decodificado del archivo (`md5`) es el de la huella de un desaparecido que dura lo mismo. Entre varios con el
 * mismo sonido (duplicados exactos), desempata la misma versión y después el mismo nombre; si no, ninguno.
 */
export function porSonido<F extends Falta, A extends Archivo & { md5: string | null; duration?: number | null }>(faltas: F[], archivos: A[]): Map<A, F> {
  const con = faltas.filter((f) => !!f.md5), pares = new Map<A, F>(), hechas = new Set<F>()
  const paso = (mas: (x: Archivo) => string) => {
    const llave = (x: Archivo & { md5?: string | null }) => (x.md5 ? `${x.md5}|${mas(x)}` : null)
    for (const [a, f] of unicos(con.filter((f) => !hechas.has(f)), archivos.filter((a) => !pares.has(a)), llave, llave)) if (duraIgual(f.duration, a.duration)) { pares.set(a, f); hechas.add(f) }
  }
  paso(() => '')
  paso(claveDeVersion)
  paso((x) => nombre(x.rel))
  return pares
}
