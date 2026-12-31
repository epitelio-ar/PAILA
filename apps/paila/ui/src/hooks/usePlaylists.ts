// Playlists en la interfaz: el árbol, la playlist abierta y sus temas (las inteligentes se recalculan solas).
import { useEffect, useState } from 'react'
import type { PlaylistNode } from '@paila/shared/types'
import { toast } from '../toast'
import { nombreDelTema } from '../pedidosTema'
import { tr, cant } from '@paila/shared/idioma'

const errorText = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

/** `version`: cuando se recargan los temas (escaneo, análisis), los de la playlist abierta se vuelven a pedir. */
export function usePlaylists(version: number) {
  const [plNodes, setPlNodes] = useState<PlaylistNode[]>([])
  const [activePl, setActivePl] = useState<number | null>(null)
  const [plIds, setPlIds] = useState<number[]>([])

  useEffect(() => { window.paila.playlists().then(setPlNodes) }, [])
  // una playlist que armó el proceso principal (la de lo que pasó de la Bandeja, después del escaneo)
  useEffect(() => window.paila.onPlaylistsChanged(() => { void window.paila.playlists().then(setPlNodes) }), [])
  // o entró sola a la playlist de una lista lo que llegó por la Bandeja (core/requests-sync.ts): sin esto, la abierta seguía mostrando los de antes
  useEffect(() => window.paila.onRequestsChanged(() => { void window.paila.playlists().then(setPlNodes) }), [])
  // o una pantalla que la armó por su cuenta (la del disco: «Hacer playlist»)
  useEffect(() => { const f = () => { void window.paila.playlists().then(setPlNodes) }; window.addEventListener('paila:playlists-cambiaron', f); return () => window.removeEventListener('paila:playlists-cambiaron', f) }, [])
  // Los temas de la playlist elegida (las inteligentes se recalculan cuando cambian las reglas o el análisis).
  useEffect(() => {
    if (activePl == null) { setPlIds([]); return }
    let alive = true
    window.paila.playlistTracks(activePl).then((x) => { if (alive) setPlIds(x) })
    return () => { alive = false }
  }, [activePl, plNodes, version])

  // avisa a las pantallas que muestran playlists por su cuenta (la lista «Mejorar calidad») que hay que volver a leerlas
  const reloadPlaylists = async () => { setPlNodes(await window.paila.playlists()); window.dispatchEvent(new Event('paila:playlists')) }
  const addToPlaylist = async (plId: number, ids: number[]) => {
    const n = await window.paila.addToPlaylist(plId, ids)
    setPlNodes(await window.paila.playlists())
    const name = plNodes.find((p) => p.id === plId)?.name
    // con un tema solo, el aviso lo nombra (antes decía «1 tema» y no se sabía cuál: prueba del 16/12)
    const titulo = ids.length === 1 ? await nombreDelTema(ids[0]) : null
    toast(tr({
      es: n === 0 ? `No se agregó nada a «${name}»: ${titulo ? `«${titulo}» ya estaba` : ids.length === 1 ? 'ya estaba' : 'ya estaban'}.` : `${n === 1 ? 'Se agregó' : 'Se agregaron'} ${titulo ? `«${titulo}»` : cant(n, 'tema', 'temas')} a «${name}»${n < ids.length ? ` (${cant(ids.length - n, 'ya estaba', 'ya estaban')})` : ''}.`,
      en: n === 0 ? `Nothing added to "${name}": ${titulo ? `"${titulo}" was already there` : 'already there'}.` : `${titulo ? `"${titulo}"` : cant(n, 'track', 'tracks')} added to "${name}"${n < ids.length ? ` (${ids.length - n} already there)` : ''}.`,
    }), 'ok')
  }
  /** Saca temas de una playlist (los archivos no se tocan). */
  const sacar = async (plId: number, ids: number[]) => { await window.paila.removeFromPlaylist(plId, ids); setPlNodes(await window.paila.playlists()) }
  /** Corre un cambio de playlists y muestra el árbol nuevo (o el error). */
  const plAction = async (fn: () => Promise<PlaylistNode[]>) => { try { setPlNodes(await fn()) } catch (e) { toast(errorText(e), 'error') } }
  const activeNode = plNodes.find((n) => n.id === activePl) ?? null

  return { plNodes, setPlNodes, activePl, setActivePl, plIds, setPlIds, activeNode, reloadPlaylists, addToPlaylist, sacar, plAction }
}
