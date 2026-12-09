// La caja de búsqueda de NAPIA (DECISIONES 09/12, etapa 1): le pregunta a Deezer, sin cuenta ni clave, con @paila/core/buscar.
// Lo que ya tenés lo marca la pantalla con `napia:yaTenes` (ipc.ts), el mismo que saltea al bajar. Lo registra main.ts.
// Los artistas de tu música (la base de PAILA, solo lectura) corrigen solos lo escrito ("Mostrando resultados de…", core/quisiste.ts).
import { app, ipcMain } from 'electron'
import { buscar, masEscuchado, playlistDeezer, type Pedir, type Seguir } from '@paila/core/buscar'
import { pailaDbCandidates } from '@paila/core/sockseek/paila'
import { readPailaLibrary } from '@paila/core/sockseek/yatenes'
import { appDataDe } from '@paila/shared/appdata'
import type { ArtistaHallado, PlaylistHallada } from '@paila/shared/buscar'

const ua = () => `NAPIA/${app.getVersion()} ( https://github.com/epitelio-ar/PAILA )`
const pedir: Pedir = async (url) => {
  const r = await fetch(url, { headers: { 'User-Agent': ua(), Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}
/** Un link corto de Deezer (link.deezer.com/s/…) lleva a la página de la playlist o el disco: solo importa adónde. */
const seguir: Seguir = async (url) => (await fetch(url, { headers: { 'User-Agent': ua() }, redirect: 'follow', signal: AbortSignal.timeout(20_000) })).url

// los artistas de tu música, leídos de la base de PAILA cada tanto (si no está, ninguno)
let tuyos: { cuando: number; nombres: string[] } | null = null
const artistasTuyos = () => {
  if (!tuyos || Date.now() - tuyos.cuando > 60_000) {
    const lib = readPailaLibrary(pailaDbCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, process.env.PAILA_USER_DATA))
    tuyos = { cuando: Date.now(), nombres: [...new Set((lib ?? []).map((t) => t.artist).filter((a): a is string => !!a))] }
  }
  return tuyos.nombres
}

export function registerBuscar() {
  ipcMain.handle('napia:buscar', (_e, texto: string) => buscar(String(texto), pedir, seguir, { conocidos: artistasTuyos }))
  ipcMain.handle('napia:masEscuchado', (_e, a: ArtistaHallado, cuantos: number) => masEscuchado(a.id, a.nombre, cuantos, pedir))
  ipcMain.handle('napia:playlistDeezer', (_e, p: PlaylistHallada) => playlistDeezer(p.id, pedir))
}
