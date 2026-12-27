// «El mismo archivo» se decide por el archivo en el disco (su número de archivo y el de su disco), no por el texto de la ruta: dos
// rutas distintas pueden llegar al mismo archivo (mayúsculas, acentos guardados de otra forma, un enlace, una letra de disco
// prestada) y dos archivos distintos nunca comparten número. Lo usa la Bandeja para no comparar un tema de tu música consigo mismo
// (core/inbox.ts, core/inboxflow.ts, core/inboxadd.ts) y el reemplazo para negarse (core/replace.ts). Los números se leen cada
// vez y no se guardan: en algunos discos cambian al renombrar. Tests: tests/nunca-consigo-mismo.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { listed, type Db } from './db'
import { rutaReal } from './ruta-real'
import { motivoTuyo } from './inbox.textos'

/** `no-se`: no hay número confiable (o es el mismo número en discos que figuran distintos) y los dos pesan y datan igual. Quien pregunta elige lo que no mueve nada, y lo dice. */
export type Mismo = 'si' | 'no' | 'no-se'

/** La carpeta de música de un disco conectado, o null (la misma de todo el motor de operaciones). */
export type Raiz = (rootId: number) => string | null

/** Un archivo ya es un tema de tu música: la Bandeja no lo revisa (core/inboxflow.ts, `evaluate`). */
export class YaEsTuyo extends Error {}

/** La ruta como la tiene el disco: sin enlaces, con sus mayúsculas. Si no se puede leer, la escrita. */
export { rutaReal } from './ruta-real'
/** Para comparar textos de rutas: los acentos de una sola forma y sin mayúsculas. De más, nunca de menos: solo elige candidatos. */
const clave = (s: string) => s.normalize('NFC').toLowerCase()
const partes = (p: string) => p.split(/[\\/]+/).filter(Boolean)
const mismaRuta = (a: string, b: string) => clave(rutaReal(a)) === clave(rutaReal(b))

type Dato = { dev: bigint; ino: bigint; size: bigint; mtimeNs: bigint }
function mirar(p: string): Dato | 'no-esta' | 'no-se' {
  try { const s = fs.statSync(p, { bigint: true }); return { dev: s.dev, ino: s.ino, size: s.size, mtimeNs: s.mtimeNs } } catch (e) {
    const c = (e as NodeJS.ErrnoException).code
    return c === 'ENOENT' || c === 'ENOTDIR' ? 'no-esta' : 'no-se'
  }
}
/** Dos segundos: lo que redondea un disco FAT, o un disco de red, al decir la fecha de un archivo. */
const CERCA_NS = 2_000_000_000n

/**
 * ¿`a` y `b` son el mismo archivo en el disco?
 * - Los dos con número de archivo y en el mismo disco: lo dice el número.
 * - Los dos con número, en discos que figuran distintos (tu música en un disco y la Bandeja en otro, lo común): números distintos
 *   son dos archivos, aunque pesen y daten igual (una copia). Con el mismo número, la ruta real; si no coincide, `no-se` solo si
 *   además pesan y datan igual (el mismo disco visto por dos caminos, la red y local, suele dar el mismo número).
 * - Alguno sin número (0: algunos discos de red): la ruta real, y si no coincide, `no-se` solo si pesan y datan igual.
 * Queda afuera: un mismo archivo visto por dos caminos que no comparten ni disco, ni número, ni ruta real (una carpeta de esta PC
 * abierta además por la red, con un servidor que inventa los números): se toma por dos.
 */
export function mismoArchivo(a: string, b: string): Mismo {
  const x = mirar(a), y = mirar(b)
  if (x === 'no-esta' || y === 'no-esta') return 'no'
  if (x === 'no-se' || y === 'no-se') return mismaRuta(a, b) ? 'si' : 'no-se'
  const pesanIgual = x.size === y.size, conNumero = x.ino !== 0n && y.ino !== 0n
  if (conNumero && x.dev === y.dev) return x.ino !== y.ino ? 'no' : pesanIgual ? 'si' : 'no-se'
  if (conNumero && x.ino !== y.ino) return 'no'
  if (mismaRuta(a, b)) return 'si'
  const d = x.mtimeNs - y.mtimeNs
  return pesanIgual && (d < 0n ? -d : d) <= CERCA_NS ? 'no-se' : 'no'
}

