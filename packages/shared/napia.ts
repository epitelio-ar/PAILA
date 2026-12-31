// El contrato de NAPIA (el panel de control para sockseek): lo que se pasan el proceso principal y la interfaz.
// NAPIA no baja nada: arma la lista, corre sockseek y muestra el avance. De la cuenta de Soulseek la pantalla solo sabe si está puesta (napia-cuenta.ts).

import type { Elegido, ElegirApi } from './napia-versiones'; import type { PlaylistNapiaApi } from './napia-playlist'
import type { CopiaTuya, CuentaCalidad, RevisionCalidad } from './napia-calidad'
import type { Anuncio, CuentaFama } from './napia-anuncio'
import type { NotaDeUso, NotaNueva } from './types'
import type { EventoUso } from './uso'
export * from './napia-calidad'
export * from './napia-anuncio'
export * from './napia-disco'
export * from './napia-destino'
export * from './napia-velocidad'
export * from './napia-tanda'
import type { TandaEstado, EntradaHistorial, Busqueda, Variante, Falta, FormasDeBuscar, IndexSummary } from './napia-tanda'
import type { Destino } from './napia-destino'
import type { Velocidad } from './napia-velocidad'
import type { DiscoNapiaApi, DiscoPedido } from './napia-disco'
import type { BuscarEnDeezerApi, FaseRed, RespuestaRed } from './buscar'
import type { DiscografiaApi } from './discografia'
import type { CuentaNapiaApi, EstadoCuenta } from './napia-cuenta'
import type { ActualizarNapiaApi } from './napia-actualizar'; import type { PortadaApi } from './napia-portada'

/** Cómo está sockseek en esta compu. Nunca trae la cuenta: solo si está puesta. */
export interface SockseekInfo extends EstadoCuenta {
  /** Dónde está sockseek.exe, o null si no se encontró. */
  exe: string | null
  /** De dónde salió: elegido a mano, la carpeta de programas, el PATH… */
  exeFrom: string | null
  version: string | null
  /** Es el sockseek con freno de NAPIA (no traba el router al buscar; ver apps/napia/sockseek-freno). */
  freno: boolean
  comodin?: boolean // entiende --wildcard-retry (3.1.0-napia.2): repite con comodines lo que el servidor descarta (config.ts, aceptaComodin)
  repite?: boolean // entiende --retry-starved (3.1.0-napia.9): repite la búsqueda que perdió respuestas en el freno (config.ts, aceptaRepetir)
  datos?: boolean // usa los datos de cada resultado (3.1.0-napia.3): lo que no cierra al fondo y los usuarios que NAPIA conoce (config.ts, aceptaDatos)
  /** El archivo de configuración que va a usar sockseek (null: no hay ninguno). */
  config: string | null
  /** Dónde se crearía si no hay (la carpeta de sockseek en AppData). */
  configDefault: string
  /** La carpeta de destino que dice la config (output-dir), si tiene. */
  outputDir: string | null
  /** La config tiene acciones al terminar (on-complete): por ejemplo mover lo bajado a otra carpeta. */
  onComplete: boolean
  /** Carpetas que aparecen en esas acciones (adonde probablemente mueve lo bajado). */
  moveTo: string[]
  /** El puerto de escucha que dice la config (listen-port), si dice. */
  listenPort: number | null
  /** SoulseekQt está abierto: con la misma cuenta, sockseek no puede entrar. null: todavía no se sabe (no se pudo mirar). */
  soulseekQtOpen: boolean | null
}

export type Calidad = 'cualquiera' | 'buena' | 'sinperdida'
/**
 * La nota mínima de PAILA que se exige a lo que baja (pedido del autor, 09/12: "exigir de buscar solo A o A+", y que también se
 * pueda B: desde qué nota cuenta como buena lo elige cada uno). null: la que ya pide la calidad. Se pide a sockseek lo que puede dar
 * esa nota (core/sockseek/args.ts, argsDeCalidad) y al llegar se exige la nota (core/sockseek/calidad.ts, notaExigida).
 */
