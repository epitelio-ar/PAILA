// Un solo Aplicar (MASTERPLAN-5, 3.3 y etapa 2): todo lo que toca archivos sale de una sola lista (los cambios de tags y tapas de
// Cambios pendientes, y lo que va a la papelera o se mueve: core/propuestas.ts) y se aplica en el orden que no se puede errar:
// papelera → nombres y tags → mover → tapas → reemplazos. En la papelera van también los archivos que no son música de Espacio y los
// comprimidos ya abiertos de ZIP/RAR (core/propuestas-rutas.ts, M18). Los repetidos se van antes de arreglarles el nombre, se mueve con los nombres ya escritos
// (el lugar se vuelve a calcular y tiene que ser el que se vio), la tapa va a la carpeta nueva, y la copia mejor que llegó a la Bandeja (Sonido,
// core/sonido-reemplazos.ts) va al final: hereda todo eso. Cada Aplicar anota una tanda con
// sus partes (tabla `tandas`); cada parte sigue en el Historial con su deshacer. Lo que no se puede aplicar vuelve a la revisión con
// el motivo: un archivo que cambió desde que se miró (riesgo 2) o un lugar que choca con otro sin un "(2)" aceptado (riesgo 3).
import path from 'node:path'
import { mismaGrabacion, type Db } from './db'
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
import { moverAOtroLugar } from './mover-al-dia'
import { carpetasDe, papeleraRutas } from './aplicar-rutas'
import { Marcha, type Avance } from './aplicar-avance'
import { armarRecibo } from './aplicar-recibo'
import { motivo as enPalabras } from './changes.textos'
import { esperanDisco, marcarFallada, propuestas, sacarPropuestas, type Propuesta } from './propuestas'
import { T as Q } from './la-que-queda'
import { esIdRuta, idDeRuta, propuestasRuta, rutaDeId, sacarRutas, tildarRutas, type PropuestaRuta } from './propuestas-rutas'
import { aMano, apagados, armadoSola, claveCambio, claveProp } from './revision-apagados'
import { marcarOrdenado } from './ordenar-nuevos'
import { cambiosQueSiguen, Cuenta, fallaPorCambio, huellaProp, huellaRuta, huellasDeCambios, loQueSigue, sigueIgual } from './lista-vista'
import { restosSinMusica, sumarRestos, type QueResto } from './restos-organizar'
import type { ApplyResult, CarpetaPapelera, PendingChange, Visto } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

const T = textos({
  otroLugar: { es: 'Con los nombres de ahora va a otro lugar que el que viste: revisalo de nuevo en «Ordenar todo»', en: 'With the names it has now it goes somewhere else than what you saw: check it again in "Organize everything"' },
  lugarNuevo: { es: 'Ahora va a otro lugar que el que viste: no se movió y quedó en la lista con el lugar nuevo', en: "It now goes to a different place than the one you saw: it wasn't moved, and it stays on the list with the new place" },
  yaNoVa: { es: 'Con los nombres de ahora ya no se mueve: revisalo de nuevo en «Ordenar todo»', en: "With the names it has now it doesn't move anymore: check it again in «Organize everything»" },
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
})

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

