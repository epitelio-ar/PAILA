// IPC de «¿Dónde quedó cada tema?» (Sonido): las listas del historial de NAPIA (solo lectura) y dónde quedó cada tema que llegó
// (core/rastro-napia.ts, core/rastro-bajadas.ts). Los botones son los de siempre: recuperar de la papelera (Trash.restore) y deshacer un
// reemplazo (Replacer.undo); nada nuevo que borre. Y la pasada de «Faltan»: lo que figuraba «llegó» y ya no está en ningún lado vuelve a
// faltar (core/faltan-vuelven.ts), al abrir PAILA y cada vez que se mira esta parte. Lo registra ipc/inbox.ts.
import { pedido } from '../pedidos'
import { TODAS, detalleRastro, historialNapia, listasRastro } from '@paila/core/rastro-napia'
import { faltanQueVuelven, faltasQueVolvieron } from '@paila/core/faltan-vuelven'
import type { OpcionesRastro } from '@paila/core/rastro-bajadas'
import { H } from '@paila/core/history-text'
import type { ResultadoRastro } from '@paila/shared/types'
import type { Ctx } from '../context'

export interface RastroDeps {
  /** Las carpetas de datos de NAPIA (la portable primero): ahí está su historial. */
  carpetasNapia: () => string[]
  /** Las carpetas de la Bandeja (la de ahora y la de NAPIA): ahí están «usados» y «no-sirvió». */
  bandejas: () => string[]
  /** «Mejorar calidad» cambió (para que la pantalla la vuelva a pedir). */
  cambioLista: () => void
}

/** Lo que se espera después de abrir para la primera pasada de «Faltan» (que PAILA arranque sin trabajo de más). */
const PRIMERA_PASADA_MS = 30_000

export function registerRastro(c: Ctx, d: RastroDeps) {
  const db = c.lib.db
  const opciones = (): OpcionesRastro => ({ raices: c.lib.roots(), bandejas: d.bandejas() })
  const historial = () => historialNapia(d.carpetasNapia())
  const pasada = () => {
    try { if (faltanQueVuelven(db, opciones()).length) d.cambioLista() } catch { /* la base ocupada: la próxima vez */ }
  }
  const t = setTimeout(pasada, PRIMERA_PASADA_MS)
  t.unref?.()

  pedido('rastro:listas', () => listasRastro(historial()))
  pedido('rastro:detalle', (_e, id: string) => { pasada(); return detalleRastro(db, opciones(), historial(), id || TODAS) })
  pedido('rastro:volvieron', () => faltasQueVolvieron(db))
  // recuperar tus versiones de la papelera (las de Duplicados): de a una tanda por vez, como el botón de la Papelera
  pedido('rastro:recuperar', (_e, items: { batchId: number; fileId: number }[]) => c.withPaused(async (): Promise<ResultadoRastro> => {
    const r: ResultadoRastro = { hechos: 0, fallas: [] }
    const porTanda = new Map<number, number[]>()
    for (const x of items) porTanda.set(x.batchId, [...(porTanda.get(x.batchId) ?? []), x.fileId])
    for (const [batch, ids] of porTanda) {
      try {
        const res = await c.trash.restore(batch, ids)
        r.hechos += res.moved
        r.fallas.push(...res.failed.map((f) => ({ rel: f.rel, error: f.error })))
        // acá se pidió recuperar esa versión: si justo se vació la papelera, hay que decirlo (restaurar ya no lo da como falla: D229)
        if (res.borrados) r.fallas.push({ rel: '', error: H.noVolvieron(res.borrados) })
      } catch (e) { r.fallas.push(...ids.map(() => ({ rel: '', error: (e as Error).message }))) }
    }
    return r
  }))
  // deshacer un reemplazo (el de la Bandeja o Sonido): vuelve tu versión y la nueva va a la papelera, como en el Historial
  pedido('rastro:deshacer', (_e, ids: number[]) => c.withPaused((): ResultadoRastro => {
    const r: ResultadoRastro = { hechos: 0, fallas: [] }
    for (const id of ids) {
      try { c.replacer.undo(id); r.hechos++ } catch (e) { r.fallas.push({ rel: '', error: (e as Error).message }) }
    }
    return r
  }))
}
