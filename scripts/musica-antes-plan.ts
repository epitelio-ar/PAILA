// El plan para rearmar la Música como estaba antes de PAILA (pedido del autor, 08/12/2026), sin tocar ningún archivo: solo
// cuentas. Lo usa scripts/musica-antes.ts, que junta los datos (una COPIA de la base, la foto más vieja de la base, la carpeta
// a rearmar y dónde buscar lo que se borró) y después aplica el plan, solo dentro de D:\PAILA-trabajo\Música-antes-de-PAILA.
// La referencia es la foto de la base más vieja que hay (20/10/2026, antes de casi todo): cada tema que tenía, con su lugar,
// su tamaño y su fecha de antes de que PAILA le escribiera nada. Por cada uno se busca dónde está hoy (por su número en la
// base, que no cambia), en este orden: el original de un reemplazo, la papelera de PAILA, su lugar de hoy; y si no está en la
// carpeta, afuera (la copia vieja de la papelera, otras copias por nombre y tamaño). Lo que no tiene número (tapas sueltas,
// textos) vuelve siguiendo al revés los movimientos anotados. Lo que no estaba en la foto y trajo PAILA (Bandeja, NAPIA,
// reemplazos, separar voz, cover.jpg) sale. Los tags vuelven con el respaldo liviano, al revés y tanda por tanda (byte a
// byte); donde no hay respaldo, se reescriben los valores de antes. Test: tests/musica-antes.test.ts.

/** Un tema de la foto de antes: su número, su lugar, su tamaño y su fecha (ms). */
export interface Antes { id: number; rel: string; size: number; mtime: number }
/** Cómo está hoy en la base. */
export interface Hoy { rel: string; size: number; trashed: boolean; missing: boolean }
export interface Papelera { fileId: number; origRel: string; trashRel: string; at: string; size: number }
export interface Reemplazo { fileId: number; oldRel: string; oldTrashRel: string; oldSize: number; newRel: string; at: string }
export interface MovSinId { id: number; from: string; to: string }
/** Dónde encontrar afuera un archivo que ya no está en la carpeta: `src` (ruta completa) y cómo se lo encontró. */
export interface Hallazgo { src: string; como: string; size: number }

export interface Entrada {
  antes: Antes[]
  hoy: Map<number, Hoy>
  papelera: Papelera[]
  reemplazos: Reemplazo[]
  movSinId: MovSinId[]
  /** Archivos de la carpeta a rearmar hoy: ruta relativa → tamaño. */
  carpeta: Map<string, number>
  /** Números de la base por ruta de hoy (para saber qué es cada archivo). */
  idPorRuta: Map<string, number>
  /** Busca afuera: las rutas probables (en orden), el tamaño esperado y, si es un tema de la foto, cómo era antes de PAILA. */
  buscar: (rutas: string[], size: number, antes?: Antes) => Hallazgo | null
  /** Por qué rutas pasó cada tema (de la más nueva a la más vieja): dónde puede haber quedado una copia vieja. */
  historia: Map<number, string[]>
  /** Lo que PAILA puso y tiene que salir aunque no tenga número (cover.jpg, carpetas de PAILA). */
  dePaila: (rel: string) => string | null
  /** Tapas sueltas (cover.jpg, Folder.jpg) que PAILA pisó y guardó enteras: la ruta de cuando las pisó → la copia guardada. */
  copias: Map<string, string>
  /** Dónde apareció por primera vez cada tema que no estaba en la foto (antes de que PAILA lo moviera). */
  origen: Map<number, string>
}

export type Op =
  | { tipo: 'mover'; from: string; to: string; id: number | null; por: string }
  | { tipo: 'traer'; src: string; to: string; id: number | null; por: string; size: number }
  | { tipo: 'sacar'; rel: string; por: string }

export interface Plan {
  ops: Op[]
  /** Por tema de la foto: dónde termina y hasta cuándo vale su historia de tags (fin = cuándo dejó de ser este archivo). */
  temas: { id: number; rel: string; fin: string | null; mtime: number; size: number }[]
  faltan: { id: number | null; rel: string; por: string }[]
  choques: { to: string; quienes: string[] }[]
  /** Archivos que no estaban en la foto y nadie sabe de dónde vinieron (no se tocan: van al informe). */
  sinRastro: string[]
}

