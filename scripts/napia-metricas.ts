// Las cuentas de una bajada de NAPIA para comparar la forma vieja (tramos de 25) con la nueva (sin tandas, 08/12): cuándo llegó
// el primer tema, temas por hora, el hueco más largo sin que llegue nada, cuánto esperó cada trucho su otra fuente y cuántos
// relevos hubo. Lo usa scripts/napia-calidad.ts (mira el estado cada pocos segundos y al final escribe el resumen).
// Cuenta toda la tanda: NAPIA suma sola, al final, una lista «buscar de otra forma» con lo que nadie tenía, y el estado muestra
// solo la lista en curso; por eso guarda el último estado de cada tema y las líneas del registro que ya vio.
import fs from 'node:fs'
import type { RunStatus } from '@paila/shared/napia'

const RESUELTO = new Set(['reemplazado', 'soloFalsa', 'sinMejor'])

export class Metricas {
  private llego = new Map<string, number>()
  private trucho = new Map<string, number>()
  private resuelto = new Map<string, number>()
  private ultimo = new Map<string, { state: string; calidad?: string }>()
  private lineas = new Set<string>()
  constructor(private readonly t0: number) {}

  /** Cada vez que se mira el estado. */
  ver(s: RunStatus, ahora = Date.now()) {
    const seg = (ahora - this.t0) / 1000
    for (const t of s.tracks) {
      const k = `${t.artist} - ${t.title}`, c = t.calidad?.estado
      if (t.state === 'bajado' && !this.llego.has(k)) this.llego.set(k, seg)
      if ((c === 'trucho' || c === 'otraFuente') && !this.trucho.has(k)) this.trucho.set(k, seg)
      if (this.trucho.has(k) && !this.resuelto.has(k) && c && RESUELTO.has(c)) this.resuelto.set(k, seg)
      // en la lista «otra forma» un tema que no estaba vuelve a aparecer: lo último que se sabe de él es lo que vale
      this.ultimo.set(k, { state: t.state, calidad: c })
    }
    for (const l of s.log) if (l.startsWith('[napia]')) this.lineas.add(l)
  }

  /** El resumen al terminar. `fin`: cuándo terminó (ms); `s`: el último estado. */
  resumen(s: RunStatus, fin = Date.now()) {
    const dur = (fin - this.t0) / 1000
    const llegadas = [...this.llego.values()].sort((a, b) => a - b)
    const marcas = [0, ...llegadas, dur]
    const hueco = marcas.slice(1).reduce((m, x, i) => Math.max(m, x - marcas[i]), 0)
    if (s) this.ver(s, fin)
    const todos = [...this.ultimo.values()]
    const bajados = todos.filter((t) => (t.state === 'bajado' || t.state === 'yaEstaba') && (!RESUELTO.has(t.calidad ?? '') || t.calidad === 'reemplazado')).length
    const resueltos = todos.filter((t) => !['espera', 'buscando', 'bajando'].includes(t.state)).length
    const noSePudo = todos.length - bajados
    // el tiempo perdido: la suma de los huecos de más de un minuto sin que llegue nada
    const perdido = marcas.slice(1).reduce((m, x, i) => m + Math.max(0, x - marcas[i] - 60), 0)
    const log = [...this.lineas]
    const esperas = [...this.trucho].map(([k, d]) => (this.resuelto.get(k) ?? dur) - d)
    return {
      segundos: Math.round(dur), temas: todos.length, bajados, resueltos, noSePudo, perdidoEnHuecos: Math.round(perdido),
      primerTema: llegadas.length ? Math.round(llegadas[0]) : null,
      temasPorHora: Math.round((bajados / dur) * 3600), resueltosPorHora: Math.round((resueltos / dur) * 3600),
      huecoMasLargo: Math.round(hueco), truchos: this.trucho.size, esperaTruchoMax: esperas.length ? Math.round(Math.max(...esperas)) : 0,
      esperaTruchoMedia: esperas.length ? Math.round(esperas.reduce((a, b) => a + b, 0) / esperas.length) : 0,
      relanzadas: log.filter((l) => /\[napia\] (Relevo|Handover|Nada avanzaba|Nothing was moving)/.test(l)).length,
      vueltas: log.filter((l) => /\[napia\] (Vuelta|Round) \d/.test(l)).length,
      tramos: log.filter((l) => /\[napia\] (Tramo|Part) \d/.test(l)).length,
      llegadas: llegadas.map((x) => Math.round(x)),
    }
  }

  /** Lo escribe en un .json (para la bitácora). */
  guardar(archivo: string, s: RunStatus, extra: Record<string, unknown> = {}) {
    const r = { ...extra, ...this.resumen(s) }
    fs.writeFileSync(archivo, JSON.stringify(r, null, 1))
    return r
  }
}
