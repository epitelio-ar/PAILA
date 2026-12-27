// Lo destildado en Ordenar (MASTERPLAN-5, etapa 3): un cambio que la persona no quiere ahora sigue en la lista, a la vista y sin
// tildar, en vez de desaparecer. Aplicar lo saltea (core/aplicar.ts), la carpeta de cada tema se calcula sin eso
// (core/organizer-futuro.ts) y volver a tildarlo no pide buscar de nuevo. Vive en la tabla `revision_apagados`.
// Y lo elegido a mano en otra pantalla (tabla `elegido_a_mano`): es lo que la barra de arriba ofrece como «Para aplicar». Las dos
// marcas duran distinto a propósito. Un destilde de más no aplica nada: se guarda por tema y dato, y sobrevive a que la propuesta
// salga y vuelva. Un «elegido» de más manda a aplicar algo que nadie eligió: vale solo para la propuesta concreta que se eligió.
import type { Db } from './db'

/** Un cambio de tags o de tapa (Cambios pendientes): "c|tema|campo". */
export const claveCambio = (fileId: number, field: string) => `c|${fileId}|${field}`
/** Algo que va a la papelera o se mueve (core/propuestas.ts): "p|tema|tipo". */
export const claveProp = (fileId: number, tipo: string) => `p|${fileId}|${tipo}`

/** Para filtrar en SQL: `alias` es la tabla con file_id y field (pending_changes) o file_id y tipo (propuestas). */
export const sinApagarCambio = (alias: string) => `NOT EXISTS (SELECT 1 FROM revision_apagados ra WHERE ra.clave = 'c|' || ${alias}.file_id || '|' || ${alias}.field)`
export const sinApagarProp = (alias: string) => `NOT EXISTS (SELECT 1 FROM revision_apagados ra WHERE ra.clave = 'p|' || ${alias}.file_id || '|' || ${alias}.tipo)`

export function apagados(db: Db): Set<string> {
  return new Set((db.prepare('SELECT clave FROM revision_apagados').all() as { clave: string }[]).map((r) => r.clave))
}

/** Destilda (o vuelve a tildar, con `si` = false) esas claves. */
export function apagar(db: Db, claves: string[], si = true) {
  const poner = db.prepare('INSERT INTO revision_apagados (clave, at) VALUES (?, ?) ON CONFLICT (clave) DO NOTHING')
  const sacar = db.prepare('DELETE FROM revision_apagados WHERE clave = ?')
  const at = new Date().toISOString()
  db.exec('BEGIN')
  try {
    for (const k of claves) if (si) poner.run(k, at); else sacar.run(k)
    db.exec('COMMIT')
  } catch (e) { db.exec('ROLLBACK'); throw e }
}

/**
 * Lo destildado que ya no está en ninguna lista (se aplicó por otro lado, se descartó): sale, para que no se junte basura. Se corre
 * al final del armado, después de volver a proponer: lo que PAILA propone de nuevo sigue destildado. Lo elegido a mano no pasa por
 * acá: esa marca se va sola con su propuesta (abajo).
 */
export function limpiarApagados(db: Db) {
  db.exec(`DELETE FROM revision_apagados WHERE
    NOT EXISTS (SELECT 1 FROM pending_changes p WHERE revision_apagados.clave = 'c|' || p.file_id || '|' || p.field) AND
    NOT EXISTS (SELECT 1 FROM propuestas p WHERE revision_apagados.clave = 'p|' || p.file_id || '|' || p.tipo)`)
}

/** Lo que dice una propuesta: adónde va y qué lleva (la copia que se queda, el «(2)» aceptado). Si cambia, es otra propuesta. La versión de esa
 * copia (`$.queda`, core/propuestas.ts) no es algo que diga: cambia cuando PAILA le escribe un tag. */
const dice = (alias: string) => `COALESCE(${alias}.despues, '') || '|' || COALESCE(CASE WHEN ${alias}.tipo = 'papelera' THEN json_remove(${alias}.dato, '$.queda') ELSE ${alias}.dato END, '')`

/**
 * Lo que la persona eligió a mano en otra pantalla (lo anota `sumadoAMano`). Lo demás de lo que muestra Ordenar lo armó PAILA sola
 * al entrar ahí: nadie lo eligió, y la barra de arriba no lo ofrece como «Para aplicar» (core/aplicar.ts lo marca `sola`).
 *
 * La marca está atada a la propuesta concreta (tabla `elegido_a_mano`): apunta a su renglón, así que se borra con él (descartada,
 * sacada de la lista, aplicada, el tema ya no está), y guarda lo que decía cuando se eligió: si PAILA la pisa con otra cosa, deja
 * de valer. Antes iba suelta, por tema y tipo (`revision_a_mano`), y una marca vieja hacía pasar por elegido lo que PAILA volvía
 * a proponer sola: 7 repetidos descartados aparecieron en todas las pantallas como «Para aplicar» (23/12).
 */
export function aMano(db: Db): Set<string> {
  return new Set((db.prepare(`SELECT 'p|' || p.file_id || '|' || p.tipo AS clave FROM elegido_a_mano e JOIN propuestas p ON p.id = e.propuesta WHERE e.valor IS ${dice('p')}
    UNION ALL SELECT 'c|' || c.file_id || '|' || c.field FROM elegido_a_mano e JOIN pending_changes c ON c.id = e.cambio WHERE e.valor IS c.after`).all() as { clave: string }[]).map((r) => r.clave))
}

