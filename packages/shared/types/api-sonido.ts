// Sonido, una sola historia (MASTERPLAN-5, 2.4 y etapa 5): suena mal → buscar mejor con NAPIA → llegó (la Bandeja lo reconoce y lo
// verifica) → aplicar, sin cambiar de ventana. El estado de NAPIA (lo lee PAILA de su enlace: core/sockseek/enlace.ts) y el resumen de
// las tres partes. Lo responde apps/paila/electron/ipc/sonido.ts. «¿Dónde quedó cada tema?», apps/paila/electron/ipc/rastro.ts.
import type { DetalleRastro, FaltaQueVuelve, ListaRastro, ResultadoRastro } from './rastro'

/** Un tema que terminó en NAPIA: llegó bien, llegó trucho o no estaba. */
export interface UltimoNapiaVista { artist: string; title: string; estado: 'llego' | 'trucho' | 'noEsta'; frase: string }

/**
 * Dónde queda lo que NAPIA baja: `bandeja` (su carpeta la vigila la Bandeja: espera ahí hasta «Pasar a tu Música»), `musica` (está
 * adentro de tu música y nadie la vigila: PAILA lo suma al escanear) o `afuera` (queda en esa carpeta). Lo decide core/llegada.ts.
 */
export type DestinoLlegada = 'bandeja' | 'musica' | 'afuera'

/** En qué anda NAPIA, visto desde PAILA. */
export interface EstadoNapia {
  /** NAPIA está abierta (escribió hace poco). */
  abierta: boolean
  corriendo: boolean
  lista: string | null
  hechos: number
  total: number
  bajados: number
  truchos: number
  noEncontrados: number
  /** Listas que esperan en la tanda. */
  enEspera: number
  /** Qué le falta para bajar (null: lista). */
  falta: 'sockseek' | 'cuenta' | 'carpeta' | null
  ultimos: UltimoNapiaVista[]
  /** Cómo terminó la última lista. */
  /**
   * `carpeta`: donde quedó lo que bajó esa lista (para ir a verlo), si existe. `donde`: qué pasa con lo que llegó ahí, para decirlo
   * y para que el clic lleve al lugar que corresponde. `carpetaNapia`: la carpeta donde NAPIA guarda todo. Sale de dónde están esos
   * archivos y de si ya son temas (core/llegada-fin.ts). Con `donde: 'musica'`: `sumando` true, PAILA lo está escaneando o por
   * hacerlo sola; false, ya son temas de Tu música; `faltaEscanear`, no entraron y PAILA no lo va a hacer sola ahora.
   */
  fin: { lista: string; bajados: number; /** De los bajados, los que ya estaban y nunca se habían avisado. */ deAntes?: number; porCorte?: boolean; /** Quedaron en la Bandeja para que los escuches: no son bajados. */ paraEscuchar?: number; noConseguidos: number; hora: number; cortada: boolean; carpeta?: string | null; donde?: DestinoLlegada; carpetaNapia?: string | null; sumando?: boolean; faltaEscanear?: boolean; /** Quedó en un disco de tu música que no está conectado: se suma al volver. */ discoAfuera?: boolean } | null
  /** Un problema que frena a NAPIA (Soulseek no contesta, la cuenta, el router), en palabras. */
  problema?: string | null
  /** Temas que ya bajaron con la carpeta entera de un disco y falta revisar: todavía no cuentan en `hechos` ni en `bajados`. */
  sinRevisar?: number
}

export interface EjemploSonido { key: string; fileId: number | null; artist: string; title: string; grade: string | null; frase: string }
/** Lo que llegó a la Bandeja, en una frase. */
export interface LlegadaSonido { path: string; name: string; decision: string; frase: string; artist: string | null; title: string | null; /** Las copias mejores: el tema tuyo que reemplazan. */ fileId?: number; rel?: string; /** No se pudo cambiar la última vez: el motivo está en `frase`, y no va tildada hasta que la vuelvas a tildar. */ fallo?: boolean }

/** Las copias mejores que llegaron, ya sumadas a lo que vas a aplicar: la misma lista en la Bandeja y en Sonido. */
export interface MejoresLlegadas {
  /** Las tildadas (las que se cambian) y las que destildaste o no se pudieron aplicar. */
  enLista: number; apagadas: number
  /** Una por tema tuyo; `decision`: 'reemplazar' (tildada) o 'apagado'. */
  mejores: LlegadaSonido[]
}

