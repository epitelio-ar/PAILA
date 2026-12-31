// Los pedidos de la caja de búsqueda de «Lista» y de lo que falta con su lista, para el puente (preload.ts; ipc/buscar.ts,
// ipc/requests.ts e ipc/inbox.ts). Aparte para que preload.ts no crezca.
import type { IpcRenderer } from 'electron'
import type { BuscarPailaApi } from '@paila/shared/buscar'
import type { FaltanApi } from '@paila/shared/faltan'

export const buscarPreload = (ipc: IpcRenderer): BuscarPailaApi & FaltanApi => ({
  buscarMusica: (t, talCual) => ipc.invoke('buscar:texto', t, talCual),
  masEscuchado: (a, n) => ipc.invoke('buscar:masEscuchado', a, n),
  playlistDeezer: (p) => ipc.invoke('buscar:playlist', p),
  discoDeezer: (d) => ipc.invoke('buscar:disco', d),
  tapasDeArtista: (a) => ipc.invoke('buscar:tapasDeArtista', a),
  marcarMusica: (ts) => ipc.invoke('buscar:marcar', ts),
  buscarLocal: (q) => ipc.invoke('buscar:local', q),
  temaConNapia: (x) => ipc.invoke('buscar:temaConNapia', x),
  discosConNapia: (a, ls) => ipc.invoke('buscar:discosConNapia', a, ls),
  discografia: (a) => ipc.invoke('buscar:discografia', a),
  temasDeDisco: (d, a) => ipc.invoke('buscar:temasDeDisco', d, a),
  faltanGrupos: () => ipc.invoke('req:faltan'),
  discoANapia: (clave) => ipc.invoke('faltan:discoANapia', clave),
})
