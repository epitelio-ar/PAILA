// Los renglones de una puerta de Arreglar, juntos por carpeta: la de destino si se mueven, la de hoy si no. Es la lista de la pantalla
// («2024 - Disco · Artista · 23 temas»); ninguno queda afuera ni en dos. Puro. Tests: tests/arreglar-grupos.test.ts.
import { estaEnRecibidos, type FilaParte } from '@paila/shared/arreglar-partes'
import type { Track } from '@paila/shared/types'

export interface GrupoFilas {
  clave: string
  /** La carpeta de más adentro (el disco) y la que la tiene (el artista). Vacío: van sueltos en la carpeta principal. */
  disco: string; artista: string
  filas: FilaParte[]
  /** Recién llegados sin disco en sus tags: están en «Recibidos», que es una carpeta de paso y no un disco. */
  recien?: true
  /** El tema del que se muestra la tapa. */
  tapa: number
  temas: number
}
/**
 * De los que esperan, los que esperan a su otra copia y no a un nombre: la otra está para la papelera y ocupa el lugar, o los dos iban al
 * mismo. `copias`: los renglones de la parte de los repetidos (`antes`: la copia que se queda).
 */
export function esperanCopia(esperan: FilaParte[], copias: FilaParte[]): ReadonlySet<string> {
  const lugares = new Set(copias.map((c) => c.rel.toLowerCase())), quedan = new Set(copias.map((c) => c.antes?.toLowerCase()))
  return new Set(esperan.filter((f) => quedan.has(f.rel.toLowerCase()) || (f.despues != null && lugares.has(f.despues.toLowerCase()))).map((f) => f.clave))
}
/** De lo que cambia adentro de los archivos, unos pocos temas que sirvan de ejemplo, cada uno una sola vez: uno por carpeta, primero los que ponen algo (no los que vacían un dato). */
export function variados(filas: FilaParte[], cuantos = 8): FilaParte[] {
  const vistas = new Set<string>(), temas = new Set<number>(), una: FilaParte[] = [], resto: FilaParte[] = []
  for (const f of [...filas.filter((x) => x.despues && x.campo !== 'cover'), ...filas.filter((x) => !x.despues || x.campo === 'cover')]) {
    if (temas.has(f.fileId)) continue
    temas.add(f.fileId)
    const dir = f.rel.slice(0, f.rel.lastIndexOf('/') + 1)
    if (vistas.has(dir) || !f.despues) resto.push(f); else { vistas.add(dir); una.push(f) }
    if (una.length === cuantos) break
  }
  return [...una, ...resto].slice(0, cuantos)
}

/**
 * `raiz`: la carpeta principal de la regla (no se repite en cada renglón). `temas`: los tags de los que están en «Recibidos» y no se mueven
 * en esta parte: van por su disco de verdad, no por la carpeta en la que bajaron.
 */
export function porCarpeta(filas: FilaParte[], raiz = '', temas: ReadonlyMap<number, Pick<Track, 'album' | 'artist' | 'albumArtist'>> = new Map()): GrupoFilas[] {
  const g = new Map<string, FilaParte[]>(), llegados = new Map<string, FilaParte[]>()
  for (const f of filas) {
    if (f.campo !== 'mover' && estaEnRecibidos(f.rel)) {
      const k = temas.get(f.fileId)?.album?.trim().toLowerCase() ?? '', xs = llegados.get(k)
      if (xs) xs.push(f); else llegados.set(k, [f])
      continue
    }
    const ruta = f.campo === 'mover' ? f.despues ?? f.rel : f.rel
    const dir = ruta.slice(0, Math.max(0, ruta.lastIndexOf('/')))
    const lista = g.get(dir); if (lista) lista.push(f); else g.set(dir, [f])
  }
  const deLlegados = [...llegados].map(([k, fs]): GrupoFilas => {
    const t = temas.get(fs[0].fileId), quienes = new Set(fs.map((f) => { const x = temas.get(f.fileId); return (x?.albumArtist || x?.artist || '').trim() }))
    return { clave: `Recibidos|${k}`, disco: k ? t!.album!.trim() : '', artista: quienes.size === 1 ? [...quienes][0] : '', ...(k ? {} : { recien: true }), filas: fs, tapa: fs[0].fileId, temas: new Set(fs.map((f) => f.fileId)).size } // idioma-ok: una clave
  })
  return [...deLlegados, ...[...g].map(([dir, fs]): GrupoFilas => {
    const partes = (raiz && (dir === raiz || dir.startsWith(`${raiz}/`)) ? dir.slice(raiz.length) : dir).split('/').filter(Boolean)
    return { clave: dir, disco: partes.length > 1 ? partes.slice(1).join(' / ') : '', artista: partes[0] ?? '', filas: fs, tapa: fs[0].fileId, temas: new Set(fs.map((f) => f.fileId)).size }
  })].sort((a, b) => b.filas.length - a.filas.length || a.clave.localeCompare(b.clave))
}

