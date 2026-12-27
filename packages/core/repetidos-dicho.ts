// Lo que la persona dijo de cada copia (se queda, va por otra, la deja, «Decidir después»): un renglón por archivo, y vale lo último que dijo, lo
// haya dicho en el grupo que sea. Es lo único que guarda su palabra: «Sumar» la lee y no la borra (antes la borraba, y PAILA volvía a proponer
// sacar la que ella había elegido: 27/12). Qué significa junto con lo demás lo dice core/repetidos-mirar.ts. Lo que ya estaba en la lista de
// Aplicar y no dice lo mismo sale de la lista en el momento (`alinear`). Sin tabla nueva: un ajuste con JSON, solo de archivos que siguen.
import type { Dicho } from '@paila/shared/types'
import type { Db } from './db'
import { ajusteJsonO, guardarAjusteJson } from './datos/ajustes'
import { dejarComoEsta } from './estado-dejar'
import { anotarDevueltos, dejadosRepetidos } from './identidad/base'
import { ausentes } from './la-que-queda'
import { leerResultado, propuestas, sacarPropuestas, type Propuesta } from './propuestas'
import { estados, type Contexto, type DichoDe, type Version } from './repetidos-mirar'
import type { Guardados } from './repetidos-guardados'

const CLAVE = 'repetidos.dicho'
export type LoDicho = Map<number, DichoDe>
export const loDicho = (db: Db): LoDicho => new Map(ajusteJsonO<[number, DichoDe][]>(db, CLAVE, 'leer lo elegido en Duplicados', [], Array.isArray))
function guardar(db: Db, d: LoDicho) {
  const sigue = db.prepare('SELECT trashed_at AS t FROM files WHERE id = ?')
  guardarAjusteJson(db, CLAVE, [...d].filter(([id, x]) => (x.que || x.despues) && (sigue.get(id) as { t: string | null } | undefined)?.t === null))
}

const versiones = (db: Db) => { const st = db.prepare('SELECT size, mtime FROM files WHERE id = ?'); return (id: number): Version | null => { const f = st.get(id) as { size: number; mtime: number } | undefined; return f ? [f.size, f.mtime] : null } }
const misma = (a: Version | null, b: Version | null) => !!a && !!b && a[0] === b[0] && Math.abs(a[1] - b[1]) <= 2000

type EnLista = Pick<Propuesta, 'fileId' | 'dato'>
const listaDe = (l: EnLista[]) => new Map(l.map((p) => [p.fileId, p.dato.kept ?? null]))
/** Lo que hace falta para mirar los grupos de hoy. `conDisco`: un archivo en un disco desconectado no cuenta como que está (para mostrar; no para borrar nada). */
export function contexto(db: Db, lista: EnLista[], conDisco: boolean, dejados = dejadosRepetidos(db)): Contexto {
  const r = leerResultado<Guardados>(db, 'repetidos')?.datos, grupos = new Map<number, Set<number>>(), version = versiones(db)
  r?.grupos.forEach((g, n) => { for (const i of g.items) grupos.set(i.id, (grupos.get(i.id) ?? new Set()).add(n)) })
  const fila = db.prepare('SELECT root_id AS raiz, COALESCE(trashed_at, missing_at, excluded_at) AS no FROM files WHERE id = ?'), faltan = ausentes(db)
  const de = (id: number) => fila.get(id) as { raiz: number; no: string | null } | undefined, lejos = (id: number) => faltan.size > 0 && faltan.has(de(id)?.raiz ?? -1)
  return {
    dicho: loDicho(db), lista: listaDe(lista), dejados,
    esta: (id) => { const f = de(id); return !!f && !f.no && !(conDisco && faltan.has(f.raiz)) },
    // de lo que la última búsqueda no miró (buscó en una sola carpeta, o su disco no está) no se sabe nada nuevo: sigue valiendo
    juntos: (a, b) => !r || [...(grupos.get(a) ?? [])].some((n) => grupos.get(b)?.has(n)) || (!!r.parcial && !grupos.has(a)) || lejos(a) || lejos(b),
    sonLosDeEntonces: (id, d) => !d.eran || (misma(d.eran[0], version(id)) && (d.por == null || misma(d.eran[1], version(d.por)))),
  }
}