export type NotaMinima = 'B' | 'A' | 'A+'
/** Lo que se pidió: la calidad sola (como antes) o con la nota mínima (las opciones de NAPIA sirven tal cual). */
export type Pedido = Calidad | { calidad: Calidad; notaMinima?: NotaMinima | null }

/** Cómo está «Compartir en Soulseek»: la carpeta (null: nada), los límites, cuántos temas, si sockseek sabe compartir y, si se
 * eligió una carpeta que no se puede, por qué (core/sockseek/compartir.ts). */
/** La clave personal de AcoustID en NAPIA (desde el 1/1/2027 AcoustID la pide para comparar por el sonido). */
export interface EstadoClaveAcoustid {
  /** NAPIA trae la clave de aplicación (sin ella no se compara por el sonido y el campo no se muestra). */
  hayDeFabrica: boolean
  /** Ya cargaste la tuya. */
  propia: boolean
  /** La tuya no se pudo cifrar en esta compu: no se guardó, vale hasta cerrar NAPIA. */
  sinGuardar?: boolean
  /** NAPIA usa la clave personal que ya tiene PAILA (no hace falta cargar nada). */
  dePaila?: boolean
  /** 'pronto': todavía anda sin ella, pero desde el 1/1/2027 no; 'ya': sin ella no se compara. */
  falta: 'ya' | 'pronto' | null
}

/** «Qué compartís y a quién» (core/sockseek/compartido-vista.ts): solo lo que sockseek informa; null = no disponible. */
export interface VistaCompartido {
  carpetas: { ruta: string; temas: number | null; existe: boolean }[]
  ahora: { tema: string; usuario: null; avance: null; desde: number | null; esperando: boolean }[] | null
  hoy: { fecha: number; bytes: number; tema: string }[]
  hoyTotal: { temas: number; bytes: number }
}

export interface EstadoCompartir extends CompartirAhora {
  carpeta: string | null
  subidas: number
  velocidadKib: number
  pausarAlBajar: boolean
  /** Seguir compartiendo al prender la compu (arranca oculta, en la bandeja). */
  alPrender: boolean
  temas: number | null
  existe: boolean
  puede: boolean
  problema: 'raiz' | 'casa' | 'trabajo' | 'datos' | null
  /** Cuántos temas se bajaron otras personas de la carpeta en los últimos 7 días. */
  semana: number
  /** Cuántas carpetas (o archivos) de PAILA marcadas Inéditos, Producción o Excluir quedan afuera. */
  privadas: number
}

export interface NapiaOptions {
  calidad: Calidad
  /** La nota mínima que se exige (B, A o A+); sin el dato o null, la que ya pide la calidad. */
  notaMinima?: NotaMinima | null
  /** Sacar "- 2011 Remaster" y parecidos de los títulos antes de buscar. */
  sacarRemaster: boolean
  /** Solo los primeros N (para probar). null = todos. */
  primeros: number | null
  /** No bajar los temas que ya están en la biblioteca de PAILA en buena calidad (lo que tenés en mala calidad se baja para reemplazarlo). */
  saltearTenes: boolean
  /** Que lo bajado llegue con el nombre del archivo y los tags (artista y título) como en la lista (core/sockseek/nombres.ts). Sin el dato: sí. */
  /** Al terminar una lista, volver a buscar solo y a fondo lo que "nadie tenía" con ese nombre (core/sockseek/otra-vuelta.ts). Sin el dato: sí. */
  otraVuelta?: boolean
  arreglarNombres?: boolean
  /** Si en la lista dice "en vivo", "acústico", "demo"…, buscar la versión de estudio (core/sockseek/filas.ts, deEstudio). Cambia lo pedido: la prende la persona. Sin el dato: no (D233). */
  preferirEstudio?: boolean
  /** Cuántos temas y búsquedas a la vez, y cuánto se espera un atasco (napia-velocidad.ts). Sin el dato: lo de fábrica. */
  velocidad?: Velocidad
}

/**
 * Qué temas de una lista ya están en PAILA en buena calidad (`tenes`, con el archivo que los tiene) y cuáles hay que bajar.
 * `mejorar`: los que tenés en mala calidad (nota C, D o F): se bajan igual, para reemplazar esa copia.
 */
