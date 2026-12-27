// Deshacer sin restos (MASTERPLAN-5, 3.4 y etapa 4). Lo que creó cada tanda queda anotado (tabla `creados`): las carpetas nuevas
// que hizo Organizar. Al deshacer, las que PAILA creó y quedaron vacías se sacan, de la más adentro a la de afuera, y nunca otras
// (una carpeta tuya que ya estaba vacía antes queda). El cover.jpg de una carpeta que se saca o se cambia (al aplicar o al deshacer)
// no se borra: va a la papelera de PAILA (`tapaAPapelera`), como todo lo demás. Y al volver algo de la papelera, la carpeta de su tanda que quedó
// vacía se saca (`podarPapelera`). Tests: tests/deshacer-cadena.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import { isSystemDir } from './files'
import { sacarVacia } from './carpetas-creadas'
import { moveNoClobber, trashBatch } from './safefs'
import { EmptyDirs } from './emptydirs'
import { mismaRuta } from './mayusculas-disco'
import { textos } from '@paila/shared/idioma'

const T = textos({
  sinPapelera: {
    es: 'PAILA no sabe de qué carpeta de música es esa tapa, así que no tiene papelera donde dejarla: no la tocó',
    en: "PAILA can't tell which music folder that cover belongs to, so there's no trash to put it in: it wasn't touched",
  },
  copiaNoQuedo: { es: 'La copia de la tapa de antes no quedó bien guardada en la papelera: no se tocó', en: "The copy of the old cover wasn't saved properly in the trash: it wasn't touched" },
})

const TRASH = ['_PAILA', 'papelera']
const abs = (root: string, rel: string) => path.join(root, ...rel.split('/'))
const hacia = (rel: string) => { const out: string[] = []; for (let d = path.posix.dirname(rel); d && d !== '.'; d = path.posix.dirname(d)) out.push(d); return out }

/**
 * Anota las carpetas que creó un movimiento de la tanda: las dice el motor, que las anotó al crearlas (carpetas-creadas.ts; `carpetas` son rutas
 * completas), y va en la misma transacción que el movimiento. Más la marca de que esta tanda se anota, aunque no haya creado ninguna.
 */
export function anotarCreadas(db: Db, tipo: string, batch: number, rootId: number, root: string | null, carpetas: string[]) {
  const ins = db.prepare('INSERT OR IGNORE INTO creados (tipo, batch, root_id, rel, at) VALUES (?, ?, ?, ?, ?)'), at = new Date().toISOString()
  ins.run(tipo, batch, rootId, '', at)
  if (root) for (const c of carpetas) {
    const rel = path.relative(root, c).split(path.sep).join('/')
    if (!rel.split('/').some(isSystemDir)) ins.run(tipo, batch, rootId, rel, at) // lo de _PAILA (la papelera) no es tu música
  }
}

/** ¿La tanda anotó lo que creó? (las de antes de la etapa 4, no: para esas se usa la limpieza de siempre). */
export const seAnoto = (db: Db, tipo: string, batch: number) => !!db.prepare("SELECT 1 FROM creados WHERE tipo = ? AND batch = ? AND rel = ''").get(tipo, batch)

/**
 * Después de deshacer: saca las carpetas que creó PAILA en tandas ya deshechas (enteras o en parte) y quedaron vacías, de la más
 * adentro a la de afuera. Solo vacías de verdad (ni un archivo oculto) y nunca un enlace, aunque una versión de antes lo haya anotado
 * como creado por ella. También la que ya había sacado y volvió a poner otra tanda al deshacerse (sus carpetas vacías, y las de afuera de
 * esas): seguía siendo de PAILA. Devuelve cuántas sacó.
 */
export function sacarCreadas(db: Db, rootDe: (rootId: number) => string | null): number {
  const rs = db.prepare(`SELECT c.tipo, c.batch, c.root_id AS rootId, c.rel FROM creados c WHERE c.rel != ''
    AND (c.sacada_at IS NULL OR EXISTS (SELECT 1 FROM empty_dirs_log d WHERE d.root_id = c.root_id AND (d.rel = c.rel OR substr(d.rel, 1, length(c.rel) + 1) = c.rel || '/') AND d.restored_at >= c.sacada_at))
    AND c.tipo = 'organizar' AND EXISTS (SELECT 1 FROM moves_log m WHERE m.batch_id = c.batch AND m.undone_at IS NOT NULL)`).all() as { tipo: string; batch: number; rootId: number; rel: string }[]
  const marca = db.prepare('UPDATE creados SET sacada_at = ? WHERE tipo = ? AND batch = ? AND root_id = ? AND rel = ?')
  let n = 0
  for (const r of rs.sort((a, b) => b.rel.split('/').length - a.rel.split('/').length || (a.rel < b.rel ? 1 : -1))) {
    const root = rootDe(r.rootId)
    if (!root) continue
    const que = sacarVacia(abs(root, r.rel))
    if (que === 'queda') continue // tiene algo (de otra tanda, o tuyo), es un enlace, o no se pudo leer
    marca.run(new Date().toISOString(), r.tipo, r.batch, r.rootId, r.rel)
    if (que === 'sacada') n++
  }
  return n
}

