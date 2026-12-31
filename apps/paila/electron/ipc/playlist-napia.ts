// Las playlists que pidió NAPIA (core/playlist-de-napia.ts): cuáles esperan respuesta, cómo quedaría cada una y armarla. Lo que ya se contestó se
// anota en la base: el pedido es de NAPIA y PAILA no lo toca. Solo cambia la base; los archivos los mueve «Pasar a tu música»
// (ipc/inbox-pasar.ts). Lo registra ipc/inbox.ts, que además llama a `mirar` cada vez que mira a NAPIA. Pantalla: ui/src/PlaylistDeNapia.tsx.
import path from 'node:path'
import { armarPlaylist, compararSiCambio, entradasDe, planDePlaylist, type Raiz } from '@paila/core/playlist-de-napia'
import { matchInWorker } from '@paila/core/requestserver'
import { conMemoria, playlistsPedidas } from '@paila/core/sockseek/playlists-pedidas'
import type { PedidoPlaylist, PlanPlaylist } from '@paila/shared/napia-playlist'
import type { InboxResult } from '@paila/shared/types'
import type { Ctx } from '../context'
import { pedido } from '../pedidos'

const CONTESTADAS = 'napia_playlists_contestadas'

export function registerPlaylistDeNapia(c: Ctx, d: { carpetasNapia: () => string[]; resultados: () => InboxResult[]; carpeta: () => string | null }) {
  const raiz: Raiz = (id) => c.lib.roots().find((r) => r.id === id && r.available)?.path ?? null
  const contestadas = (): string[] => { try { const x = JSON.parse(c.setting(CONTESTADAS) ?? '[]') as unknown; return Array.isArray(x) ? x.filter((i): i is string => typeof i === 'string') : [] } catch { return [] } }
  const contestar = (id: string) => { if (!contestadas().includes(id)) c.setSetting(CONTESTADAS, JSON.stringify([...contestadas(), id].slice(-60))) }
  const pedidos = conMemoria(() => playlistsPedidas(d.carpetasNapia()))
  const esperan = (): PedidoPlaylist[] => { const ya = new Set(contestadas()); return pedidos().filter((p) => !ya.has(p.id)) }

  const comparar = compararSiCambio(c.lib.db, (entries) => {
    const roots = Object.fromEntries(c.lib.roots().filter((r) => r.available).map((r) => [r.id, r.path]))
    return matchInWorker(path.join(__dirname, 'request-worker.js'), { file: path.join(c.userData, 'paila.db'), roots, entries })
  })
  /** El último plan de cada pedido: se arma lo que la persona vio. */
  const planes = new Map<string, PlanPlaylist>()
  const plan = async (id: string): Promise<PlanPlaylist | null> => {
    const p = esperan().find((x) => x.id === id)
    if (!p) return null
    const items = await comparar(entradasDe(c.lib.db, p, raiz))
    const resultados = d.resultados()
    const r = planDePlaylist(p, items, { db: c.lib.db, raiz, resultados, archivos: (ids) => c.requests.files(ids), lista: (r) => c.requests.detail(r)?.items ?? [], bandeja: d.carpeta(), pasar: (solo) => c.inboxAdd.plan(resultados, d.carpeta(), solo) })
    planes.set(id, r)
    return r
  }
  pedido('napia:playlists', () => esperan().map((p) => ({ id: p.id, nombre: p.nombre })))
  pedido('napia:playlistPlan', (_e, id: string) => plan(id))
  pedido('napia:playlistArmar', async (_e, id: string, pasan: string[]) => {
    const r = planes.get(id) ?? await plan(id)
    if (!r) throw new Error('Ese pedido ya no está') // idioma-ok: la pantalla solo pide los que esperan
    const hecha = armarPlaylist(c.lib.db, c.requests, r, pasan)
    contestar(id); planes.delete(id)
    c.send('want:limpios', false) // lo que falta quedó anotado
    return hecha
  })
  pedido('napia:playlistNo', (_e, id: string) => { contestar(id); planes.delete(id) })

  let avisada: string | null = null
  return {
    /** ¿Hay un pedido nuevo? La ventana se entera sola (también al abrir y al volver a PAILA). */
    mirar: () => { const u = esperan().at(-1)?.id ?? null; if (u && u !== avisada) c.send('napia:playlist', null); avisada = u },
  }
}
