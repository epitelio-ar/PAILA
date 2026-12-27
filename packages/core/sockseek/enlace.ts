// El enlace entre NAPIA y PAILA (el autor, 1/11: "tienen que estar bien interconectadas en varios sentidos"). Cada una
// sigue en su ventana; NAPIA deja en sus datos un archivo chico (para-paila.json) con en qué anda y cómo terminó la última
// lista, y PAILA lo mira cada pocos segundos: muestra la bajada en su barra de trabajos, avisa cuando termina y anota en
// «Faltan o suenan mal» lo que no se consiguió. Sin sockets ni puertos: un archivo que se reemplaza entero (nunca a medias).
import fs from 'node:fs'
import path from 'node:path'

export interface FinLista {
  lista: string
  /** De los `bajados`, cuántos ya estaban en la carpeta y nunca se habían avisado (de-antes.ts). `porCorte`: llegaron antes de que se cortara de golpe. */
  deAntes?: number
  porCorte?: boolean
  /** Cuándo terminó (ms): PAILA avisa una sola vez por cada fin. */
  hora: number
  bajados: number
  /** Los que quedaron en la Bandeja para que los escuches (otra mezcla que la tuya): no son bajados. Sin el dato, ninguno. */
  paraEscuchar?: number
  /** Los que nadie tenía: PAILA los anota «No está en Soulseek» (fines.ts, finDe). Para decir cuántos no se consiguieron, `sinConseguir`. */
  noConseguidos: { artist: string; title: string }[]
  /** Cuántos no se consiguieron, por lo que sea: la misma cuenta que muestra NAPIA (napia-en-curso.ts, noConseguidosDe). Una NAPIA de antes no la manda. */
  sinConseguir?: number
  /** Su entrada en el Historial de NAPIA: con varias listas que terminaron juntas, de ahí se cuentan los temas (fines.ts, contarFines). Una NAPIA de antes no la manda. */
  entrada?: string
  /** Quedó sin terminar: la cortaste o se frenó sola (la conexión, la cuenta). */
  cortada: boolean
  /** La carpeta donde quedó lo que bajó esa lista (una NAPIA de antes no la manda: PAILA la deduce de la carpeta de NAPIA, core/llegada-fin.ts). */
  carpeta?: string
}

/** Los que nadie tenía, sin los renglones mal escritos: no frenan a los demás. */
export const nadieLosTenia = (f: Pick<FinLista, 'noConseguidos'>): FinLista['noConseguidos'] => (Array.isArray(f.noConseguidos) ? f.noConseguidos : []).filter((p) => typeof p?.artist === 'string' && typeof p.title === 'string')
/** Cuántos no se consiguieron, para decirlo. Lo usan la franja y el aviso de Windows de PAILA: hasta el 26/12 cada uno contaba por su lado (3 y 1). */
export const cuantosSinConseguir = (f: Pick<FinLista, 'noConseguidos' | 'sinConseguir'>): number => (typeof f.sinConseguir === 'number' ? f.sinConseguir : nadieLosTenia(f).length)

