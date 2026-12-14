// La revisión de los FLAC por dentro, de noche (V24e; la lógica en core/flac-suma.ts). Cada 5 minutos mira si es de noche
// (de 1 a 7), si la compu está quieta hace un rato, enchufada, y si PAILA no está haciendo otra cosa (escanear, analizar, cambiar
// archivos, otro trabajo pesado); si es así, revisa FLAC de a uno, con prioridad baja, y para apenas se toca la compu, se
// desenchufa, arranca otra cosa o se hace de día. «Revisar ahora» (Configuración) arranca sin esperar a la noche. Sale como un
// trabajo más en la barra de trabajos, así a la mañana se ve cuántos revisó y si encontró alguno dañado.
import { powerMonitor } from 'electron'
import type { Library } from '@paila/core/library'
import type { Jobs } from '@paila/core/jobs'
import { flacsPendientes, guardarRevision, resumenFlac, revisarFlac, revisarTanda, type FlacPendiente } from '@paila/core/flac-suma'
import { QUIETA_SEG } from '@paila/core/analysis/intensity'
import { guardarAjuste, leerAjuste } from '@paila/core/datos/ajustes'
import type { EstadoFlacNoche } from '@paila/shared/types'
import { cant, textos } from '@paila/shared/idioma'
import { pedido } from './pedidos'

const T = textos({
  trabajo: { es: 'Revisando que los FLAC estén sanos', en: 'Checking that FLAC files are intact' },
  fin: {
    es: (n: number, mal: number) => `${cant(n, 'FLAC revisado', 'FLAC revisados')}${mal ? `: ${cant(mal, 'dañado', 'dañados')} (están en «Dañados»)` : ', todos sanos'}`,
    en: (n: number, mal: number) => `${cant(n, 'FLAC file checked', 'FLAC files checked')}${mal ? `: ${cant(mal, 'damaged', 'damaged')} (they are in “Damaged”)` : ', all intact'}`,
  },
  nadaOcupada: {
    es: 'No se revisó ningún FLAC: PAILA está ocupada con otra cosa (escaneando, analizando o cambiando archivos). Probá «Revisar ahora» cuando termine.',
    en: 'No FLAC file was checked: PAILA is busy with something else (scanning, analyzing or changing files). Try “Check now” when it finishes.',
  },
  nadaBateria: {
    es: 'No se revisó ningún FLAC: la compu está a batería. Enchufala y probá «Revisar ahora» de nuevo.',
    en: 'No FLAC file was checked: the computer is on battery. Plug it in and try “Check now” again.',
  },
  frenoOcupada: { es: ' (se frenó porque PAILA se puso a hacer otra cosa)', en: ' (it stopped because PAILA started doing something else)' },
  frenoBateria: { es: ' (se frenó porque la compu pasó a batería)', en: ' (it stopped because the computer switched to battery)' },
})

/** Por qué se frenó una revisión sin que nadie apretara Frenar. */
export type Motivo = 'ocupada' | 'bateria'

/** El texto del final: sin nada revisado por estar PAILA ocupada o a batería, dice eso (no «todos sanos»). */
export function finDeLaRevision(n: number, mal: number, motivo: Motivo | null): string {
  if (!motivo) return T.fin(n, mal)
  if (n === 0) return motivo === 'ocupada' ? T.nadaOcupada : T.nadaBateria
  return T.fin(n, mal) + (motivo === 'ocupada' ? T.frenoOcupada : T.frenoBateria)
}

const AJUSTE = 'flac.noche'
const CADA_MS = 5 * 60_000
/** De noche: desde la 1 hasta antes de las 7 (hora de la compu). */
export const esDeNoche = (d: Date) => d.getHours() >= 1 && d.getHours() < 7
/** Mientras revisa, alcanza con un minuto sin tocar la compu (al arrancar pide los 5 de «quieta» del análisis). */
const SIGUE_QUIETA_SEG = 60

export interface OpcionesFlacNoche {
  lib: Library
  jobs: Jobs
  ffmpeg: string | null
  /** PAILA cambiando archivos, calculando grillas o separando una voz. */
  ocupada: () => boolean
  /** No está abierta solo para mirar. */
  puede: () => boolean
}