const isTrash = (rel: string) => /^_PAILA\//i.test(rel)
/** Las carpetas que arma PAILA: bajadas de NAPIA, listas pegadas, la Bandeja, separar voz. (Biblioteca no: ahí se mira el origen.) */
export const carpetaDePaila = (rel: string) => /^(PAILA - [^/]+|Lista pegada [^/]+|Recibidos|Stems \(PAILA\))(\/|$)/i.test(rel)
const key = (rel: string) => rel.normalize('NFC').toLowerCase()

export function armarPlan(e: Entrada): Plan {
  const ops: Op[] = [], faltan: Plan['faltan'] = [], temas: Plan['temas'] = []
  const usados = new Set<string>() // rutas de la carpeta que ya tienen destino
  const reemplazoDe = new Map<number, Reemplazo>()
  for (const r of [...e.reemplazos].sort((a, b) => a.at.localeCompare(b.at))) if (!reemplazoDe.has(r.fileId)) reemplazoDe.set(r.fileId, r)
  const papeleraDe = new Map<number, Papelera>()
  for (const p of [...e.papelera].sort((a, b) => a.at.localeCompare(b.at))) papeleraDe.set(p.fileId, p) // la última

  const enCarpeta = new Map([...e.carpeta].map(([rel, size]) => [key(rel), { rel, size }]))
  const desde = (src: string, to: string, id: number | null, por: string, size: number, afuera: string[], antes?: Antes) => {
    const hay = enCarpeta.get(key(src))
    if (hay && !usados.has(key(src)) && (size < 0 || hay.size === size)) {
      usados.add(key(src))
      if (hay.rel !== to) ops.push({ tipo: 'mover', from: hay.rel, to, id, por })
      return true
    }
    const h = e.buscar([...new Set([...afuera, ...(id != null ? e.historia.get(id) ?? [] : [])])], size, antes)
    if (h) { ops.push({ tipo: 'traer', src: h.src, to, id, por: `${por} · ${h.como}`, size: h.size }); return true }
    faltan.push({ id, rel: to, por })
    return false
  }

  const ids = new Set<number>()
  for (const a of e.antes) {
    ids.add(a.id)
    const h = e.hoy.get(a.id), rep = reemplazoDe.get(a.id), pap = papeleraDe.get(a.id)
    let fin: string | null = null
    if (rep) {
      fin = rep.at
      desde(rep.oldTrashRel, a.rel, a.id, 'original de un reemplazo', rep.oldSize, [rep.oldTrashRel, rep.oldRel], a)
    } else if (pap && h?.trashed) {
      fin = pap.at
      desde(pap.trashRel, a.rel, a.id, 'papelera', pap.size, [pap.trashRel, pap.origRel, h.rel], a)
    } else if (h && !h.missing && !h.trashed) {
      if (!desde(h.rel, a.rel, a.id, 'movido', -1, [h.rel], a)) continue
    } else {
      desde(h?.rel ?? a.rel, a.rel, a.id, 'perdido', h?.size ?? a.size, [h?.rel ?? a.rel, a.rel], a)
    }
    temas.push({ id: a.id, rel: a.rel, fin, mtime: a.mtime, size: a.size })
  }

  // lo que no tiene número: los movimientos anotados, al revés (origen → dónde terminó)
  const dondeEsta = new Map<string, string>(), origenDe = new Map<string, string>()
  for (const m of [...e.movSinId].sort((a, b) => a.id - b.id)) {
    const o = origenDe.get(key(m.from)) ?? m.from
    origenDe.delete(key(m.from))
    dondeEsta.set(o, m.to)
    origenDe.set(key(m.to), o)
  }
  const pisadas = new Map([...e.copias].map(([rel, src]) => [key(rel), src]))
  for (const [o, c] of dondeEsta) {
    if (usados.has(key(c))) continue
    const copia = pisadas.get(key(c))
    if (copia) { // la tapa de antes, entera, desde el respaldo; la que puso PAILA sale
      usados.add(key(c))
      ops.push({ tipo: 'sacar', rel: c, por: 'tapa que pisó PAILA' }, { tipo: 'traer', src: copia, to: o, id: null, por: 'tapa de antes · respaldo liviano', size: -1 })
      continue
    }
    // Biblioteca y las carpetas de PAILA no existían antes: lo que "vuelve" ahí lo había puesto PAILA (un cover.jpg que Ordenar movió)
    if (/^Biblioteca\//i.test(o) || carpetaDePaila(o)) {
      if (enCarpeta.has(key(c))) { usados.add(key(c)); ops.push({ tipo: 'sacar', rel: enCarpeta.get(key(c))!.rel, por: 'cover.jpg que puso PAILA' }) }
      continue
    }
    if (key(o) === key(c)) continue
    desde(c, o, null, isTrash(c) ? 'limpieza (no era música)' : 'movido sin número', -1, [c])
  }
  for (const [rel, src] of e.copias) { // una tapa pisada que no se había movido: vuelve la de antes en el mismo lugar
    if (usados.has(key(rel)) || !enCarpeta.has(key(rel))) continue
    usados.add(key(rel))
    ops.push({ tipo: 'sacar', rel, por: 'tapa que pisó PAILA' }, { tipo: 'traer', src, to: rel, id: null, por: 'tapa de antes · respaldo liviano', size: -1 })
  }

  // lo que sobra en la carpeta: lo que trajo PAILA sale; lo demás se informa
  const sinRastro: string[] = []
  for (const rel of e.carpeta.keys()) {
    if (usados.has(key(rel)) || isTrash(rel)) continue
    const id = e.idPorRuta.get(key(rel))
    const paila = e.dePaila(rel)
    if (paila) { ops.push({ tipo: 'sacar', rel, por: paila }); continue }
    if (id != null && !ids.has(id)) {
      const o = e.origen.get(id) ?? rel
      // en Biblioteca (la carpeta que arma Ordenar) nada entra solo: si apareció ahí, lo puso PAILA
      if (carpetaDePaila(o) || carpetaDePaila(rel) || /^Biblioteca\//i.test(o)) ops.push({ tipo: 'sacar', rel, por: 'bajado por NAPIA (carpeta de PAILA)' })
      else if (key(o) !== key(rel)) { usados.add(key(rel)); ops.push({ tipo: 'mover', from: rel, to: o, id, por: 'agregado después, fuera de PAILA: vuelve a donde estaba' }) }
      else sinRastro.push(rel)
      continue
    }
    if (id == null && carpetaDePaila(rel)) { ops.push({ tipo: 'sacar', rel, por: 'carpeta de PAILA' }); continue }
    if (id != null && reemplazoDe.has(id)) { ops.push({ tipo: 'sacar', rel, por: 'versión nueva de un reemplazo' }); continue }
  }

  return { ops, temas, faltan, choques: choques(ops, e.carpeta, usados), sinRastro }
}

/** Dos cosas que quieren el mismo lugar, o un lugar ocupado por algo que se queda. */
function choques(ops: Op[], carpeta: Map<string, number>, usados: Set<string>): Plan['choques'] {
  const sale = new Set(ops.filter((o) => o.tipo === 'sacar').map((o) => key((o as { rel: string }).rel)))
  const destinos = new Map<string, string[]>()
  for (const o of ops) {
    if (o.tipo === 'sacar') continue
    const k = key(o.to)
    destinos.set(k, [...(destinos.get(k) ?? []), o.tipo === 'mover' ? o.from : o.src])
  }
  const out: Plan['choques'] = []
  const ocupado = new Set([...carpeta.keys()].map(key))
  for (const [k, quienes] of destinos) {
    const queda = ocupado.has(k) && !usados.has(k) && !sale.has(k)
    if (quienes.length > 1 || queda) out.push({ to: k, quienes: queda ? [...quienes, '(ya hay un archivo que se queda)'] : quienes })
  }
  return out
}

/** Cuántas operaciones de cada tipo y por qué (para la vista previa). */
export function resumen(p: Plan): Record<string, number> {
  const r: Record<string, number> = {}
  for (const o of p.ops) { const k = `${o.tipo} · ${o.por.split(' · ')[0]}`; r[k] = (r[k] ?? 0) + 1 }
  for (const o of p.ops) if (o.tipo === 'traer') { const k = `traer desde · ${o.por.split(' · ')[1] ?? '?'}`; r[k] = (r[k] ?? 0) + 1 }
  r['faltan'] = p.faltan.length; r['choques'] = p.choques.length; r['sin rastro (se quedan)'] = p.sinRastro.length
  return r
}