/**
 * Al deshacer un movimiento de Organizar: saca hacia arriba las carpetas que quedaron vacías. Si la tanda anotó lo que creó, solo
 * esas; si es una tanda vieja, como siempre (mientras estén vacías).
 */
export function podar(db: Db, batch: number, rootId: number, root: string, relDir: string) {
  const creadas = seAnoto(db, 'organizar', batch)
    ? new Set((db.prepare("SELECT rel FROM creados WHERE tipo = 'organizar' AND batch = ? AND root_id = ? AND rel != ''").all(batch, rootId) as { rel: string }[]).map((r) => r.rel))
    : null
  for (let cur = relDir; cur && cur !== '.'; cur = path.posix.dirname(cur)) {
    if (creadas && !creadas.has(cur)) return
    if (sacarVacia(abs(root, cur)) !== 'sacada') return
    if (creadas) db.prepare("UPDATE creados SET sacada_at = ? WHERE tipo = 'organizar' AND batch = ? AND root_id = ? AND rel = ?").run(new Date().toISOString(), batch, rootId, cur)
  }
}

/**
 * Después de mover (decisión del autor del 13/11): las carpetas de donde salieron los temas y quedaron vacías por esta tanda se sacan,
 * de la más adentro a la de afuera, con Carpetas vacías (core/emptydirs.ts): quedan anotadas como su tanda en el Historial y deshacer las
 * vuelve a poner. Nunca la raíz, ni _PAILA, ni sample packs, inéditos, sets, lo excluido, PIONEER o un proyecto de Ableton (eso lo frena
 * emptydirs). `desde`: de dónde salió cada cosa que se movió. Devuelve el número de esa tanda de carpetas, o null si no sacó ninguna.
 */
export function vaciarOrigen(db: Db, rootDe: (rootId: number) => string | null, desde: { rootId: number; from: string }[]): number | null {
  const items: { rootId: number; rel: string }[] = [], vistos = new Set<string>()
  for (const m of desde) for (const d of hacia(m.from)) {
    const k = `${m.rootId}|${d}`
    if (vistos.has(k)) continue
    vistos.add(k)
    const root = rootDe(m.rootId)
    if (root && fs.existsSync(abs(root, d))) items.push({ rootId: m.rootId, rel: d })
  }
  if (!items.length) return null
  // solo las que quedaron vacías (una de afuera, cuando se fueron las de adentro): emptydirs las mira de nuevo una por una
  const vacia = (root: string, rel: string): boolean => {
    try { return fs.readdirSync(abs(root, rel)).every((n) => fs.lstatSync(abs(root, `${rel}/${n}`)).isDirectory() && vacia(root, `${rel}/${n}`)) } catch { return false }
  }
  const elegidas = items.filter((it) => vacia(rootDe(it.rootId)!, it.rel))
  if (!elegidas.length) return null
  const reglas = db.prepare('SELECT rel_prefix AS rel, kind FROM rules WHERE root_id = ?')
  const raices = () => [...new Set(elegidas.map((x) => x.rootId))].map((id) => ({ id, path: rootDe(id) ?? '', available: !!rootDe(id), rules: reglas.all(id) as { rel: string; kind: string }[] }))
  try { return new EmptyDirs(db, raices).remove(elegidas).batch } catch { return null } // solo lectura: no se saca nada
}

/**
 * Al volver algo de la papelera: saca hacia arriba las carpetas de la tanda que quedaron vacías ("_PAILA/papelera/<tanda>/Rock/…"),
 * hasta la carpeta de la tanda incluida, y nunca la papelera misma ni nada fuera de ella. `relDir`: de donde salió el archivo.
 */
export function podarPapelera(root: string, relDir: string) {
  const i = `/${relDir}/`.indexOf('/_PAILA/papelera/')
  if (i < 0) return
  const tope = `${relDir.slice(0, i)}_PAILA/papelera` // con "Rock/" adelante si la carpeta se unió con otra
  for (let cur = relDir; cur.length > tope.length && cur.startsWith(`${tope}/`); cur = path.posix.dirname(cur)) {
    if (sacarVacia(abs(root, cur)) !== 'sacada') return
  }
}

