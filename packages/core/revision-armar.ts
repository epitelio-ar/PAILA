// Ordenar se arma solo (MASTERPLAN-5, 2.2 y etapa 3): PAILA suma a la lista lo que puede proponer sin preguntar, sin que la persona
// apriete "Buscar": los repetidos comprobados (el mismo archivo, el mismo audio o el mismo sonido; nunca "probable por nombre",
// riesgo 1), los nombres que arreglan las reglas elegidas y cada tema a su carpeta, calculado sobre cómo van a quedar los nombres.
// Lo dudoso no se suma: lo muestra core/revision.ts como "Para decidir vos". Lo destildado sigue destildado
// (core/revision-apagados.ts). Acá también se contestan las cartas de lo dudoso. Nada de esto toca archivos: escribe Aplicar.
import path from 'node:path'
import { visible, type Db } from './db'
import { isCatalog, isPlaceholder } from './names'
import type { Changes } from './changes'
import type { Organizer } from './organizer'
import { tidy, toProposals } from './tidy'
import { retirarLoFrenado, type Frenado } from './tidy-distingue'
import { repetidosAlDia } from './repetidos-guardados'
import { decir } from './repetidos-dicho'
import { estadoDeGrupo } from './identidad/politica'
import { heredar, lugaresHeredados } from './heredar'
import { proponerMover, proponerPapelera, propuestas, sacarPropuestas } from './propuestas'
import { dejarComoEsta, guardarRegla, hayRegla, reglaElegida } from './estado-dejar'
import { limpiarApagados } from './revision-apagados'
import { internetElegido, repartirOficiales, sumarSinTildar } from './revision-internet'
import { textos } from '@paila/shared/idioma'
import { esperanEn } from '@paila/shared/mudanza'
import type { TidyRule } from '@paila/shared/tidy-profiles'
import type { Proposal } from './tagactions'
import type { EleccionRevision, GrupoAlDia, ModoCarpetas, OrganizeOptions, OrganizePlan } from '@paila/shared/types'
import { guardarAjuste, leerAjuste } from './datos/ajustes'
import { stemsSueltos } from './stems-sueltos'
import { destildarSoloLetras } from './revision-letras'

export interface ArmarDeps {
  db: Db; changes: Changes; organizer: Organizer
  /** Dónde está cada tema (algunos pasos de los nombres leen el archivo). */
  pathOf: (id: number) => string | null
  /** Las reglas de nombres elegidas (core/tidy-reglas.ts). */
  reglas: TidyRule[]
}

const MODO = 'ordenar.carpetas'
// los errores de «Para decidir», en el idioma de la app (estaban fijos en castellano)
const T = textos({
  noSeSabe: { es: 'No se sabe cuál se queda', en: "Can't tell which one stays" },
  conCual: { es: 'No se encontró con cuál choca', en: "Couldn't find which track it clashes with" },
  faltan: { es: 'Hacen falta el artista y el título', en: 'Both the artist and the title are needed' },
  yaNo: { es: 'Este tema ya no se mueve', en: 'This track no longer moves' },
})
const MOTIVO = 'Duplicados' // idioma-ok: el motivo de la tanda en la papelera (el mismo que usa la pantalla Duplicados)

/** Una carta "¿Son el mismo?" sin contestar: un grupo que Ordenar no suma sola y todavía no está en la lista (core/identidad/politica.ts). */
export const parPendiente = (g: GrupoAlDia) => estadoDeGrupo(g) === 'decidir'
/** La copia que se queda: la elegida en la lista o, si no, la que propone PAILA. */
export const quedaDe = (g: GrupoAlDia) => g.queda || null
/**
 * Las copias de esas cartas: no se mueven ni arman disco hasta contestar (si no, la copia se mudaba al lado del original). Solo la
 * COPIA: el que se queda (`keep`) cuenta normal para su disco; si no, el disco quedaba de un tema y la vista previa sacaba al otro
 * tema del disco ("Gimme More", aplicar sobre Música-copia, 13/11). Sin `keep` no se sabe cuál es la copia: quietos los dos.
 */
export const quietosPorPares = (db: Db) => new Set((repetidosAlDia(db)?.grupos ?? []).filter(parPendiente).flatMap((g) => g.items.filter((i) => quedaDe(g) == null || i.id !== quedaDe(g)).map((i) => i.id)))
/** La cuenta de las carpetas de Ordenar: sobre cómo van a quedar los nombres, sin mover lo que espera una carta par. */
export const planOrdenar = (d: Pick<ArmarDeps, 'db' | 'organizer'>) => d.organizer.plan(reglaElegida(d.db), true, quietosPorPares(d.db))
/**
 * Unos pocos temas de ejemplo para cada forma (la pregunta de las carpetas): se mueven con esa regla, sobre cómo van a quedar los
 * nombres, sin los que chocan con otro ("OUKE (2).mp3") ni los de una carta "¿Son el mismo?" sin contestar, tampoco el que se queda: un
 * ejemplo no tiene que tener un repetido (salía "CA7RIEL & Paco Amoroso / 2019 - OUKE / OUKE (2).mp3" con la base real, 13/11). No arma
 * el plan (core/organizer-ejemplos.ts). La app lo pide en el hilo (core/ejemplos-hilo.ts); la pantalla elige entre estos (ordenarRegla.ts).
 */
