// «¿Este análisis vale?» (core/queue.ts, `VIGENTE`). En la 1.2.0 el Inicio decía «faltan escuchar 35» y no había forma de verlos ni
// de que se escucharan: 33 eran samples (su análisis se guarda sin escucharlos, solo con el BPM del nombre) que después pasaron a
// Música, y la cola los veía al día; 2 habían fallado por falta de memoria y no se reintentaban nunca. Acá: un análisis hecho sin
// escuchar no vale para un tema que ahora se escucha, todas las cuentas usan lo mismo, lo que falló por algo del momento se
// reintenta una vez por motivo, y el Inicio separa lo que falta escuchar de lo que no se pudo.
import { describe, expect, it, vi } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { ANALYSIS_VERSION, pendingAnalysis, PENDING } from '@paila/core/queue'
import { pendientesNuevos } from '@paila/core/analisis-solo'
import { insights } from '@paila/core/insights'
import { reintentarLoDelMomento } from '@paila/core/analisis-reintento'
import { sinEscuchar } from '@paila/core/estado-escuchar'
import { errorLegible } from '@paila/core/analysis/errores.textos'
import { ponerIdioma } from '@paila/shared/idioma'
import { KINDS, type EstadoColeccion } from '@paila/shared/types'
import { renglones } from '../apps/paila/ui/src/Estado.lista'

const OOM = 'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory'
function base(): Db {
  const db = openDb(':memory:')
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  return db
}
const tema = (db: Db, id: number, kind: string, rel = `t${id}.mp3`) => db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title) VALUES (?, 1, ?, 10, 5, ?, 'mp3', ?, ?)").run(id, rel, kind, id === 3 ? null : `Artista ${id}`, id === 3 ? null : `Tema ${id}`)
/** Como guarda la cola: escuchado (con nota), sin escuchar (el de un sample) o con error. */
const analisis = (db: Db, id: number, como: 'escuchado' | 'sin escuchar' | { error: string }) => db.prepare('INSERT OR REPLACE INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade, error, bpm) VALUES (?, ?, 10, 5, ?, ?, ?, ?)')
  .run(id, ANALYSIS_VERSION, '2026-10-01', como === 'escuchado' ? 'A' : null, typeof como === 'object' ? como.error : null, como === 'sin escuchar' ? 128 : null)
const enCola = (db: Db) => (db.prepare(`SELECT f.id FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE ${PENDING} ORDER BY f.id`).all(ANALYSIS_VERSION) as { id: number }[]).map((r) => r.id)

describe('un análisis hecho sin escuchar no vale para un tema que ahora se escucha', () => {
  it('el sample que pasó a Música vuelve solo a la cola; el que sigue siendo sample, no; lo escuchado y lo que falló, tampoco', () => {
    const db = base()
    tema(db, 1, 'musica'); analisis(db, 1, 'escuchado')
    tema(db, 2, 'produccion'); analisis(db, 2, 'sin escuchar')
    tema(db, 3, 'produccion'); analisis(db, 3, 'sin escuchar')
    tema(db, 4, 'musica'); analisis(db, 4, { error: errorLegible(OOM) })
    expect(enCola(db)).toEqual([])
    db.prepare("UPDATE files SET kind = 'musica' WHERE id = 3").run() // cambió la regla de su carpeta (Library.reclassify)
    expect(enCola(db)).toEqual([3])
    expect(pendingAnalysis(db)).toBe(1)
    // y si vuelve a ser un sample, su análisis vuelve a alcanzar
    db.prepare("UPDATE files SET kind = 'produccion' WHERE id = 3").run()
    expect(pendingAnalysis(db)).toBe(0)
  })

  it('todas las cuentas dicen lo mismo: lo que falta según el resumen es lo que hay en la cola', () => {
    const db = base()
    for (let i = 1; i <= 6; i++) tema(db, i, 'musica')
    analisis(db, 1, 'escuchado'); analisis(db, 2, 'escuchado'); analisis(db, 3, 'sin escuchar'); analisis(db, 4, { error: 'x' })
    db.prepare('UPDATE analysis SET src_mtime = 99 WHERE file_id = 2').run() // el archivo cambió después de analizarlo
    const r = insights(db)
    expect([r.total, r.done, r.total - r.done]).toEqual([6, 2, 4])
    expect(pendingAnalysis(db)).toBe(4)
    expect(enCola(db)).toEqual([2, 3, 5, 6])
  })
})

