// "Dejar como está" por tema (MASTERPLAN-5, 3.1): lo que la persona decide no tocar en una parte del estado de la colección
// (core/estado.ts) no vuelve a contar ni a aparecer. Vive en la base (tabla dejar_como_esta), así que viaja con "Pasar a otra compu".
// También guarda la regla de carpetas elegida, con la que se cuenta "fuera de su carpeta".
import { anotarFalla } from './fallas'
import { visible, type Db } from './db'
import { DEFAULT_RULE } from './organizer' // se usa al llamar: el ciclo con organizer.ts no molesta
import { GRUPOS_ESTADO, type FilaEstado, type GrupoEstado, type OrganizeOptions } from '@paila/shared/types'
import { guardarAjuste, hayAjuste, leerAjuste } from './datos/ajustes'
import { soltarDejados } from './repetidos-dicho'
import { isPlaceholder } from '@paila/shared/relleno'

/** Los temas que la persona dejó como están en esa parte. */
export function dejadosDe(db: Db, grupo: GrupoEstado): Set<number> {
  return new Set((db.prepare('SELECT file_id AS id FROM dejar_como_esta WHERE grupo = ?').all(grupo) as { id: number }[]).map((r) => r.id))
}

/** Marca (o desmarca, con `si` = false) esos temas como "dejar como está" en esa parte. 'todos' con `si` = false: vuelven todos. */
export function dejarComoEsta(db: Db, grupo: GrupoEstado, ids: number[] | 'todos', si = true) {
  if (!GRUPOS_ESTADO.includes(grupo)) throw new Error(`Parte desconocida: ${grupo}`)
  if (ids === 'todos') { if (!si) db.prepare('DELETE FROM dejar_como_esta WHERE grupo = ?').run(grupo); return }
  const poner = db.prepare('INSERT INTO dejar_como_esta (file_id, grupo, at) VALUES (?, ?, ?) ON CONFLICT (file_id, grupo) DO NOTHING')
  const sacar = db.prepare('DELETE FROM dejar_como_esta WHERE file_id = ? AND grupo = ?')
  const at = new Date().toISOString()
  db.exec('BEGIN')
  try {
    for (const id of ids) if (si) poner.run(id, grupo, at); else sacar.run(id, grupo)
    db.exec('COMMIT')
  } catch (e) { db.exec('ROLLBACK'); throw e }
  if (grupo === 'repetidos' && si) soltarDejados(db, ids)
}

/**
 * «Dejar como está» una propuesta de Nombres y tags (`tidy:keep`): el tema cuenta como dejado en «nombres» solo si lo que se deja
 * es un nombre que ya tenía. Decir que no a un artista o título propuesto para un tema que no tiene (o que tiene «[unknown]») no
 * quiere decir que esté bien así: seguía sin nombre y ya no aparecía en ningún lado, ni en «¿De quién es?» (repaso del 15/12: «la
 * reina momo», «Ryuichi RIP» y otros 6 dejados el 05/12). `reset`: vuelven todos.
 */
export function dejarNombres(db: Db, items: { id: number; from: string | null }[], reset = false) {
  if (reset) return dejarComoEsta(db, 'nombres', 'todos', false)
  const sinNombre = new Set(items.filter((it) => !it.from?.trim() || isPlaceholder(it.from)).map((it) => it.id))
  dejarComoEsta(db, 'nombres', [...new Set(items.map((it) => it.id))].filter((id) => !sinNombre.has(id)))
}

/** Los que se dejaron como están en esa parte, del último al primero: para verlos y volverlos de a uno (E49, 15/12). */
export function listaDejados(db: Db, grupo: GrupoEstado): FilaEstado[] {
  if (!GRUPOS_ESTADO.includes(grupo)) throw new Error(`Parte desconocida: ${grupo}`)
  const rs = db.prepare(`SELECT f.id, f.rel_path AS rel, f.artist, f.title, d.at FROM dejar_como_esta d JOIN files f ON f.id = d.file_id
    WHERE d.grupo = ? AND ${visible('f')} ORDER BY d.at DESC, f.rel_path LIMIT 300`).all(grupo) as { id: number; rel: string; artist: string | null; title: string | null; at: string }[]
  const sirve = (v: string | null) => (v?.trim() && !isPlaceholder(v) ? v.trim() : '')
  return rs.map((r) => {
    const a = sirve(r.artist), t = sirve(r.title)
    return { ids: [r.id], texto: a && t ? `${a} - ${t}` : r.rel.slice(r.rel.lastIndexOf('/') + 1), detalle: r.rel.includes('/') ? r.rel.slice(0, r.rel.lastIndexOf('/')) : undefined }
  })
}

const CLAVE_REGLA = 'organizar.regla'
export const hayRegla = (db: Db) => hayAjuste(db, CLAVE_REGLA)
/** La regla con que se ordenó la última vez (la anota Organizar al aplicar); si nunca se ordenó, la de fábrica. */
export function reglaElegida(db: Db): OrganizeOptions {
  const v = leerAjuste(db, CLAVE_REGLA)
  try { const o = v ? (JSON.parse(v) as OrganizeOptions) : null; if (o?.rule) return { rule: o.rule, dest: o.dest ?? '', ...(o.soloCarpetas ? { soloCarpetas: true } : {}) } } catch (e) { anotarFalla('leer la regla de carpetas guardada (se usa la de fábrica)', e) }
  return { rule: DEFAULT_RULE, dest: 'Biblioteca' } // idioma-ok: la carpeta que PAILA crea (no se traduce)
}
export function guardarRegla(db: Db, o: OrganizeOptions) {
  guardarAjuste(db, CLAVE_REGLA, JSON.stringify({ rule: o.rule, dest: o.dest, ...(o.soloCarpetas ? { soloCarpetas: true } : {}) }))
}
