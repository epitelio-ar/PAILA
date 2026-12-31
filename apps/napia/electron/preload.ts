// Puente entre la pantalla de NAPIA y su proceso principal: expone `window.napia` (el contrato está en @paila/shared/napia).
import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { NapiaApi, RunStatus, TandaEstado } from '@paila/shared/napia'
import type { AccionMenu } from '@paila/shared/napia-cuenta'
import type { UpdateState } from '@paila/shared/types'

const api: NapiaApi = {
  info: () => ipcRenderer.invoke('napia:info'),
  ponerCuenta: (usuario, clave, llavero) => ipcRenderer.invoke('napia:ponerCuenta', usuario, clave, llavero),
  cuentaAparte: () => ipcRenderer.invoke('napia:cuentaAparte'),
  elegirCuenta: (que) => ipcRenderer.invoke('napia:elegirCuenta', que),
  onMenu: (cb) => {
    const fn = (_e: unknown, a: AccionMenu) => cb(a)
    ipcRenderer.on('napia:menu', fn)
    return () => { ipcRenderer.removeListener('napia:menu', fn) }
  },
  openSockseekPage: () => ipcRenderer.invoke('napia:openSockseekPage'),
  openList: (p) => ipcRenderer.invoke('napia:openList', p),
  parseText: (text, name) => ipcRenderer.invoke('napia:parseText', text, name),
  initialList: () => ipcRenderer.invoke('napia:initialList'),
  buscarDisco: (artista, titulo) => ipcRenderer.invoke('napia:buscarDisco', artista, titulo),
  temasDisco: (e) => ipcRenderer.invoke('napia:temasDisco', e),
  discografia: (a) => ipcRenderer.invoke('napia:discografia', a),
  temasDeDisco: (d, a) => ipcRenderer.invoke('napia:temasDeDisco', d, a),
  buscarMusica: (texto, talCual) => ipcRenderer.invoke('napia:buscar', texto, talCual),
  masEscuchado: (a, cuantos) => ipcRenderer.invoke('napia:masEscuchado', a, cuantos),
  playlistDeezer: (p) => ipcRenderer.invoke('napia:playlistDeezer', p),
  discoDeezer: (d) => ipcRenderer.invoke('napia:discoDeezer', d),
  tapasDeArtista: (a) => ipcRenderer.invoke('napia:tapasDeArtista', a),
  enLaRed: (texto, o) => ipcRenderer.invoke('napia:enLaRed', texto, o),
  cancelarRed: (texto) => ipcRenderer.invoke('napia:cancelarRed', texto),
  versiones: (tema, deNuevo) => ipcRenderer.invoke('napia:versiones', tema, deNuevo),
  elegirVersion: (lista, tema, id) => ipcRenderer.invoke('napia:elegirVersion', lista, tema, id),
  onRed: (cb) => {
    const fn = (_e: unknown, texto: string, fase: Parameters<typeof cb>[1]) => cb(texto, fase)
    ipcRenderer.on('napia:red', fn)
    return () => { ipcRenderer.removeListener('napia:red', fn) }
  },
  suenanMal: () => ipcRenderer.invoke('napia:suenanMal'),
  loTuyo: (temas) => ipcRenderer.invoke('napia:loTuyo', temas),
  tuyosPorDisco: (discos) => ipcRenderer.invoke('napia:tuyosPorDisco', discos),
  verSuenanMal: () => ipcRenderer.invoke('napia:verSuenanMal'),
  updates: () => ipcRenderer.invoke('napia:updates'),
  updatesActualizar: () => ipcRenderer.invoke('napia:updatesActualizar'),
  updatesInstalar: () => ipcRenderer.invoke('napia:updatesInstalar'),
  onUpdates: (cb) => {
    const fn = (_e: unknown, s: UpdateState) => cb(s)
    ipcRenderer.on('napia:updates', fn)
    return () => { ipcRenderer.removeListener('napia:updates', fn) }
  },
  estilo: () => ipcRenderer.invoke('napia:estilo'),
  onEstilo: (cb) => {
    const fn = (_e: unknown, e: 'actual' | 'historieta') => cb(e)
    ipcRenderer.on('napia:estilo', fn)
    return () => { ipcRenderer.removeListener('napia:estilo', fn) }
  },
  notaCapturar: () => ipcRenderer.invoke('notas:capturar'),
  notaHay: () => ipcRenderer.invoke('notas:hay'),
  notaUso: (e) => ipcRenderer.invoke('notas:uso', e),
  notaGuardar: (n) => ipcRenderer.invoke('notas:guardar', n),
  destino: () => ipcRenderer.invoke('napia:destino'),
  chooseDestino: (reset) => ipcRenderer.invoke('napia:chooseDestino', reset),
  compartir: () => ipcRenderer.invoke('napia:compartir'),
  vistaCompartido: () => ipcRenderer.invoke('napia:vistaCompartido'),
  historialCompartido: () => ipcRenderer.invoke('napia:historialCompartido'),
  listaCompartida: (deNuevo?: boolean) => ipcRenderer.invoke('napia:listaCompartida', deNuevo),
  claveAcoustid: () => ipcRenderer.invoke('napia:claveAcoustid'),
  ponerClaveAcoustid: (clave) => ipcRenderer.invoke('napia:ponerClaveAcoustid', clave),
  abrirPaginaAcoustid: () => ipcRenderer.invoke('napia:abrirPaginaAcoustid'),
  elegirCompartir: () => ipcRenderer.invoke('napia:elegirCompartir'),
  dejarDeCompartir: () => ipcRenderer.invoke('napia:dejarDeCompartir'),
  ajustarCompartir: (c) => ipcRenderer.invoke('napia:ajustarCompartir', c),
  confirmDestino: () => ipcRenderer.invoke('napia:confirmDestino'),
  options: () => ipcRenderer.invoke('napia:options'),
  setOptions: (o) => ipcRenderer.invoke('napia:setOptions', o),
  previous: (name) => ipcRenderer.invoke('napia:previous', name),
  yaTenes: (list) => ipcRenderer.invoke('napia:yaTenes', list),
  tanda: () => ipcRenderer.invoke('napia:tanda'),
  onTanda: (cb) => {
    const fn = (_e: unknown, t: TandaEstado) => cb(t)
    ipcRenderer.on('napia:tanda', fn)
    return () => { ipcRenderer.removeListener('napia:tanda', fn) }
  },
  sumarATanda: (list, reintento, ronda) => ipcRenderer.invoke('napia:sumarATanda', list, reintento, ronda),
  sacarDeTanda: (id) => ipcRenderer.invoke('napia:sacarDeTanda', id),
  renombrarEnTanda: (id, name) => ipcRenderer.invoke('napia:renombrarEnTanda', id, name),
  moverEnTanda: (id, delta) => ipcRenderer.invoke('napia:moverEnTanda', id, delta),
  deNuevoEnTanda: (id) => ipcRenderer.invoke('napia:deNuevoEnTanda', id),
  limpiarTanda: () => ipcRenderer.invoke('napia:limpiarTanda'),
  start: () => ipcRenderer.invoke('napia:start'),
  cancel: (saltear) => ipcRenderer.invoke('napia:cancel', saltear),
  historial: () => ipcRenderer.invoke('napia:historial'),
  sacarDelHistorial: (id) => ipcRenderer.invoke('napia:sacarDelHistorial', id),
  vaciarHistorial: () => ipcRenderer.invoke('napia:vaciarHistorial'),
  sacarTema: (artist: string, title: string) => ipcRenderer.invoke('napia:sacarTema', artist, title),
  abrirCredito: (que: 'sockseek' | 'soulseekNet') => ipcRenderer.invoke('napia:abrirCredito', que),
  variantes: (temas) => ipcRenderer.invoke('napia:variantes', temas),
  formasDeBuscar: (temas) => ipcRenderer.invoke('napia:formasDeBuscar', temas),
  verEnPaila: (folder, tema, rastro) => ipcRenderer.invoke('napia:verEnPaila', folder, tema, rastro),
  status: () => ipcRenderer.invoke('napia:status'),
  onStatus: (cb) => {
    const fn = (_e: unknown, s: RunStatus) => cb(s)
    ipcRenderer.on('napia:status', fn)
    return () => { ipcRenderer.removeListener('napia:status', fn) }
  },
  openFolder: (p) => ipcRenderer.invoke('napia:openFolder', p),
  saveMissing: (temas, nombre) => ipcRenderer.invoke('napia:saveMissing', temas, nombre),
  openPaila: () => ipcRenderer.invoke('napia:openPaila'),
  puerto: (probar) => ipcRenderer.invoke('napia:puerto', probar),
  openRouter: () => ipcRenderer.invoke('napia:openRouter'),
  firewall: () => ipcRenderer.invoke('napia:firewall'),
  arreglarFirewall: () => ipcRenderer.invoke('napia:arreglarFirewall'),
  abrirWindows: (que) => ipcRenderer.invoke('napia:abrirWindows', que),
  armarPlaylist: (nombre, temas, de, sinOrden) => ipcRenderer.invoke('napia:armarPlaylist', nombre, temas, de, sinOrden),
  pathForFile: (f) => webUtils.getPathForFile(f),
}

contextBridge.exposeInMainWorld('napia', api)
// el idioma (el de PAILA), antes de que corra la pantalla: @paila/shared/idioma lo lee de acá
contextBridge.exposeInMainWorld('pailaIdioma', ipcRenderer.sendSync('napia:idioma'))
// Una lista que llegó con NAPIA ya abierto (otra vez "Abrir con NAPIA"): la pantalla la lee con openList.
ipcRenderer.on('napia:list', (_e, f: string) => window.dispatchEvent(new CustomEvent('napia:list', { detail: f })))
