// La copia que queda ocupa el lugar de la que se va (prueba con personas, 29/12): quien se quedaba con los FLAC sueltos y tiraba los MP3 del disco
// se quedaba sin el disco, porque el FLAC tenía solo artista y título. Lo que a la elegida le falta (disco, número, año, género, artista del
// disco, tapa) y tiene la que va a la papelera queda propuesto como un cambio más de la lista, con de quién lo toma, y va a la carpeta del
// disco. Solo lo VACÍO: un dato que ya tiene no se pisa. Si las que se van son de discos distintos no se inventa: no hereda y se dice.
// No escribe nada ni es otro camino: son cambios de tags y un «mover», que aplica y deshace lo de siempre (core/aplicar.ts). El Reemplazar de
// Sonido no sirve acá: trae un archivo de afuera y le pone TODOS los tags del viejo. Las playlists, las estrellas y lo de Rekordbox ya pasaban a la que queda
// (core/trash.ts). Tests: tests/heredar.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { claveSalida, realAlbum } from '@paila/shared/claves-disco'
import { carpetaDeSueltos } from '@paila/shared/no-es-disco'
import { isPlaceholder } from '@paila/shared/relleno'
import type { PlannedMove } from '@paila/shared/types'
import type { Changes, ChangeField } from './changes'
import { anotarNota } from './changes-nota'
import { visible, type Db } from './db'
import { dejadosDe } from './estado-dejar'
import { proponerMover, propuestas, sacarPropuestas } from './propuestas'
import { aMano, apagados, claveCambio, claveProp, sumadoAMano } from './revision-apagados'

const CAMPOS = ['album', 'track', 'year', 'genre', 'albumArtist'] as const
type Campo = (typeof CAMPOS)[number]
type Fila = Record<Campo, string | null> & { id: number; rootId: number; rel: string; kind: string; size: number; mtime: number }
interface Herencia {
  queda: Fila
  /** Cada dato que le falta, con el valor y de cuál sale. */
  datos: { campo: Campo; valor: string; de: Fila }[]
  /** Las que se van, de la que más datos tiene a la que menos: la tapa sale de la primera que tenga. */
  de: Fila[]
  /** El lugar de la que se va en la carpeta del disco, con la extensión de la que queda. null: se queda donde está (o va adonde diga la regla). */
  lugar: string | null
}
export interface NoHereda { fileId: number; rel: string; discos: string[] }

const dir = (rel: string) => path.posix.dirname(rel), sinExt = (rel: string) => rel.slice(0, rel.length - path.posix.extname(rel).length)
const vacio = (campo: Campo, v: string | null) => !v?.trim() || isPlaceholder(v) || ((campo === 'year' || campo === 'track') && !Number.parseInt(v, 10))
const disco = (f: Fila) => (realAlbum(f.album) ? claveSalida(f.album!) : null)