/** Todo lo que está para aplicar, en una sola lista (la barra de arriba): cambios de tags y tapas, papelera y mover. `conEspera`: core/propuestas.ts. */
export function paraAplicar(db: Db, changes: Changes, conEspera = false): PendingChange[] {
  const rel = db.prepare('SELECT rel_path AS r FROM files WHERE id = ?')
  const off = apagadoDe(apagados(db))
  // lo que nadie eligió a mano lo armó PAILA sola: va marcado y la barra no lo ofrece como elegido (las copias mejores, 'reemplazo', van siempre en la barra)
  const mano = aMano(db)
  const sola = (clave: string) => (armadoSola(mano, clave) ? { sola: true } : {})
  const props = propuestas(db, undefined, conEspera).filter((p) => !off.prop(p)).map((p): PendingChange => ({
    id: idDe(p), huella: huellaProp(p), fileId: p.fileId, rel: p.rel, field: p.tipo, before: p.rel,
    after: p.tipo === 'mover' ? p.despues : p.tipo === 'reemplazo' ? T.mejorCopia(p.dato.frase ?? path.basename(p.dato.archivo ?? '')) : p.dato.kept != null ? T.seQueda(path.posix.basename((rel.get(p.dato.kept) as { r: string } | undefined)?.r ?? '')) : T.aPapelera,
    ...(p.error ? { error: p.error } : {}), ...(p.tipo === 'reemplazo' ? {} : sola(claveProp(p.fileId, p.tipo))), ...(p.tipo === 'papelera' && (p.dato.kept == null || !mismaGrabacion(db, p.fileId, p.dato.kept)) ? { sinOtraCopia: true } : {}),
    ...(p.tipo === 'papelera' && p.size != null ? { bytes: p.size } : {}),
  }))
  // lo que no es un tema (Espacio, ZIP/RAR): sin ficha (fileId 0), con su carpeta de música
  const rutas = propuestasRuta(db).map((p): PendingChange => ({
    id: idDeRuta(p), huella: huellaRuta(p), fileId: 0, rootId: p.rootId, rel: p.rel, field: p.tipo, before: p.rel,
    after: p.tipo === 'comprimido' ? T.comprimido(p.dato.plan?.files.length ?? 1) : !p.dato.que ? T.noEsMusica : (p.dato.sinTildar ? T.restoSinTildar : T.restoTildado)(queDice(p.dato.que)),
    ...(p.error ? { error: p.error } : {}), ...(p.dato.sinTildar ? { sinTildar: true } : {}),
    ...pesoRuta(p),
  }))
  const huellas = huellasDeCambios(db) // cada renglón lleva la huella de lo que dice: vuelve con su número al aplicar (core/lista-vista.ts)
  return [...props, ...rutas, ...changes.list().filter((c) => !off.cambio(c)).map((c) => ({ ...c, huella: huellas.get(c.id), ...sola(claveCambio(c.fileId, c.field)) }))]
}

