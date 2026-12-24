// Un solo Aplicar (MASTERPLAN-5, 3.3 y etapa 2): todo lo que toca archivos sale de una sola lista (los cambios de tags y tapas de
// Cambios pendientes, y lo que va a la papelera o se mueve: core/propuestas.ts) y se aplica en el orden que no se puede errar:
// papelera → nombres y tags → mover → tapas → reemplazos. En la papelera van también los archivos que no son música de Espacio y los
// comprimidos ya abiertos de ZIP/RAR (core/propuestas-rutas.ts, M18). Los repetidos se van antes de arreglarles el nombre, se mueve con los nombres ya escritos
// (el lugar se vuelve a calcular y tiene que ser el que se vio), la tapa va a la carpeta nueva, y la copia mejor que llegó a la Bandeja (Sonido,
// core/sonido-reemplazos.ts) va al final: hereda todo eso. Cada Aplicar anota una tanda con
// sus partes (tabla `tandas`); cada parte sigue en el Historial con su deshacer. Lo que no se puede aplicar vuelve a la revisión con
// el motivo: un archivo que cambió desde que se miró (riesgo 2) o un lugar que choca con otro sin un "(2)" aceptado (riesgo 3).
import path from 'node:path'
import { mismaGrabacion, visible, type Db } from './db'
import { ahora } from './reloj'
import type { Changes } from './changes'
import type { Trash } from './trash'
import type { Organizer } from './organizer'
import type { ResultadoReemplazos } from './sonido-reemplazos'
import type { Space } from './space'
import type { ArchiveTrash } from './archive/papelera'
import { reglaElegida } from './estado-dejar'
import { quietosPorPares } from './revision-armar'
import { sumarStems } from './stems-sueltos'
import { cambioDesde, marcarFallada, propuestas, sacarPropuestas, type Propuesta } from './propuestas'
import { esIdRuta, idDeRuta, marcarFalladaRuta, propuestasRuta, rutaDeId, sacarRutas, tildarRutas, type PropuestaRuta } from './propuestas-rutas'
import { aMano, apagados, armadoSola, claveCambio, claveProp } from './revision-apagados'
import { marcarOrdenado } from './ordenar-nuevos'
import { vaciarOrigen } from './restos'
import { cambiosQueSiguen, fallaPorCambio, huellaProp, huellaRuta, huellasDeCambios, loQueSigue, sigueIgual } from './lista-vista'
import { restosSinMusica, sumarRestos, type QueResto } from './restos-organizar'
import type { ApplyResult, CarpetaPapelera, PendingChange, Visto } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

const T = textos({
  sinCopia: { es: 'La copia que se queda ya no está (o también va a la papelera): no se manda, para no perder las dos', en: "The copy that stays isn't there anymore (or it's going to the trash too): it isn't sent, so you don't lose both" },
  otroLugar: { es: 'Con los nombres de ahora va a otro lugar que el que viste: revisalo de nuevo en Ordenar', en: 'With the names it has now it goes somewhere else than what you saw: check it again in Organize' },
  yaNoVa: { es: 'Con los nombres de ahora ya no se mueve: revisalo de nuevo en Ordenar', en: "With the names it has now it doesn't move anymore: check it again in Organize" },
  seQueda: { es: (rel: string) => `A la papelera (se queda ${rel})`, en: (rel: string) => `To the trash (${rel} stays)` },
  aPapelera: { es: 'A la papelera', en: 'To the trash' },
  mejorCopia: { es: (f: string) => `Por una copia mejor: ${f}`, en: (f: string) => `With a better copy: ${f}` },
  sinBandeja: { es: 'No hay carpeta de Bandeja', en: "There's no Inbox folder" },
  noEsMusica: { es: 'A la papelera (no es música)', en: "To the trash (it isn't music)" },
  // los restos de las carpetas viejas al Organizar (core/restos-organizar.ts), con lo que son de verdad (revisión del 13/12, M2)
  restoTildado: { es: (que: string) => `A la papelera (${que})`, en: (que: string) => `To the trash (${que})` },
  restoSinTildar: { es: (que: string) => `Sin tildar: ${que}. Quedó en la carpeta vieja y no va a la papelera si no lo tildás`, en: (que: string) => `Not ticked: ${que}. It was left in the old folder and won't go to the trash unless you tick it` },
  qSistema: { es: 'archivo que arma Windows solo', en: 'a file Windows makes on its own' },
  qTemporal: { es: 'archivo temporal o a medio bajar', en: 'a temporary or half-downloaded file' },
  qVideo: { es: 'es un video', en: "it's a video" },
  qImagen: { es: 'es una imagen', en: "it's an image" },
  qDocumento: { es: 'es un documento o texto', en: "it's a document or text" },
  qLista: { es: 'es una lista de temas (.m3u, .cue…)', en: "it's a track list (.m3u, .cue…)" },
  qOtro: { es: 'no se sabe qué es', en: "it's not clear what it is" },
  comprimido: {
    es: (k: number) => `A la papelera (ya está abierto afuera${k > 1 ? `; van sus ${k} partes` : ''})`,
    en: (k: number) => `To the trash (it's already opened outside${k > 1 ? `; all ${k} parts go` : ''})`,
  },
  sinHerramienta: { es: 'Esta parte no se puede aplicar desde acá', en: "This part can't be applied from here" },
})