export interface YaTenes {
  faltan: NapiaList['tracks']
  tenes: { artist: string; title: string; enPaila: string; nota?: string | null }[]
  mejorar: { artist: string; title: string; enPaila: string; nota: string }[]
}

export interface NapiaList {
  name: string
  /** De dónde parece venir ("CSV de Exportify", "Texto pegado"…). */
  source: string
  /** `reemplaza`: la copia que ya tenés y se quiere cambiar por una mejor (solo desde la lista «Faltan o suenan mal»). `otraVersion`: en la lista «Faltan o suenan mal» dijiste que la copia parecida "No es" (otra versión): no se saltea aunque se parezca. */
  tracks: { artist: string; title: string; album: string | null; duration: number | null; reemplaza?: CopiaTuya | null; otraVersion?: boolean
    /** Se busca con otro nombre (las rondas de la otra vuelta, «Buscar de otra forma»): el tema como se pidió (las rondas siguientes parten de ahí, no de la búsqueda simplificada). */
    origen?: { artist: string; title: string }; /** Qué renglones de la lista pedida son (como-se-pide.ts). */ renglones?: number[]
    /** Lo elegiste sabiendo que ya lo tenés: no se saltea. */ igual?: boolean
    /** La tapa del disco, si se eligió en Buscar (una dirección de Deezer): se ve hasta que llega el archivo. */ tapa?: string | null
    /** La versión que elegiste a mano, con su archivo (napia-versiones.ts). */ elegido?: Elegido }[]
  skipped: string[]
  /** Un disco entero ("Un disco"): primero se busca la carpeta entera de una persona. */
  disco?: DiscoPedido
  /** Dónde queda, si no es la carpeta de siempre (con el nombre de la lista): un artista entero va en "Artista/Disco" (DECISIONES 09/12). */
  carpeta?: string[]
  /** Sale de otra lista de la tanda (la búsqueda a fondo, «Buscar de otra forma», lo elegido a mano): cuál, por su `id` (napia-tanda.ts, `raizDe`). */
  de?: string
}

export type TrackState = 'espera' | 'buscando' | 'bajando' | 'bajado' | 'yaEstaba' | 'noEncontrado' | 'fallo' | 'cancelado'

export interface TrackProgress {
  artist: string
  title: string
  /** De qué renglones de la lista salió, aunque se busque con otro nombre (como-se-pide.ts). */ renglones?: number[]
  /** Va derecho a un archivo ya mirado (core/sockseek/mirado.ts): sockseek lo nombra así en el avance, sin artista. */
  alias?: string
  state: TrackState
  /** 0–100 mientras baja. */
  percent: number | null
  /** Por qué no se pudo, en castellano. */
  detail: string | null
  /** Dónde quedó (bajado o ya estaba). */
  path: string | null
  /** mp3, flac… y kbps si se saben. */
  format: string | null
  /** De qué usuario de Soulseek se bajó (para pedirle a sockseek otra fuente si era trucho). */
  fuente?: string | null
  /** Cómo se llama el archivo en la compu de ese usuario (con su carpeta): con ese nombre queda el pedazo a medio bajar. */
  archivo?: string | null
  /** Mientras baja: cuánto lleva y cuánto pesa, en bytes (para cortar una fuente muy lenta: core/sockseek/lentitud.ts). */
  bytes?: number | null
  total?: number | null
  /** La calidad real, revisada apenas terminó de bajar (core/sockseek/calidad.ts). null: no se revisó (o no hacía falta). */
  calidad?: RevisionCalidad | null
  /** Por qué no se pudo, como lo dice sockseek ("NoSearchResults"…): para la búsqueda a fondo (core/sockseek/otra-vuelta.ts). */
  motivo?: string | null
  /** Lo que anunciaba el usuario de ese archivo antes de bajarlo, y la nota que se esperaba con eso (core/sockseek/anuncio.ts). */
  anuncio?: Anuncio | null
  notaAnticipada?: string | null
  /** Cuánto tardó en bajar, en milisegundos (para saber qué usuarios entregan rápido: core/sockseek/fama.ts). */
  msBajada?: number | null
  /** Lo sacaste de la lista con la X mientras esperaba (core/sockseek/continua.ts, `sacar`): no se busca más y no se muestra. */
  sacado?: boolean
  /** Lo elegiste vos entre las versiones que había (napia-versiones.ts): se baja aunque no sea la calidad pedida. */
  elegido?: boolean
  /** Bajó con la carpeta entera de un disco y todavía no se revisó ni pasó a la lista (se hace al terminar la carpeta: disco-correr.ts). */
  faltaRevisar?: boolean // bajó, no «llegó»: la pantalla lo cuenta aparte (E177, 22/12)
  /** Bajó y sirve, pero todavía no se pudo pasar a tu carpeta (core/sockseek/carpetas.ts, Reparto: prueba de nuevo con cada aviso). No «llegó» (E211). */
  sinPasar?: boolean
}

