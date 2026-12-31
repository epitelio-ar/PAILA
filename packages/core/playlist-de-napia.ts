// La playlist que pidió NAPIA al terminar una lista (E109), del lado de PAILA. Se arma como cualquier lista traída (core/requests.ts): entra
// lo que ya está en tu música, en el orden de la lista, y lo que falta queda anotado. Lo que llegó y espera en la Bandeja no se mueve acá:
// pasa por «Pasar a tu música» (core/inboxadd.ts), con su vista previa, y al leerlo PAILA entra solo a la playlist (core/requests-sync.ts).
// Con lo que la Bandeja ya reconoció manda lo que decidió ella: si es uno que tenés, entra el tuyo y la copia no se mueve; si es mejor o no se sabe,
// se decide ahí. De cada archivo se sabe cuál es por dónde quedó, no por su nombre. Solo lee, menos `armarPlaylist`, que cambia la base. Dos veces la
// misma no hace dos: completa la que está. Tests: tests/playlist-de-napia.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { transaction, visible, type Db } from './db'
import { marcaBase } from './marca-base'
import { sameSong } from './listmatch'
import { anotarLlegados, renglones } from './requests-renglones'
import { nombreLibre, sameName } from './requests-update'
import type { ForeignEntry, NewItem, Requests } from './requests'
import type { PedidoPlaylist, PlanPlaylist, TemaPlan } from '@paila/shared/napia-playlist'
import { conTuyoAlLado, parteDe } from '@paila/shared/llegadas'
import type { InboxAddPlan, InboxResult, RequestDetail, RequestFile, RequestItem } from '@paila/shared/types'

export type Raiz = (rootId: number) => string | null

/**
 * Si ese archivo de la Bandeja ya pasó a tu música (y sigue ahí): dónde está, y si PAILA ya lo leyó (`file: null`, todavía no). Si se deshizo, o
 * después se borró, es como si no hubiera pasado: si llega otra vez se ofrece de nuevo.
 */
function pasado(db: Db, file: string, raiz: Raiz): { file: string | null } | null {
  const a = db.prepare('SELECT root_id AS rootId, rel FROM inbox_added WHERE src = ? AND undone_at IS NULL ORDER BY id DESC LIMIT 1').get(path.resolve(file)) as { rootId: number; rel: string } | undefined
  if (!a) return null
  const f = db.prepare(`SELECT ${visible('f')} AS seVe, f.excluded_at IS NOT NULL AS sacado FROM files f WHERE f.root_id = ? AND f.rel_path = ? ORDER BY seVe DESC LIMIT 1`).get(a.rootId, a.rel) as { seVe: number; sacado: number } | undefined
  const r = raiz(a.rootId), lugar = r && path.join(r, ...a.rel.split('/'))
  if (f?.seVe) return { file: lugar }
  return lugar && !f?.sacado && fs.existsSync(lugar) ? { file: null } : null
}

/** Los temas del pedido como los lee el emparejador; el que ya pasó a tu música va con su ruta de ahora. */
export const entradasDe = (db: Db, p: PedidoPlaylist, raiz: Raiz): ForeignEntry[] => p.temas.map((t, i) => ({
  position: i + 1, artist: t.artist, title: t.title, album: t.album ?? null, duration: t.duration ?? null, isrc: null, path: t.path ? pasado(db, t.path, raiz)?.file ?? path.resolve(t.path) : null,
}))

/** Cambia cuando cambia algo de tu música (entra, sale, se vuelve a leer), y no con cada cosa que se anota en la base. */
const marcaMusica = (db: Db) => JSON.stringify(db.prepare('SELECT COUNT(*) AS n, MAX(id) AS ultimo, MAX(probed_at) AS leido, COUNT(trashed_at) AS borrados, COUNT(missing_at) AS faltan, COUNT(excluded_at) AS sacados FROM files').get())
const VALE_MS = 60_000

/**
 * Compara la lista con toda tu música (`comparar`, que tarda) solo si hace falta: la ventana vuelve a preguntar cada pocos segundos mientras la
 * Bandeja revisa, y casi siempre no cambió nada. Vale mientras la base sea la misma; si cambió algo que no es la música, un minuto más.
 */
