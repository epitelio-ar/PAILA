// IPC de la caja de búsqueda en «Lista» (DECISIONES 09/12, etapa 1; @paila/core/buscar): le pregunta a Deezer (sin cuenta ni clave,
// si Deezer está prendido en Configuración) y marca qué tenés de cada tema con el mismo emparejador de «Lista», en su hilo aparte
// (core/requestworker.ts, la base en solo lectura). Lo elegido entra a «Lista» como un CSV (`aCsv`) por `req:preview`.
// Antes que nada, `buscar:local`: lo que ya tenés, al instante y sin internet (core/buscar-local.ts); va arriba en la caja.
// Los artistas de tu música corrigen solos lo escrito («Te muestro…», core/quisiste.ts).
import path from 'node:path'
import { app } from 'electron'
import { pedido } from '../pedidos'
import { buscar, discoDeezer, masEscuchado, tapasDeArtista, playlistDeezer, type Pedir, type Seguir } from '@paila/core/buscar'
import { CacheImagenes, responder } from '@paila/core/online/imagenes'
import { pedirJson } from '@paila/core/online/pedir'
import { buscarConArreglo, type FilaLocal } from '@paila/core/buscar-local'
import { discografia, temasDeDisco } from '@paila/core/sockseek/discografia'
import type { DiscoDelArtista } from '@paila/shared/discografia'
import { visible } from '@paila/core/db'
import { previewInWorker } from '@paila/core/requestserver'
import { aCsv, type ArtistaHallado, type DiscoHallado, type Marca, type PlaylistHallada, type TemaHallado } from '@paila/shared/buscar'
import type { RequestState } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import type { Ctx } from '../context'
import { agente } from '@paila/core/online/agente'

const T = textos({
  apagado: { es: 'Deezer está apagado en Configuración → Internet: prendelo para buscar.', en: 'Deezer is turned off in Settings → Internet: turn it on to search.' },
})

/** Cómo se ve cada estado de «Lista» en la caja. */
const MARCA: Record<RequestState, Marca> = { tenes: 'tenes', baja: 'mejorar', revisar: 'quizas', falta: 'falta' }

// lo mínimo de cada tema para buscar; se vuelve a leer si pasaron unos segundos (mientras escribís, una sola lectura)
const FILAS = `SELECT id, artist, album_artist AS albumArtist, title, album, rel_path AS rel, duration FROM files WHERE ${visible()}`
const FRESCO = 10_000

/** Quién contesta `paila://img/…` y `paila://escucha/…` (las imágenes y la muestra de la caja): lo pone `registerBuscar`. */
let servir: ((url: string) => Promise<Response>) | null = null
export const respuestaBuscar = (req: Request): Promise<Response> | Response => servir?.(req.url) ?? new Response(null, { status: 404 })

export function registerBuscar(c: Ctx) {
  const ua = () => agente('PAILA', app.getVersion())
  const prendido = () => { if (c.setting('online.deezer') === '0') throw new Error(T.apagado) }
  // con tiempo límite; a MusicBrainz (los discos de un artista: etapa 2 de la caja), por la fila de un pedido por segundo
  // que comparte todo el programa (core/online/pedir.ts)
  const json = pedirJson(ua)
  const pedir: Pedir = async (url) => { prendido(); return json(url) }
  const seguir: Seguir = async (url) => (await fetch(url, { headers: { 'User-Agent': ua() }, redirect: 'follow', signal: AbortSignal.timeout(20_000) })).url

  let filas: { cuando: number; lista: FilaLocal[]; artistas: string[] } | null = null
  const frescas = () => {
    if (!filas || Date.now() - filas.cuando > FRESCO) {
      const lista = c.lib.db.prepare(FILAS).all() as unknown as FilaLocal[]
      filas = { cuando: Date.now(), lista, artistas: [...new Set(lista.flatMap((f) => [f.artist, f.albumArtist]).filter((a): a is string => !!a))] }
    }
    return filas
  }
  const artistasTuyos = () => frescas().artistas
  pedido('buscar:local', (_e, texto: string) => buscarConArreglo(frescas().lista, String(texto), artistasTuyos()))
  // las tapas: por este proceso, con Deezer prendido (core/online/imagenes.ts); la muestra de 30 s suena en el reproductor de Deezer
  const imagenes = new CacheImagenes(path.join(c.userData, 'cache', 'imagenes'), { ua: ua() })
  setTimeout(() => { try { imagenes.limpiarVencidas() } catch { /* la carpeta no se puede leer: no hay nada que limpiar */ } }, 30_000).unref?.() // las de más de 24 h (Deezer)
  servir = async (url) => (c.setting('online.deezer') === '0' ? new Response(null, { status: 404 }) : responder(url, imagenes))
  pedido('buscar:texto', (_e, texto: string, talCual?: boolean) => buscar(String(texto), pedir, seguir, { conocidos: artistasTuyos, discos: true, talCual: !!talCual }))
  pedido('buscar:disco', (_e, d: DiscoHallado) => discoDeezer(String(d.id), pedir))
  pedido('buscar:tapasDeArtista', (_e, a: ArtistaHallado) => tapasDeArtista(String(a.id), pedir))
  pedido('buscar:masEscuchado', (_e, a: ArtistaHallado, cuantos: number) => masEscuchado(a.id, a.nombre, cuantos, pedir))
  pedido('buscar:playlist', (_e, p: PlaylistHallada) => playlistDeezer(p.id, pedir))
  pedido('buscar:discografia', (_e, artista: string) => discografia(String(artista), pedir))
  pedido('buscar:temasDeDisco', (_e, d: DiscoDelArtista, artista: string) => temasDeDisco(d, String(artista), pedir))
  // sin leer los ISRC de la biblioteca ni preguntarle a Deezer (eso lo hace «Lista» al elegir): rápido, para marcar
  pedido('buscar:marcar', async (_e, temas: TemaHallado[]): Promise<(Marca | null)[]> => {
    if (!temas.length) return []
    const roots = Object.fromEntries(c.lib.roots().filter((r) => r.available).map((r) => [r.id, r.path]))
    const p = await previewInWorker(path.join(__dirname, 'request-worker.js'), { file: path.join(c.userData, 'paila.db'), roots, text: aCsv(temas), fileName: 'buscar.csv' })
    const porLugar = new Map(p.items.map((i) => [i.position, MARCA[i.state] ?? null]))
    return temas.map((_, i) => porLugar.get(i + 1) ?? null)
  })
}
