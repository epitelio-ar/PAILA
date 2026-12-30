// Aplicar una sola parte de Arreglar (shared/arreglar-partes.ts). Ordenar calcula adónde va cada tema contando los nombres que tiene
// para aplicar en la misma lista; una parte sola no los escribe, así que el tema iría a otro lado que el que se mostró. Acá sale el
// lugar de HOY: con los tags ya escritos, la misma cuenta que hace Aplicar al mover (core/aplicar.ts). Es lo que la pantalla muestra
// (`lugaresDeHoy`) y, al aplicar, el renglón pasa a decir ese lugar solo si da exactamente lo que se vio (`ponerLugarDeHoy`): si algo
// cambió en el medio, la huella no coincide y no se toca. Lo que al final no se movió vuelve a decir el lugar de antes. No mueve nada: sigue habiendo un solo camino. Tests: tests/arreglar-hoy.test.ts.
import { visible, type Db } from './db'
import { reglaElegida } from './estado-dejar'
import { huellaProp } from './lista-vista'
import type { Organizer } from './organizer'
import { lugaresHeredados } from './heredar'
import { proponerMover, propuestas, type Propuesta } from './propuestas'
import { aMano, apagados, claveProp, sumadoAMano } from './revision-apagados'
import { quietosPorPares } from './revision-armar'
import { stemsSueltos } from './stems-sueltos'
import { esperanEn } from '@paila/shared/mudanza'
import { RECIBIDOS } from '@paila/shared/arreglar-partes'
import type { DiscoEnEspera, LugarDeHoy, OrganizePlan, Visto } from '@paila/shared/types'

/** El plan con los temas como están: la regla elegida y los mismos quietos que usa Aplicar al mover. */
export const planDeHoy = (db: Db, organizer: Organizer): OrganizePlan => organizer.plan(reglaElegida(db), false, quietosPorPares(db))

/** El lugar de hoy de cada tema que está para mover. El que no está en la lista hoy no se puede: espera un nombre, o iría arriba de otro. */
function lugares(db: Db, plan: OrganizePlan | null, props: Propuesta[]): Map<Propuesta, string> {
  const a = new Map(plan?.moves.map((m) => [m.fileId, m.to])), heredados = lugaresHeredados(db)
  for (const m of stemsSueltos(db)) if (!a.has(m.fileId)) a.set(m.fileId, m.to)
  const chocan = new Set((plan?.clashes ?? []).map((c) => c.fileId)), esperan = esperanEn(plan ?? {})
  const out = new Map<Propuesta, string>()
  for (const p of props) {
    // la que ocupa el lugar de la que se va: con «Temas repetidos» solo, va ahí (el disco se muda después, entero, con las carpetas)
    const suyo = heredados.get(p.fileId)
    if (suyo) { out.set(p, suyo.to); continue }
    const to = a.get(p.fileId)
    if (to && !esperan.has(p.fileId) && (p.dato.choque || !chocan.has(p.fileId))) out.set(p, to) // un «(2)» que nadie aceptó no entra, ni lo que espera por él
  }
  return out
}

/** `plan`: null si no eligió una regla (solo se mueve la copia que ocupa el lugar de otra). */
export function lugaresDeHoy(db: Db, plan: OrganizePlan | null): LugarDeHoy[] {
  return [...lugares(db, plan, propuestas(db, 'mover'))].map(([p, to]) => ({ fileId: p.fileId, despues: to, huella: huellaProp({ ...p, despues: to }) }))
}

/** Los discos que esperan que se apliquen los repetidos ya elegidos, para decirlo en su puerta. */
export const esperanRepetidos = (plan: OrganizePlan | null): DiscoEnEspera[] => (plan?.esperan?.discos ?? []).filter((d) => d.porRepetidos)

/** Cuántos temas hay en «Recibidos», vayan o no a su carpeta. */
export const cuantosEnRecibidos = (db: Db) => (db.prepare(`SELECT COUNT(*) AS n FROM files WHERE ${visible()} AND kind = 'musica' AND rel_path LIKE ?`).get(`${RECIBIDOS}/%`) as { n: number }).n

/**
 * Antes de aplicar una parte: los renglones vistos que se mueven pasan a decir su lugar de hoy, si es el que se mostró. Lo destildado no
 * se toca, aunque lo pidan. Devuelve cómo volver atrás los que no se movieron (se canceló, falló): si no, «Arreglar todo junto» quedaba
 * diciendo un lugar que no cuenta los nombres que va a escribir, y ahí tampoco se movían.
 */
export function ponerLugarDeHoy(d: { db: Db; organizer: Organizer }, vistos: Visto[]): () => void {
  const { db } = d, off = apagados(db), visto = new Map(vistos.filter((v) => !off.has(claveProp(v.fileId, 'mover'))).map((v) => [v.id, v]))
  const otros = propuestas(db, 'mover').filter((p) => { const v = visto.get(-p.id); return !!v && v.fileId === p.fileId && v.huella !== huellaProp(p) })
  if (!otros.length) return () => {}
  const mano = aMano(db), puestos: { p: Propuesta; to: string }[] = []
  for (const [p, to] of lugares(db, planDeHoy(db, d.organizer), otros)) {
    if (p.dato.rootId == null || huellaProp({ ...p, despues: to }) !== visto.get(-p.id)!.huella) continue
    proponerMover(db, [{ fileId: p.fileId, rootId: p.dato.rootId, from: p.rel, to, ...(p.dato.choque ? { choque: p.dato.choque } : {}) }])
    puestos.push({ p, to })
    if (mano.has(claveProp(p.fileId, 'mover'))) sumadoAMano(db, { mover: [p.fileId] }) // sigue siendo lo que elegiste
  }
  return () => {
    // solo el renglón que sigue diciendo lo que se puso acá: si en el medio lo cambió otro, vale lo nuevo. El motivo de la falla queda
    const volver = db.prepare("UPDATE propuestas SET despues = ? WHERE id = ? AND file_id = ? AND tipo = 'mover' AND despues = ?"), ahora = apagados(db)
    for (const { p, to } of puestos) {
      const clave = claveProp(p.fileId, 'mover')
      if (volver.run(p.despues, p.id, p.fileId, to).changes && mano.has(clave) && !ahora.has(clave)) sumadoAMano(db, { mover: [p.fileId] })
    }
  }
}