export function compararSiCambio(db: Db, comparar: (e: ForeignEntry[]) => Promise<RequestItem[]>, ahora = Date.now) {
  let g: { pedido: string; base: string; musica: string; at: number; items: RequestItem[] } | null = null
  return async (e: ForeignEntry[]): Promise<RequestItem[]> => {
    const pedido = JSON.stringify(e), base = marcaBase(db), musica = marcaMusica(db)
    if (g?.pedido === pedido && (g.base === base || (g.musica === musica && ahora() - g.at < VALE_MS))) return g.items
    const items = await comparar(e)
    g = { pedido, base, musica, at: ahora(), items }
    return items
  }
}

export interface DepsPlan {
  db: Db
  raiz: Raiz
  /** Lo que la Bandeja ya revisó y sigue ahí. */
  resultados: InboxResult[]
  /** Los renglones de una lista que ya está (core/requests.ts, `detail`). */
  lista: (requestId: number) => RequestItem[]
  /** La vista previa de «Pasar a tu música» para esos archivos. */
  pasar: (solo: string[]) => InboxAddPlan
  /** Cómo se muestran esos temas tuyos en una lista (core/requests.ts, `files`). */
  archivos: (ids: number[]) => Map<number, RequestFile>
  /** La carpeta que mira la Bandeja. */
  bandeja: string | null
}

const clave = (f: string) => path.resolve(f).normalize('NFC').toLowerCase()

/** Qué dijo la Bandeja de una llegada: es uno que tenés (`tuyo`), y si es mejor; o hay que decidirlo ahí. null: es nuevo. */
function loQueDijo(r: InboxResult): { tuyo: number; mejor: boolean } | 'decidir' | null {
  const p = parteDe(r)
  if (p === 'mismo' || p === 'error') return 'decidir'
  if (p === 'mejores' || p === 'yaEstan') return r.match ? { tuyo: r.match.fileId, mejor: p === 'mejores' && !r.otra } : 'decidir'
  return r.yaTenes ? { tuyo: r.yaTenes.fileId, mejor: false } : null
}

const enTuMusica = (i: RequestItem) => !!i.file && (i.state === 'tenes' || i.state === 'baja')

