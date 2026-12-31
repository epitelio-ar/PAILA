// Los pedidos de Sonido, de lo que llegó a la Bandeja y de la playlist que pidió NAPIA (ipc/playlist-napia.ts), una sola historia, para el puente (preload.ts; ipc/sonido.ts). Aparte para que preload.ts no crezca.
import type { IpcRenderer } from 'electron'
import type { BandejaApi, EstadoNapia, SonidoApi } from '@paila/shared/types'

export const sonidoPreload = (ipc: IpcRenderer): SonidoApi & BandejaApi => ({
  sonidoResumen: () => ipc.invoke('sonido:resumen'),
  mejoresLlegadas: () => ipc.invoke('bandeja:mejores'),
  tildarMejores: (fileIds, on) => ipc.invoke('bandeja:tildar', fileIds, on),
  escucharLlegada: (p) => ipc.invoke('bandeja:escuchar', p),
  elegidosPlan: (paths) => ipc.invoke('bandeja:elegidosPlan', paths),
  elegidosCambiar: (plan) => ipc.invoke('bandeja:elegidosCambiar', plan),
  playlistsDeNapia: () => ipc.invoke('napia:playlists'),
  playlistDeNapiaPlan: (id) => ipc.invoke('napia:playlistPlan', id),
  playlistDeNapiaArmar: (id) => ipc.invoke('napia:playlistArmar', id),
  playlistDeNapiaNo: (id) => ipc.invoke('napia:playlistNo', id),
  onPlaylistDeNapia: (cb) => { const l = () => cb(); ipc.on('napia:playlist', l); return () => { ipc.removeListener('napia:playlist', l) } },
  napiaEstado: () => ipc.invoke('sonido:napia'),
  onNapiaEstado: (cb) => { const l = (_e: unknown, e: EstadoNapia | null) => cb(e); ipc.on('sonido:napia', l); return () => { ipc.removeListener('sonido:napia', l) } },
  mandarANapia: (que) => ipc.invoke('sonido:mandar', que),
  verNapia: () => ipc.invoke('sonido:verNapia'),
  tildarReemplazos: (fileIds, on) => ipc.invoke('sonido:tildar', fileIds, on),
  rastroListas: () => ipc.invoke('rastro:listas'),
  rastroDetalle: (id) => ipc.invoke('rastro:detalle', id),
  rastroRecuperar: (items) => ipc.invoke('rastro:recuperar', items),
  rastroDeshacer: (ids) => ipc.invoke('rastro:deshacer', ids),
  rastroVolvieron: () => ipc.invoke('rastro:volvieron'),
})
