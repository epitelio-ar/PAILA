// Los temas nuevos se analizan solos, en segundo plano (el autor, 12/12, para la 1.1): cuándo arranca el análisis sin que nadie
// lo pida y cuándo espera. Sin Electron: la app (electron/analisis-solo.ts) le dice cómo está todo y lo mira cada minuto.
// Nunca escribe en los archivos de música: el análisis solo los lee y guarda en la base.
import type { EstadoAnalisisSolo } from '@paila/shared/types'
import type { Db } from './db'
import { ANALYSIS_COUNT, ANALYSIS_VERSION, PENDING } from './queue'

/** El ajuste de Configuración: prendido de fábrica ('0' = apagado). */
export const AJUSTE_ANALISIS_SOLO = 'analisis.solo'
export const analisisSoloPrendido = (valor: string | null) => valor !== '0'

/**
 * Los trabajos que no leen audio ni mueven archivos (buscan en internet o bajan un modelo): con ellos el análisis no espera.
 * Cualquier otro (Track ID, convertir, exportar, separar voz, Aplicar…) lo hace esperar, y si ya corría solo, lo pausa.
 */
export const TRABAJOS_LIVIANOS = new Set(['albums', 'covers', 'genres', 'isrc', 'isrc-deezer', 'mb', 'names', 'estilo-modelo', 'separar-modelo'])
export const hayTrabajoPesado = (trabajos: { kind: string; running: boolean }[]) => trabajos.some((t) => t.running && !TRABAJOS_LIVIANOS.has(t.kind))

/** Lo que falta analizar y una firma de esos temas: si no cambió desde el último análisis, no se vuelve a intentar. */
export interface Pendientes { n: number; firma: string }

/**
 * Los temas nuevos o cambiados sin analizar (la misma cola del análisis, core/queue.ts), solo en las carpetas que están
 * (`raices`: los ids de las conectadas). Lo ya analizado no cuenta, ni lo que no se pudo leer. Con el índice resumen: es barato.
 */
export function pendientesNuevos(db: Db, raices: number[]): Pendientes {
  if (!raices.length) return { n: 0, firma: '0' }
  const r = db.prepare(
    `SELECT COUNT(*) AS n, TOTAL(f.id) AS ids, TOTAL(f.size) AS tam, TOTAL(f.mtime) AS mt FROM files f LEFT JOIN ${ANALYSIS_COUNT} ON a.file_id = f.id
     WHERE ${PENDING} AND f.root_id IN (${raices.map(() => '?').join(', ')})`,
  ).get(ANALYSIS_VERSION, ...raices) as { n: number; ids: number; tam: number; mt: number }
  return { n: r.n, firma: `${r.n}:${r.ids}:${r.tam}:${r.mt}` }
}

/**
 * `pendientesNuevos` para mirar cada minuto: si la base no cambió desde la última cuenta (nadie escribió nada: `total_changes()`
 * de esta conexión, la única que escribe) ni las carpetas conectadas, devuelve la misma sin consultar. Con 5.600 temas la cuenta
 * tarda unos 13 ms; con 100.000 serían unos 250, y la PC quieta no tiene por qué pagarlos cada minuto.
 */
export function pendientesAlDia(db: Db): (raices: number[]) => Pendientes {
  let ultima: { cambios: number; raices: string; p: Pendientes } | null = null
  return (raices) => {
    const cambios = (db.prepare('SELECT total_changes() AS n').get() as { n: number }).n, clave = raices.join(',')
    if (ultima && ultima.cambios === cambios && ultima.raices === clave) return ultima.p
    ultima = { cambios, raices: clave, p: pendientesNuevos(db, raices) }
    return ultima.p
  }
}