/**
 * El cover.jpg de una carpeta que se saca o se cambia por otro (core/foldercover.ts) no se borra: va a la papelera de PAILA de su
 * disco, a una carpeta de la tanda con su ruta ("…_tapas-cambiadas_…" al aplicar, "…_tapas-deshechas_…" al deshacer). Una carpeta
 * por tanda (se pide la primera vez). Si en la tanda ya salió otro de la misma carpeta, va como "cover (2).jpg". Devuelve dónde
 * quedó. Si no se sabe de qué disco es, va a la papelera más cercana hacia arriba; si no hay ninguna, no se toca. Nunca se borra.
 * Con `copia`, queda donde está y va una copia (el Folder.jpg oculto de Windows Media, que se cambia en su lugar: C3d, 13/12).
 * `raiz`: la carpeta de música, cuando ya se sabe (la tapa de un tema que se borró: su ruta de hoy es la de la papelera, core/changes-tapa.ts).
 * EL SEGURO (revisión de E192): nunca se crea un `_PAILA` fuera de una carpeta de música. La carpeta sale de `raiz`, o de la ruta del
 * tema comprobada contra la de la base (`raizDe`), o es una que ya tiene su `_PAILA`; y la tapa tiene que estar adentro de ella. Si
 * algo de eso no cierra, no se toca nada y se dice.
 */
export function tapaAPapelera(db: Db, que: 'tapas-cambiadas' | 'tapas-deshechas' = 'tapas-deshechas') {
  let carpeta: string | null = null
  return (fileId: number, trackPath: string, raiz?: string | null) => (cover: string, copia = false): string => {
    const rel = (db.prepare('SELECT rel_path AS r FROM files WHERE id = ?').get(fileId) as { r: string } | undefined)?.r
    // con la ruta del tema y la de la base, la carpeta de música es la que da esa cuenta o ninguna: no se busca otra hacia arriba
    const root = raiz ?? (rel && trackPath ? raizDe(trackPath, rel) : discoDe(cover))
    if (!root || !adentro(root, cover)) throw new Error(T.sinPapelera)
    carpeta ??= trashBatch(que)
    const destino = path.join(root, ...TRASH, carpeta, ...path.relative(root, cover).split(path.sep))
    const ext = path.extname(destino), base = destino.slice(0, destino.length - ext.length)
    let libre = destino
    for (let i = 2; fs.existsSync(libre); i++) libre = `${base} (${i})${ext}`
    if (!copia) { moveNoClobber(cover, libre); return libre }
    // escrita de nuevo (no copiada): así la copia no hereda lo de oculto y de sistema, y se ve en la papelera
    const bytes = fs.readFileSync(cover), st = fs.statSync(cover)
    fs.mkdirSync(path.dirname(libre), { recursive: true })
    fs.writeFileSync(libre, bytes, { flag: 'wx' })
    fs.utimesSync(libre, st.atime, st.mtime)
    if (!fs.readFileSync(libre).equals(bytes)) throw new Error(T.copiaNoQuedo)
    return libre
  }
}

/**
 * La carpeta de música de un tema: su ruta entera menos su ruta en la base (`rel`). null si la ruta entera no termina igual que la
 * de la base: subir «una carpeta por cada parte» desde otra ruta da una carpeta de más arriba, que no es de música (en una prueba
 * de la revisión de E192, así se crearon papeleras en la carpeta personal).
 */
export function raizDe(trackPath: string, rel: string): string | null {
  const parts = rel.split('/').filter(Boolean)
  if (!trackPath || !parts.length) return null
  const raiz = path.resolve(trackPath, ...parts.map(() => '..'))
  return mismaRuta(path.resolve(raiz, ...parts), path.resolve(trackPath)) ? raiz : null
}

/** ¿`file` está adentro de `dir` (y no es la misma)? */
function adentro(dir: string, file: string): boolean {
  const r = path.relative(path.resolve(dir), path.resolve(file))
  return !!r && !r.startsWith('..') && !path.isAbsolute(r)
}

/** La carpeta más cercana hacia arriba que ya tiene su _PAILA (una carpeta de música, o una que se unió con otra). */
function discoDe(file: string): string | null {
  for (let d = path.dirname(path.resolve(file)); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '_PAILA'))) return d
    if (path.dirname(d) === d) return null // llegó a la raíz del disco
  }
}