/**
 * ¿Ese renglón lo armó PAILA sola? Nadie lo eligió a mano (`mano` = `aMano(db)`): la barra de arriba no lo aplica, se revisa y se
 * aplica en Ordenar. Una sola cuenta para la lista (core/aplicar.ts), la pantalla de Ordenar (core/revision.ts), la vista previa de
 * Organizar (core/organizer-futuro.ts) y Discos y tapas (core/covers-guardadas.ts): así no pueden decir cosas distintas.
 *
 * Se decide por quién lo puso, no por qué dato es. Antes valía solo para una lista de datos «de Ordenar» (nombres, tapas, papelera,
 * mover) y lo demás pasaba siempre por elegido: Ordenar empezó a proponer borrar el BPM y el tono imposibles, que no estaban en esa
 * lista, y la barra de arriba los sumó a «Para aplicar» con solo entrar a Ordenar (16 → 25; E206, 24/12). Así, un dato nuevo que
 * proponga Ordenar queda del lado seguro sin tocar nada; y una pantalla que suma algo elegido tiene que anotarlo (`sumadoAMano`):
 * si se olvida, aparece en Ordenar como propuesta, no se aplica sin verse (tests/barra-elegido.test.ts).
 */
export const armadoSola = (mano: ReadonlySet<string>, clave: string) => !mano.has(clave)

/**
 * PAILA acaba de escribir esa propuesta (o ese cambio de tags): si ya no dice lo que la persona eligió, la marca se va en el
 * momento. Así no vuelve si más adelante coincide de nuevo. Lo llaman los dos lugares que escriben (core/propuestas.ts, `guardar`,
 * y core/changes-meta.ts, `saveRow`); volver a proponer lo mismo no la toca.
 */
export function soltarSiCambio(db: Db, que: { fileId: number; tipo: string } | { fileId: number; field: string }) {
  // por el renglón (su índice), no recorriendo las marcas: Ordenar vuelve a anotar cientos de movimientos cada vez que se rearma
  if ('tipo' in que) db.prepare(`DELETE FROM elegido_a_mano WHERE propuesta = (SELECT p.id FROM propuestas p WHERE p.file_id = ? AND p.tipo = ?)
    AND valor IS NOT (SELECT ${dice('p')} FROM propuestas p WHERE p.file_id = ? AND p.tipo = ?)`).run(que.fileId, que.tipo, que.fileId, que.tipo)
  else db.prepare(`DELETE FROM elegido_a_mano WHERE cambio = (SELECT c.id FROM pending_changes c WHERE c.file_id = ? AND c.field = ?)
    AND valor IS NOT (SELECT c.after FROM pending_changes c WHERE c.file_id = ? AND c.field = ?)`).run(que.fileId, que.field, que.fileId, que.field)
}

/**
 * Lo que la persona suma a mano desde otra pantalla (Duplicados, Organizar, la ficha, Arreglar nombres…) vuelve a quedar tildado
 * aunque lo hubiera destildado en Ordenar: sin esto la pantalla decía "quedó para aplicar" y Aplicar lo salteaba (auditoría del
 * 09/12). Lo que arma Ordenar sola no pasa por acá: ahí lo destildado sigue destildado. Y queda anotado como elegido a mano (`aMano`).
 *
 * Se llama después de sumarlo, y con lo que de verdad quedó en la lista: la marca se pone sobre el renglón que hay, con lo que
 * dice ahora. De lo que no quedó (el valor era el que ya tenía, el tema está en la papelera) no se anota nada: no hay marca que
 * pueda quedar esperando a una propuesta futura.
 */
export function sumadoAMano(db: Db, que: { papelera?: number[]; mover?: number[]; cambios?: { id: number; field: string }[] }) {
  const props = [...(que.papelera ?? []).map((id) => [id, 'papelera'] as const), ...(que.mover ?? []).map((id) => [id, 'mover'] as const)]
  const cambios = que.cambios ?? []
  if (!props.length && !cambios.length) return
  apagar(db, [...props.map(([id, tipo]) => claveProp(id, tipo)), ...cambios.map((c) => claveCambio(c.id, c.field))], false)
  // (el WHERE va siempre: sin él, SQLite lee el ON CONFLICT como parte del SELECT)
  const prop = db.prepare(`INSERT INTO elegido_a_mano (propuesta, valor, at) SELECT p.id, ${dice('p')}, ? FROM propuestas p WHERE p.file_id = ? AND p.tipo = ?
    ON CONFLICT (propuesta) DO UPDATE SET valor = excluded.valor, at = excluded.at`)
  const cambio = db.prepare(`INSERT INTO elegido_a_mano (cambio, valor, at) SELECT c.id, c.after, ? FROM pending_changes c WHERE c.file_id = ? AND c.field = ?
    ON CONFLICT (cambio) DO UPDATE SET valor = excluded.valor, at = excluded.at`)
  const at = new Date().toISOString()
  db.exec('BEGIN')
  try {
    for (const [id, tipo] of props) prop.run(at, id, tipo)
    for (const c of cambios) cambio.run(at, c.id, c.field)
    db.exec('COMMIT')
  } catch (e) { db.exec('ROLLBACK'); throw e }
}