export interface EnlaceNapia {
  /** Cuándo lo escribió NAPIA (ms). Si NAPIA se cerró de golpe, el archivo queda viejo: ver `vigente`. */
  hora: number
  corriendo: boolean
  lista: string | null
  hechos: number
  total: number
  bajados: number
  /** Dónde guarda NAPIA lo bajado. */
  carpeta: string | null
  fin: FinLista | null
  /**
   * Los fines de antes de `fin`, del más viejo al más nuevo (24/12: con PAILA cerrada, si terminaban dos listas quedaba solo la última).
   * Hasta `MAX_FINES`. Opcional, como lo de abajo: una NAPIA vieja no lo escribe y una PAILA vieja no lo mira; si no hay, no está.
   */
  anteriores?: FinLista[]
  // Desde la Etapa 5 (MASTERPLAN-5, 2.4: el estado de NAPIA se ve en Sonido de PAILA, sin cambiar de ventana). Opcionales: una
  // NAPIA vieja no los escribe y PAILA muestra lo de antes. Los arma enlace-armar.ts.
  /** Temas de la lista que baja con al menos una copia que no sirvió (trucha, otra versión, no era música). Algunos ya se reemplazaron. */
  truchos?: number
  /** Temas que no se encontraron o no se pudieron bajar. */
  noEncontrados?: number
  /** Listas que esperan en la tanda, después de la que baja. */
  enEspera?: number
  /** Qué le falta a NAPIA para poder bajar (null: está lista): sockseek, la cuenta de Soulseek o confirmar la carpeta. */
  falta?: FaltaNapia | null
  /** Lo último que pasó, del más nuevo al más viejo (hasta 8): lo que llegó, lo trucho y lo que no estaba. */
  ultimos?: UltimoNapia[]
  /** Un problema que frena la bajada, en palabras ("Soulseek no contesta…"), para que PAILA también lo diga. */
  problema?: string | null
  /**
   * Temas que ya bajaron con la carpeta entera de un disco y falta revisar (E177, 22/12): no cuentan en `hechos` ni en `bajados`
   * hasta que se revisan. Opcional como los de arriba: una NAPIA vieja no lo escribe y una PAILA vieja no lo mira.
   */
  sinRevisar?: number
}

export type FaltaNapia = 'sockseek' | 'cuenta' | 'carpeta'
/** Un tema que terminó: llegó bien, llegó trucho (con lo que es en realidad, en palabras) o no estaba en Soulseek. */
/** `otraCopia`: llegó bien, pero la primera copia era trucha y NAPIA consiguió otra. */
/** `escuchar`: con `llego`, quedó en la Bandeja para que lo escuches (`es` dice por qué). */
/** `apartada`: no era trucha, pero mide otra mezcla que la tuya (`es` dice cuál). Va como `trucho` para una PAILA de antes. */
export interface UltimoNapia { artist: string; title: string; estado: 'llego' | 'trucho' | 'noEsta'; es?: string | null; otraCopia?: boolean; apartada?: boolean; escuchar?: boolean }

export const ARCHIVO_ENLACE = 'para-paila.json'
/** NAPIA lo reescribe cada 2 s mientras está abierta: más viejo que esto, NAPIA ya no está bajando. */
export const ENLACE_VENCE_MS = 15_000

export function escribirEnlace(carpetaDatos: string, e: EnlaceNapia) {
  const f = path.join(carpetaDatos, ARCHIVO_ENLACE)
  const tmp = f + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(e), 'utf8')
  fs.renameSync(tmp, f)
}

/** Cuántos fines se guardan para una PAILA que está cerrada. Donde duran es fines.json (fines.ts); acá viaja una copia, para una PAILA de antes. */
export const MAX_FINES = 30
/** Todos los fines que trae, del más viejo al más nuevo. */
export const finesDe = (e: EnlaceNapia | null): FinLista[] => [...(Array.isArray(e?.anteriores) ? e.anteriores : []), ...(e?.fin ? [e.fin] : [])].filter((f) => typeof f?.hora === 'number')

/** El enlace de la primera carpeta de datos de NAPIA que lo tenga (la portable primero), o null. */
export function leerEnlace(carpetas: string[]): EnlaceNapia | null {
  for (const d of carpetas) {
    try { return JSON.parse(fs.readFileSync(path.join(d, ARCHIVO_ENLACE), 'utf8')) as EnlaceNapia } catch { /* sin NAPIA o a medio escribir */ }
  }
  return null
}

/** ¿Está bajando de verdad? Un archivo viejo que dice "corriendo" es de una NAPIA que se cerró antes de avisar. */
export const vigente = (e: EnlaceNapia | null, ahora = Date.now()) => !!e && e.corriendo && ahora - e.hora < ENLACE_VENCE_MS
