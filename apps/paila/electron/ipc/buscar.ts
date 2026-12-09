// IPC de la caja de búsqueda en «Lista» (DECISIONES 09/12, etapa 1; @paila/core/buscar): le pregunta a Deezer (sin cuenta ni clave,
// si Deezer está prendido en Configuración) y marca qué tenés de cada tema con el mismo emparejador de «Lista», en su hilo aparte
// (core/requestworker.ts, la base en solo lectura). Lo elegido entra a «Lista» como un CSV (`aCsv`) por `req:preview`.
// Antes que nada, `buscar:local`: lo que ya tenés, al instante y sin internet (core/buscar-local.ts); va arriba en la caja.
// Los artistas de tu música corrigen solos lo escrito ("Mostrando resultados de…", core/quisiste.ts).
import path from 'node:path'
import { app, ipcMain } from 'electron'
import { buscar, masEscuchado, playlistDeezer, type Pedir, type Seguir } from '@paila/core/buscar'
import { buscarConArreglo, type FilaLocal } from '@paila/core/buscar-local'
import { discografia, temasDeDisco } from '@paila/core/sockseek/discografia'
import type { DiscoDelArtista } from '@paila/shared/discografia'
import { listed } from '@paila/core/db'
import { previewInWorker } from '@paila/core/requestserver'
import { aCsv, type ArtistaHallado, type Marca, type PlaylistHallada, type TemaHallado } from '@paila/shared/buscar'
import type { RequestState } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import type { Ctx } from '../context'

const T = textos({
  apagado: { es: 'Deezer está apagado en Configuración → Internet: prendelo para buscar.', en: 'Deezer is turned off in Settings → Internet: turn it on to search.' },
})

/** Cómo se ve cada estado de «Lista» en la caja. */
const MARCA: Record<RequestState, Marca> = { tenes: 'tenes', baja: 'mejorar', revisar: 'quizas', falta: 'falta' }

// lo mínimo de cada tema para buscar; se vuelve a leer si pasaron unos segundos (mientras escribís, una sola lectura)
const FILAS = `SELECT id, artist, album_artist AS albumArtist, title, album, rel_path AS rel, duration FROM files WHERE ${listed()} AND missing_at IS NULL`
const FRESCO = 10_000

export function registerBuscar(c: Ctx) {
  const ua = () => `PAILA/${app.getVersion()} ( https://github.com/epitelio-ar/PAILA )`
  const prendido = () => { if (c.setting('online.deezer') === '0') throw new Error(T.apagado) }
  const pedir: Pedir = async (url) => {
    prendido()
    const r = await fetch(url, { headers: { 'User-Agent': ua(), Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r.json()
  }
  // MusicBrainz pide no más de un pedido por segundo (los discos de un artista: etapa 2 de la caja)
  let ultimoMb = 0
  const pedirMb: Pedir = async (url) => {
    const espera = 1100 - (Date.now() - ultimoMb)
    if (espera > 0) await new Promise((r) => setTimeout(r, espera))
    ultimoMb = Date.now()
    return pedir(url)
  }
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
  ipcMain.handle('buscar:local', (_e, texto: string) => buscarConArreglo(frescas().lista, String(texto), artistasTuyos()))
  ipcMain.handle('buscar:texto', (_e, texto: string) => buscar(String(texto), pedir, seguir, { conocidos: artistasTuyos }))
  ipcMain.handle('buscar:masEscuchado', (_e, a: ArtistaHallado, cuantos: number) => masEscuchado(a.id, a.nombre, cuantos, pedir))
  ipcMain.handle('buscar:playlist', (_e, p: PlaylistHallada) => playlistDeezer(p.id, pedir))
  ipcMain.handle('buscar:discografia', (_e, artista: string) => discografia(String(artista), pedirMb))
  ipcMain.handle('buscar:temasDeDisco', (_e, d: DiscoDelArtista, artista: string) => temasDeDisco(d, String(artista), pedirMb))
  // sin leer los ISRC de la biblioteca ni preguntarle a Deezer (eso lo hace «Lista» al elegir): rápido, para marcar
  ipcMain.handle('buscar:marcar', async (_e, temas: TemaHallado[]): Promise<(Marca | null)[]> => {
    if (!temas.length) return []
    const roots = Object.fromEntries(c.lib.roots().filter((r) => r.available).map((r) => [r.id, r.path]))
    const p = await previewInWorker(path.join(__dirname, 'request-worker.js'), { file: path.join(c.userData, 'paila.db'), roots, text: aCsv(temas), fileName: 'buscar.csv' })
    const porLugar = new Map(p.items.map((i) => [i.position, MARCA[i.state] ?? null]))
    return temas.map((_, i) => porLugar.get(i + 1) ?? null)
  })
}
