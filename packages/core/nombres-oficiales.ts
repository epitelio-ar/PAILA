// El nombre oficial de cada tema según lo ya buscado en internet (solo la caché y solo lo de confianza alta), para la lista «Faltan o
// suenan mal» (core/wanted.ts): así "Bien Alto - La Renga" (título "Título - Artista") no sale al revés en el .csv. Calcularlo recorre
// toda la biblioteca con "Arreglar nombres" (~1,5 s con 5.600 temas): en la app se puede hacer en un hilo aparte (`enHilo`, el de
// core/tidyworker.ts) y `alDia` espera ese cálculo sin trabar la ventana (Sonido trababa 2,3 s al entrar: banco de velocidad del 14/12).
// Lo que devuelve es lo mismo que calculado acá. Tests: tests/usabilidad-2.test.ts, tests/errores-conocidos.test.ts, tests/velocidad-14-12.test.ts.
import type { Db } from './db'
import { cleanedRows } from './official-run'
import { officialFindings } from './official-findings'

export interface NombreOficial { artist: string; title: string }
/** Calcula los nombres oficiales en otro hilo (lo mismo que `calcularOficiales`); null si no se pudo (se calcula acá). */
export type OficialesEnHilo = () => Promise<[number, NombreOficial][] | null>

export interface NombresOficiales {
  (fileId: number): NombreOficial | null
  /** De acá en más, `alDia` calcula en un hilo aparte. */
  enHilo(calcular: OficialesEnHilo): void
  /** Si cambió algo, lo calcula (en el hilo, si hay) y lo deja guardado: las consultas que siguen no recalculan. */
  alDia(): Promise<void>
}

/** Los nombres oficiales de confianza alta de cada tema (id → artista y título). */
export function calcularOficiales(db: Db): Map<number, NombreOficial> {
  const names = new Map<number, NombreOficial>()
  const rows = cleanedRows(db)
  const found = officialFindings(db, rows)
  for (const r of rows) {
    const sure = (found.get(r.id) ?? []).filter((f) => f.conf === 'alta')
    if (!sure.length) continue
    const artist = sure.find((f) => f.field === 'artist')?.to ?? r.artist, title = sure.find((f) => f.field === 'title')?.to ?? r.title
    if (artist?.trim() && title?.trim()) names.set(r.id, { artist, title })
  }
  return names
}

/**
 * Se vuelve a calcular solo si cambió la biblioteca, sus tags o la caché. Eso se mira como mucho una vez cada `cadaMs`: la Lista lo
 * pide tema por tema, y cada mirada recorre toda la biblioteca (74 ms con 100.000 temas: con 40.000 temas para conseguir, la app
 * quedaba trabada casi una hora; prueba de usabilidad con 100.000 temas, 27/10/2026).
 */
export function officialNames(db: Db, cadaMs = 1000): NombresOficiales {
  let stamp = ''
  let names = new Map<number, NombreOficial>()
  let vacia = true
  let mirado = -Infinity
  let hilo: OficialesEnHilo | null = null
  let enCurso: { stamp: string; p: Promise<void> } | null = null
  const state = db.prepare('SELECT (SELECT COUNT(*) FROM files) AS n, (SELECT MAX(probed_at) FROM files) AS p, (SELECT MAX(id) FROM journal) AS j, (SELECT COUNT(*) FROM online_cache) AS c, (SELECT MAX(looked_at) FROM online_cache) AS l')
  const f = ((fileId: number) => {
    const ahora = Date.now()
    if (ahora - mirado < cadaMs) return vacia ? null : names.get(fileId) ?? null
    mirado = ahora
    const st = state.get() as { c: number }
    vacia = !st.c
    if (vacia) return null // nunca se buscó nada en internet
    const now = JSON.stringify(st)
    if (now !== stamp) { stamp = now; names = calcularOficiales(db) }
    return names.get(fileId) ?? null
  }) as NombresOficiales
  f.enHilo = (calcular) => { hilo = calcular }
  f.alDia = () => {
    const st = state.get() as { c: number }
    const now = JSON.stringify(st)
    if (!st.c || now === stamp || !hilo) return Promise.resolve() // sin nada buscado, ya al día o sin hilo: la consulta lo hace como siempre
    if (enCurso?.stamp === now) return enCurso.p
    const p = hilo().then((r) => {
      // lo calculado vale para la base de cuando se pidió: si cambió mientras, la próxima consulta lo nota y recalcula
      if (r) { stamp = now; names = new Map(r); vacia = false; mirado = Date.now() }
    }, () => { /* el hilo falló: la consulta lo calcula acá, como antes */ }).finally(() => { if (enCurso?.p === p) enCurso = null })
    enCurso = { stamp: now, p }
    return p
  }
  return f
}