describe('lo que falló por algo del momento se reintenta una vez por motivo', () => {
  it('sin memoria: vuelve a la cola con una versión nueva de PAILA, una sola vez; lo dañado no vuelve', () => {
    const db = base()
    for (let i = 1; i <= 3; i++) tema(db, i, 'musica')
    analisis(db, 1, { error: errorLegible(OOM, 'es') }); analisis(db, 2, { error: errorLegible(OOM, 'en') }); analisis(db, 3, { error: errorLegible('x.mp3: Invalid data found when processing input') })
    expect(reintentarLoDelMomento(db, '1.2.1')).toBe(2)
    expect(enCola(db)).toEqual([1, 2])
    // vuelven a fallar: con la misma versión no se insiste
    analisis(db, 1, { error: errorLegible(OOM) }); analisis(db, 2, { error: errorLegible(OOM) })
    expect(reintentarLoDelMomento(db, '1.2.1')).toBe(0)
    expect(enCola(db)).toEqual([])
    expect(reintentarLoDelMomento(db, '1.2.2')).toBe(2)
    expect(reintentarLoDelMomento(db, '1.2.2')).toBe(0)
  })
})

describe('el Inicio separa lo que falta escuchar de lo que no se pudo', () => {
  it('cuenta y lista cada cosa, de todo lo que está a la vista, con el motivo de lo que no se pudo', () => {
    const db = base()
    for (let i = 1; i <= 5; i++) tema(db, i, 'musica')
    tema(db, 6, 'produccion'); analisis(db, 6, 'sin escuchar')
    tema(db, 7, 'musica'); db.prepare("UPDATE files SET missing_at = 'x' WHERE id = 7").run()
    analisis(db, 1, 'escuchado'); analisis(db, 2, 'sin escuchar'); analisis(db, 4, { error: errorLegible(OOM, 'es') })
    const s = sinEscuchar(db)
    expect([s.de, s.faltan, s.noSePudo, s.otros]).toEqual([6, 3, 1, [{ kind: 'produccion', n: 1 }]])
    expect(s.filasFaltan.map((f) => [f.ids, f.texto])).toEqual([[[2], 'Artista 2 - Tema 2'], [[3], 't3.mp3'], [[5], 'Artista 5 - Tema 5']])
    expect(s.filasNoSePudo).toEqual([{ ids: [4], texto: 'Artista 4 - Tema 4', detalle: 'se quedó sin memoria (pasa con archivos muy largos)' }])
  })
})

describe('la tira de arriba y el renglón «Análisis» cuentan lo mismo', () => {
  it('con el análisis detenido y temas de Producción sin analizar: los dos salen de la cola, y se dice cuántos no son de Música', () => {
    ponerIdioma('es')
    const db = base()
    for (let i = 1; i <= 106; i++) tema(db, i, 'musica')
    for (let i = 107; i <= 116; i++) tema(db, i, 'produccion')
    const renglon = () => { const g = { n: 0, filas: [], dejados: 0 }; return renglones({ total: 106, escuchados: 0, hayVeredicto: false, escuchar: sinEscuchar(db), grupos: { repetidos: g, internet: g, nombres: g, tapas: g, carpetas: g, sonido: g } } as unknown as EstadoColeccion)[0].texto }
    expect(pendientesNuevos(db, [1]).n).toBe(116) // lo que dice la tira
    expect(sinEscuchar(db).faltan).toBe(116)
    expect(renglon()).toBe('0 de 116 temas (10 de Producción)')
    // detenido a mitad de camino: los de Producción se miran primero y solo por el nombre
    for (let i = 107; i <= 116; i++) analisis(db, i, 'sin escuchar')
    for (let i = 1; i <= 28; i++) analisis(db, i, 'escuchado')
    expect(pendientesNuevos(db, [1]).n).toBe(78)
    expect(renglon()).toBe('38 de 116 temas (10 de Producción)')
    ponerIdioma('en')
    try { expect(renglon()).toBe(`38 of 116 tracks (10 in ${KINDS.produccion.label})`) } finally { ponerIdioma('es') }
  })
})