export function movesDeEjemplo(d: Pick<ArmarDeps, 'db' | 'organizer'>, opciones: OrganizeOptions[]) {
  const enPares = new Set((repetidosAlDia(d.db)?.grupos ?? []).filter(parPendiente).flatMap((g) => g.items.map((i) => i.id)))
  return d.organizer.ejemplos(opciones, quietosPorPares(d.db), enPares)
}

/** Cómo quiere las carpetas. Quien ya ordenó con una regla no tiene que contestar de nuevo. */
export function modoCarpetas(db: Db): ModoCarpetas {
  const v = leerAjuste(db, MODO)
  return v === 'regla' || v === 'no-tocar' ? v : hayRegla(db) ? 'regla' : null
}
const guardarModo = (db: Db, m: Exclude<ModoCarpetas, null>) =>
  guardarAjuste(db, MODO, m)

/**
 * Todo lo que PAILA puede sumar sola, de una. La app lo hace en partes (ipc/ordenar.ts): los nombres se calculan en un hilo
 * aparte (core/tidyworker.ts) para no trabar la ventana. Devuelve la cuenta de las carpetas, para leer la lista sin repetirla.
 */
export function armarRevision(d: ArmarDeps) {
  armarRepetidos(d.db)
  sumarNombres(d, proponerNombres(d))
  return cerrarArmado(d)
}
export interface NombresArmados { p: Proposal[]; dudosos: Proposal[]; frenados?: Frenado[] }
/** Los nombres, con las reglas elegidas. Lo dudoso ("para mirar a mano") no se suma, salvo los nombres oficiales (abajo). */
export function proponerNombres(d: Pick<ArmarDeps, 'db' | 'pathOf' | 'reglas'>): NombresArmados {
  const r = tidy(d.db, undefined, d.pathOf, d.reglas)
  // los oficiales de confianza media que solo cambian acentos y signos van con lo seguro (el autor, 13/11)
  const o = repartirOficiales(r.review)
  return { p: [...toProposals(r.changes), ...o.seguros], dudosos: o.dudosos, frenados: r.frenados }
}
/** Lo seguro, tildado; con el OK de internet, los nombres oficiales dudosos también, pero sin tildar (core/revision-internet.ts). */
export function sumarNombres(d: Pick<ArmarDeps, 'db' | 'changes'>, n: NombresArmados) {
  retirarLoFrenado(d.db, n.frenados) // lo que las reglas habían dejado tildado y hoy se frena vuelve a «para mirar a mano»
  if (n.p.length) d.changes.stageMany(n.p)
  heredar(d)
  if (n.dudosos.length && internetElegido(d.db) === 'si') sumarSinTildar(d.db, d.changes, n.dudosos)
}
/** Lo último: cada tema a su carpeta (sobre cómo quedan los nombres) y lo destildado que ya no está en ninguna lista sale. */
export function cerrarArmado(d: Pick<ArmarDeps, 'db' | 'organizer'>, hecho?: OrganizePlan) {
  const plan = armarCarpetas(d, hecho)
  limpiarApagados(d.db)
  return plan
}

/**
 * Suma a la lista los grupos que Ordenar suma sola, con la copia que queda. Cuáles son lo dice core/identidad/politica.ts (hoy, solo
 * el audio idéntico): acá no se decide nada. Lo que suena igual, lo que es parte de un disco y lo que no se sabe van a las cartas.
 */
export function armarRepetidos(db: Db) {
  for (const g of repetidosAlDia(db)?.grupos ?? []) {
    if (!g.sola) continue
    // solo lo que falta: lo que ya estaba (elegido a mano, quizás) queda como está
    proponerPapelera(db, g.van.filter((v) => v.ya === 'sola').map((v) => ({ id: v.id, kept: v.por })), MOTIVO)
  }
}

/**
 * Cada tema a su carpeta, sobre cómo van a quedar los nombres (lo destildado no cuenta). Se vuelve a calcular cada vez que cambia
 * algo de la lista. Dos que irían al mismo lugar no se suman (riesgo 3), salvo que la persona haya elegido "los dos, con (2)"; tampoco lo que
 * espera por ellos (core/organizer-espera.ts).
 * `hecho`: el plan ya calculado en un hilo aparte (core/planworker.ts), para no trabar la ventana.
 */