/**
 * Cómo se llama, como dato, la lista que NAPIA arma sola al terminar una lista con lo que no apareció (core/sockseek/otra-vuelta.ts).
 * En pantalla se muestra con su texto en cada idioma (`esAFondo`). Se llamaba «Otra vuelta sola» (el autor, 10/12: no le gustaba).
 */
export const ORIGEN_A_FONDO = 'Búsqueda a fondo' // idioma-ok (dato del origen de la lista; en pantalla va traducido)
/** Si la lista es la búsqueda a fondo (también las guardadas con el nombre de antes). */
export const esAFondo = (source: string | null | undefined) => source === ORIGEN_A_FONDO || source === 'Otra vuelta sola' // idioma-ok

export type ProblemKind = 'sinCuenta' | 'claveMal' | 'caido' | 'login' | 'echado' | 'pausaBusquedas' | 'noArranco' | 'noConecta' | 'routerTrabado'

import type { FirewallApi, FirewallDiag } from './firewall-tipos'
import type { CompartidosApi, CompartirAhora } from './napia-compartidos'
export type { CasoFirewall, FirewallApi, FirewallDiag, PerfilRed, ResultadoArreglo } from './firewall-tipos'
/**
 * El puerto por el que los demás usuarios de Soulseek se conectan con sockseek. Cerrado igual se baja (sockseek los llama a
 * ellos); abierto, se conecta con más gente. NAPIA le pide al router que lo abra (UPnP o NAT-PMP) mientras sockseek baja, y
 * lo cierra al terminar.
 */
export interface PuertoInfo {
  port: number
  /** De dónde sale el número: la config de sockseek o el que usa sockseek si no dice nada. */
  desde: 'config' | 'sockseek'
  /** Lo que contestó el router. null: todavía no se probó (o se está probando). */
  router: null
    | { ok: true; via: 'upnp' | 'natpmp' | 'pcp'; nombre: string | null; confirmado: boolean; dobleNat: boolean; externalIp: string | null }
    | { ok: false; motivo: 'sinRouter' | 'ocupado' | 'rechazado'; detalle: string; nombre: string | null }
  /** La prueba desde internet (la del servidor de Soulseek). Solo se puede mientras sockseek está abierto. */
  afuera: 'abierto' | 'cerrado' | null
  /** La empresa de internet comparte la conexión con otros clientes (CGNAT): el puerto no se puede abrir desde el router. */
  compartida?: boolean
  /** El firewall de Windows para sockseek en la red de ahora (null: no se sabe todavía, u otro sistema). */
  firewall: FirewallDiag | null
  /** El router (puerta de enlace) y la IP de esta compu en la red de la casa, para abrirlo a mano. */
  gateway: string | null
  ipLocal: string | null
  probando: boolean
}