export function vigilarFlacDeNoche(o: OpcionesFlacNoche) {
  const { lib, jobs } = o
  const prendido = () => leerAjuste(lib.db, AJUSTE) !== '0'
  const aBateria = () => { try { return powerMonitor.isOnBatteryPower() } catch { return false } }
  const quieta = (seg: number) => { try { return powerMonitor.getSystemIdleTime() >= seg } catch { return false } }
  const raices = () => lib.roots().filter((r) => r.available).map((r) => r.id)
  const otroTrabajo = () => lib.status.running || o.ocupada()
  let cortar: AbortController | null = null
  let manual = false
  let ultima: string | null = null

  const estado = (): EstadoFlacNoche => ({ prendido: prendido(), corriendo: !!cortar, ultima, ...resumenFlac(lib.db, raices()) })

  const correr = (aMano: boolean) => {
    if (cortar || !o.ffmpeg || !o.puede()) return
    const ff = o.ffmpeg
    const c = new AbortController()
    cortar = c; manual = aMano
    let mal = 0
    // por qué se frenó (si no fue Frenar ni la noche): para no decir «todos sanos» cuando no se revisó nada (prueba en la PC, 14/12)
    let motivo: Motivo | null = null
    const seguir = () => {
      if (c.signal.aborted) return false
      if (aBateria()) { motivo = 'bateria'; return false }
      if (otroTrabajo()) { motivo = 'ocupada'; return false }
      return manual || (prendido() && esDeNoche(new Date()) && quieta(SIGUE_QUIETA_SEG))
    }
    void jobs.run('flac', T.trabajo, async (h) => {
      const total = resumenFlac(lib.db, raices()).faltan
      h.update({ total })
      let hechos = 0
      const n = await revisarTanda({
        pendientes: () => flacsPendientes(lib.db, raices()),
        revisar: (p: FlacPendiente, señal) => {
          h.update({ current: lib.trackPath(p.id)?.split(/[\\/]/).pop() ?? '' })
          const f = lib.trackPath(p.id)
          return f ? revisarFlac(ff, f, señal) : Promise.resolve({ estado: 'noSe' as const })
        },
        guardar: (p, r) => guardarRevision(lib.db, p, r),
        alRevisar: (_p, r) => { hechos++; if (r.estado === 'mal') mal++; h.update({ done: hechos, found: mal }) },
        seguir: () => seguir() && !h.cancelled(),
        cortar: c.signal,
      })
      return n
    }, (n) => finDeLaRevision(n, mal, motivo)).catch((e) => console.error('[flac de noche]', e)).finally(() => { cortar = null; manual = false; ultima = new Date().toISOString() })
    // si deja de poder seguir mientras ffmpeg revisa un tema largo, se corta ese también
    const vigia = setInterval(() => { if (!cortar) clearInterval(vigia); else if (!seguir()) { c.abort(); clearInterval(vigia) } }, 5000)
  }

  const mirar = () => {
    try {
      if (cortar || !prendido() || !esDeNoche(new Date()) || aBateria() || !quieta(QUIETA_SEG) || otroTrabajo()) return
      if (lib.pendingAnalysis()) return // primero lo que falta analizar (lo hace el análisis solo)
      if (!flacsPendientes(lib.db, raices(), 1).length) return
      correr(false)
    } catch (e) { console.error('[flac de noche]', e) }
  }

  pedido('flacNoche:estado', () => estado())
  pedido('flacNoche:prender', (_e, on: boolean) => { guardarAjuste(lib.db, AJUSTE, on ? '1' : '0'); if (!on && cortar && !manual) cortar.abort(); return estado() })
  pedido('flacNoche:ahora', () => { correr(true); return estado() })
  pedido('flacNoche:frenar', () => { cortar?.abort(); return estado() })

  let timer: NodeJS.Timeout | null = null
  return { empezar: () => { if (!timer) timer = setInterval(mirar, CADA_MS) }, mirar }
}