/** Cuánto ocupa lo que no es un tema: el archivo, o todas las partes del comprimido. */
const pesoRuta = (p: PropuestaRuta) => { const b = p.dato.plan ? p.dato.plan.files.reduce((n, f) => n + f.size, 0) : p.size; return b != null ? { bytes: b } : {} }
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
  const nombrados = !!(opts.vistos || opts.ids) // lo pedido con nombre que ahora espera un disco también vuelve, con cuál falta
  const lista = paraAplicar(db, changes, nombrados)
  const vigentes = opts.vistos ? loQueSigue(lista, opts.vistos) : null
  const pedidos = vigentes ? new Set(vigentes.ids) : opts.ids ? new Set(opts.ids) : null
  const elegida = (id: number, error?: string | null) => (pedidos ? pedidos.has(id) : !error)
  const off = apagadoDe(apagados(db)) // lo destildado en Ordenar no se aplica, ni pidiéndolo por número
  const props = propuestas(db, undefined, nombrados).filter((p) => !off.prop(p) && elegida(idDe(p), p.error))
  const cambios = changes.list().filter((c) => !off.cambio(c) && elegida(c.id, c.error))
  const alEmpezar = huellasDeCambios(db) // qué decía cada cambio al empezar: se vuelve a comparar justo antes de escribirlo (`siguen`)
  // lo que quedó sin tildar (restos de Organizar que no son seguro basura) no se aplica, ni pidiéndolo por número: hay que tildarlo antes
  const rutas = propuestasRuta(db).filter((p) => !p.dato.sinTildar && elegida(idDeRuta(p), p.error))
  const res: ResultadoAplicar = { batchId: null, tanda: null, applied: 0, failed: (vigentes?.cambiaron ?? []).map(fallaPorCambio), partes: { papelera: 0, limpieza: 0, comprimidos: 0, tags: 0, mover: 0, tapas: 0, reemplazos: 0 } }
  if (vigentes?.cambiaron.length) res.cambiaron = vigentes.cambiaron.length
  // cómo termina cada renglón pedido, con nombre (core/lista-vista.ts): lo que va a algún paso, y lo que se pidió y está sin tildar
  const van = new Set([...props.map(idDe), ...rutas.map(idDeRuta), ...cambios.map((c) => c.id)]), filas = lista.filter((p) => van.has(p.id) || pedidos?.has(p.id))
  // el avance cuenta los mismos renglones, y cada uno termina una sola vez: se hizo, o lo marca la cuenta (core/aplicar-avance.ts)
  const marcha = new Marcha(filas, vigentes?.cambiaron, opts.onProgress)
  const cuenta = new Cuenta((ids) => marcha.listo(ids, false))
  cuenta.pedir(filas)
  cuenta.marcar('destildados', lista.filter((p) => !van.has(p.id)).map((p) => p.id))
  cuenta.cambiaronAntes(vigentes?.cambiaron.length ?? 0)
  marcha.ahora('')
  const lotes: Partial<Record<Parte | 'carpetas', number>> = {} // carpetas: las que el mover dejó vacías y se sacaron (core/restos.ts)
  // la falla se anota en la lista solo si ese número sigue siendo de lo mismo: si se reusó en el medio, quedaba marcado otro renglón
  const falla = (p: Propuesta, crudo: string) => { const error = enPalabras(new Error(crudo)); if (sigueIgual(db, p) && !esperanDisco(db)(p)) marcarFallada(db, p.id, error); res.failed.push({ fileId: p.fileId, rel: p.rel, error }); cuenta.marcar('fallaron', [idDe(p)]) }

  // `changes.apply` relee la lista por número: si en el medio ese número pasó a decir otra cosa (Ordenar, la vuelta de internet), escribía
  // algo que nadie vio. El que cambió no se escribe y se avisa. Va pegado a `changes.apply`, sin esperas: lo que se compara se escribe
  const siguen = (cs: PendingChange[]): number[] => {
    const r = cambiosQueSiguen(db, cs, alEmpezar)
    res.failed.push(...r.cambiaron.map(fallaPorCambio))
    if (r.cambiaron.length) res.cambiaron = (res.cambiaron ?? 0) + r.cambiaron.length
    cuenta.marcar('cambiaron', r.cambiaron.map((v) => v.id)); cuenta.enviar(r.ids)
    return r.ids
  }
  // escribe esos cambios (nombres y tags, o tapas). Al terminar cada archivo, el que salió de la lista se hizo y el que sigue, no
  const siguePendiente = db.prepare('SELECT 1 FROM pending_changes WHERE id = ?')
  const escribir = async (cs: PendingChange[]) => {
    const de = new Map<number, number[]>()
    for (const c of cs) de.set(c.fileId, [...(de.get(c.fileId) ?? []), c.id])
    const r = await changes.apply(siguen(cs), { isCancelled: opts.isCancelled, onProgress: (p) => marcha.ahora(p.current),
      onArchivo: (f) => { for (const id of de.get(f) ?? []) marcha.listo([id], !siguePendiente.get(id)) } })
    if (r.sobraron?.length) cuenta.marcar('sobraron', r.sobraron)
    res.failed.push(...r.failed); cuenta.fallaronTemas(r.failed.map((f) => f.fileId))
    return r
  }

  // 1. papelera: la copia que se queda no se va también; que esté en el disco y se lea lo mira core/trash.ts al mover cada una
  const pap = props.filter((p) => p.tipo === 'papelera')
  const seVan = new Set(pap.map((p) => p.fileId))
  const mandar: Propuesta[] = []
  for (const p of pap) if (p.dato.kept == null || !seVan.has(p.dato.kept)) mandar.push(p); else falla(p, Q.sinCopia)
  cuenta.enviar(mandar.map(idDe))
  const estaEnPapelera = db.prepare('SELECT 1 FROM files WHERE id = ? AND trashed_at IS NOT NULL')
  for (const motivo of new Set(mandar.map((p) => p.dato.motivo ?? ''))) {
    if (opts.isCancelled?.()) break
    const ps = mandar.filter((p) => (p.dato.motivo ?? '') === motivo)
    const ids = new Map(ps.map((p) => [p.fileId, idDe(p)]))
    const r = await d.trash.trash(ps.map((p) => p.fileId), motivo, new Map(ps.filter((p) => p.dato.kept != null).map((p) => [p.fileId, p.dato.kept!])), new Map(ps.map((p) => [p.fileId, p])), { onStep: marcha.porArchivo((s) => ids.get(s.fileId!)), isCancelled: opts.isCancelled })
    for (const f of r.failed) { const p = ps.find((x) => x.fileId === f.fileId); if (p) falla(p, f.error) }
    const fueron = ps.map((p) => p.fileId).filter((id) => estaEnPapelera.get(id)) // lo que quedó anotado, no «lo que no falló»: si se canceló, los demás siguen en la lista
    cuenta.fueronALaPapelera(fueron)
    marcha.listo(fueron.map((id) => ids.get(id)!), true); marcha.listo(marcha.deTemas(fueron), false) // sus otros cambios salen con él
    res.partes.papelera += r.moved; if (r.batchId) lotes.papelera = r.batchId
    carpetasDe(res, r.carpetas)
  }

  // 1b. lo que no es un tema: los archivos que no son música (Espacio) y los comprimidos ya abiertos (ZIP/RAR), cada uno en su tanda
  if (rutas.length && !opts.isCancelled?.()) await papeleraRutas(d, rutas, res, lotes, cuenta, marcha, opts.isCancelled)

  // 2. nombres y tags (sin las tapas: van al final, en la carpeta nueva)
  const tags = cambios.filter((c) => !TAPAS.has(c.field))
  if (tags.length && !opts.isCancelled?.()) {
    const r = await escribir(tags)
    res.partes.tags = r.applied; if (r.batchId) lotes.tags = r.batchId
  }

  // 3. mover: el lugar se vuelve a calcular con los nombres ya escritos, y tiene que ser el que se vio. Se leen de nuevo: lo que PAILA
  // acaba de escribir les puso la versión nueva del archivo (core/propuestas.ts, reestampar)
  // Solo las mismas del principio: el número, el tema y el lugar (si Ordenar rearmó las carpetas en el medio, lo nuevo no se mueve acá)
  const elegidos = new Map(props.filter((p) => p.tipo === 'mover').map((p) => [p.id, `${p.fileId}|${p.despues}`]))
  const movs = propuestas(db, 'mover').filter((p) => elegidos.get(p.id) === `${p.fileId}|${p.despues}`)
  // el mover que ya no es el del principio no se toca (si su tema fue a la papelera, salió con él)
  cuenta.marcar('cambiaron', props.filter((p) => p.tipo === 'mover' && !cuenta.seFue(p.fileId) && !movs.some((m) => m.id === p.id)).map(idDe))
  if (movs.length && !opts.isCancelled?.()) await mover(d, movs, res, lotes, marcha, opts.isCancelled, falla, cuenta)

  // 4. tapas, con cada tema ya en su lugar (el cover.jpg va a la carpeta nueva)
  const tapas = cambios.filter((c) => TAPAS.has(c.field))
  if (tapas.length && !opts.isCancelled?.()) {
    const r = await escribir(tapas)
    res.partes.tapas = r.applied; if (r.batchId) lotes.tapas = r.batchId
  }

  // 5. reemplazos (Sonido): la copia mejor toma el lugar del tema ya con sus nombres, tags, carpeta y tapa
  const reps = props.filter((p) => p.tipo === 'reemplazo')
  if (reps.length && !opts.isCancelled?.()) {
    if (!d.reemplazar) for (const p of reps) falla(p, T.sinBandeja)
    else {
      cuenta.enviar(reps.map(idDe))
      const paso = marcha.porArchivo<{ src: string; id: number }>((s) => s.id)
      const r = await d.reemplazar(reps, (p) => { if (reps[p.done]) paso(p.done, p.total, { src: p.current, id: idDe(reps[p.done]) }, p.errors) }, opts.isCancelled)
      for (const f of r.failed) falla(f.p, f.error)
      const quedan = new Set(propuestas(db, 'reemplazo').map(idDe))
      marcha.listo(reps.map(idDe).filter((id) => !quedan.has(id)), true)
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
  const queda = paraAplicar(db, changes, nombrados)
  Object.assign(res, { cuenta: cuenta.cerrar(queda, !!opts.isCancelled?.()) })
  // el comprobante: cada renglón con su resultado y su motivo (el que quedó anotado en la lista, o el de su tema)
  const motivos = new Map(queda.map((p) => [p.id, p.error])), deTema = (f: { fileId: number; rel: string }) => f.fileId || f.rel, porTema = new Map(res.failed.map((f) => [deTema(f), f.error]))
  res.recibo = armarRecibo([
    ...filas.map((p) => {
      const resultado = cuenta.finales.get(p.id)!
      return { id: p.id, fileId: p.fileId, rel: p.rel, field: p.field, resultado, motivo: resultado === 'fallaron' ? motivos.get(p.id) ?? porTema.get(deTema(p)) : resultado === 'cambiaron' ? fallaPorCambio({ id: p.id, huella: '', fileId: p.fileId, rel: p.rel }).error : resultado === 'yaNoVan' ? T.yaNoVa : null }
    }),
    ...(vigentes?.cambiaron ?? []).map((v) => ({ ...v, resultado: 'cambiaron' as const, motivo: fallaPorCambio(v).error })),
  ], res.tanda)
  if (res.restos) res.recibo.quedan = res.restos.archivos + (res.restos.sinTildar ?? 0)
  return res
}

/** Un "(2)" aceptado que ya no hace falta (el otro se fue a la papelera): mejor sin él. */
const sinNumero = (rel: string) => rel.replace(/ \(\d+\)(\.[^./]+)$/, '$1')

async function mover(d: AplicarDeps, movs: Propuesta[], res: ResultadoAplicar, lotes: Partial<Record<Parte | 'carpetas', number>>, marcha: Marcha,
  isCancelled: (() => boolean) | undefined, falla: (p: Propuesta, error: string) => void, cuenta: Cuenta) {
  // con los mismos quietos que la vista previa de Ordenar (core/revision-armar.ts): si no, calculaban distinto ("Gimme More", 13/11)
  const plan = d.organizer.plan(reglaElegida(d.db), false, quietosPorPares(d.db))
  const por = new Map(plan.moves.map((m) => [m.fileId, m]))
  const stems = sumarStems(d.db, por, movs) // los stems de otro programa: la regla los saltea y Ordenar los propone aparte
  const ok: typeof plan.moves = [], de = new Map<string, Propuesta>()
  for (const p of movs) {
    const m = por.get(p.fileId)
    // ya no se mueve: la propuesta vieja se saca (se avisa una vez); si quedaba, fallaba en cada Aplicar (VOCALS_…mp3, 17/12)
    if (!m) { sacarPropuestas(d.db, { ids: [p.id] }); cuenta.marcar(p.rel !== p.despues ? 'yaNoVan' : 'yaEstaban', [idDe(p)]); if (p.rel !== p.despues) res.failed.push({ fileId: p.fileId, rel: p.rel, error: T.yaNoVa }); continue }
    if (m.to !== p.despues && !(p.dato.choque && m.to === sinNumero(p.despues ?? ''))) {
      // la propuesta pasa a decir el lugar de ahora: «Probar de nuevo» el viejo no podía andar nunca (core/mover-al-dia.ts)
      if (moverAOtroLugar(d.db, p, plan)) { res.failed.push({ fileId: p.fileId, rel: p.rel, error: T.lugarNuevo }); cuenta.marcar('fallaron', [idDe(p)]) } else falla(p, T.otroLugar)
      continue
    }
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
  cuenta.enviar([...de.values()].map(idDe))
  const r = await d.organizer.apply({ ...plan, moves: ok, extras }, { onStep: marcha.porArchivo((s) => { const p = de.get(`${s.rootId}|${s.src}`); return p && idDe(p) }), isCancelled, versiones: new Map(ok.map((m) => [m.fileId, de.get(`${m.rootId}|${m.from}`)!])), vaciar: true })
  // por carpeta de música y ruta (m4); sin carpeta (no debería pasar), el primero con esa ruta
  for (const f of r.failed) { const p = f.rootId != null ? de.get(`${f.rootId}|${f.rel}`) : [...de].find(([key]) => key.endsWith(`|${f.rel}`))?.[1]; if (p) falla(p, f.error) }
  // los que llegaron a su lugar (cada uno salió de la lista al anotarse: organizer.ts, `logMove`)
  const ahora = d.db.prepare('SELECT rel_path AS r FROM files WHERE id = ?')
  const llegaron = ok.filter((m) => (ahora.get(m.fileId) as { r: string } | undefined)?.r === m.to).map((m) => de.get(`${m.rootId}|${m.from}`)!)
  marcha.listo(llegaron.map(idDe), true)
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
