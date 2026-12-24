// Lo que falta, con su lista (el autor, 09/12; tipos en @paila/shared/faltan): de cada lista traída a «Lista» que sigue en pie, los
// temas que no tenés (el estado de siempre: lo que llegó por la Bandeja ya no falta); de cada disco que pediste completar
// (Discos completos, motivo "falta_disco"), lo que le falta de verdad (core/falta-del-disco.ts: no lo que tenés en otra carpeta o ignoraste).
// Solo lee la base. Tests: tests/faltan-grupos.test.ts.
import type { Db } from './db'
import type { Requests } from './requests'
import type { GrupoQueFalta, TemaQueFalta } from '@paila/shared/faltan'
import { siguePorMejorar, type AlbumReport } from '@paila/shared/types'
import { porEstado } from './albumrun'
import { anotadosDe, esDelDisco, limpio, mismoArtista, reglaDelDisco, sinLoQueTenes, type Anotado } from './falta-del-disco'

/** Lo que dice «Discos completos» de cada disco (la lista de temas según internet): la referencia de qué le falta. */
export type DiscoSegunInternet = Pick<AlbumReport, 'artist' | 'album' | 'status' | 'missing' | 'enOtroLado' | 'enOtroDisco' | 'lista'> & Partial<Pick<AlbumReport, 'dir' | 'edition'>>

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
 * el disco no tiene lista con qué comparar (no se buscó, no se encontró, falta elegir la edición), vale lo anotado. El mismo nombre
 * no alcanza para que sea el mismo disco («Greatest Hits» de Queen no es el de Guns N' Roses): también cuenta el artista.
 */
export function discosQueFaltan(db: Db, discos: readonly DiscoSegunInternet[] = []): GrupoQueFalta[] {
  const todas = anotadosDe(db).filter((f): f is Anotado & { album: string } => !!f.album)
  const conLista = new Map<string, DiscoSegunInternet[]>()
  for (const d of discos) if (d.status === 'completo' || d.status === 'faltan') { const k = limpio(d.album); conLista.set(k, [...(conLista.get(k) ?? []), d]) }
  // los discos que pediste completar: con algo anotado que no hayas ignorado. Lo que llegó cuenta: si terminó en la papelera, le vuelve a faltar
  const deQuien = new Map(todas.map((f) => {
    const c = (conLista.get(limpio(f.album)) ?? []).filter((d) => esDelDisco(f, d)), justo = c.filter((d) => mismoArtista(d.artist, f.artist))
    return [f.id, justo.length ? justo : c]
  }))
  // con los que tienen la misma edición: son el mismo disco, y van en el mismo orden que en Discos completos, para repartir igual los temas
  const conAlgo = new Set(todas.filter((f) => f.status !== 'ignorar').flatMap((f) => deQuien.get(f.id)!)), ediciones = new Set([...conAlgo].map((d) => d.edition?.ref))
  const pedidos = discos.filter((d) => conAlgo.has(d) || (d.status === 'faltan' && !!d.edition && ediciones.has(d.edition.ref)))
  const nombres = new Map<string, number>()
  for (const d of pedidos) nombres.set(limpio(d.album), (nombres.get(limpio(d.album)) ?? 0) + 1)
  const regla = reglaDelDisco(db)
  const out = sinLoQueTenes(db, pedidos, regla).filter((d) => d.missing.length).map((d): GrupoQueFalta => {
    const k = limpio(d.album)
    return { tipo: 'disco', clave: `disco:${k}${nombres.get(k)! > 1 ? `|${limpio(d.artist)}` : ''}`, nombre: d.album, artista: d.artist, playlistId: null,
      temas: d.missing.map((m) => ({ artist: m.artist || d.artist, title: m.title, album: d.album, duration: null })) }
  })
  // los que no tienen lista con qué comparar: vale lo anotado, salvo que ya esté en tu Música con ese disco
  const sueltos = new Map<string, { album: string; artistas: Map<string, number>; temas: TemaQueFalta[] }>()
  for (const f of todas) {
    if (!siguePorMejorar(f.status) || deQuien.get(f.id)!.length || regla(f, { artist: f.artist, title: f.title, length: null })) continue
    const k = limpio(f.album)
    const g = sueltos.get(k) ?? { album: f.album, artistas: new Map<string, number>(), temas: [] as TemaQueFalta[] }
    g.artistas.set(f.artist, (g.artistas.get(f.artist) ?? 0) + 1)
    g.temas.push({ artist: f.artist, title: f.title, album: f.album, duration: null })
    sueltos.set(k, g)
  }
  for (const [k, g] of sueltos) {
    // el artista del disco: el que más se repite (en un disco con invitados, el de la mayoría)
    const artista = [...g.artistas.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    out.push({ tipo: 'disco', clave: `disco:${k}${nombres.has(k) ? `|${limpio(artista ?? '')}` : ''}`, nombre: g.album, artista, playlistId: null, segunAnotado: true, temas: g.temas })
  }
  return out.sort((a, b) => (a.artista ?? '').localeCompare(b.artista ?? '') || a.nombre.localeCompare(b.nombre))
}

/**
 * Los discos de «Discos completos» con lo que les falta, de la misma cuenta que Sonido (discosQueFaltan). Decía 332 temas y Sonido 384: no
 * mostraba lo anotado para discos sin lista de internet. Esos van con lo anotado y nada más (`segunAnotado`): el que está en tu Música,
 * en su renglón y con su estado; el que no, en uno propio, sin temas tuyos.
 */
export function discosConLoQueFalta(db: Db, reports: readonly AlbumReport[]): AlbumReport[] {
  const out = sinLoQueTenes(db, reports)
  for (const g of discosQueFaltan(db, reports)) {
    if (!g.segunAnotado) continue
    const missing = g.temas.map((t) => ({ disc: 0, pos: 0, title: t.title, artist: t.artist, length: null }))
    const i = out.findIndex((r) => !r.segunAnotado && r.status !== 'faltan' && r.status !== 'completo' && limpio(r.album) === limpio(g.nombre) && mismoArtista(r.artist, g.artista ?? ''))
    if (i >= 0) out[i] = { ...out[i], missing, segunAnotado: true }
    else out.push({ key: g.clave, dir: '', artist: g.artista ?? '', album: g.nombre, year: null, tracks: 0, status: 'faltan', edition: null, manual: false, missing, segunAnotado: true, repeated: [], extra: [], options: [], bigger: null })
  }
  return out.sort(porEstado)
}

/** Todo lo que falta, por lista y por disco. Vacío si nunca trajiste una lista ni pediste completar un disco. */
export function faltanPorGrupo(db: Db, requests: Requests, discos: readonly DiscoSegunInternet[] = []): GrupoQueFalta[] {
  return [...listasQueFaltan(requests), ...discosQueFaltan(db, discos)]
}