describe('el renglón «Análisis» del Inicio', () => {
  const g = { n: 0, filas: [], dejados: 0 }
  const estado = (escuchar: EstadoColeccion['escuchar']) => ({ total: 3779, escuchados: 3744, hayVeredicto: true, escuchar,
    grupos: { repetidos: g, internet: g, nombres: g, tapas: g, carpetas: g, sonido: g } }) as unknown as EstadoColeccion
  const f = (id: number) => ({ ids: [id], texto: `t${id}` })
  const renglon = (e: EstadoColeccion) => renglones(e).find((x) => x.clave === 'escuchar')!

  it('dice qué falta escuchar y qué no se pudo, por separado, y se puede abrir «Ver cuáles»', () => {
    ponerIdioma('es')
    expect(renglon(estado({ de: 3779, otros: [], faltan: 33, noSePudo: 2, filasFaltan: [f(1)], filasNoSePudo: [f(2)] }))).toMatchObject({ como: 'falta', lista: true, texto: '3.744 de 3.779 temas · faltan escuchar 33 · no se pudieron escuchar 2' })
    expect(renglon(estado({ de: 3745, otros: [], faltan: 0, noSePudo: 1, filasFaltan: [], filasNoSePudo: [f(2)] }))).toMatchObject({ como: 'falta', lista: true, texto: '3.744 de 3.745 temas · no se pudo escuchar 1' })
    expect(renglon(estado({ de: 3779, otros: [], faltan: 0, noSePudo: 0, filasFaltan: [], filasNoSePudo: [] }))).toMatchObject({ como: 'hecho', lista: false, texto: 'listo' })
    ponerIdioma('en')
    try { expect(renglon(estado({ de: 3779, otros: [], faltan: 33, noSePudo: 2, filasFaltan: [f(1)], filasNoSePudo: [f(2)] })).texto).toBe("3,744 of 3,779 tracks · 33 still to listen to · 2 couldn't be listened to") } finally { ponerIdioma('es') }
  })
})

describe('la cuenta del Inicio va por el índice del resumen', () => {
  // Cada fila de análisis guarda la huella adentro (~3,5 KB): recorrer la tabla con 100.000 temas son segundos del proceso principal
  // cada vez que se recalcula el estado; por el índice (core/queue.ts, `ANALYSIS_COUNT`) lee solo las columnas que cuenta.
  it('ninguna de sus consultas recorre la tabla del análisis', () => {
    const db = base()
    for (let i = 1; i <= 4; i++) tema(db, i, 'musica')
    analisis(db, 1, 'escuchado'); analisis(db, 2, 'sin escuchar'); analisis(db, 4, { error: 'x' })
    const espia = vi.spyOn(db, 'prepare')
    const s = sinEscuchar(db)
    const consultas = espia.mock.calls.map(([sql]) => String(sql))
    espia.mockRestore()
    expect([s.faltan, s.noSePudo]).toEqual([2, 1])
    expect(consultas.length).toBeGreaterThan(0)
    for (const sql of consultas) {
      const plan = (db.prepare('EXPLAIN QUERY PLAN ' + sql).all(...(sql.match(/\?/g) ?? []).map(() => 1)) as { detail: string }[]).map((r) => r.detail).join(' | ')
      expect(plan).toMatch(/analysis_resumen/)
      expect(plan).toMatch(/COVERING INDEX analysis_resumen/)
    }
  })
})