/** `escrita`: como la guarda PAILA, si se llega por un enlace y no es la de verdad (core/llegada.ts la usa para lo que viene escrito así). */
export interface Carpeta { id: number; real: string; escrita?: string }
/** Las carpetas de tu música que están a mano. Sin `raiz`, donde la base las vio la última vez: lo que decide es el archivo en el disco. */
export function carpetasDeMusica(db: Db, raiz?: Raiz | null): Carpeta[] {
  const rows = db.prepare('SELECT r.id, r.rel_path AS rel, v.last_mount AS mount FROM roots r JOIN volumes v ON v.id = r.volume_id WHERE r.removed_at IS NULL').all() as { id: number; rel: string; mount: string | null }[]
  const out: Carpeta[] = []
  for (const r of rows) {
    const p = raiz ? raiz(r.id) : r.mount ? (r.rel ? path.join(r.mount, r.rel) : r.mount) : null
    if (p) out.push({ id: r.id, real: rutaReal(p), escrita: p })
  }
  return out
}

/**
 * Todos los temas de la base por su lugar sin mayúsculas ni forma de acento (todo Unicode: Á/á, que `COLLATE NOCASE` no iguala) y
 * por su tamaño. Solo se usa para un archivo de adentro de tu música que no tiene fila con su ruta exacta: una carpeta renombrada
 * a mano, o una llegada que espera en la Bandeja (con la carpeta de NAPIA adentro de tu música, todas: core/llegada.ts).
 * Se arma una vez (~0,3 s con 100.000 temas) y después se pone al día solo con lo que cambió en la tabla `files`: unos disparadores
 * temporales (de esta conexión; no tocan el archivo de la base) anotan cada tema que cambia de lugar, de tamaño o que entra o sale,
 * con lo que tenía antes. Hasta el 25/12 se rearmaba entero con cualquier escritura en la base, también las de la Bandeja misma al
 * guardar lo revisado: una vez por llegada. Se rearma entero si otra conexión escribió (`data_version`) o si cambió demasiado.
 */