/** Cómo está todo ahora (lo arma la app). */
export interface Momento {
  /** «Analizar solo lo nuevo» en Configuración. */
  prendido: boolean
  /** Hay ffmpeg y PAILA no está abierta solo para mirar (`PAILA_SOLO_LECTURA`). */
  puede: boolean
  /** Ya hay un escaneo o un análisis (pedido o solo) en marcha, aunque esté en pausa. */
  corriendo: boolean
  /** PAILA está cambiando archivos (Aplicar, deshacer…), calculando grillas, separando una voz o con otro trabajo pesado. */
  ocupada: boolean
  aBateria: boolean
}

export type Decision = 'arranca' | 'apagado' | 'no-puede' | 'corriendo' | 'nada' | 'ya-visto' | 'bateria' | 'ocupada'

/**
 * ¿Arranca ahora? Solo si está prendido, hay temas sin analizar que no se intentaron ya tal cual están (`quedo`: la firma de lo
 * que quedó al terminar el último análisis: archivos que no estaban, ilegibles, o lo que quedó al detenerlo a mano), está
 * enchufada y PAILA no está haciendo otra cosa pesada.
 */
export function decidir(m: Momento, p: Pendientes, quedo: string | null): Decision {
  if (!m.prendido) return 'apagado'
  if (!m.puede) return 'no-puede'
  if (m.corriendo) return 'corriendo'
  if (!p.n) return 'nada'
  if (p.firma === quedo) return 'ya-visto'
  if (m.aBateria) return 'bateria'
  if (m.ocupada) return 'ocupada'
  return 'arranca'
}

export interface OpcionesSolo {
  momento: () => Momento
  pendientes: () => Pendientes
  /** Arranca el análisis en segundo plano. */
  arrancar: () => void
  /** Avisa a la pantalla cuando cambia lo que se muestra. */
  avisar: (e: EstadoAnalisisSolo) => void
}

/** El que mira: cada vez que la app lo llama (cada minuto, al volver la corriente, al terminar un trabajo) decide y avisa. */
export class AnalisisSolo {
  private quedo: string | null = null
  /** El último análisis lo detuvo la persona (o se apagó la opción): lo que quedó se ofrece con «Analizar», no arranca solo. */
  private detenido = false
  private ultimo: EstadoAnalisisSolo = { prendido: true, pendientes: 0, espera: null }
  private avisado = ''

  constructor(private o: OpcionesSolo) {}

  /** Decide y, si toca, arranca. `arrancar = false`: solo pone al día lo que se muestra (lo que pide la pantalla al abrirse). */
  mirar(arrancar = true): Decision {
    const m = this.o.momento()
    // mientras corre, lo pendiente cambia a cada tema: no se cuenta (la barra de arriba ya muestra el avance)
    const p = m.corriendo ? { n: 0, firma: '' } : this.o.pendientes()
    const d = decidir(m, p, this.quedo)
    const arranca = d === 'arranca' && arrancar
    if (arranca) { this.detenido = false; this.o.arrancar() }
    const espera = !p.n || arranca ? null
      : d === 'apagado' ? 'apagado' : d === 'bateria' ? 'bateria' : d === 'ocupada' ? 'ocupada' : d === 'ya-visto' && this.detenido ? 'detenido' : null
    this.ultimo = { prendido: m.prendido, pendientes: m.corriendo ? 0 : p.n, espera }
    const json = JSON.stringify(this.ultimo)
    if (json !== this.avisado) { this.avisado = json; this.o.avisar(this.ultimo) }
    return d
  }

  /**
   * Terminó un análisis (solo o pedido; bien, detenido o con error): lo que quedó sin analizar no se vuelve a intentar hasta que
   * cambie (un tema nuevo, otro escaneo). Así un archivo que no está o no se puede leer no lo hace arrancar cada minuto.
   */
  termino(como: 'ok' | 'stopped' | 'error' | null) {
    this.quedo = this.o.pendientes().firma
    this.detenido = como === 'stopped'
  }

  /** Lo que se muestra ahora, al día, sin arrancar nada. */
  estado(): EstadoAnalisisSolo { this.mirar(false); return this.ultimo }
}
