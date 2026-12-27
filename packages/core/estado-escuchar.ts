// El renglón «Análisis» del Inicio, con la verdad: de todo lo que PAILA analiza, cuántos temas faltan escuchar (están en la cola del
// análisis, core/queue.ts: se escuchan solos) y cuántos no se pudieron escuchar (el análisis falló: dañados, sin memoria…), con los
// primeros de cada uno para «Ver cuáles». Antes el Inicio restaba «total menos los que tienen nota» y decía «faltan escuchar 35» de
// temas que nadie iba a escuchar y que no se podían ver (el autor, 1.2.0). Usa la misma definición que la cola: `PENDING` y `VIGENTE`.
// Entra lo mismo que en la cola, también Producción y Sets: contaba solo Música, y con el análisis detenido la tira de arriba decía
// «116 temas sin analizar» y el renglón «0 de 106» (27/12). Cuántos no son de Música va aparte (`otros`), para decirlo.
import type { CollectionKind, FilaEstado, SinEscuchar } from '@paila/shared/types'
import { errorLegible } from './analysis/errores.textos'
import { visible, type Db } from './db'
import { ANALYSIS_COUNT, ANALYSIS_VERSION, PENDING, VIGENTE } from './queue'

const TOPE = 300
interface Fila { id: number; rel: string; artist: string | null; title: string | null; error: string | null }

const fila = (r: Fila): FilaEstado => {
  const a = r.artist?.trim(), t = r.title?.trim(), corte = r.rel.lastIndexOf('/')
  return { ids: [r.id], texto: a && t ? `${a} - ${t}` : r.rel.slice(corte + 1), detalle: r.error ? errorLegible(r.error) : corte > 0 ? r.rel.slice(0, corte) : undefined }
}

export function sinEscuchar(db: Db): SinEscuchar {
  // por el índice del resumen (core/queue.ts): la tabla del análisis guarda la huella adentro y recorrerla tarda segundos con 100.000 temas
  const sql = `FROM files f LEFT JOIN ${ANALYSIS_COUNT} ON a.file_id = f.id WHERE f.error IS NULL AND ${visible('f')}`
  const FALLO = `${VIGENTE} AND a.error IS NOT NULL`
  const tipos = db.prepare(`SELECT f.kind, COUNT(*) AS n, COUNT(CASE WHEN ${PENDING} THEN 1 END) AS faltan, COUNT(CASE WHEN ${FALLO} THEN 1 END) AS no ${sql} GROUP BY f.kind`)
    .all(ANALYSIS_VERSION, ANALYSIS_VERSION) as unknown as { kind: CollectionKind; n: number; faltan: number; no: number }[]
  const suma = (k: 'n' | 'faltan' | 'no') => tipos.reduce((t, x) => t + x[k], 0)
  const primeros = (cuantos: number, donde: string) => (cuantos ? db.prepare(`SELECT f.id, f.rel_path AS rel, f.artist, f.title, a.error ${sql} AND ${donde} ORDER BY f.id LIMIT ${TOPE}`).all(ANALYSIS_VERSION) as unknown as Fila[] : [])
  const faltan = suma('faltan'), noSePudo = suma('no')
  return {
    de: suma('n'), otros: tipos.filter((t) => t.kind !== 'musica').map(({ kind, n }) => ({ kind, n })), faltan, noSePudo,
    filasFaltan: primeros(faltan, PENDING).map((r) => fila({ ...r, error: null })), filasNoSePudo: primeros(noSePudo, FALLO).map(fila),
  }
}