export interface RunStatus {
  running: boolean
  /** Empezó la lista pero sockseek todavía no arrancó (se abre el puerto, se arma la búsqueda): «Preparando…». */
  preparando?: boolean
  /** La lista de la tanda que está bajando (o la última que bajó). */
  tandaId: string | null
  listName: string | null
  folder: string | null
  tracks: TrackProgress[]
  counts: Record<TrackState, number>
  /** Cortes con otros usuarios: normales, sockseek prueba con otro. */
  peerErrors: number
  problem: { kind: ProblemKind; text: string } | null
  /** Cómo está el puerto en esta corrida (null antes de la primera). */
  puerto: PuertoInfo | null
  /** Terminó (bien, cancelado o con un problema). */
  finished: null | { at: string; cancelled: boolean; exitCode: number | null }
  /** Las últimas líneas de sockseek, tal cual (para "Ver detalle"). */
  log: string[]
  /** La revisión de la calidad real (null antes de la primera). */
  calidad: CuentaCalidad | null
  /** Lo que NAPIA aprendió de los usuarios de Soulseek, en números (core/sockseek/fama.ts). */
  fama?: CuentaFama | null
  /** Se puede sacar un tema de la lista sin cortarla (la X; solo por la conexión única). */
  sacar?: boolean
}

