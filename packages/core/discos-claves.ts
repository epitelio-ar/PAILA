// Lo que se guardó por disco con la cuenta de antes (la edición elegida, si tiene tapa para poner, la tapa encontrada) pasa a los discos
// de ahora (27/12/2026: una sola cuenta de discos, shared/discos.ts). Con la de antes un disco era una carpeta, así que uno repartido
// tenía dos claves y ahora tiene una. Una sola vez, al abrir PAILA; copia, y lo de antes queda como estaba.
import { transaction, type Db } from './db'
import { albumGroups, type AlbumGroup } from './albums'
import { delDiscoDeHoy, tapasGuardadas } from './covers-guardadas'
import { guardarAjuste, leerAjuste } from './datos/ajustes'
import { gruposDeVolumen } from './discos-volumen'
import type { CoverProposal } from '@paila/shared/types'

const HECHO = 'discos.una-cuenta'

/** El disco de ahora que tiene más temas de ese de antes. */
function pasaA(viejo: AlbumGroup, deQuien: Map<number, AlbumGroup>): AlbumGroup | null {
  const c = new Map<AlbumGroup, number>()
  for (const t of viejo.tracks) { const g = deQuien.get(t.id); if (g) c.set(g, (c.get(g) ?? 0) + 1) }
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/** Devuelve cuántos discos cambiaron de clave. No toca archivos de música. */
export function pasarLoGuardadoPorDisco(db: Db): number {
  if (leerAjuste(db, HECHO) != null) return 0
  const antes = gruposDeVolumen(db).sort((a, b) => b.tracks.length - a.tracks.length), ahora = albumGroups(db)
  const claves = new Set(ahora.map((g) => g.key)), deQuien = new Map(ahora.flatMap((g) => g.tracks.map((t) => [t.id, g] as const)))
  return transaction(db, () => {
    const elegida = db.prepare('INSERT OR IGNORE INTO album_choice (key, choice, chosen_at) SELECT ?, choice, chosen_at FROM album_choice WHERE key = ?')
    const guardada = db.prepare("INSERT OR IGNORE INTO online_cache (source, query, status, data, looked_at) SELECT source, ?, status, data, looked_at FROM online_cache WHERE source = 'tapas' AND query = ?")
    let n = 0
    for (const v of antes) {
      const g = claves.has(v.key) ? null : pasaA(v, deQuien)
      if (!g) continue
      n++
      elegida.run(g.key, v.key)
      guardada.run(`veredicto|${g.key}`, `veredicto|${v.key}`)
      guardada.run(`${g.various ? 'tapa|varios2' : 'tapa'}|${g.key}`, `${v.various ? 'tapa|varios2' : 'tapa'}|${v.key}`)
    }
    const g = tapasGuardadas(db)
    // la fecha de la búsqueda no cambia: de ahí se sabe qué se puso después
    if (g) db.prepare("UPDATE resultados SET datos = ? WHERE clave = 'tapas'").run(JSON.stringify({ props: lasDeAhora(g.props, antes, ahora, deQuien), sides: [...g.sides] }))
    guardarAjuste(db, HECHO, '1')
    return n
  })
}

/** Las tapas encontradas, cada una con el disco de ahora. Las que quedan sin disco (dos temas sueltos) se guardan igual; no se muestran. */
function lasDeAhora(props: CoverProposal[], antes: AlbumGroup[], ahora: AlbumGroup[], deQuien: Map<number, AlbumGroup>): CoverProposal[] {
  const suyo = delDiscoDeHoy(props, ahora), tomados = new Set(suyo.values()), era = delDiscoDeHoy(props, antes)
  return props.map((p) => {
    const v = era.get(p), g = suyo.has(p) || !v || !p.proposed ? null : pasaA(v, deQuien)
    if (!g || tomados.has(g)) return p
    tomados.add(g)
    return { ...p, key: g.key, dir: g.dir, artist: g.artist, album: g.album, tracks: g.tracks.length, folderFile: p.folderFile && g.ownFolder, windowsFolder: p.windowsFolder && g.ownFolder }
  })
}