/** La lista de Aplicar no puede decir otra cosa que esto: lo que dice otra cosa, o se sumó con un archivo que ya no es ese, sale. */
export function alinear(db: Db, sacar: number[] = []) {
  const lista = propuestas(db, 'papelera', true)
  if (!lista.length) return
  const version = versiones(db), c = contexto(db, [], false)
  const cambio = (p: Propuesta) => (p.size != null && !misma([p.size, p.mtime ?? 0], version(p.fileId))) || (!!p.queda && !misma([p.queda.size, p.queda.mtime], version(p.dato.kept!)))
  // sacar una puede hacer que otra deje de valer: hasta que no sale ninguna más
  let quedan = lista.filter((p) => !sacar.includes(p.fileId) && !cambio(p))
  for (let antes = -1; antes !== quedan.length;) {
    antes = quedan.length
    const de = estados({ ...c, lista: listaDe(quedan) })
    quedan = quedan.filter((p) => { const e = de(p.fileId); return e?.que === 'va' && e.por === (p.dato.kept ?? null) })
  }
  const siguen = new Set(quedan), fuera = lista.filter((p) => !siguen.has(p))
  if (fuera.length) sacarPropuestas(db, { ids: fuera.map((p) => p.id) })
}

/** Lo que dijo de esos archivos (null: ya no dice nada de ese). Los que van, van por la que en la misma tanda se queda. `aparte`: no salió de un grupo de Duplicados. */
export function decir(db: Db, cosas: [number, Dicho | null][], aparte = false) {
  const d = loDicho(db), version = versiones(db), queda = cosas.find((c) => c[1] === 'queda')?.[0] ?? null
  for (const [id, que] of cosas) {
    if (!que) d.delete(id)
    else if (que === 'deja') d.set(id, { que })
    else if (que === 'queda') { const v = version(id); d.set(id, { que, ...(v ? { eran: [v, null] } : {}) }) } // si se corta después, no es la que eligió
    else if (que === 'todas' || queda != null) {
      const por = que === 'todas' ? null : queda, v = version(id)
      d.set(id, { que: 'va', por, ...(aparte ? { aparte: true } : {}), ...(v ? { eran: [v, por == null ? null : version(por)] } : {}) })
    }
  }
  // lo que había dejado como está y ahora nombra de nuevo: vale lo de ahora
  const dejados = dejadosRepetidos(db), vuelven = cosas.filter(([id, que]) => que && dejados.has(id)).map((c) => c[0])
  if (vuelven.length) { anotarDevueltos(db); dejarComoEsta(db, 'repetidos', vuelven, false) }
  guardar(db, d)
  alinear(db, cosas.filter((c) => !c[1]).map((c) => c[0]))
}

/** «Decidir después» (o ya no): lo que había elegido queda guardado y vuelve a valer al sacarlo. */
export function decidirDespues(db: Db, ids: number[], si: boolean) {
  const d = loDicho(db)
  for (const id of ids) { const { despues: _, ...x } = d.get(id) ?? {}; d.set(id, si ? { ...x, despues: true } : x) }
  guardar(db, d); alinear(db)
}

/** Los dejó como están («No son repetidos», o los devolvió de la papelera): lo que había dicho antes de esos no vale más. Lo llama core/estado-dejar.ts. */
export function soltarDejados(db: Db, ids: number[]) {
  const d = loDicho(db)
  if (ids.filter((id) => d.delete(id)).length) guardar(db, d)
  alinear(db)
}

/** PAILA le escribió algo a ese archivo (tags, tapa): sigue siendo el que ella eligió, si era ese (`era`). Lo llama core/changes-file.ts, como `reestampar`. */
export function reestamparDicho(db: Db, fileId: number, era: { size: number | null; mtime: number | null } | null) {
  if (era?.size == null || era.mtime == null) return
  const d = loDicho(db), v = versiones(db)(fileId), antes: Version = [era.size, era.mtime]; let toco = false
  const pasa = (x: Version) => { if (!v || !misma(x, antes)) return x; toco = true; return v }
  for (const [id, x] of d) if (x.eran) x.eran = [id === fileId ? pasa(x.eran[0]) : x.eran[0], x.por === fileId && x.eran[1] ? pasa(x.eran[1]) : x.eran[1]]
  if (toco) guardar(db, d)
}