type Avance = { done: number; total: number; current: string; errors: number }
/** `reemplazar`: los reemplazos de Sonido (core/sonido-reemplazos.ts, aplicarReemplazos); sin él, no se aplican y quedan con el motivo. */
/** `space`, `archiveTrash` y `rootPath`: lo que no es un tema (Espacio y ZIP/RAR, core/propuestas-rutas.ts); sin ellos, eso no se aplica. */
export interface AplicarDeps {
  db: Db; changes: Changes; trash: Trash; organizer: Organizer; reemplazar?: (props: Propuesta[], avance: (p: Avance) => void, isCancelled?: () => boolean) => Promise<ResultadoReemplazos>
  space?: Pick<Space, 'trashFiles' | 'controlar'>; archiveTrash?: Pick<ArchiveTrash, 'applyMany'>; rootPath?: (rootId: number) => string | null
}
/** limpieza: lo que no es música (Espacio); comprimidos: los ZIP/RAR ya abiertos. Van con la papelera, antes de los nombres. */
export type Parte = 'papelera' | 'limpieza' | 'comprimidos' | 'tags' | 'mover' | 'tapas' | 'reemplazos'
export interface ResultadoAplicar extends ApplyResult {
  tanda: number | null; partes: Record<Parte, number>
  /** las carpetas exactas que este Aplicar creó en la papelera (temas, Espacio, ZIP/RAR), para «Borrar definitivo» (core/purge.ts, purgeCarpetas) */
  papeleraCarpetas?: CarpetaPapelera[]
  /** lo que no es música y quedó en las carpetas viejas al mover, sumado a lo que vas a aplicar (core/restos-organizar.ts, V55) */
  restos?: { archivos: number; carpetas: number; bytes: number; sinTildar?: number }
}

const TAPAS = new Set(['cover', 'folderCover'])
/** En la lista única, lo de la papelera y lo que se mueve va con número negativo (el de la propuesta): no se confunde con un cambio. */
export const idDe = (p: Propuesta) => -p.id

/** ¿Lo destildaste en Ordenar? Sigue en su lista, pero no va en la barra de arriba ni en Aplicar (core/revision-apagados.ts). */
const apagadoDe = (off: Set<string>) => ({
  prop: (p: Propuesta) => off.has(claveProp(p.fileId, p.tipo)),
  cambio: (c: PendingChange) => off.has(claveCambio(c.fileId, c.field)),
})