interface Indice { version: number; porLugar: Map<string, number[]>; porPeso: Map<number, number[]> }
const indices = new WeakMap<Db, Indice | 'sin-disparadores'>()
const TOCADAS = 'paila_files_tocadas', TOPE_TOCADAS = 5000
type Tocada = { id: number; r: number | null; p: string | null; s: number | null }
const lugar = (r: number, p: string) => `${r}|${clave(p)}`
const sumar = <K>(m: Map<K, number[]>, k: K, id: number) => { const l = m.get(k); if (l) l.push(id); else m.set(k, [id]) }
const quitar = <K>(m: Map<K, number[]>, k: K, id: number) => {
  const l = m.get(k), i = l ? l.indexOf(id) : -1
  if (i < 0) return
  if (l!.length === 1) m.delete(k); else l!.splice(i, 1)
}
function armar(db: Db, version: number): Indice {
  const ix: Indice = { version, porLugar: new Map(), porPeso: new Map() }
  for (const f of db.prepare(`SELECT id, root_id AS r, rel_path AS p, size AS s FROM files WHERE ${listed()}`).all() as { id: number; r: number; p: string; s: number }[]) {
    sumar(ix.porLugar, lugar(f.r, f.p), f.id)
    sumar(ix.porPeso, f.s, f.id)
  }
  return ix
}
/** Los disparadores. Dejan de anotar al llegar al tope (ahí se rearma entero): un escaneo de 100.000 temas no llena nada. */
function anotarCambios(db: Db) {
  const anota = (id: string, antes: string) => `BEGIN INSERT INTO ${TOCADAS} (id, r, p, s) SELECT ${id}, ${antes} WHERE COALESCE((SELECT MAX(rowid) FROM ${TOCADAS}), 0) <= ${TOPE_TOCADAS}; END`
  const viejo = 'old.root_id, old.rel_path, old.size'
  db.exec(`CREATE TEMP TABLE IF NOT EXISTS ${TOCADAS} (id INTEGER, r INTEGER, p TEXT, s INTEGER);
    CREATE TEMP TRIGGER IF NOT EXISTS ${TOCADAS}_alta AFTER INSERT ON main.files ${anota('new.id', 'NULL, NULL, NULL')};
    CREATE TEMP TRIGGER IF NOT EXISTS ${TOCADAS}_cambio AFTER UPDATE OF root_id, rel_path, size, trashed_at, excluded_at ON main.files ${anota('new.id', viejo)};
    CREATE TEMP TRIGGER IF NOT EXISTS ${TOCADAS}_baja AFTER DELETE ON main.files ${anota('old.id', viejo)};`)
}
function indiceDe(db: Db): Indice {
  const version = (db.prepare('PRAGMA data_version').get() as { data_version: number }).data_version
  let ix = indices.get(db)
  if (ix === undefined) { try { anotarCambios(db); db.exec(`DELETE FROM ${TOCADAS}`) } catch { indices.set(db, ix = 'sin-disparadores') } }
  // una base que no deja poner disparadores (abierta solo para leer): se arma cada vez, como para cualquiera que pregunte poco
  if (ix === 'sin-disparadores') return armar(db, version)
  const tocadas = ix ? db.prepare(`SELECT id, r, p, s FROM ${TOCADAS} ORDER BY rowid`).all() as Tocada[] : []
  if (ix && ix.version === version && !tocadas.length) return ix
  // a mitad de una transacción lo que se ve todavía se puede deshacer: sirve para esta pregunta y no se guarda
  if (db.isTransaction) return armar(db, version)
  if (!ix || ix.version !== version || tocadas.length > TOPE_TOCADAS) ix = armar(db, version)
  else {
    const una = db.prepare(`SELECT id, root_id AS r, rel_path AS p, size AS s FROM files WHERE id = ? AND ${listed()}`)
    for (const t of tocadas) if (t.p != null) { quitar(ix.porLugar, lugar(t.r!, t.p), t.id); quitar(ix.porPeso, t.s!, t.id) }
    for (const id of new Set(tocadas.map((t) => t.id))) {
      const f = una.get(id) as { id: number; r: number; p: string; s: number } | undefined
      if (!f) continue
      quitar(ix.porLugar, lugar(f.r, f.p), id); quitar(ix.porPeso, f.s, id) // por si ya estaba con lo de ahora
      sumar(ix.porLugar, lugar(f.r, f.p), id); sumar(ix.porPeso, f.s, id)
    }
  }
  if (tocadas.length) db.exec(`DELETE FROM ${TOCADAS}`)
  indices.set(db, ix)
  return ix
}

/** `seguro: false`: no se pudo comprobar en el disco que sea otro archivo (`no-se`): parece una copia exacta de ese tema. */
export interface Tuyo { id: number; rel: string; seguro: boolean }

/**
 * El tema de tu música que ES este archivo (el mismo en el disco, no uno que suena igual), o null. Cuenta lo que PAILA figura como
 * desaparecido si el archivo está ahí; lo de la papelera y lo de una carpeta que sacaste, no. La fecha y el tamaño que guarda la
 * base no deciden nada (tras escribir un tag la fecha queda sin redondear, y otro programa pudo cambiar el archivo): solo eligen
 * candidatos, y cada uno se confirma en el disco (`mismoArchivo`). Un seguro le gana a un `no-se`.
 * - Adentro de una carpeta de tu música (por la ruta real: enlaces de carpeta incluidos): la fila con esa ruta; si no hay, las que
 *   tienen esa ruta sin mirar mayúsculas ni forma de acento (una carpeta renombrada a mano, aunque otro programa haya cambiado
 *   el archivo), y las de su mismo tamaño en cualquier lugar (un enlace duro adentro de tu música).
 * - `aFondo`: además, para un archivo de afuera, las filas de su tamaño (un enlace duro, el disco visto por otro camino). Recorre
 *   la tabla: para antes de revisar o de mover un archivo, no para cada vistazo.
 * Queda afuera: un archivo renombrado o movido a mano que todavía no se escaneó (su fila apunta a un lugar donde ya no hay nada:
 * de eso se ocupa `Inbox.enSuLugar`, que no compara contra una fila así); y un enlace duro de afuera a un tema que otro programa
 * cambió de tamaño sin escanear.
 */
