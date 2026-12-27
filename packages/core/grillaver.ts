// La grilla y los cues de un tema para verlos en PAILA (el reproductor, Escuchando y la ficha), en el tiempo en que suena en
// PAILA. Lo de Rekordbox y Serato está guardado en su tiempo: se le resta el corrimiento de los MP3 (`rbShift`). Si el tema
// tiene la grilla de PAILA y la de Rekordbox o Serato, se ve la que eligió el juez (core/grillaelegida.ts, E25 del 13/12); si
// no eligió, la de siempre: la que viaja al exportar (`DjData.grid` con la variable de PAILA donde el tempo se mueve, como sale
// tildado en Programas de DJ). Lo que se exporta no cambia: la grilla de Rekordbox nunca se pisa.
import type { Db } from './db'
import type { DjData, StoredGrid } from './djdata'
import { juicioVigente } from './grillaelegida'
import { GRILLA_DESDE } from './gridrun'
import type { EleccionGrilla, GrillaVista } from '@paila/shared/types'

/** Cuál se ve y por qué, cuando el tema tiene las dos (null si tiene una sola). */
function eleccion(dj: DjData, id: number, g: StoredGrid, v: ReturnType<typeof juicioVigente>): EleccionGrilla | undefined {
  if (v) {
    const usaPaila = !g.rbTime, j = v.juicio
    return {
      otra: (usaPaila ? v.suya : v.paila).method, eligio: j.elige != null, motivo: j.motivo,
      usada: (usaPaila ? j.paila : j.suya)?.compases ?? null, deLaOtra: (usaPaila ? j.suya : j.paila)?.compases ?? null, corridaMs: j.cruce?.ms ?? null,
    }
  }
  const otra = dj.grids(id).find((x) => x.rbTime !== g.rbTime)
  return otra ? { otra: otra.method, eligio: false, motivo: 'sin-juicio', usada: null, deLaOtra: null, corridaMs: null } : undefined
}

export function grillaParaVer(db: Db, dj: DjData, id: number): GrillaVista {
  const v = juicioVigente(db, dj, id)
  const g = v?.juicio.elige === 'paila' ? v.paila : v?.juicio.elige === 'suya' ? v.suya : dj.grid(id, true)
  const shift = dj.rbShift(id)
  const enPaila = (t: number, deRb: boolean) => Math.max(0, deRb ? t - shift : t)
  let grilla: GrillaVista['grilla'] = null
  if (g) {
    const hecha = (db.prepare('SELECT made_at AS m FROM dj_grid WHERE file_id = ? AND method = ?').get(id, g.method) as { m: string | null } | undefined)?.m ?? null
    grilla = { metodo: g.method, variable: g.variable, bpm: g.bpm, hecha, tramos: g.segments.map((s) => ({ start: g.rbTime ? s.start - shift : s.start, bpm: s.bpm, beat: s.beat })), eleccion: eleccion(dj, id, g, v) }
  }
  const cues = dj.cues(id).map((c) => {
    const deRb = c.source === 'rekordbox' || c.source === 'serato'
    return { t: enPaila(c.start, deRb), fin: c.endAt == null ? null : enPaila(c.endAt, deRb), nombre: c.name, color: c.color, tipo: c.kind, fuente: c.source }
  })
  const dura = grilla ? null : (db.prepare('SELECT duration FROM files WHERE id = ?').get(id) as { duration: number | null } | undefined)?.duration
  return { grilla, cues, ...(dura != null && dura < GRILLA_DESDE ? { corto: true } : {}) }
}
