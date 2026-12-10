// Lo que falta, con su lista (el autor, 09/12; tipos en @paila/shared/faltan): de cada lista traída a «Lista» que sigue en pie, los
// temas que no tenés (el estado de siempre: lo que llegó por la Bandeja ya no falta); de cada disco que pediste completar
// (Discos completos, motivo "falta_disco"), lo que le falta y sigue pendiente o pedido (no lo que llegó, se reemplazó o ignoraste).
// Solo lee la base. Tests: tests/faltan-grupos.test.ts.
import type { Db } from './db'
import { normalize } from './dupnames'
import type { Requests } from './requests'
import type { GrupoQueFalta, TemaQueFalta } from '@paila/shared/faltan'
import type { AlbumReport } from '@paila/shared/types'

/** Lo que dice «Discos completos» de cada disco (la lista de temas según internet): la referencia de qué le falta. */
export type DiscoSegunInternet = Pick<AlbumReport, 'artist' | 'album' | 'status' | 'missing'>

/** Las listas traídas con algo que falta, la más nueva primero. */
export function listasQueFaltan(requests: Requests): GrupoQueFalta[] {
  return requests.list().filter((r) => !r.undone && r.counts.falta > 0).flatMap((r) => {
    const d = requests.detail(r.id)
    // "Los dos": la versión pedida falta aunque tengas la tuya; va marcada ("y 2 versiones que pediste")
    const temas = (d?.items ?? []).filter((i) => i.state === 'falta').map((i): TemaQueFalta => ({ artist: i.artist, title: i.title, album: i.album, duration: i.duration, ...(i.versionOf != null ? { version: true } : {}) }))
    return temas.length ? [{ tipo: 'lista' as const, clave: `lista:${r.id}`, nombre: r.name, artista: null, playlistId: r.playlistId, temas }] : []
  })
}

/**
 * Los discos que pediste completar y todavía les falta algo, en orden de artista y disco.
 *
 * `discos`: lo que dice hoy «Discos completos». Si el disco está ahí con su lista de temas, **lo que le falta es lo que dice esa lista**
 * (el autor, 09/12: un solo número, el del disco según internet). Lo anotado puede haber quedado viejo: cambiaste de edición, o el
 * tema ya lo tenés con otro nombre; «De ANTI te faltan 10» acá y 6 en Discos y tapas. Un disco que hoy está completo no aparece. Si
 * el disco no tiene lista con qué comparar (no se buscó, no se encontró, falta elegir la edición), vale lo anotado.
 */
export function discosQueFaltan(db: Db, discos: readonly DiscoSegunInternet[] = []): GrupoQueFalta[] {
  const todas = db.prepare(`SELECT artist, title, album, status FROM wanted WHERE reason = 'falta_disco' AND file_id IS NULL AND album IS NOT NULL ORDER BY id`)
    .all() as { artist: string; title: string; album: string; status: string }[]
  const filas = todas.filter((f) => f.status === 'pendiente' || f.status === 'pedido')
  // lo que ignoraste a mano no se vuelve a pedir, aunque el disco lo siga listando
  const ignorados = new Set(todas.filter((f) => f.status === 'ignorar').map((f) => `${normalize(f.album)}|${normalize(f.title)}`))
  const segun = (k: string, artista: string | null) => {
    const c = discos.filter((d) => normalize(d.album) === k && (d.status === 'completo' || d.status === 'faltan'))
    return c.find((d) => artista != null && normalize(d.artist) === normalize(artista)) ?? (c.length === 1 ? c[0] : null)
  }
  const grupos = new Map<string, { album: string; artistas: Map<string, number>; temas: TemaQueFalta[] }>()
  for (const f of filas) {
    const k = normalize(f.album)
    const g = grupos.get(k) ?? { album: f.album, artistas: new Map<string, number>(), temas: [] as TemaQueFalta[] }
    g.artistas.set(f.artist, (g.artistas.get(f.artist) ?? 0) + 1)
    g.temas.push({ artist: f.artist, title: f.title, album: f.album, duration: null })
    grupos.set(k, g)
  }
  return [...grupos.entries()].flatMap(([k, g]): GrupoQueFalta[] => {
    // el artista del disco: el que más se repite (en un disco con invitados, el de la mayoría)
    const artista = [...g.artistas.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    const d = segun(k, artista)
    if (!d) return [{ tipo: 'disco', clave: `disco:${k}`, nombre: g.album, artista, playlistId: null, temas: g.temas }]
    const temas = d.missing.filter((m) => !ignorados.has(`${k}|${normalize(m.title)}`)).map((m): TemaQueFalta => ({ artist: m.artist || d.artist, title: m.title, album: g.album, duration: null }))
    if (!temas.length) return []
    const deMas = g.temas.some((t) => !d.missing.some((m) => normalize(m.title) === normalize(t.title)))
    return [{ tipo: 'disco', clave: `disco:${k}`, nombre: g.album, artista, playlistId: null, temas, ...(deMas ? { anotadosDeMas: true } : {}) }]
  }).sort((a, b) => (a.artista ?? '').localeCompare(b.artista ?? '') || a.nombre.localeCompare(b.nombre))
}

/** Todo lo que falta, por lista y por disco. Vacío si nunca trajiste una lista ni pediste completar un disco. */
export function faltanPorGrupo(db: Db, requests: Requests, discos: readonly DiscoSegunInternet[] = []): GrupoQueFalta[] {
  return [...listasQueFaltan(requests), ...discosQueFaltan(db, discos)]
}
