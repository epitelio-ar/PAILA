// Las propuestas guardadas (MASTERPLAN-5, 3.2 y etapa 2): lo que PAILA propone mandar a la papelera o mover queda en la base (tabla
// `propuestas`), no en la pantalla, con la versión del archivo que se miró (tamaño y fecha). Salís y volvés, y sigue ahí. Al aplicar
// (core/aplicar.ts), si el archivo cambió desde entonces, esa propuesta no se aplica y vuelve a la revisión con el motivo (riesgo 2).
// También guarda lo que encontró una búsqueda larga (los grupos de repetidos, las tapas) en `resultados`, para mostrarlo de nuevo.
import fs from 'node:fs'
import type { Db } from './db'
import { soltarSiCambio } from './revision-apagados'
import { CRITERIO } from './identidad/politica'
import { enDiscoAusente } from './la-que-queda'
import { guardarAjuste, leerAjuste } from './datos/ajustes'
import type { PlannedMove } from '@paila/shared/types'
import { enEsteIdioma, textos } from '@paila/shared/idioma'

export const T = textos({
  cambio: {
    es: 'El archivo cambió desde que PAILA lo miró (lo editaste o lo reemplazaste): no se tocó. Volvé a mirarlo',
    en: 'The file changed since PAILA looked at it (you edited or replaced it): it was left alone. Look at it again',
  },
  noEsta: { es: 'El archivo ya no está donde PAILA lo vio', en: "The file isn't where PAILA saw it anymore" },
})

/** 'papelera' = va a la papelera de PAILA (un repetido); 'mover' = cambia de carpeta o de nombre (Organizar); 'reemplazo' = una copia
 * mejor que llegó a la Bandeja toma su lugar (Sonido, MASTERPLAN-5 etapa 5: core/sonido-reemplazos.ts). */
export type TipoPropuesta = 'papelera' | 'mover' | 'reemplazo'
/** Lo que lleva cada una: en la papelera, la copia que se queda; al mover, la carpeta de música y el "(2)" aceptado a propósito. */
/** Al reemplazar: el archivo que llegó (en la Bandeja) y cómo es, en palabras. */
export interface DatoPropuesta { kept?: number | null; motivo?: string; /** con qué criterio de repetidos se propuso (core/identidad/politica.ts) */ criterio?: number; rootId?: number; choque?: string; archivo?: string; frase?: string }
/** El tamaño y la fecha de un archivo: con otra versión, es otro archivo (lo editaste, lo cortaste, hay otro en su lugar). */
export interface Version { size: number; mtime: number }
export interface Propuesta {
  id: number; tipo: TipoPropuesta; fileId: number
  /** Dónde está hoy el tema. */
  rel: string
  /** Dónde estaba al proponerlo, y adónde va (al mover). */
  antes: string; despues: string | null
  dato: DatoPropuesta; size: number | null; mtime: number | null
  /** En la papelera: cómo era la copia que se queda cuando se propuso (core/la-que-queda.ts). Sin ella: `null` si no se sabe, `undefined` si no se queda ninguna. */
  queda?: Version | null
  /** Por qué no se pudo aplicar la última vez (vuelve a la revisión: "Aplicar todo" ya no la incluye). */
  error: string | null
}

/**
 * La versión de la que se queda viaja adentro de `dato` (`$.queda`), aparte de lo que la propuesta DICE: que PAILA le escriba un tag a esa
 * copia no la hace otra propuesta (ni la huella de lo que se vio, core/lista-vista.ts, ni lo elegido a mano, core/revision-apagados.ts).
 */
export function leerDato(json: string | null): { dato: DatoPropuesta; queda?: Version | null } {
  const { queda, ...dato } = json ? (JSON.parse(json) as DatoPropuesta & { queda?: Version }) : {}
  return dato.kept == null ? { dato } : { dato, queda: queda ?? null }
}

const ahora = () => new Date().toISOString()

/** Escribe la propuesta de ese tema. false si no quedó en la lista: el tema no está en la base o ya está en la papelera. */
function guardar(db: Db, tipo: TipoPropuesta, fileId: number, despues: string | null, dato: DatoPropuesta & { queda?: Version }): boolean {
  // el "antes" y la versión salen de cómo está el tema en la base (lo que PAILA miró), no de lo que diga la pantalla
  const r = db.prepare(`INSERT INTO propuestas (tipo, file_id, antes, despues, dato, size, mtime, error, creada)
    SELECT ?, id, rel_path, ?, ?, size, mtime, NULL, ? FROM files WHERE id = ? AND trashed_at IS NULL
    ON CONFLICT (file_id, tipo) DO UPDATE SET antes = excluded.antes, despues = excluded.despues, dato = excluded.dato,
      size = excluded.size, mtime = excluded.mtime, error = NULL, creada = excluded.creada`).run(tipo, despues, JSON.stringify(dato), ahora(), fileId)
  // si pisó una propuesta que la persona había elegido y ahora dice otra cosa (otro lugar, otra copia que se queda), ya no es la elegida
  soltarSiCambio(db, { fileId, tipo })
  return Number(r.changes) > 0
}

