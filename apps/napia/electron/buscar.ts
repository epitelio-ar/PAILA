// La caja de búsqueda de NAPIA (DECISIONES 09/12, etapa 1): le pregunta a Deezer, sin cuenta ni clave, con @paila/core/buscar.
// Lo que ya tenés lo marca la pantalla con `napia:yaTenes` (ipc.ts), el mismo que saltea al bajar. Lo registra main.ts.
// Los artistas de tu música (la base de PAILA, solo lectura) corrigen solos lo escrito («Te muestro…», core/quisiste.ts).
// Las tapas, las fotos y la muestra de 30 segundos las pide la pantalla por `napia://img/…` y `napia://escucha/…`: las trae
// este proceso (core/online/imagenes.ts, con su carpeta de tope fijo) y la pantalla nunca sale a internet.
import path from 'node:path'
import { app, protocol } from 'electron'
import { pedido } from './pedidos'
import { buscar, discoDeezer, masEscuchado, tapasDeArtista, playlistDeezer, type Pedir, type Seguir } from '@paila/core/buscar'
import { CacheImagenes, responder } from '@paila/core/online/imagenes'
import type { DiscoHallado } from '@paila/shared/buscar'
import { pedirJson } from '@paila/core/online/pedir'
import { pailaDbCandidates } from '@paila/core/sockseek/paila'
import { readPailaLibrary } from '@paila/core/sockseek/yatenes'
import { appDataDe } from '@paila/shared/appdata'
import type { ArtistaHallado, PlaylistHallada } from '@paila/shared/buscar'
import { agente } from '@paila/core/online/agente'
import { limpiarTapas, tapaBajada } from './tapas'

const ua = () => agente('NAPIA', app.getVersion())
const pedir: Pedir = pedirJson(ua)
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

/** Antes de que arranque el programa: `napia:` es un protocolo propio (como `paila:` en PAILA). */
export function esquemaNapia() {
  protocol.registerSchemesAsPrivileged([{ scheme: 'napia', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])
}
/** Con el programa ya listo: quién contesta `napia://img/…` y `napia://tapa/…`, la tapa de lo que bajó (la muestra de 30 s suena en el reproductor de Deezer). */
export function servirImagenes() {
  const imagenes = new CacheImagenes(path.join(app.getPath('userData'), 'imagenes'), { ua: ua() })
  setTimeout(() => { try { imagenes.limpiarVencidas() } catch { /* la carpeta no se puede leer: no hay nada que limpiar */ } }, 30_000).unref?.() // las de más de 24 h (Deezer)
  setTimeout(limpiarTapas, 40_000).unref?.()
  protocol.handle('napia', (req) => (new URL(req.url).hostname === 'tapa' ? tapaBajada(req.url) : responder(req.url, imagenes)))
}

export function registerBuscar() {
  pedido('napia:buscar', (_e, texto: string, talCual?: boolean) => buscar(String(texto), pedir, seguir, { conocidos: artistasTuyos, discos: true, talCual: !!talCual }))
  pedido('napia:discoDeezer', (_e, d: DiscoHallado) => discoDeezer(String(d.id), pedir))
  pedido('napia:tapasDeArtista', (_e, a: ArtistaHallado) => tapasDeArtista(String(a.id), pedir))
  pedido('napia:masEscuchado', (_e, a: ArtistaHallado, cuantos: number) => masEscuchado(a.id, a.nombre, cuantos, pedir))
  pedido('napia:playlistDeezer', (_e, p: PlaylistHallada) => playlistDeezer(p.id, pedir))
}
