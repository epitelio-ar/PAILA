// Regla de estilo de la fecha de un archivo (26/12): se toma y se compara en un solo lugar, core/fecha-archivo.ts. La fecha se
// guardaba redondeada en unos lugares y con decimales en otros y se comparaba por igualdad: cada cambio de tags terminaba en volver a
// leer y analizar el tema. Afuera de ese archivo no se escribe `mtimeMs` ni se comparan dos fechas guardadas con `=`, `!=` o `===`.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.join(__dirname, '..')
const DIRS = ['packages/core', 'apps/paila/electron', 'apps/napia/electron']
const UNICO = 'packages/core/fecha-archivo.ts'
const files = DIRS.flatMap((d) => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map(String)
  .filter((f) => /\.ts$/.test(f)).map((f) => path.join(d, f).split(path.sep).join('/'))).filter((f) => f !== UNICO)
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8')

/**
 * Los que miran `mtimeMs` a mano (archivo → cuántas veces), cada uno con su motivo: ninguno guarda la fecha de un tema ni la compara
 * con una guardada. La lista solo se achica; uno nuevo no entra sin decir por qué no puede usar core/fecha-archivo.ts.
 */
const A_MANO: Record<string, [number, string]> = {
  'apps/napia/electron/compartidos.ts': [1, 'la lista de compartidos de NAPIA, en memoria'],
  'apps/napia/electron/correr.ts': [1, 'si cambió la configuración de sockseek, en memoria'],
  'apps/paila/electron/media.ts': [2, 'la más vieja de las ondas guardadas (para limpiar) y un archivo de afuera de la biblioteca, que no se guarda'],
  'apps/paila/electron/ondafina.ts': [1, 'la más vieja de las ondas guardadas, para limpiar'],
  'packages/core/archive/extract.ts': [1, 'margen de 2 s a propósito: ¿tocaron lo que se sacó de un ZIP?'],
  'packages/core/archives.ts': [2, 'margen de 2 s a propósito (¿cambió el ZIP?) y la más vieja de lo guardado, para limpiar'],
  'packages/core/backup.ts': [2, '¿la base cambió desde el último respaldo?'],
  'packages/core/inbox.ts': [2, 'claves en memoria de lo que no abre y de lo ya mirado en la Bandeja'],
  'packages/core/inboxwatch.ts': [1, '¿el archivo que está bajando dejó de crecer? En memoria'],
  'packages/core/online/imagenes.ts': [2, 'cuándo se bajó una imagen guardada'],
  'packages/core/ops/checks.ts': [1, 'margen de 2 s a propósito: ¿lo tocaron desde que se propuso?'],
  'packages/core/ops/copy.ts': [1, 'lo último que le pasó a un archivo de afuera'],
  'packages/core/ops/delta.ts': [2, 'el mismo archivo, mirado dos veces seguidas'],
  'packages/core/propuestas.ts': [1, 'margen de 2 s a propósito: ¿lo tocaron desde que se propuso?'],
  'packages/core/purge.ts': [1, 'cuándo se armó una carpeta de la papelera'],
  'packages/core/recovery-tags.ts': [1, 'el mismo archivo, antes y después de recuperarlo'],
  'packages/core/reemplazar.ts': [1, 'el mismo archivo, antes y después, en memoria'],
  'packages/core/sinavance.ts': [1, '¿el archivo que escribe ffmpeg sigue creciendo?'],
  'packages/core/sockseek/carpeta-quieta.ts': [1, '¿la carpeta que baja sockseek dejó de cambiar?'],
  'packages/core/sockseek/carpetas.ts': [1, 'la carpeta más nueva con ese nombre'],
  'packages/core/stems/separar.ts': [1, 'margen de 2 s a propósito: ¿tocaron lo que se separó?'],
  'packages/core/trim.ts': [1, 'margen de 1 s a propósito: ¿lo tocaron desde que se propuso el recorte?'],
  'packages/core/volumes-mac.ts': [1, '¿se enchufó o se sacó un disco? La fecha de la carpeta /Volumes, en memoria'],
}

describe('la fecha de un archivo se toma y se compara en un solo lugar (core/fecha-archivo.ts)', () => {
  it('nadie más lee `mtimeMs`, salvo los de la lista (y la lista solo se achica)', () => {
    const hay = Object.fromEntries(files.map((f) => [f, read(f).match(/\bmtimeMs\b/g)?.length ?? 0] as const).filter(([, n]) => n > 0))
    expect(hay).toEqual(Object.fromEntries(Object.entries(A_MANO).map(([f, [n]]) => [f, n])))
  })

  it('en SQL, dos fechas guardadas no se comparan con = ni con != (va `deEstaVersion` o `mismaFechaSql`)', () => {
    // «mtime = excluded.mtime» y «mtime = ?» son guardar, no comparar; «(SELECT mtime …)» también
    const compara = /\b\w*mtime\s*(?:=|!=|<>)\s*(?!excluded\.)(?:\w+\.)\w*mtime\b/
    expect(files.filter((f) => compara.test(read(f)))).toEqual([])
  })

  it('en el código, dos fechas no se comparan con === ni con !== (va `mismaVersion`, `mismaFecha` o `sigueIgual`)', () => {
    expect(files.filter((f) => /\bmtime\s*[!=]==|[!=]==\s*[\w.?!]*\.mtime\b/.test(read(f)))).toEqual([])
  })
})