/** Todo lo que está para aplicar, en una sola lista (la barra de arriba): cambios de tags y tapas, papelera y mover. */
export function paraAplicar(db: Db, changes: Changes): PendingChange[] {
  const rel = db.prepare('SELECT rel_path AS r FROM files WHERE id = ?')
  const off = apagadoDe(apagados(db))
  // lo que nadie eligió a mano lo armó PAILA sola: va marcado y la barra no lo ofrece como elegido (las copias mejores, 'reemplazo', van siempre en la barra)
  const mano = aMano(db)
  const sola = (clave: string) => (armadoSola(mano, clave) ? { sola: true } : {})
  const props = propuestas(db).filter((p) => !off.prop(p)).map((p): PendingChange => ({
    id: idDe(p), huella: huellaProp(p), fileId: p.fileId, rel: p.rel, field: p.tipo, before: p.rel,
    after: p.tipo === 'mover' ? p.despues : p.tipo === 'reemplazo' ? T.mejorCopia(p.dato.frase ?? path.basename(p.dato.archivo ?? '')) : p.dato.kept != null ? T.seQueda(path.posix.basename((rel.get(p.dato.kept) as { r: string } | undefined)?.r ?? '')) : T.aPapelera,
    ...(p.error ? { error: p.error } : {}), ...(p.tipo === 'reemplazo' ? {} : sola(claveProp(p.fileId, p.tipo))), ...(p.tipo === 'papelera' && (p.dato.kept == null || !mismaGrabacion(db, p.fileId, p.dato.kept)) ? { sinOtraCopia: true } : {}),
  }))
  // lo que no es un tema (Espacio, ZIP/RAR): sin ficha (fileId 0), con su carpeta de música
  const rutas = propuestasRuta(db).map((p): PendingChange => ({
    id: idDeRuta(p), huella: huellaRuta(p), fileId: 0, rootId: p.rootId, rel: p.rel, field: p.tipo, before: p.rel,
    after: p.tipo === 'comprimido' ? T.comprimido(p.dato.plan?.files.length ?? 1) : !p.dato.que ? T.noEsMusica : (p.dato.sinTildar ? T.restoSinTildar : T.restoTildado)(queDice(p.dato.que)),
    ...(p.error ? { error: p.error } : {}), ...(p.dato.sinTildar ? { sinTildar: true } : {}),
  }))
  const huellas = huellasDeCambios(db) // cada renglón lleva la huella de lo que dice: vuelve con su número al aplicar (core/lista-vista.ts)
  return [...props, ...rutas, ...changes.list().filter((c) => !off.cambio(c)).map((c) => ({ ...c, huella: huellas.get(c.id), ...sola(claveCambio(c.fileId, c.field)) }))]
}

/** Qué es un resto de Organizar, en palabras. */
const queDice = (q: QueResto) => ({ sistema: T.qSistema, temporal: T.qTemporal, video: T.qVideo, imagen: T.qImagen, documento: T.qDocumento, lista: T.qLista, otro: T.qOtro })[q]

/** Descartar de la lista única (todo, o esos números): no toca ningún archivo. */
export function descartar(db: Db, changes: Changes, ids?: number[]) {
  if (!ids) { changes.discard(); sacarPropuestas(db); sacarRutas(db); return }
  changes.discard(ids.filter((i) => i > 0))
  sacarPropuestas(db, { ids: ids.filter((i) => i < 0 && !esIdRuta(i)).map((i) => -i) })
  sacarRutas(db, { ids: ids.filter(esIdRuta).map(rutaDeId) })
}

/** Descarta lo que la pantalla mostró: lo que ya no es lo que se vio no se toca. Devuelve cuántos renglones se saltearon por eso. */
export function descartarVistos(db: Db, changes: Changes, vistos: Visto[]): number {
  const r = loQueSigue(paraAplicar(db, changes), vistos)
  descartar(db, changes, r.ids)
  return r.cambiaron.length
}

/** Tilda los restos que la pantalla mostró sin tildar; el que ya no es lo que se vio no se tilda. Devuelve cuántos se saltearon por eso. */
export function tildarVistos(db: Db, changes: Changes, vistos: Visto[]): number {
  const r = loQueSigue(paraAplicar(db, changes), vistos)
  tildarRutas(db, r.ids.filter(esIdRuta).map(rutaDeId))
  return r.cambiaron.length
}

/**
 * Aplica en orden: papelera → tags → mover → tapas → reemplazos. `vistos`: lo que mandan las pantallas, cada renglón con su huella;
 * el que ya no es lo que se vio no se aplica y vuelve en `failed` (core/lista-vista.ts). `ids`: por número, sin comparar (tests y
 * herramientas). Sin ninguno de los dos: todo lo que no falló. En los tres casos, si un cambio de tags o de tapa deja de ser el del
 * principio mientras corren los pasos de antes, no se escribe y vuelve en `failed` igual.
 */