/** Qué hereda cada copia que queda, con lo que hoy está tildado para la papelera. */
export function herencias(db: Db): { van: Map<number, Herencia>; dudan: NoHereda[] } {
  const off = apagados(db), van = new Map<number, Herencia>(), dudan: NoHereda[] = [], salen = new Map<number, number[]>()
  for (const p of propuestas(db, 'papelera')) if (p.dato.kept != null && !p.error && !off.has(claveProp(p.fileId, 'papelera'))) salen.set(p.dato.kept, [...(salen.get(p.dato.kept) ?? []), p.fileId])
  if (!salen.size) return { van, dudan }
  const leer = db.prepare(`SELECT id, root_id AS rootId, rel_path AS rel, kind, size, mtime, album, track, year, genre, album_artist AS albumArtist FROM files WHERE id = ? AND ${visible()} AND error IS NULL`)
  const pendientes = db.prepare('SELECT p.field, p.after, m.source, m.error FROM pending_changes p LEFT JOIN pending_meta m ON m.file_id = p.file_id AND m.field = p.field WHERE p.file_id = ?')
  // como va a quedar; en la que hereda, lo que ella misma heredó y lo que proponen solas las reglas (el nombre de la carpeta) no cuenta como suyo
  const fila = (id: number, queda: boolean): Fila | null => {
    const f = leer.get(id) as unknown as Fila | undefined
    if (!f || f.kind !== 'musica') return null
    for (const c of pendientes.all(id) as { field: Campo; after: string | null; source: string | null; error: string | null }[]) {
      if (CAMPOS.includes(c.field) && !c.error && !off.has(claveCambio(id, c.field)) && !(queda && (c.source === 'copia' || c.source === 'reglas'))) f[c.field] = c.after
    }
    return f
  }
  const quietas = dejadosDe(db, 'carpetas'), sinTocar = dejadosDe(db, 'nombres'), yaDado = new Set<string>()
  // lo que hay en una carpeta, una vez y por el índice: preguntarlo por tema recorría la biblioteca entera por cada copia
  interface Carpeta { ids: Map<string, number>; discos: Map<string, number> }
  const enCarpeta = db.prepare(`SELECT id, album, rel_path AS rel, kind FROM files WHERE root_id = ? AND rel_path > ? AND rel_path < ? AND ${visible()}`), vistas = new Map<string, Carpeta>()
  const carpeta = (rootId: number, d: string): Carpeta => {
    const k = `${rootId}|${d}`, ya = vistas.get(k)
    if (ya) return ya
    const v: Carpeta = { ids: new Map(), discos: new Map() }
    for (const x of enCarpeta.all(rootId, `${d}/`, `${d}0`) as { id: number; album: string | null; rel: string; kind: string }[]) {
      if (dir(x.rel) !== d) continue
      v.ids.set(x.rel.toLowerCase(), x.id)
      if (x.kind === 'musica' && realAlbum(x.album)) { const c = claveSalida(x.album!); v.discos.set(c, (v.discos.get(c) ?? 0) + 1) }
    }
    vistas.set(k, v)
    return v
  }
  const delDisco = (f: Fila, k: string) => carpeta(f.rootId, dir(f.rel)).discos.get(k) ?? 0
  for (const [id, ids] of salen) {
    const queda = fila(id, true)
    if (!queda) continue
    const cuantos = (f: Fila) => CAMPOS.filter((c) => !vacio(c, f[c])).length
    const de = ids.map((x) => fila(x, false)).filter((x): x is Fila => !!x).sort((a, b) => Number(!!disco(b)) - Number(!!disco(a)) || cuantos(b) - cuantos(a) || a.id - b.id)
    const discos = new Map(de.flatMap((f) => (disco(f) ? [[disco(f)!, f.album!.trim()] as const] : [])))
    const suyo = vacio('album', queda.album) ? null : disco(queda) ?? claveSalida(queda.album!)
    if (suyo == null && discos.size > 1) { dudan.push({ fileId: id, rel: queda.rel, discos: [...discos.values()].sort() }); continue }
    const k = suyo ?? [...discos.keys()][0] ?? null
    // con otro disco puesto, los datos de la que se va son de ese otro disco: no son los suyos
    const sirven = suyo == null ? de : de.filter((f) => disco(f) === suyo)
    if (!sirven.length) continue
    const datos = sinTocar.has(id) ? [] : CAMPOS.flatMap((campo) => {
      if (!vacio(campo, queda[campo]) || (k == null && (campo === 'track' || campo === 'albumArtist'))) return []
      const f = sirven.find((x) => !vacio(campo, x[campo]) && (campo !== 'album' || disco(x)))
      return f ? [{ campo, valor: f[campo]!.trim(), de: f }] : []
    })
    let lugar: string | null = null
    const casa = k == null || quietas.has(id) ? undefined : sirven.find((f) => f.rootId === queda.rootId && disco(f) === k && dir(f.rel) !== '.' && dir(f.rel) !== dir(queda.rel) && !carpetaDeSueltos(path.posix.basename(dir(f.rel))) && delDisco(f, k) >= 2)
    if (casa && delDisco(queda, k!) < delDisco(casa, k!)) {
      const to = `${sinExt(casa.rel)}${path.posix.extname(queda.rel)}`, clave = `${queda.rootId}|${to.toLowerCase()}`
      const quien = carpeta(queda.rootId, dir(to)).ids.get(to.toLowerCase())
      if (!yaDado.has(clave) && (quien == null || quien === casa.id)) { yaDado.add(clave); lugar = to }
    }
    van.set(id, { queda, datos, de: sirven, lugar })
  }
  return { van, dudan }
}

/** El lugar de la que se va para cada copia que lo ocupa, y cuál es la que se tiene que ir antes. */
export function lugaresHeredados(db: Db, h = herencias(db)): Map<number, PlannedMove & { sale: number }> {
  const out = new Map<number, PlannedMove & { sale: number }>()
  for (const [id, x] of h.van) if (x.lugar) out.set(id, { fileId: id, rootId: x.queda.rootId, from: x.queda.rel, to: x.lugar, sale: x.de.find((f) => sinExt(f.rel) === sinExt(x.lugar!))!.id })
  return out
}

/** Si un archivo tiene tapa: se lee del archivo, y esto se mira en cada elección. Se recuerda por versión. */
const tapas = new Map<string, boolean>()
function tapaDe(changes: Changes, f: Fila, carpeta: boolean): string | null {
  const k = `${f.id}|${f.size}|${f.mtime}|${f.rel}`
  if (!carpeta && tapas.get(k) === false) return null
  const v = changes.actual(f.id, carpeta ? 'folderCover' : 'cover')
  if (!carpeta) { if (tapas.size > 50_000) tapas.clear(); tapas.set(k, !!v) }
  return v
}

