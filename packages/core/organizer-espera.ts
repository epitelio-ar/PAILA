// Lo que el plan de Carpetas no mueve porque espera a la persona (prueba con personas, 29/12). Tres reglas:
//   · Dos que irían al mismo lugar: ninguno se mueve hasta que elija. Antes esperaba solo el que quedaba con «(2)», y el primero de la lista
//     (la copia de «Celular») se mudaba al lugar del disco mientras la pantalla decía que ninguno se movía.
//   · Un disco se muda entero o espera entero. Si uno de sus temas espera (¿son el mismo?, dos al mismo lugar, ¿de quién es?), mudar los otros lo
//     partía en dos carpetas. Es por carpeta: esperan los del mismo disco que hoy están juntos, no lo demás que haya ahí. No frena la copia de un
//     tema que ya está en su lugar (el disco no queda incompleto), ni al que solo cambia de nombre adentro de su carpeta.
//   · Con los temas de hoy (las puertas de Arreglar), espera también el disco con copias ya elegidas para la papelera y sin aplicar, si la que
//     queda va a tomar su lugar: `porRepetidos`. Si no, «Las carpetas» antes que «Temas repetidos» mudaba solo los que no tenían copia.
// Las aplica una sola cuenta, `resumenMudanza` (shared/mudanza.ts), para todos los que leen el plan. Tests: tests/arreglar-choques.test.ts · tests/heredar.test.ts.
import path from 'node:path'
import type { Db } from './db'
import { dejadosDe } from './estado-dejar'
import { lugaresHeredados } from './heredar'
import { clave } from './mayusculas-disco'
import { loose } from './names'
import { usable, type TagRow } from './organizer'
import { propuestas } from './propuestas'
import { apagados, claveProp } from './revision-apagados'
import { stemsDe } from './stems-sueltos'
import type { DiscoEnEspera, OrganizePlan } from '@paila/shared/types'

const dir = (rel: string) => path.posix.dirname(rel)

/** Los que la persona ya contestó «los dos, con (2)». */
const aceptados = (db: Db) => new Set(propuestas(db, 'mover').filter((p) => p.dato.choque).map((p) => p.fileId))

/** `artista`: la carpeta de su artista, para comparar. `pide`: adónde iría con su disco (null si le faltan datos). `suelto`: no va a una carpeta de disco. */
export interface ComoVa { artista(t: TagRow): string; pide(t: TagRow): string | null; suelto(t: TagRow): boolean }

/**
 * `futuro`: el plan ya cuenta con lo que está para aplicar (las que van a la papelera no están y las que quedan tienen su lugar). Con los temas
 * de hoy, el disco al que todavía le falta aplicar los repetidos ya elegidos también espera: si no, se mudaba sin los que van a tomar su lugar.
 */