function enTransaccion(db: Db, f: () => void) {
  db.exec('BEGIN')
  try { f(); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e }
}

/**
 * Suma repetidos a lo que vas a aplicar: cada uno con la copia que se queda (sus playlists pasan a ella). Si después elegís otra copia
 * del mismo grupo, se vuelve a llamar con lo nuevo: `grupo` saca primero lo anterior de esos temas.
 * Devuelve los temas que de verdad quedaron en la lista (no la copia que se queda, ni un tema que ya no está): es lo que la pantalla
 * anota como elegido a mano (core/revision-apagados.ts, `sumadoAMano`). Anotar todo lo pedido marcaba como elegida una propuesta
 * que PAILA tenía de antes para un tema que el pedido no sumó (revisión de E199).
 */
export function proponerPapelera(db: Db, items: { id: number; kept: number | null }[], motivo: string, grupo: number[] = []): number[] {
  const entraron: number[] = []
  enTransaccion(db, () => {
    const sacar = db.prepare("DELETE FROM propuestas WHERE tipo = 'papelera' AND file_id = ?")
    const version = db.prepare('SELECT size, mtime FROM files WHERE id = ?'), de = (id: number | null) => (id == null ? undefined : version.get(id) as unknown as Version | undefined)
    for (const id of grupo) sacar.run(id)
    for (const it of items) {
      const queda = de(it.kept)
      if (it.id !== it.kept && guardar(db, 'papelera', it.id, null, { kept: it.kept, motivo, criterio: CRITERIO, ...(queda ? { queda: { size: queda.size, mtime: queda.mtime } } : {}) })) entraron.push(it.id)
    }
  })
  return entraron
}

/**
 * Suma lo que mueve Organizar. Los que chocan con otro solo entran si la persona aceptó el "(2)" (`choque`): nunca en silencio.
 * Devuelve los temas que de verdad quedaron en la lista, como `proponerPapelera`.
 */
export function proponerMover(db: Db, moves: (PlannedMove & { choque?: string })[]): number[] {
  const entraron: number[] = []
  enTransaccion(db, () => { for (const m of moves) if (guardar(db, 'mover', m.fileId, m.to, { rootId: m.rootId, ...(m.choque ? { choque: m.choque } : {}) })) entraron.push(m.fileId) })
  return entraron
}

/**
 * Las copias mejores que llegaron a la Bandeja (Sonido): `items` es todo lo que hoy se puede reemplazar. Las nuevas se suman, las que ya
 * estaban con el mismo archivo quedan como están (con su motivo, si fallaron) y las que ya no están en `items` salen. Devuelve cuántas hay.
 */
export function proponerReemplazos(db: Db, items: { fileId: number; archivo: string; despues: string; frase: string }[]): number {
  const hoy = new Map(propuestas(db, 'reemplazo').map((p) => [p.fileId, p]))
  const nuevos = new Set(items.map((i) => i.fileId))
  enTransaccion(db, () => {
    for (const p of hoy.values()) if (!nuevos.has(p.fileId)) db.prepare('DELETE FROM propuestas WHERE id = ?').run(p.id)
    for (const i of items) if (hoy.get(i.fileId)?.dato.archivo !== i.archivo) guardar(db, 'reemplazo', i.fileId, i.despues, { archivo: i.archivo, frase: i.frase })
  })
  return items.length
}

/**
 * ¿Sigue valiendo? Lo que se propuso para la papelera como repetido con otro criterio (o sin número: una versión anterior de PAILA,
 * también si se volvió a ella un rato y sumó cosas) ya no vale. LEER NO BORRA: quien lee (`propuestas`) lo saltea, y lo retira de la
 * base solo quien escribe (`retirarDeOtroCriterio`: al abrir PAILA y al guardar los grupos). El Inicio cuenta desde un hilo que abre
 * la base solo para leer (core/estadoworker.ts).
 */
const vigente = (p: { tipo: TipoPropuesta; dato: DatoPropuesta }) => !(p.tipo === 'papelera' && p.dato.motivo === 'Duplicados' && (p.dato.criterio ?? 0) !== CRITERIO) // idioma-ok: el motivo guardado