export function armarCarpetas(d: Pick<ArmarDeps, 'db' | 'organizer'>, hecho?: OrganizePlan): OrganizePlan | null {
  const { db } = d
  const habia = propuestas(db, 'mover')
  const aceptados = new Map(habia.filter((p) => p.dato.choque).map((p) => [p.fileId, p.dato.choque!]))
  // la copia que queda y ocupa el lugar de la que se va: también sin regla, porque no ordena nada, deja el disco como estaba (core/heredar.ts)
  const heredados = lugaresHeredados(db)
  if (modoCarpetas(db) !== 'regla') {
    sacarPropuestas(db, { ids: habia.filter((p) => !heredados.has(p.fileId)).map((p) => p.id) })
    proponerMover(db, [...heredados.values()])
    destildarSoloLetras(db)
    return null
  }
  const plan = hecho ?? planOrdenar(d)
  // «los dos» vale para el par: si ahora el del «(2)» es el otro, no se pregunta de nuevo
  for (const c of plan.clashes ?? []) if (c.conId != null && aceptados.has(c.conId)) aceptados.set(c.fileId, c.with)
  const choca = new Map((plan.clashes ?? []).map((c) => [c.fileId, c.with])), esperan = esperanEn(plan)
  const van: Parameters<typeof proponerMover>[1] = plan.moves.filter((m) => (!choca.has(m.fileId) || aceptados.has(m.fileId)) && !esperan.has(m.fileId))
    .map((m) => (choca.has(m.fileId) ? { ...m, choque: choca.get(m.fileId) } : m))
  // si la regla no la mueve ahora (su disco espera), al lugar de la que se va: ahí espera con él. La que ya está donde dice la regla, queda
  const van1 = new Set(van.map((m) => m.fileId)), pendientes = new Set([...plan.moves, ...plan.skipped].map((m) => m.fileId))
  van.push(...[...heredados.values()].filter((m) => !van1.has(m.fileId) && pendientes.has(m.fileId)))
  // los stems sueltos de otro programa, a «Stems (PAILA)» (Organizar los saltea: no tienen artista ni título)
  const yaVan = new Set(plan.moves.map((m) => m.fileId))
  van.push(...stemsSueltos(db).filter((m) => !yaVan.has(m.fileId)))
  // Lo que ya no se mueve sale; lo demás se anota sobre su mismo renglón. Antes se borraba todo y se anotaba de nuevo: ahora que lo
  // elegido a mano va atado al renglón (core/revision-apagados.ts), eso le sacaba la marca a lo sumado en Organizar con solo pasar
  // por Ordenar. Así la conserva lo que sigue yendo al mismo lugar, y la pierde lo que cambió de lugar (ya no es lo que se eligió).
  const siguen = new Set(van.map((m) => m.fileId))
  sacarPropuestas(db, { ids: habia.filter((p) => !siguen.has(p.fileId)).map((p) => p.id) })
  proponerMover(db, van)
  destildarSoloLetras(db)
  return plan
}

/** La regla elegida (o null = "No tocar mis carpetas"). Se pregunta una vez; después se cambia desde Ordenar. `armar` en false: solo
 * la guarda (las carpetas se arman después, en el hilo). */
export function elegirCarpetas(d: Pick<ArmarDeps, 'db' | 'organizer'>, o: OrganizeOptions | null, armar = true) {
  if (o) { guardarRegla(d.db, o); guardarModo(d.db, 'regla') } else guardarModo(d.db, 'no-tocar')
  return armar ? armarCarpetas(d) : null
}

/** Un tema que está en la base, a la vista, por dónde está hoy (para "choca con…"). */
export function idPorLugar(db: Db, rel: string): number | null {
  // sin distinguir mayúsculas, como Windows: "Es la que va.mp3" ocupa el lugar de "Es La Que Va.mp3" (13/11)
  return (db.prepare(`SELECT id FROM files WHERE rel_path = ? COLLATE NOCASE AND ${visible()} LIMIT 1`).get(rel) as { id: number } | undefined)?.id ?? null
}

/** Lo mismo para muchos de una sola pasada: de a uno, cada pregunta recorre toda la tabla (con 3.000 choques, 2 segundos por tilde). */
export function idsPorLugar(db: Db, rels: string[]): (rel: string) => number | null {
  if (rels.length < 5) return (rel) => idPorLugar(db, rel)
  const faltan = new Set(rels.map((r) => r.toLowerCase())), ids = new Map<string, number>()
  for (const f of db.prepare(`SELECT id, rel_path AS rel FROM files WHERE ${visible()}`).iterate() as Iterable<{ id: number; rel: string }>) {
    const k = f.rel.toLowerCase()
    if (faltan.has(k) && !ids.has(k)) ids.set(k, f.id)
  }
  return (rel) => ids.get(rel.toLowerCase()) ?? null
}