export interface ResumenSonido {
  /** Temas tuyos que suenan peor de lo que podrían (sin los reemplazados, los ignorados ni los que ya llegaron). */
  suenanMal: { n: number; ejemplos: EjemploSonido[] }
  /** Temas que PAILA todavía no escuchó: mientras haya, «suenan mal» es «por ahora», y ninguno no quiere decir que esté todo bien. */
  porEscuchar: number
  /** Los de tus listas (y los que les faltan a tus discos) que no tenés. */
  faltan: { n: number; /** los que se mandan a NAPIA (los demás no se pueden buscar así) */ van: number; ejemplos: EjemploSonido[] }
  llegaron: {
    /** Copias mejores verificadas, ya sumadas a lo que vas a aplicar (PAILA propone). */
    enLista: number
    /** De esas, las que destildaste o no se pudieron aplicar. */
    apagadas: number
    /** Temas que no tenías, los mismos que cuenta la Bandeja (D231), y los archivos que pasa el botón: sin los que hoy ya tenés con el mismo nombre (en la Bandeja vienen sin tildar). */
    nuevos: number
    rutas: string[]
    /** Lo que no sirvió o hay que mirar a mano. */
    otros: LlegadaSonido[]
    /** Cuántos son en total (`otros` trae los primeros 12 para mostrar). */
    otrosN: number
    /** De esos, cuántos no mejoran el tuyo, cuántos hay que mirar y cuántos no se pudieron revisar (los números de la Bandeja). */
    noSirven?: number; mirar?: number; conError?: number
    /** Las copias mejores, con su frase (para ver qué entra). */
    mejores: LlegadaSonido[]
    /** Archivos esperando que la Bandeja los revise. */
    revisando: number
  }
  /** Lo de «Suenan mal» que no se manda solo a NAPIA (no se puede conseguir así), por motivo. Se puede mandar a mano (`calidadAfuera`). */
  noSeMandan: { n: number; grupos: { motivo: string; temas: { key: string; artist: string; title: string }[] }[] }
  /** La carpeta que vigila la Bandeja (null: ninguna). */
  bandeja: string | null
  /** Sin Bandeja: dónde queda lo que baje NAPIA (`musica`: baja adentro de tu música y aparece en Tu música, no en «Llegaron»). */
  napiaBaja?: DestinoLlegada | null
}

/** `calidadAfuera`: lo de «Suenan mal» que PAILA no manda solo (no-se-manda.ts), a mano igual. */
export type QueMandar = 'calidad' | 'faltan' | 'calidadAfuera'

export interface SonidoApi {
  sonidoResumen(): Promise<ResumenSonido>
  /** Solo las copias mejores (la Bandeja), y tildar o destildar algunas. */
  mejoresLlegadas(): Promise<MejoresLlegadas>
  tildarMejores(fileIds: number[], on: boolean): Promise<MejoresLlegadas>
  /** La dirección para escuchar un archivo que llegó a la Bandeja (el tuyo: `audioUrl`). */
  escucharLlegada(path: string): Promise<string>
  napiaEstado(): Promise<EstadoNapia | null>
  /** Avisa cada vez que cambia lo que dice NAPIA (cada 3 s mientras baja). */
  onNapiaEstado(cb: (e: EstadoNapia | null) => void): () => void
  /** Manda a NAPIA lo que suena mal o lo que falta, y que empiece a bajar sola (sin traerla adelante si está lista). */
  mandarANapia(que: QueMandar): Promise<{ count: number; bandeja: string | null } | null>
  /** Trae NAPIA adelante (para lo que solo se hace ahí: la cuenta de Soulseek, la carpeta). */
  verNapia(): Promise<void>
  /** Tilda o destilda copias mejores (de esos temas): siguen a la vista; Aplicar saltea las destildadas. */
  tildarReemplazos(fileIds: number[], on: boolean): Promise<ResumenSonido>
  /** Las listas de NAPIA donde llegó algo (la más nueva primero), con cómo terminó cada una. */
  rastroListas(): Promise<ListaRastro[]>
  /** Dónde quedó cada tema de una lista ("todas": de todas, una vez cada tema). */
  rastroDetalle(id: string): Promise<DetalleRastro>
  /** Recupera de la papelera versiones tuyas que fueron ahí por Duplicados. */
  rastroRecuperar(items: { batchId: number; fileId: number }[]): Promise<ResultadoRastro>
  /** Deshace reemplazos (vuelve tu versión; la nueva va a la papelera). */
  rastroDeshacer(replacementIds: number[]): Promise<ResultadoRastro>
  /** Lo que figuraba «llegó» y volvió a faltar porque el archivo ya no estaba. */
  rastroVolvieron(): Promise<FaltaQueVuelve[]>
}