/**
 * Lo sumado antes de que PAILA anotara cómo era la que se queda: si su archivo no se volvió a leer desde entonces, es el de hoy. Si se
 * leyó de nuevo, cambió después de sumarla: queda con una versión que no es la de ningún archivo y Aplicar no saca la otra. Una vez, al abrir.
 */
export function anotarLaQueQueda(db: Db) {
  db.exec(`UPDATE propuestas SET dato = (SELECT json_set(propuestas.dato, '$.queda', CASE WHEN COALESCE(f.probed_at, '') <= propuestas.creada
      THEN json_object('size', f.size, 'mtime', f.mtime) ELSE json_object('size', -1, 'mtime', 0) END) FROM files f WHERE f.id = json_extract(propuestas.dato, '$.kept'))
    WHERE tipo = 'papelera' AND json_extract(dato, '$.queda') IS NULL AND json_extract(dato, '$.kept') IN (SELECT id FROM files)`)
}

const RETIRADAS = 'repetidos.retiradas'
/** Retira de la base lo que ya no vale (no toca ningún archivo) y anota cuántas fueron, para decirlo una vez (`avisoRetiradas`). */
export function retirarDeOtroCriterio(db: Db): number {
  const viejas = `FROM propuestas WHERE tipo = 'papelera' AND json_extract(dato, '$.motivo') = 'Duplicados' AND COALESCE(json_extract(dato, '$.criterio'), 0) <> ?` // idioma-ok: el motivo guardado
  if (!db.prepare(`SELECT 1 ${viejas} LIMIT 1`).get(CRITERIO)) return 0
  const n = Number(db.prepare(`DELETE ${viejas}`).run(CRITERIO).changes)
  if (n) guardarAjuste(db, RETIRADAS, String(n + (Number(leerAjuste(db, RETIRADAS)) || 0)))
  return n
}
/** Cuántas se retiraron desde la última vez que se avisó; al leerlo queda en cero (el aviso sale una sola vez). */
export function avisoRetiradas(db: Db): number {
  const n = Number(leerAjuste(db, RETIRADAS)) || 0
  if (n) guardarAjuste(db, RETIRADAS, '0')
  return n
}

/**
 * ¿Espera a que conectes un disco? Una copia que va a la papelera con la que se queda (o ella misma) en un disco que no está: no se
 * propone ni cuenta en ningún número, y vuelve sola al conectarlo (core/la-que-queda.ts). No se borra de la base. Igual si
 * alguna de las dos ya no está en tu música: Aplicar no la mandaría.
 */
export function esperanDisco(db: Db): (p: Pick<Propuesta, 'tipo' | 'fileId' | 'dato'>) => boolean {
  const enAusente = enDiscoAusente(db), esta = db.prepare('SELECT 1 FROM files WHERE id = ? AND COALESCE(trashed_at, missing_at, excluded_at) IS NULL')
  const falta = (id: number) => !esta.get(id) || enAusente(id)
  return (p) => p.tipo === 'papelera' && (p.dato.kept != null ? falta(p.dato.kept) || falta(p.fileId) : p.dato.motivo === 'Duplicados' && falta(p.fileId)) // idioma-ok: el motivo guardado
}

/**
 * Lo que está para aplicar (de un tipo, o todo), con dónde está hoy cada tema. El motivo guardado se lee en el idioma de ahora (E159).
 * `conEspera`: también lo que espera un disco, para que Aplicar diga cuál falta si lo pidieron antes de desconectarlo.
 */
export function propuestas(db: Db, tipo?: TipoPropuesta, conEspera = false): Propuesta[] {
  const espera = conEspera ? () => false : esperanDisco(db)
  return (db.prepare(`SELECT p.id, p.tipo, p.file_id AS fileId, f.rel_path AS rel, p.antes, p.despues, p.dato, p.size, p.mtime, p.error
    FROM propuestas p JOIN files f ON f.id = p.file_id ${tipo ? 'WHERE p.tipo = ?' : ''} ORDER BY p.tipo, f.rel_path`)
    .all(...(tipo ? [tipo] : [])) as unknown as (Omit<Propuesta, 'dato'> & { dato: string | null })[])
    .map((p) => ({ ...p, error: p.error && enEsteIdioma(p.error), ...leerDato(p.dato) })).filter((p) => vigente(p) && !espera(p))
}

