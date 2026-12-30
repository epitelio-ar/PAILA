// Cómo separó PAILA las carpetas la primera vez, para que el Inicio lo muestre hasta que la persona lo dé por bueno: cuántos temas de cada tipo, lo
// que quedó afuera y las dudosas, que se contestan de a una (D239). Se guarda en un ajuste; no toca ningún archivo de música.
import path from 'node:path'
import type { CarpetasRecien, CollectionKind, FolderDuda } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import { ajusteJsonO, borrarAjuste, guardarAjusteJson } from './datos/ajustes'
import { transaction, visible } from './db'
import { toAbs } from './files'
import type { Library } from './library'

const T = textos({ mirando: { es: 'PAILA todavía está mirando tus carpetas. Cuando termine, elegí de nuevo.', en: "PAILA is still looking at your folders. Choose again when it's done." } })

const CLAVE = 'carpetas_recien'
type Duda = Pick<FolderDuda, 'rel' | 'kind' | 'porque' | 'adentro'> & { rootId: number }
interface Guardado { dudas: Duda[] }

const leer = (lib: Library) => ajusteJsonO<Guardado | null>(lib.db, CLAVE, 'leer las carpetas de la primera vez', null, (v) => Array.isArray((v as Guardado | null)?.dudas))

/** Empieza a mostrarse. Con dos carpetas elegidas se llama una vez por cada una. */
export function recienAgregada(lib: Library, rootId: number, dudas: FolderDuda[]) {
  const otras = (leer(lib)?.dudas ?? []).filter((d) => d.rootId !== rootId)
  guardarAjusteJson(lib.db, CLAVE, { dudas: [...otras, ...dudas.map(({ rel, kind, porque, adentro }) => ({ rootId, rel, kind, porque, adentro }))] } satisfies Guardado)
}

/**
 * Las dudas son para una carpeta que entra. En una que ya está (o que queda adentro de la que se agrega), lo que es Música no tiene una regla que lo diga: al ajustarla para otra cosa, la
 * lista venía con esas carpetas puestas en Producción o Sets, y al guardar dejaban de ser Música sin que nadie lo eligiera.
 */
export const dudasAlMirar = (lib: Library, ruta: string, dudas: FolderDuda[]): FolderDuda[] => {
  const estan = lib.roots().map((r) => r.path)
  return dudas.filter((d) => !estan.some((r) => { const x = path.relative(r.toLowerCase(), path.resolve(ruta, d.rel).toLowerCase()); return !x.startsWith('..') && !path.isAbsolute(x) }))
}

export const recienVisto = (lib: Library) => borrarAjuste(lib.db, CLAVE)

export function carpetasRecien(lib: Library): CarpetasRecien | null {
  const g = leer(lib)
  if (!g) return null
  const carpetas = lib.roots(), de = new Map(carpetas.map((r) => [r.id, r]))
  const enCarpeta = lib.db.prepare(`SELECT COUNT(*) AS n FROM files WHERE root_id = ? AND (? = '' OR substr(rel_path, 1, length(?) + 1) = ? || '/') AND ${visible()}`)
  return {
    tipos: lib.db.prepare(`SELECT kind, COUNT(*) AS temas FROM files WHERE ${visible()} GROUP BY kind ORDER BY temas DESC`).all() as unknown as CarpetasRecien['tipos'],
    // si después eligió qué es desde Configuración (la regla ya no es la que se puso), no se le vuelve a preguntar
    dudas: g.dudas.flatMap((d) => {
      const r = de.get(d.rootId)
      if (!r || !r.rules.some((x) => x.rel === d.rel && x.kind === d.kind)) return []
      const ruta = toAbs(r.path, d.rel)
      return [{ rootId: d.rootId, rel: d.rel, nombre: path.basename(ruta) || ruta, ruta, kind: d.kind, porque: d.porque, temas: (enCarpeta.get(d.rootId, d.rel, d.rel, d.rel) as { n: number }).n }]
    }),
    afuera: carpetas.flatMap((r) => r.rules.filter((x) => x.kind === 'excluir').map((x) => toAbs(r.path, x.rel))),
    carpetas,
  }
}

/**
 * La persona dijo qué es: cambia esa carpeta y lo que hereda de ella. Lo que se había reconocido adentro (un pack de samples) queda con su regla
 * propia: decir «es música» no lo desprotege. Lo que adentro parece samples o sets solo por el tamaño queda en eso y pasa a ser otra pregunta. Con un escaneo en marcha no: anotaría los temas con lo de antes.
 */
export function contestarDuda(lib: Library, rootId: number, rel: string, kind: CollectionKind) {
  if (lib.status.running && lib.status.job === 'scan') throw new Error(T.mirando)
  const g = leer(lib), duda = g?.dudas.find((d) => d.rootId === rootId && d.rel === rel)
  if (!g || !duda) return
  transaction(lib.db, () => {
    const poner = lib.db.prepare('INSERT INTO rules (root_id, rel_prefix, kind) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET kind = excluded.kind')
    poner.run(rootId, rel, kind)
    const nuevas = kind === 'musica' ? duda.adentro.filter((a) => a.porque) : []
    for (const a of duda.adentro) if (!a.porque || nuevas.includes(a)) poner.run(rootId, a.rel, a.kind)
    lib.reclassify(rootId)
    const adentro = (de: string) => duda.adentro.filter((a) => !a.porque && a.rel.startsWith(`${de}/`))
    guardarAjusteJson(lib.db, CLAVE, { dudas: [...g.dudas.filter((d) => d !== duda), ...nuevas.map((a) => ({ rootId, rel: a.rel, kind: a.kind, porque: a.porque!, adentro: adentro(a.rel) }))] } satisfies Guardado)
  })
}
