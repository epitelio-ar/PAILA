// Los archivos cortados que ya tenían nota (core/analysis/cortado.ts es de la 1.2.1): mira el encabezado de cada tema analizado, una sola vez
// (anota por dónde va, por carpeta de música), y solo a los cortados les pide de nuevo la nota: lo demás no se vuelve a analizar. Lo corre la
// cola del análisis (core/queue.ts), antes de la pasada de calidad. Tests: tests/cortado.test.ts.
import fs from 'node:fs'
import { cortado } from './analysis/cortado'
import { guardarAjuste, leerAjuste } from './datos/ajustes'
import { visible, type Db } from './db'
import { deEstaVersion } from './fecha-archivo'
import { toAbs } from './files'

const HASTA = (raiz: number) => `cortados.hasta.${raiz}`
/** Mira los que faltan, de a uno y soltando el turno. Devuelve cuántos cortados encontró. */
export async function revisarCortados(db: Db, bases: ReadonlyMap<number, string>, seguir: () => boolean = () => true): Promise<number> {
  let hay = 0
  const lote = db.prepare(`SELECT f.id, f.rel_path AS rel FROM files f JOIN analysis a ON a.file_id = f.id WHERE ${visible('f')} AND f.root_id = ? AND f.id > ?
    AND f.ext IN ('wav', 'aif', 'aiff', 'flac', 'mp3') AND a.grade IS NOT NULL AND ${deEstaVersion('a', 'f', 'src_')}
    AND (',' || COALESCE(a.flags, '') || ',') NOT LIKE '%,damaged,%' ORDER BY f.id LIMIT 100`)
  const pedir = db.prepare('UPDATE analysis SET quality_v = 0 WHERE file_id = ?')
  for (const [raiz, base] of bases) {
    for (let hasta = Number(leerAjuste(db, HASTA(raiz)) ?? 0); seguir();) {
      const l = lote.all(raiz, hasta) as { id: number; rel: string }[]
      if (!l.length) break
      for (const f of l) {
        if (cortado(toAbs(base, f.rel))) { pedir.run(f.id); hay++ }
        await new Promise((r) => setImmediate(r))
      }
      if (!fs.existsSync(base)) break // el disco se fue en el medio: sigue desde acá la próxima
      guardarAjuste(db, HASTA(raiz), String(hasta = l[l.length - 1].id))
    }
  }
  return hay
}