/** Contesta una carta de "Para decidir vos". `clave` dice cuál: "par|ids", "choque|tema", "quien|tema". */
export function decidir(d: Pick<ArmarDeps, 'db' | 'changes' | 'organizer'>, clave: string, e: EleccionRevision, recalcular = true) {
  const { db } = d
  const [tipo, resto] = [clave.slice(0, clave.indexOf('|')), clave.slice(clave.indexOf('|') + 1)]
  if (tipo === 'par') {
    const ids = resto.split(',').map(Number)
    const g = repetidosAlDia(db)?.grupos.find((x) => x.items.length === ids.length && x.items.every((i) => ids.includes(i.id)))
    const keep = typeof e === 'object' && 'quedaId' in e ? e.quedaId : (g && quedaDe(g)) ?? null
    if (e !== 'distintos' && (keep == null || !ids.includes(keep))) throw new Error(T.noSeSabe)
    if (e === 'distintos') dejarComoEsta(db, 'repetidos', g?.falta ?? ids)
    else {
      // lo que ya estaba en la lista queda como está, y lo que ella dijo que no se va, no se va
      const dichas = (g?.dichas ?? []).filter((x) => x[0] !== keep), van = (g?.falta && keep === g.propuesto ? g.falta : ids).filter((id) => id !== keep && !dichas.some((x) => x[0] === id))
      // es su palabra, igual que en Duplicados (core/repetidos-dicho.ts): vale para todos los grupos donde estén
      decir(db, [[keep!, 'queda'], ...dichas, ...van.map((id): [number, 'va'] => [id, 'va'])])
      proponerPapelera(db, van.map((id) => ({ id, kept: keep })), MOTIVO)
    }
  } else if (tipo === 'choque') {
    const id = Number(resto)
    if (e === 'version') proponerMover(db, [{ ...movDe(d, id), choque: 'version' }])
    else if (e === 'dejar') dejarComoEsta(db, 'carpetas', [id])
    else if (typeof e === 'object' && 'quedaId' in e) {
      const otro = conQuien(d, id)
      if (otro == null) throw new Error(T.conCual)
      const sale = e.quedaId === id ? otro : id
      decir(db, [[e.quedaId, 'queda'], [sale, 'va']], true)
      proponerPapelera(db, [{ id: sale, kept: e.quedaId }], MOTIVO)
    }
  } else if (tipo === 'quien') {
    const id = Number(resto)
    if (e === 'dejar') dejarComoEsta(db, 'nombres', [id])
    else if (typeof e === 'object' && 'artista' in e) {
      if (!e.artista.trim() || !e.titulo.trim()) throw new Error(T.faltan)
      d.changes.stageMany([{ id, field: 'artist', value: e.artista.trim() }, { id, field: 'title', value: e.titulo.trim() }], 'mano')
    }
  }
  if (tipo !== 'quien') heredar(d) // antes de las carpetas: con su disco puesto va a otro lugar
  // varias de una ("Quedarme con el mejor en los 25"): las carpetas se recalculan una vez, al final
  return recalcular ? armarCarpetas(d) : null
}

function movDe(d: Pick<ArmarDeps, 'db' | 'organizer'>, id: number) {
  const plan = planOrdenar(d)
  const m = plan.moves.find((x) => x.fileId === id)
  if (!m) throw new Error(T.yaNo)
  return m
}
function conQuien(d: Pick<ArmarDeps, 'db' | 'organizer'>, id: number): number | null {
  const c = planOrdenar(d).clashes?.find((x) => x.fileId === id)
  return c ? c.conId ?? idPorLugar(d.db, c.with) : null
}

/** "01 - Artista - Título" → { Artista, Título }: lo que dice el nombre del archivo, para sugerirlo en un tema sin artista. */
export function delNombre(rel: string): { artista: string; titulo: string } | null {
  // tres espacios o más marcan un " - " que Windows no dejó ("3 Nathy Peluso   Vivir Así…"); "100 BPM - " adelante no es el artista
  const base = path.posix.basename(rel, path.posix.extname(rel)).replace(/\s{3,}/g, ' - ').replace(/^\d{2,3}\s*bpm\s*-\s*/i, '')
    .replace(/^\d{1,3}\s*[-.)_]\s*/, '').replace(/^\d{1,3}\s+(?=.+ - )/, '').replace(/_/g, ' ')
    // "Unknown Artist - …" o el código de catálogo del sello adelante ("AL046 - KASST - Hope Im Alone"): no son el artista (13/11)
    .replace(/^(.+?)\s+-\s+/, (todo, primero: string) => (isPlaceholder(primero) || isCatalog(primero) ? '' : todo))
  const m = base.match(/^(.+?)\s+-\s+(.+)$/)
  return m ? { artista: m[1].trim(), titulo: m[2].replace(/\s*\[[^\]]*\]\s*$/, '').trim() } : null
}