export async function aplicarTodo(d: AplicarDeps, opts: { ids?: number[]; vistos?: Visto[]; onProgress?: (p: Avance) => void; isCancelled?: () => boolean } = {}): Promise<ResultadoAplicar> {
  const { db, changes } = d
  const vigentes = opts.vistos ? loQueSigue(paraAplicar(db, changes), opts.vistos) : null
  const pedidos = vigentes ? new Set(vigentes.ids) : opts.ids ? new Set(opts.ids) : null
  const elegida = (id: number, error?: string | null) => (pedidos ? pedidos.has(id) : !error)
  const off = apagadoDe(apagados(db)) // lo destildado en Ordenar no se aplica, ni pidiéndolo por número
  const props = propuestas(db).filter((p) => !off.prop(p) && elegida(idDe(p), p.error))
  const cambios = changes.list().filter((c) => !off.cambio(c) && elegida(c.id, c.error))
  const alEmpezar = huellasDeCambios(db) // qué decía cada cambio al empezar: se vuelve a comparar justo antes de escribirlo (`siguen`)
  // lo que quedó sin tildar (restos de Organizar que no son seguro basura) no se aplica, ni pidiéndolo por número: hay que tildarlo antes
  const rutas = propuestasRuta(db).filter((p) => !p.dato.sinTildar && elegida(idDeRuta(p), p.error))
  const res: ResultadoAplicar = { batchId: null, tanda: null, applied: 0, failed: (vigentes?.cambiaron ?? []).map(fallaPorCambio), partes: { papelera: 0, limpieza: 0, comprimidos: 0, tags: 0, mover: 0, tapas: 0, reemplazos: 0 } }
  if (vigentes?.cambiaron.length) res.cambiaron = vigentes.cambiaron.length
  const total = props.length + rutas.length + cambios.length
  let hechos = 0
  const avance = (p: Avance) => opts.onProgress?.({ ...p, done: hechos + p.done, total })
  const lotes: Partial<Record<Parte | 'carpetas', number>> = {} // carpetas: las que el mover dejó vacías y se sacaron (core/restos.ts)
  // la falla se anota en la lista solo si ese número sigue siendo de lo mismo: si se reusó en el medio, quedaba marcado otro renglón
  const falla = (p: Propuesta, error: string) => { if (sigueIgual(db, p)) marcarFallada(db, p.id, error); res.failed.push({ fileId: p.fileId, rel: p.rel, error }) }

  // `changes.apply` relee la lista por número: si en el medio ese número pasó a decir otra cosa (Ordenar, la vuelta de internet), escribía
  // algo que nadie vio. El que cambió no se escribe y se avisa. Va pegado a `changes.apply`, sin esperas: lo que se compara se escribe
  const siguen = (cs: PendingChange[]): number[] => {
    const r = cambiosQueSiguen(db, cs, alEmpezar)
    res.failed.push(...r.cambiaron.map(fallaPorCambio))
    if (r.cambiaron.length) res.cambiaron = (res.cambiaron ?? 0) + r.cambiaron.length
    return r.ids
  }

  // 1. papelera: solo si la copia que se queda sigue (y no se va también)
  const pap = props.filter((p) => p.tipo === 'papelera')
  const seVan = new Set(pap.map((p) => p.fileId))
  const sigue = db.prepare(`SELECT 1 FROM files WHERE id = ? AND ${visible()}`)
  const mandar: Propuesta[] = []
  for (const p of pap) if (p.dato.kept == null || (!seVan.has(p.dato.kept) && sigue.get(p.dato.kept))) mandar.push(p); else falla(p, T.sinCopia)
  for (const motivo of new Set(mandar.map((p) => p.dato.motivo ?? ''))) {
    const ps = mandar.filter((p) => (p.dato.motivo ?? '') === motivo)
    avance({ done: 0, total, current: motivo, errors: res.failed.length })
    const r = await d.trash.trash(ps.map((p) => p.fileId), motivo, new Map(ps.filter((p) => p.dato.kept != null).map((p) => [p.fileId, p.dato.kept!])), new Map(ps.map((p) => [p.fileId, p])))
    for (const f of r.failed) { const p = ps.find((x) => x.fileId === f.fileId); if (p) falla(p, f.error) }
    res.partes.papelera += r.moved; if (r.batchId) lotes.papelera = r.batchId
    carpetasDe(res, r.carpetas)
  }
  hechos += pap.length

  // 1b. lo que no es un tema: los archivos que no son música (Espacio) y los comprimidos ya abiertos (ZIP/RAR), cada uno en su tanda
  if (rutas.length && !opts.isCancelled?.()) await papeleraRutas(d, rutas, res, lotes, avance)
  hechos += rutas.length

  // 2. nombres y tags (sin las tapas: van al final, en la carpeta nueva)
  const tags = cambios.filter((c) => !TAPAS.has(c.field))
  if (tags.length && !opts.isCancelled?.()) {
    const r = await changes.apply(siguen(tags), { onProgress: avance, isCancelled: opts.isCancelled })
    res.partes.tags = r.applied; res.failed.push(...r.failed); if (r.batchId) lotes.tags = r.batchId
  }
  hechos += tags.length

  // 3. mover: el lugar se vuelve a calcular con los nombres ya escritos, y tiene que ser el que se vio. Se leen de nuevo: lo que PAILA
  // acaba de escribir les puso la versión nueva del archivo (core/propuestas.ts, reestampar)
  // Solo las mismas del principio: el número, el tema y el lugar (si Ordenar rearmó las carpetas en el medio, lo nuevo no se mueve acá)
  const elegidos = new Map(props.filter((p) => p.tipo === 'mover').map((p) => [p.id, `${p.fileId}|${p.despues}`]))
  const movs = propuestas(db, 'mover').filter((p) => elegidos.get(p.id) === `${p.fileId}|${p.despues}`)
  if (movs.length && !opts.isCancelled?.()) await mover(d, movs, res, lotes, avance, opts.isCancelled, falla)
  hechos += movs.length

  // 4. tapas, con cada tema ya en su lugar (el cover.jpg va a la carpeta nueva)
  const tapas = cambios.filter((c) => TAPAS.has(c.field))
  if (tapas.length && !opts.isCancelled?.()) {
    const r = await changes.apply(siguen(tapas), { onProgress: avance, isCancelled: opts.isCancelled })
    res.partes.tapas = r.applied; res.failed.push(...r.failed); if (r.batchId) lotes.tapas = r.batchId
  }
  hechos += tapas.length

  // 5. reemplazos (Sonido): la copia mejor toma el lugar del tema ya con sus nombres, tags, carpeta y tapa
  const reps = props.filter((p) => p.tipo === 'reemplazo')
  if (reps.length && !opts.isCancelled?.()) {
    if (!d.reemplazar) for (const p of reps) falla(p, T.sinBandeja)
    else {
      const r = await d.reemplazar(reps, avance, opts.isCancelled)
      for (const f of r.failed) falla(f.p, f.error)
      res.partes.reemplazos = r.hechos; if (r.tanda) lotes.reemplazos = r.tanda
    }
  }

  res.applied = Object.values(res.partes).reduce((a, b) => a + b, 0)
  if (res.applied) {
    const n = (k: string) => k === 'carpetas' ? (db.prepare('SELECT COUNT(*) AS n FROM empty_dirs_log WHERE batch = ?').get(lotes.carpetas!) as { n: number }).n : res.partes[k as Parte]
    const partes = Object.fromEntries(Object.entries(lotes).map(([k, v]) => [k, { tanda: v, n: n(k) }]))
    res.tanda = res.batchId = Number(db.prepare('INSERT INTO tandas (at, partes) VALUES (?, ?)').run(ahora(), JSON.stringify(partes)).lastInsertRowid)
    // aplicaste algo de Ordenar: lo que llegó hasta ahora deja de contar como «nuevo para ordenar» (core/ordenar-nuevos.ts)
    if (res.partes.papelera + res.partes.tags + res.partes.mover + res.partes.tapas > 0) marcarOrdenado(db)
  }
  return res
}

