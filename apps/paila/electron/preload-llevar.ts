// Los pedidos de llevar la música a otro lado para el puente (preload.ts): al celular o a un pendrive (ipc/carry.ts), a Rekordbox
// y los otros programas de DJ (ipc/dj.ts) y el reproductor "bit perfect" (bitperfect.ts); y los de mejorar, limpiar y juntar
// playlists (ipc/playlists.ts), que están en el medio. Aparte para que preload.ts no crezca.
import type { IpcRenderer } from 'electron'
import type { BitPerfectEvent, PailaApi } from '@paila/shared/types'

type LlevarApi = Pick<PailaApi,
  'carryPick' | 'carryPendrives' | 'carryDevices' | 'carryPhonePlan' | 'carryPhoneRun' | 'carryM3u' | 'carryServer'
  | 'proposeImprovements' | 'applyImprovements' | 'undoImprovements' | 'previewCleanPlaylist' | 'cleanPlaylist' | 'previewMergePlaylists'
  | 'mergePlaylists' | 'rekordboxDevices' | 'rekordboxCompat' | 'rekordboxCompatPlaylist' | 'rekordboxExport' | 'djExport'
  | 'djExportPlace' | 'bitPerfectInfo' | 'bitPerfectLoad' | 'bitPerfectPause' | 'bitPerfectSeek' | 'bitPerfectStop'
  | 'onBitPerfect'>

export const llevarPreload = (ipc: IpcRenderer): LlevarApi => ({
  carryPick: (t) => ipc.invoke('carry:pick', t),
  carryPendrives: () => ipc.invoke('carry:pendrives'),
  carryDevices: () => ipc.invoke('carry:devices'),
  carryPhonePlan: (s, o) => ipc.invoke('carry:phonePlan', s, o),
  carryPhoneRun: (s, o) => ipc.invoke('carry:phoneRun', s, o),
  carryM3u: (ids, o) => ipc.invoke('carry:m3u', ids, o),
  carryServer: () => ipc.invoke('carry:server'),
  proposeImprovements: (id) => ipc.invoke('imp:propose', id),
  applyImprovements: (items) => ipc.invoke('imp:apply', items),
  undoImprovements: (id) => ipc.invoke('imp:undo', id),
  previewCleanPlaylist: (id) => ipc.invoke('plops:previewClean', id),
  cleanPlaylist: (id, drop) => ipc.invoke('plops:clean', id, drop),
  previewMergePlaylists: (ids) => ipc.invoke('plops:previewMerge', ids),
  mergePlaylists: (ids, name, removeOriginals) => ipc.invoke('plops:merge', ids, name, removeOriginals),
  rekordboxDevices: () => ipc.invoke('rb:devices'),
  rekordboxCompat: (d) => ipc.invoke('rb:compat', d),
  rekordboxCompatPlaylist: (d) => ipc.invoke('rb:compatPlaylist', d),
  rekordboxExport: (s, ids, o) => ipc.invoke('rb:export', s, ids, o),
  djExport: (a, s, ids, o) => ipc.invoke('dj:export', a, s, ids, o),
  djExportPlace: (a) => ipc.invoke('dj:place', a),
  bitPerfectInfo: () => ipc.invoke('bp:info'),
  bitPerfectLoad: (id, d, at, p) => ipc.invoke('bp:load', id, d, at, p),
  bitPerfectPause: (p) => ipc.invoke('bp:pause', p),
  bitPerfectSeek: (s) => ipc.invoke('bp:seek', s),
  bitPerfectStop: () => ipc.invoke('bp:stop'),
  onBitPerfect: (cb) => {
    const l = (_e: unknown, ev: BitPerfectEvent) => cb(ev)
    ipc.on('bp:evento', l)
    return () => { ipc.removeListener('bp:evento', l) }
  },
})