/**
 * Pone al día lo heredado en la lista: suma lo que falta y saca lo de una copia que ya no hereda (la destildaste, elegiste otra). Lo que su
 * copia ya le dejó (se fue a la papelera y el Aplicar se cortó antes de escribirlo) sigue en la lista.
 */
export function heredar(d: { db: Db; changes: Changes }) {
  const { db, changes } = d, h = herencias(db), { van } = h
  const hay = db.prepare(`SELECT p.id, p.file_id AS fileId, p.field, p.after, EXISTS (SELECT 1 FROM trash_log t WHERE t.kept_id = p.file_id AND t.restored_at IS NULL AND t.created_at >= p.created_at) AS dejado
    FROM pending_changes p JOIN pending_meta m ON m.file_id = p.file_id AND m.field = p.field WHERE m.source = 'copia'`).all() as { id: number; fileId: number; field: string; after: string | null; dejado: number }[]
  const estaba = new Map(hay.map((x) => [`${x.fileId}|${x.field}`, x])), siguen = new Set<string>(), nuevos: { id: number; field: ChangeField; value: string; de: Fila }[] = []
  const otraTapa = db.prepare("SELECT 1 FROM pending_changes p LEFT JOIN pending_meta m ON m.file_id = p.file_id AND m.field = p.field WHERE p.file_id = ? AND p.field = 'cover' AND COALESCE(m.source, '') <> 'copia'")
  const sinTocar = dejadosDe(db, 'nombres')
  for (const [id, x] of van) {
    for (const c of x.datos) {
      const k = `${id}|${c.campo}`
      siguen.add(k)
      if (estaba.get(k)?.after !== c.valor) nuevos.push({ id, field: c.campo, value: c.valor, de: c.de })
    }
    const k = `${id}|cover`
    if (sinTocar.has(id) || otraTapa.get(id)) continue
    if (estaba.has(k)) { siguen.add(k); continue }
    if (tapaDe(changes, x.queda, false)) continue
    for (const carpeta of [false, true]) {
      const f = x.de.find((y) => tapaDe(changes, y, carpeta)), v = f && tapaDe(changes, f, carpeta)
      if (v) { nuevos.push({ id, field: 'cover', value: v, de: f }); siguen.add(k); break }
    }
  }
  const sobran = hay.filter((x) => !siguen.has(`${x.fileId}|${x.field}`) && !x.dejado)
  if (sobran.length) {
    changes.discard(sobran.map((x) => x.id))
    const ya = [...new Set(sobran.map((x) => x.fileId))].filter((id) => !van.has(id))
    if (ya.length) sacarPropuestas(db, { tipo: 'mover', fileIds: ya }) // iba al lugar de la otra; adonde diga la regla lo vuelve a decir Ordenar
  }
  if (nuevos.length) {
    changes.stageMany(nuevos.map(({ id, field, value }) => ({ id, field, value })), 'copia')
    const de = new Map(nuevos.map((n) => [`${n.id}|${n.field}`, n.de]))
    for (const a of [...changes.armados]) anotarNota(db, a.id, a.field, { tipo: 'copia', de: path.posix.basename(de.get(`${a.id}|${a.field}`)!.rel) })
  }
  const seMueven = new Set(propuestas(db, 'mover').map((p) => p.fileId)), lugares = [...lugaresHeredados(db, h).values()].filter((m) => !seMueven.has(m.fileId))
  if (lugares.length) proponerMover(db, lugares)
  // elegido por la persona, si ella eligió mandar la otra (Duplicados): la barra de arriba aplica las dos cosas juntas, o ninguna
  const mano = aMano(db), off = apagados(db)
  const falta = (clave: string) => !mano.has(clave) && !off.has(clave)
  const suyas = [...van].filter(([, x]) => x.de.some((f) => mano.has(claveProp(f.id, 'papelera')))).map(([id]) => id)
  if (!suyas.length) return
  const heredados = lugaresHeredados(db, h), va = new Map(propuestas(db, 'mover').map((p) => [p.fileId, p.despues]))
  const elegido = {
    mover: suyas.filter((id) => heredados.has(id) && va.get(id) === heredados.get(id)!.to && falta(claveProp(id, 'mover'))),
    cambios: suyas.flatMap((id) => [...siguen].filter((k) => k.startsWith(`${id}|`)).map((k) => ({ id, field: k.slice(k.indexOf('|') + 1) }))).filter((c) => falta(claveCambio(c.id, c.field))),
  }
  sumadoAMano(db, elegido)
}

/** La letra (.lrc) de cada una que ocupa el lugar de otra va con ella; si ahí ya hay una, queda la que está. */
export const sinPisar = (raiz: (rootId: number) => string | null, xs: { rootId: number; from: string; to: string }[]) =>
  xs.filter((x) => { const r = raiz(x.rootId); return !!r && !fs.existsSync(path.join(r, ...x.to.split('/'))) })