/** Cuántos se aplican y cuántos no, y por qué: `mirar`, los que PAILA trajo de internet sin estar segura y dejó sin tildar; `fuera`, los demás. */
export interface CuentaGrupo { on: number; mirar: number; fuera: number }
export function cuentaDe(filas: FilaParte[], deInternet: ReadonlySet<string>): CuentaGrupo {
  const off = filas.filter((f) => !f.on || f.error), mirar = off.filter((f) => !f.error && deInternet.has(f.clave)).length
  return { on: filas.length - off.length, mirar, fuera: off.length - mirar }
}
/**
 * La tilde de un renglón. Los que quedaron para mirar no la dejan a medias: van contados al lado. Tocarla destilda lo tildado; si no hay
 * nada tildado, vuelve a tildar lo que esa misma tilde sacó (`sacados`) o, si no sacó nada, todo lo que se puede tildar de una.
 */
export function tildeDe(filas: FilaParte[], deInternet: ReadonlySet<string>, sacados: readonly string[] = []): { todos: boolean; medio: boolean; apagada: boolean; alTocar: { claves: string[]; on: boolean } } {
  const c = cuentaDe(filas, deInternet), van = filas.filter((f) => f.on && !f.error), deUna = filas.filter((f) => !f.mirar && !f.error)
  if (c.on && !c.fuera) return { todos: true, medio: false, apagada: false, alTocar: { claves: van.map((f) => f.clave), on: false } }
  const s = new Set(sacados), otraVez = filas.filter((f) => s.has(f.clave) && !f.error)
  const claves = (c.on ? deUna.filter((f) => f.on || !deInternet.has(f.clave)) : otraVez.length ? otraVez : deUna).map((f) => f.clave)
  if (c.on && claves.length === c.on) return { todos: false, medio: true, apagada: false, alTocar: { claves: van.map((f) => f.clave), on: false } } // lo que falta no se tilda de una
  return { todos: false, medio: c.on > 0, apagada: !claves.length, alTocar: { claves, on: true } }
}

/** Qué cambia un renglón de nombres, sin abrirlo: lo que corrige (el primero) y los datos que completa o borra. De lo tildado; si no hay nada tildado, de todo. */
export interface EjemploGrupo { corrige: FilaParte | null; masCorrige: number; completa: string[]; borra: string[]; /** Pone otra tapa donde ya hay una. */ cambiaTapa: boolean }
const PRIMERO = ['artist', 'title', 'album', 'albumArtist', 'year', 'genre', 'track', 'cover', 'folderCover']
export function ejemploDe(filas: FilaParte[]): EjemploGrupo {
  const van = filas.filter((f) => f.on && !f.error), xs = van.length ? van : filas
  const orden = (c: string) => { const i = PRIMERO.indexOf(c); return i < 0 ? PRIMERO.length : i }, campos = (ys: FilaParte[]) => [...new Set(ys.map((f) => f.campo))].sort((a, b) => orden(a) - orden(b))
  const tapa = (f: FilaParte) => f.campo === 'cover' || f.campo === 'folderCover'
  // las tapas vienen en palabras (core/changes-mostrar.ts): «sin tapa» es no tener ninguna
  const vacio = (f: FilaParte, v: string | null) => !v?.trim() || (tapa(f) && /^(?:sin tapa|no cover)$/i.test(v))
  const corrigen = xs.filter((f) => !tapa(f) && !vacio(f, f.antes) && !vacio(f, f.despues)).sort((a, b) => orden(a.campo) - orden(b.campo))
  return { corrige: corrigen[0] ?? null, masCorrige: Math.max(0, corrigen.length - 1), completa: campos(xs.filter((f) => vacio(f, f.antes) && !vacio(f, f.despues))), borra: campos(xs.filter((f) => vacio(f, f.despues))),
    cambiaTapa: xs.some((f) => tapa(f) && !vacio(f, f.antes) && !vacio(f, f.despues)) }
}