/** Cómo quedaría. `items`: los temas ya emparejados con tu música, en el orden de `entradasDe`. */
export function planDePlaylist(p: PedidoPlaylist, items: RequestItem[], d: DepsPlan): PlanPlaylist {
  const enBandeja = new Map(d.resultados.map((r) => [clave(r.path), r]))
  const dicho = new Map(d.resultados.map((r) => [clave(r.path), loQueDijo(r)] as const))
  const tuyos = d.archivos([...new Set([...dicho.values()].flatMap((x) => (x && x !== 'decidir' ? [x.tuyo] : [])))])
  const existe = sameName(d.db, p.nombre) ?? null, yaEn = existe ? renglones(d.db, d.lista(existe.id), items) : null
  const temas = p.temas.map((t, i): TemaPlan => {
    // si en la lista que ya está ese renglón tiene uno tuyo, es ese; si le dijiste «no es ese» al que se encontró, ese no cuenta
    const suyo = yaEn?.get(items[i].position), no = suyo?.decision === 'no' ? suyo.file?.id : undefined, item: RequestItem = no != null && items[i].file?.id === no ? { ...items[i], file: null, kind: 'none', decision: null, state: 'falta' } : suyo?.file && enTuMusica(suyo) ? { ...items[i], file: suyo.file, kind: suyo.kind, decision: suyo.decision, state: suyo.state } : items[i], base = { item, path: null, otraCopia: false, mejor: false, tilda: false, escuchar: !!t.escuchar, elegido: !!t.elegido }
    const tuyo = enTuMusica(item)
    const llegada = t.path ? enBandeja.get(clave(t.path)) : undefined
    const esta = !!t.path && !pasado(d.db, t.path, d.raiz) && (!!llegada || fs.existsSync(t.path))
    const oyo = esta && t.path ? dicho.get(clave(t.path)) ?? null : null, dijo = oyo && oyo !== 'decidir' && oyo.tuyo === no ? 'decidir' : oyo, es = dijo && dijo !== 'decidir' ? tuyos.get(dijo.tuyo) : undefined
    if (tuyo) return { ...base, donde: 'musica', otraCopia: esta && item.kind !== 'ruta', mejor: !!es && dijo !== 'decidir' && !!dijo?.mejor }
    // con otro nombre, pero es uno que tenés: entra el tuyo y la copia queda en la Bandeja
    if (es && dijo && dijo !== 'decidir') return { ...base, item: { ...item, kind: 'huella', decision: 'si', state: es.low ? 'baja' : 'tenes', file: es }, donde: 'musica', otraCopia: true, mejor: dijo.mejor }
    if (dijo) return { ...base, donde: 'decidir', path: llegada!.path }
    if (llegada) {
      const otro = !t.elegido && !!llegada.title && !sameSong({ artist: llegada.artist ?? t.artist, title: llegada.title }, t)
      return { ...base, donde: 'bandeja', path: llegada.path, ...(otro ? { dice: llegada.title! } : {}), tilda: !t.escuchar && !otro && (item.kind !== 'probable' || !!t.elegido) }
    }
    if (esta) return { ...base, donde: 'mirando', path: path.resolve(t.path!) }
    if (t.path && pasado(d.db, t.path, d.raiz)) return { ...base, donde: 'sumando', path: path.resolve(t.path) }
    return { ...base, donde: item.file ? 'dudoso' : 'falta' }
  })
  const van = temas.filter((t) => t.donde === 'bandeja').map((t) => t.path!)
  // «se parece un poco a «X»» al lado, como en «Pasar a tu música»; también si el que se parece lo encontró la lista y no la Bandeja
  const parecido = new Map(temas.flatMap((t) => (t.donde === 'bandeja' && t.item.file ? [[t.path!, t.item.file] as const] : [])))
  const pasar = (solo: string[]) => { const v = conTuyoAlLado(d.pasar(solo), d.resultados); return { ...v, items: v.items.map((x) => { const f = parecido.get(x.path); return x.tuyo || !f ? x : { ...x, tuyo: { fileId: f.id, rel: f.rel, title: f.title || path.posix.basename(f.rel), igual: false } } }) } }
  const adentro = (f: string) => !!d.bandeja && clave(f).startsWith(clave(d.bandeja) + path.sep)
  return {
    id: p.id, nombre: p.nombre, existe, sera: existe ? existe.playlistName ?? existe.name : nombreLibre(d.db, p.nombre.trim() || 'Lista'), temas,
    pasar: van.length ? pasar(van) : { root: null, folder: null, items: [] }, sinBandeja: temas.some((t) => t.donde === 'mirando' && !adentro(t.path!)), ...(p.sinOrden ? { sinOrden: true as const } : {}),
  }
}

/**
 * Arma la playlist (o completa la que ya está con ese nombre). El que llegó y todavía no está en tu música queda anotado con su archivo, cada
 * renglón con el suyo: entra a su lugar cuando lo pasás, ahora o después. Lo elegido a mano y lo que se pasa viéndolo (`pasan`) entra aunque sus
 * datos digan otra cosa.
 */
export function armarPlaylist(db: Db, requests: Requests, plan: PlanPlaylist, pasan: string[] = []): RequestDetail {
  const items: NewItem[] = plan.temas.map((t) => (t.path != null ? { ...t.item, kind: 'none', decision: null, why: '', fileId: null } : { ...t.item, fileId: t.item.file?.id ?? null }))
  const ya = sameName(db, plan.nombre), van = new Set(pasan)
  return transaction(db, () => {
    const hecho = ya ? requests.update(ya.id, items) : null, id = ya?.id ?? requests.create({ name: plan.nombre, source: 'NAPIA', items }).id
    const ids = hecho?.ids ?? new Map((db.prepare('SELECT id, position FROM request_items WHERE request_id = ?').all(id) as { id: number; position: number }[]).map((x) => [x.position, x.id]))
    anotarLlegados(db, plan.temas.flatMap((t) => (t.path != null ? [{ id: ids.get(t.item.position)!, path: t.path, si: t.elegido || van.has(t.path) }] : [])))
    return requests.detail(id)!
  })
}