export function temaDeEsteArchivo(db: Db, file: string, o: { raiz?: Raiz | null; aFondo?: boolean; carpetas?: Carpeta[] } = {}): Tuyo | null {
  let st: fs.Stats
  try { st = fs.statSync(file) } catch { return null }
  if (!st.isFile()) return null
  const carpetas = o.carpetas ?? carpetasDeMusica(db, o.raiz)
  const donde = new Map(carpetas.map((c) => [c.id, c.real]))
  let duda: Tuyo | null = null
  /** ¿Alguna de estas filas es el archivo? Devuelve la segura; la dudosa queda anotada por si no aparece otra. */
  const entre = (filas: { id: number; rootId: number; rel: string }[]): Tuyo | null => {
    for (const f of filas) {
      const c = donde.get(f.rootId), m = c ? mismoArchivo(file, path.join(c, ...f.rel.split('/'))) : 'no'
      if (m === 'si') return { id: f.id, rel: f.rel, seguro: true }
      if (m === 'no-se') duda ??= { id: f.id, rel: f.rel, seguro: false }
    }
    return null
  }
  const FILA = 'SELECT id, root_id AS rootId, rel_path AS rel FROM files'
  // el índice solo elige candidatos: una fila que ya no está no rompe nada, y cada candidata se confirma en el disco
  const porId = (ids: number[] | undefined) => (ids ?? []).map((id) => db.prepare(`${FILA} WHERE id = ? AND ${listed()}`).get(id) as { id: number; rootId: number; rel: string } | undefined).filter((f) => !!f)
  // se cuentan los pedazos de la ruta y no las letras: las mayúsculas y los acentos cambian el largo del texto, no cuántas carpetas hay
  const pf = partes(rutaReal(file)), kf = pf.map(clave)
  let adentro = false
  for (const c of carpetas) {
    const pr = partes(c.real)
    if (pr.length >= pf.length || !pr.every((s, i) => clave(s) === kf[i])) continue
    adentro = true
    const rel = pf.slice(pr.length).join('/')
    const formas = [...new Set([rel, rel.normalize('NFC'), rel.normalize('NFD')])]
    const exactas = db.prepare(`${FILA} WHERE root_id = ? AND rel_path IN (${formas.map(() => '?').join(', ')}) AND ${listed()}`).all(c.id, ...formas) as { id: number; rootId: number; rel: string }[]
    const es = entre(exactas) ?? entre(porId(indiceDe(db).porLugar.get(`${c.id}|${clave(rel)}`)))
    if (es) return es
  }
  if (adentro) return entre(porId(indiceDe(db).porPeso.get(st.size))) ?? duda
  if (!o.aFondo) return duda
  return entre(db.prepare(`${FILA} WHERE size = ? AND ${listed()}`).all(st.size) as { id: number; rootId: number; rel: string }[]) ?? duda
}

/** Lo que pregunta la Bandeja (core/inboxflow.ts), con las carpetas de tu música a mano. */
export class Tuyos {
  constructor(private db: Db, private raiz: () => Raiz | null | undefined) {}
  /** Las carpetas de tu música, para los vistazos sueltos: valen un segundo (buscarlas cada vez es leer los discos). */
  private vistas: { hasta: number; carpetas: Carpeta[] } | null = null
  private carpetas(): Carpeta[] {
    if (!this.vistas || Date.now() > this.vistas.hasta) this.vistas = { hasta: Date.now() + 1000, carpetas: carpetasDeMusica(this.db, this.raiz()) }
    return this.vistas.carpetas
  }
  /**
   * El tema de tu música que es este archivo, o null. Para cada vistazo, lo que se ve por su lugar; `aFondo` (también enlaces
   * duros; las carpetas, leídas en el momento), antes de revisarlo o de moverlo. `seguro: false`: parece una copia exacta y no se
   * pudo comprobar que sea otro archivo; se muestra para mirar, y tampoco se mueve.
   */
  tema(file: string, aFondo = false, carpetas?: Carpeta[]): Tuyo | null {
    return temaDeEsteArchivo(this.db, file, { raiz: this.raiz(), aFondo, carpetas: carpetas ?? (aFondo ? undefined : this.carpetas()) })
  }
  /** Por qué este archivo no se mueve ni reemplaza a nada (mirado a fondo), o null si es una llegada como cualquiera. */
  noSeToca(file: string): string | null { const t = this.tema(file, true); return t && motivoTuyo(t) }
}