export interface NapiaApi extends FirewallApi, DiscoNapiaApi, CuentaNapiaApi, BuscarEnDeezerApi, DiscografiaApi, ActualizarNapiaApi, CompartidosApi, PortadaApi, ElegirApi, PlaylistNapiaApi {
  /** «Ver qué hay en la red»: la consulta a Soulseek (sin bajar), cortarla, y en qué anda cada una. */
  enLaRed: (texto: string, o?: { deNuevo?: boolean; esperarBajada?: boolean }) => Promise<RespuestaRed>
  cancelarRed: (texto: string) => Promise<void>
  onRed: (cb: (texto: string, fase: FaseRed) => void) => () => void
  /** "Opinar": saca la captura de la ventana (antes de abrir la cajita) y guarda la nota en las notas de uso de PAILA. */
  notaCapturar: () => Promise<void>
  notaGuardar: (n: NotaNueva) => Promise<NotaDeUso>
  /** Si en esta PC ya existe la carpeta de notas (solo entonces se ve Anotar). */
  notaHay: () => Promise<boolean>
  /** Con el modo creador: un clic o un tramo de scroll al registro de uso (core/uso.ts). */
  notaUso: (e: EventoUso) => Promise<void>
  info: (refresh?: boolean) => Promise<SockseekInfo>
  openSockseekPage: () => Promise<void>
  /** Elegir un archivo de lista (o leer el que se soltó en la ventana). */
  openList: (path?: string) => Promise<NapiaList | null>
  parseText: (text: string, name: string) => Promise<NapiaList>
  /** La lista que llegó al abrir NAPIA con un archivo (por ejemplo desde PAILA). */
  initialList: () => Promise<NapiaList | null>
  /** El estilo que eligió PAILA (null si no hay PAILA o no eligió): NAPIA se ve igual. */
  estilo: () => Promise<'actual' | 'historieta' | null>
  /** Avisa cuando el estilo cambia en PAILA con NAPIA abierta. Devuelve con qué dejar de escuchar. */
  onEstilo: (cb: (e: 'actual' | 'historieta') => void) => () => void
  destino: () => Promise<Destino>
  /** Elegir otra carpeta (queda confirmada) o, con `reset`, volver a Música\NAPIA. */
  chooseDestino: (reset?: boolean) => Promise<Destino>
  /** «Compartir en Soulseek» (apps/napia/electron/compartir.ts). */
  compartir: () => Promise<EstadoCompartir>
  vistaCompartido: () => Promise<VistaCompartido>
  claveAcoustid: () => Promise<EstadoClaveAcoustid>
  /** null la saca. `error`: 'formato' (no parece una clave), 'noAcepta' (AcoustID dijo que no: no se guarda), 'sinInternet' (se guardó sin probar). */
  ponerClaveAcoustid: (clave: string | null) => Promise<EstadoClaveAcoustid & { ok?: boolean; error?: 'formato' | 'noAcepta' | 'sinInternet' }>
  abrirPaginaAcoustid: () => Promise<void>
  elegirCompartir: () => Promise<EstadoCompartir>
  dejarDeCompartir: () => Promise<EstadoCompartir>
  ajustarCompartir: (c: { subidas?: number; velocidadKib?: number; pausarAlBajar?: boolean; alPrender?: boolean }) => Promise<EstadoCompartir>
  /** "Sí, guardar acá": confirma la carpeta que se muestra (la primera vez). */
  confirmDestino: () => Promise<Destino>
  options: () => Promise<NapiaOptions>
  setOptions: (o: NapiaOptions) => Promise<NapiaOptions>
  /** Lo que ya se bajó antes de esta misma lista (su `_index.csv`). */
  previous: (name: string) => Promise<IndexSummary | null>
  /** Cuáles de los temas de la lista ya están en PAILA (según las opciones: si no saltea, ninguno). */
  yaTenes: (list: NapiaList) => Promise<YaTenes>
  /** La tanda: las listas para bajar una detrás de otra. */
  tanda: () => Promise<TandaEstado>
  onTanda: (cb: (t: TandaEstado) => void) => () => void
  /** Suma una lista al final de la tanda (también mientras baja otra). */
  /** `ronda`: de «Buscar de otra forma», con qué ronda de otra-vuelta.ts va (rondaDe, napia-tanda.ts). */
  sumarATanda: (list: NapiaList, reintento?: boolean, ronda?: number) => Promise<TandaEstado>
  sacarDeTanda: (id: string) => Promise<TandaEstado>
  renombrarEnTanda: (id: string, name: string) => Promise<TandaEstado>
  moverEnTanda: (id: string, delta: number) => Promise<TandaEstado>
  /** Vuelve a poner en espera una lista que ya terminó. */
  deNuevoEnTanda: (id: string) => Promise<TandaEstado>
  /** Saca de la vista las que ya terminaron. */
  limpiarTanda: () => Promise<TandaEstado>
  /** Baja las listas en espera, una detrás de otra (si la tanda estaba frenada, sigue). */
  start: () => Promise<RunStatus>
  /** Corta. Con `saltear`, corta solo la lista actual y sigue con la próxima. */
  cancel: (saltear?: boolean) => Promise<RunStatus>
  historial: () => Promise<EntradaHistorial[]>
  sacarDelHistorial: (id: string) => Promise<EntradaHistorial[]>
  /** Borra todo el historial (no toca lo bajado). */
  vaciarHistorial: () => Promise<EntradaHistorial[]>
  /** Saca un tema de la lista que está bajando (la X): no se busca más. false: no se pudo (ya terminó, o no va por la conexión única). */
  sacarTema: (artist: string, title: string) => Promise<boolean>
  /** «Hecho con» (Ajustes): abre la página de sockseek o de Soulseek.NET (solo esas dos). */
  abrirCredito: (que: 'sockseek' | 'soulseekNet') => Promise<void>
  /** Otras formas de buscar cada tema (en el mismo orden). */
  variantes: (temas: Busqueda[]) => Promise<Variante[][]>
  /** Las formas concretas de buscar lo que no se consiguió (sin red). */
  formasDeBuscar: (temas: Falta[]) => Promise<FormasDeBuscar[]>
  /** Abre PAILA en su Bandeja con lo que llegó a esa carpeta (`tema`: tu copia en la Biblioteca; `rastro`: dónde quedó lo de esa lista). */
  verEnPaila: (folder: string, tema?: string, rastro?: string) => Promise<'abierto' | 'noEsta'>
  status: () => Promise<RunStatus>
  onStatus: (cb: (s: RunStatus) => void) => () => void
  openFolder: (path: string) => Promise<void>
  /** Guarda lo que no se encontró como lista de texto, para probar más tarde o buscarlo por otro lado. */
  saveMissing: (temas?: Busqueda[], nombre?: string) => Promise<string | null>
  openPaila: () => Promise<'abierto' | 'yaAbierto' | 'noEsta'>
  /** Cómo está el puerto; con `probar`, le pide al router que lo abra un momento (y lo vuelve a cerrar) para ver si puede. */
  puerto: (probar?: boolean) => Promise<PuertoInfo>
  /** Abre en el navegador la página del router (la puerta de enlace que encontró NAPIA). */
  openRouter: () => Promise<void>
  pathForFile: (f: File) => string
}