/** Saca propuestas (por número, de esos temas, de un tipo, o todas): no toca ningún archivo. */
export function sacarPropuestas(db: Db, que: { ids?: number[]; fileIds?: number[]; tipo?: TipoPropuesta } = {}) {
  enTransaccion(db, () => {
    if (que.ids) { const st = db.prepare('DELETE FROM propuestas WHERE id = ?'); for (const id of que.ids) st.run(id) }
    else if (que.fileIds) {
      const st = db.prepare(`DELETE FROM propuestas WHERE file_id = ?${que.tipo ? ' AND tipo = ?' : ''}`)
      for (const id of que.fileIds) st.run(...(que.tipo ? [id, que.tipo] : [id]))
    } else if (que.tipo) db.prepare('DELETE FROM propuestas WHERE tipo = ?').run(que.tipo)
    else db.exec('DELETE FROM propuestas')
  })
}

/** Una propuesta que no se pudo aplicar: queda, aparte y con el motivo, para revisarla o sacarla. */
export function marcarFallada(db: Db, id: number, error: string) {
  db.prepare('UPDATE propuestas SET error = ? WHERE id = ?').run(error, id)
}
/** La persona la vuelve a elegir después de fallar: se prueba otra vez (si falla de nuevo, se vuelve a decir). */
export function olvidarFalla(db: Db, tipo: TipoPropuesta, fileIds: number[]) {
  const st = db.prepare('UPDATE propuestas SET error = NULL WHERE tipo = ? AND file_id = ?')
  for (const id of fileIds) st.run(tipo, id)
}

/**
 * ¿El archivo sigue siendo el que se miró? null si sí (o si no hay versión anotada); si no, el motivo. Con 2 s de margen en la fecha,
 * como el motor de operaciones (core/ops/checks.ts): algunos discos la guardan redondeada.
 */
export function cambioDesde(file: string | null, base: { size: number | null; mtime: number | null } | undefined): string | null {
  if (!base || base.size == null) return null
  let st: fs.Stats
  try { st = fs.statSync(file ?? '') } catch { return T.noEsta }
  return st.size !== base.size || (base.mtime != null && Math.abs(st.mtimeMs - base.mtime) > 2000) ? T.cambio : null
}

/**
 * Lo que PAILA misma acaba de escribir en un archivo (tags, tapa, un recorte) no es "un cambio de afuera": las demás propuestas de ese
 * tema pasan a la versión nueva, y también las de las copias que se van porque queda este. Lo llama core/changes-file.ts después de anotar
 * el tamaño y la fecha nuevos. Recortar y Reemplazar no pasan por acá: ahí cambia el sonido, y la que se queda ya no es la que se eligió.
 * `era`: la versión que PAILA conocía antes de escribir, con el mismo sonido (null: la había cambiado otro). La que se queda se da por la misma
 * solo si era esa: si se había cortado después de elegirla, ponerle un tag no la vuelve a dar por buena.
 */
export function reestampar(db: Db, fileId: number, era: { size: number | null; mtime: number | null } | null) {
  db.prepare('UPDATE pending_base SET size = (SELECT size FROM files WHERE id = ?), mtime = (SELECT mtime FROM files WHERE id = ?) WHERE file_id = ?').run(fileId, fileId, fileId)
  db.prepare('UPDATE propuestas SET size = (SELECT size FROM files WHERE id = ?), mtime = (SELECT mtime FROM files WHERE id = ?) WHERE file_id = ?').run(fileId, fileId, fileId)
  if (era?.size == null || era.mtime == null) return
  db.prepare(`UPDATE propuestas SET dato = (SELECT json_set(propuestas.dato, '$.queda', json_object('size', f.size, 'mtime', f.mtime)) FROM files f WHERE f.id = ?)
    WHERE tipo = 'papelera' AND json_extract(dato, '$.kept') = ? AND json_extract(dato, '$.queda.size') = ? AND ABS(json_extract(dato, '$.queda.mtime') - ?) <= 2000`).run(fileId, fileId, era.size, era.mtime)
}

/** Lo que encontró una búsqueda larga (los repetidos, las tapas), para mostrarlo de nuevo sin buscar otra vez. */
export function guardarResultado(db: Db, clave: string, datos: unknown) {
  db.prepare('INSERT INTO resultados (clave, datos, at) VALUES (?, ?, ?) ON CONFLICT (clave) DO UPDATE SET datos = excluded.datos, at = excluded.at')
    .run(clave, JSON.stringify(datos), ahora())
}
export function leerResultado<T>(db: Db, clave: string): { datos: T; at: string } | null {
  const r = db.prepare('SELECT datos, at FROM resultados WHERE clave = ?').get(clave) as { datos: string; at: string } | undefined
  try { return r ? { datos: JSON.parse(r.datos) as T, at: r.at } : null } catch { return null }
}