export function esperas(db: Db, plan: OrganizePlan, rows: TagRow[], c: ComoVa, futuro: boolean): OrganizePlan['esperan'] {
  const heredados = lugaresHeredados(db), off = apagados(db)
  const seVan = new Set(futuro ? [] : propuestas(db, 'papelera').filter((p) => !p.error && !off.has(claveProp(p.fileId, 'papelera'))).map((p) => p.fileId))
  const dejan = new Set(futuro ? [] : [...heredados.values()].map((h) => h.sale)) // las que le dejan su lugar en el disco a la que queda
  const si = aceptados(db), van = new Map(plan.moves.map((m) => [m.fileId, m])), choque = new Set<number>()
  // lo que se resuelve solo al aplicar los repetidos → la copia que se va. `pregunta`: choca además con otra, y eso sí se contesta
  const deCopia = new Map<number, number>([...seVan].map((id) => [id, id])), pregunta = new Set<number>()
  for (const x of plan.clashes ?? []) {
    if (si.has(x.fileId) || (x.conId != null && si.has(x.conId))) continue
    const los = x.conId != null && van.has(x.conId) ? [x.fileId, x.conId] : [x.fileId]
    const seVa = seVan.has(x.fileId) ? x.fileId : x.conId != null && seVan.has(x.conId) ? x.conId : null
    for (const id of los) { choque.add(id); if (seVa == null) pregunta.add(id); else if (!deCopia.has(id)) deCopia.set(id, seVa) }
  }
  // a cuáles les falta una respuesta. Un stem de otro programa y lo que dijo «dejarlo así» no preguntan nada
  const dejados = dejadosDe(db, 'nombres')
  const faltan = new Set([...choque, ...plan.skipped.filter((s) => s.motivo === 'espera' || ((s.motivo === 'sinTags' || s.motivo === 'mismosTags') && !dejados.has(s.fileId) && !stemsDe(s.rel))).map((s) => s.fileId)])
  if (!faltan.size && !dejan.size) return undefined
  // la copia que ocupa el lugar de otra espera con ese disco, no con la carpeta donde está suelta (core/heredar.ts)
  const donde = (r: TagRow) => (futuro ? heredados.get(r.id)?.to : undefined) ?? r.rel
  const de = (r: TagRow) => `${r.rootId}|${dir(donde(r))}|${loose(r.album ?? '')}`
  const porDisco = new Map<string, TagRow[]>()
  for (const r of rows) if (r.album?.trim() && loose(r.album)) { const k = de(r), l = porDisco.get(k); if (l) l.push(r); else porDisco.set(k, [r]) }
  // los lugares que ya tienen su tema y no se van
  const quietos = new Set(rows.filter((r) => !van.has(r.id) && !faltan.has(r.id)).map((r) => `${r.rootId}|${clave(r.rel)}`))
  const discos: DiscoEnEspera[] = []
  for (const rs of porDisco.values()) {
    const traban = rs.filter((r) => {
      if (!faltan.has(r.id)) return false
      const a = c.pide(r)
      return !a || (dir(clave(a)) !== dir(clave(r.rel)) && !quietos.has(`${r.rootId}|${clave(a)}`))
    })
    const aplicar = rs.filter((r) => dejan.has(r.id))
    if (!traban.length && !aplicar.length) continue
    // dos discos que se llaman igual («Grandes éxitos») en una misma carpeta son dos: el de otro artista no espera
    const porArtista = new Map<string, TagRow[]>()
    for (const r of rs) {
      const m = van.get(r.id)
      if (!m || choque.has(r.id) || c.suelto(r) || dir(clave(m.to)) === dir(clave(donde(r)))) continue
      const a = c.artista(r), l = porArtista.get(a); if (l) l.push(r); else porArtista.set(a, [r])
    }
    for (const [a, esperan] of porArtista) {
      const suyo = (r: TagRow) => { const u = usable(r); return !(u.artist || u.albumArtist) || c.artista(r) === a }
      const suyos = traban.filter(suyo), contestar = suyos.filter((r) => pregunta.has(r.id) || !deCopia.has(r.id)), porChoque = (rs: TagRow[]) => (rs.length && rs.every((r) => choque.has(r.id)) ? { porChoque: true as const } : {})
      const carpeta = dir(donde(esperan[0])), d = { disco: esperan[0].album!.trim(), carpeta: carpeta === '.' ? '' : carpeta, ids: esperan.map((r) => r.id) }
      // primero lo que hay que contestar; si no hay nada, falta aplicar los repetidos ya elegidos
      if (contestar.length) { discos.push({ ...d, faltan: contestar.length, ...porChoque(contestar) }); continue }
      const copias = new Set([...suyos, ...aplicar.filter(suyo)].map((r) => deCopia.get(r.id) ?? r.id))
      if (copias.size) discos.push({ ...d, faltan: copias.size, porRepetidos: suyos.length ? 'choque' : 'lugar', ...porChoque(suyos) })
    }
  }
  return choque.size || discos.length ? { choque: [...choque], discos } : undefined
}
