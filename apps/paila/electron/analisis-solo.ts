// Los temas nuevos se analizan solos, en segundo plano (core/analisis-solo.ts): cada minuto, al volver la corriente y al terminar
// un trabajo pesado, mira si hay temas sin analizar y si puede arrancar sin molestar. Mientras corre un trabajo pesado (Track ID,
// convertir, exportar…), el análisis que arrancó solo queda en pausa y sigue cuando termina. Los pedidos de la ventana: ver y
// prender o apagar la opción (Configuración) y «Analizar» a mano.
import { powerMonitor } from 'electron'
import type { Library } from '@paila/core/library'
import type { JobState } from '@paila/core/jobs'
import { AJUSTE_ANALISIS_SOLO, AnalisisSolo, analisisSoloPrendido, hayTrabajoPesado, pendientesAlDia } from '@paila/core/analisis-solo'
import { guardarAjuste, leerAjuste } from '@paila/core/datos/ajustes'
import type { EstadoAnalisisSolo } from '@paila/shared/types'
import { pedido } from './pedidos'

/** Cada cuánto mira. Un tema nuevo entra por un escaneo, que ya sigue con el análisis: esto junta lo que quedó esperando. */
const CADA_MS = 60_000

export interface VigiaSolo {
  /** Empieza a mirar (al abrir, después de lo que hace PAILA sola al arrancar). */
  empezar(): void
  /** Terminó un análisis, con cómo terminó. */
  termino(como: 'ok' | 'stopped' | 'error' | null): void
  /** Cambió la lista de trabajos (la barra de trabajos). */
  trabajos(lista: JobState[]): void
  mirar(): void
  prendido(): boolean
}

export interface OpcionesVigia {
  lib: Library
  /** Analizar lo pendiente; `solo`: en segundo plano (pocos núcleos, se pausa a batería). */
  analyze: (o: { solo: boolean }) => Promise<void>
  /** PAILA cambiando archivos, calculando grillas o separando una voz. */
  ocupada: () => boolean
  /** Hay ffmpeg y no está abierta solo para mirar. */
  puede: () => boolean
  avisar: (e: EstadoAnalisisSolo) => void
}

export function vigilarAnalisisSolo(o: OpcionesVigia): VigiaSolo {
  const { lib } = o
  const prendido = () => analisisSoloPrendido(leerAjuste(lib.db, AJUSTE_ANALISIS_SOLO))
  const aBateria = () => { try { return powerMonitor.isOnBatteryPower() } catch { return false } }
  let pesado = false
  let soltar: (() => void) | null = null
  const contar = pendientesAlDia(lib.db)
  const solo = new AnalisisSolo({
    momento: () => ({ prendido: prendido(), puede: o.puede(), corriendo: lib.status.running, ocupada: pesado || o.ocupada(), aBateria: aBateria() }),
    pendientes: () => contar(lib.roots().filter((r) => r.available).map((r) => r.id)),
    arrancar: () => { void o.analyze({ solo: true }).catch((e) => console.error('[análisis solo]', e)) },
    avisar: o.avisar,
  })
  // al salir, la base se cierra con el análisis todavía cortando: lo que termina después no la mira más (antes, «statement has been finalized»)
  const cerrada = () => !lib.db.isOpen
  let sabido: EstadoAnalisisSolo = { prendido: true, pendientes: 0, espera: null }
  const estado = () => { if (!cerrada()) sabido = solo.estado(); return sabido }
  const mirar = () => { if (cerrada()) return; try { solo.mirar() } catch (e) { console.error('[análisis solo]', e) } }
  let timer: NodeJS.Timeout | null = null
  // la corriente vuelve: un rato después (si al abrir esperaba el cargador, primero escanea main.ts)
  powerMonitor.on('on-ac', () => setTimeout(mirar, 10_000))
  powerMonitor.on('on-battery', mirar)

  pedido('analisisSolo:estado', estado)
  pedido('analisisSolo:prender', (_e, on: boolean) => {
    guardarAjuste(lib.db, AJUSTE_ANALISIS_SOLO, on ? '1' : '0')
    // apagarlo frena el que corre solo (el que pidió la persona sigue)
    if (!on && lib.status.running && lib.status.job === 'analysis' && lib.status.solo) lib.stop()
    if (on) mirar()
    return estado()
  })
  pedido('analisisSolo:ahora', () => { void o.analyze({ solo: false }).catch((e) => console.error('[análisis]', e)) })

  return {
    empezar: () => { if (!timer) timer = setInterval(mirar, CADA_MS) },
    termino: (como) => { if (cerrada()) return; try { solo.termino(como) } catch (e) { console.error('[análisis solo]', e) } mirar() },
    trabajos: (lista) => {
      const ahora = hayTrabajoPesado(lista)
      if (ahora === pesado) return
      pesado = ahora
      const s = lib.status
      if (ahora && s.running && s.job === 'analysis' && s.solo) soltar = lib.hold('trabajo')
      if (!ahora) { soltar?.(); soltar = null; setTimeout(mirar, 5000) }
    },
    mirar,
    prendido,
  }
}