/**
 * Lo de Espacio y ZIP/RAR a la papelera. Lo que cambió desde que se miró no se toca y vuelve con el motivo (riesgo 2); lo que llegó a
 * la papelera sale de la lista; lo que no se pudo queda aparte, con el motivo.
 */
async function papeleraRutas(d: AplicarDeps, rutas: PropuestaRuta[], res: ResultadoAplicar, lotes: Partial<Record<Parte | 'carpetas', number>>, avance: (p: Avance) => void) {
  const { db } = d
  const falla = (p: PropuestaRuta, error: string) => { marcarFalladaRuta(db, p.id, error); res.failed.push({ fileId: 0, rel: p.rel, error }) }
  const limp = rutas.filter((p) => p.tipo === 'limpieza'), zips = rutas.filter((p) => p.tipo === 'comprimido')
  if (limp.length) {
    avance({ done: 0, total: 0, current: limp[0].rel, errors: res.failed.length })
    if (!d.space || !d.rootPath) for (const p of limp) falla(p, T.sinHerramienta)
    else {
      const van: PropuestaRuta[] = []
      for (const p of limp) {
        const root = d.rootPath(p.rootId)
        const cambio = cambioDesde(root ? path.join(root, ...p.rel.split('/')) : null, p)
        if (cambio) falla(p, cambio); else van.push(p)
      }
      if (van.length) {
        const r = await d.space.trashFiles(van.map((p) => ({ rootId: p.rootId, rel: p.rel })))
        // por carpeta de música y ruta: con dos carpetas y la misma ruta adentro, el que sí se movió no se lleva el error del otro (m4)
        const k = (x: { rootId: number; rel: string }) => `${x.rootId}|${x.rel}`
        const mal = new Map(r.failed.map((f) => [k(f), f.error]))
        for (const p of van) if (mal.has(k(p))) falla(p, mal.get(k(p))!)
        const fueron = van.filter((p) => !mal.has(k(p)))
        sacarRutas(db, { ids: fueron.map((p) => p.id) })
        res.partes.limpieza = r.moved
        if (r.batchId) lotes.limpieza = r.batchId
        carpetasDe(res, r.carpetas)
        // las carpetas que quedaron vacías al sacar lo que no era música (los restos de un Organizar: V55) se sacan, como al mover
        const carpetas = fueron.length ? vaciarOrigen(db, d.rootPath, fueron.map((p) => ({ rootId: p.rootId, from: p.rel }))) : null
        if (carpetas) lotes.carpetas = carpetas
      }
    }
  }
  if (zips.length) {
    avance({ done: 0, total: 0, current: zips[0].rel, errors: res.failed.length })
    if (!d.archiveTrash) for (const p of zips) falla(p, T.sinHerramienta)
    else {
      const conPlan = zips.filter((p) => p.dato.plan)
      for (const p of zips) if (!p.dato.plan) falla(p, T.sinHerramienta)
      const r = await d.archiveTrash.applyMany(conPlan.map((p) => p.dato.plan!))
      const de = new Map(conPlan.map((p) => [p.dato.plan!.archiveId, p]))
      const hechos = new Set(r.hechos)
      for (const [aid, p] of de) if (!hechos.has(aid)) falla(p, r.failed.find((f) => f.archiveId === aid)?.error ?? T.sinHerramienta)
      sacarRutas(db, { ids: [...hechos].map((aid) => de.get(aid)!.id) })
      res.partes.comprimidos = hechos.size
      if (r.batch) lotes.comprimidos = r.batch
      carpetasDe(res, r.carpetas)
    }
  }
}

/** Las carpetas que creó en la papelera cada parte de este Aplicar: «Borrar definitivo» borra esas y ninguna otra. */
function carpetasDe(res: ResultadoAplicar, cs: CarpetaPapelera[] | undefined) { if (cs?.length) (res.papeleraCarpetas ??= []).push(...cs) }

/** Un "(2)" aceptado que ya no hace falta (el otro se fue a la papelera): mejor sin él. */
const sinNumero = (rel: string) => rel.replace(/ \(\d+\)(\.[^./]+)$/, '$1')

async function mover(d: AplicarDeps, movs: Propuesta[], res: ResultadoAplicar, lotes: Partial<Record<Parte | 'carpetas', number>>, avance: (p: Avance) => void,
  isCancelled: (() => boolean) | undefined, falla: (p: Propuesta, error: string) => void) {
  // con los mismos quietos que la vista previa de Ordenar (core/revision-armar.ts): si no, calculaban distinto ("Gimme More", 13/11)
  const plan = d.organizer.plan(reglaElegida(d.db), false, quietosPorPares(d.db))
  const por = new Map(plan.moves.map((m) => [m.fileId, m]))
  const stems = sumarStems(d.db, por, movs) // los stems de otro programa: la regla los saltea y Ordenar los propone aparte
  const ok: typeof plan.moves = [], de = new Map<string, Propuesta>()
  for (const p of movs) {
    const m = por.get(p.fileId)
    // ya no se mueve: la propuesta vieja se saca (se avisa una vez); si quedaba, fallaba en cada Aplicar (VOCALS_…mp3, 17/12)
    if (!m) { sacarPropuestas(d.db, { ids: [p.id] }); if (p.rel !== p.despues) res.failed.push({ fileId: p.fileId, rel: p.rel, error: T.yaNoVa }); continue }
    if (m.to !== p.despues && !(p.dato.choque && m.to === sinNumero(p.despues ?? ''))) { falla(p, T.otroLugar); continue }
    ok.push(m); de.set(`${m.rootId}|${m.from}`, p)
  }
  // lo que acompaña a cada disco (tapas, .cue) viaja solo si se mueven todos los temas de su carpeta que la regla mueve: con alguno
  // destildado se queda con los que quedan (corrección del 13/12: el cover.jpg de "2001 - Jessico" se iba con "Los Hippies" y dejaba
  // a "Los Calientes" sin tapa). La letra de un tema (.lrc) va con su tema.
  const dirDe = (x: { rootId: number; from: string }) => `${x.rootId}|${path.posix.dirname(x.from)}`
  const cuantos = (xs: { rootId: number; from: string }[]) => xs.reduce((n, x) => n.set(dirDe(x), (n.get(dirDe(x)) ?? 0) + 1), new Map<string, number>())
  const enPlan = cuantos(plan.moves), enOk = cuantos(ok.filter((m) => !stems.has(m.fileId))) // un stem no es del disco: no se lleva la tapa ni la deja
  const sinExt = (rel: string) => `${rel.slice(0, rel.length - path.posix.extname(rel).length)}`.toLowerCase()
  const temas = new Set(ok.map((m) => `${m.rootId}|${sinExt(m.from)}`))
  const extras = plan.extras.filter((x) => temas.has(`${x.rootId}|${sinExt(x.from)}`) || (!!enOk.get(dirDe(x)) && enOk.get(dirDe(x)) === enPlan.get(dirDe(x))))
  const r = await d.organizer.apply({ ...plan, moves: ok, extras }, { onProgress: avance, isCancelled, versiones: new Map(ok.map((m) => [m.fileId, de.get(`${m.rootId}|${m.from}`)!])), vaciar: true })
  // por carpeta de música y ruta (m4); sin carpeta (no debería pasar), el primero con esa ruta
  for (const f of r.failed) { const p = f.rootId != null ? de.get(`${f.rootId}|${f.rel}`) : [...de].find(([key]) => key.endsWith(`|${f.rel}`))?.[1]; if (p) falla(p, f.error) }
  // lo que ya llegó a su lugar sale de la lista (también si se canceló en el medio)
  const ahora = d.db.prepare('SELECT rel_path AS r FROM files WHERE id = ?')
  sacarPropuestas(d.db, { ids: ok.filter((m) => (ahora.get(m.fileId) as { r: string } | undefined)?.r === m.to).map((m) => de.get(`${m.rootId}|${m.from}`)!.id) })
  res.partes.mover = r.moved; if (r.batchId) lotes.mover = r.batchId
  if (r.carpetas) juntarCarpetas(d.db, lotes, r.carpetas)
  // lo que no es música y quedó en las carpetas de donde salieron los temas: a la lista, para la papelera (V55)
  const movidos = ok.filter((m) => (ahora.get(m.fileId) as { r: string } | undefined)?.r === m.to)
  if (movidos.length && d.space && d.rootPath) res.restos = sumarRestos(d.db, restosSinMusica(d.db, d.rootPath, movidos.map((m) => ({ rootId: m.rootId, from: m.from }))), d.rootPath, (it) => d.space!.controlar(it)) ?? undefined
}

/** Una sola tanda de carpetas por Aplicar: las que sacó la limpieza y las que dejó vacías el mover van juntas (un solo deshacer). */
function juntarCarpetas(db: Db, lotes: Partial<Record<Parte | 'carpetas', number>>, tanda: number) {
  if (lotes.carpetas && lotes.carpetas !== tanda) db.prepare('UPDATE empty_dirs_log SET batch = ? WHERE batch = ?').run(lotes.carpetas, tanda)
  else lotes.carpetas = tanda
}
