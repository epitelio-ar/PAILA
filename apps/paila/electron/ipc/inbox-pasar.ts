// "Pasar a tu Música": lo que llegó y no tenías (core/inboxadd.ts). Mueve archivos: candado y análisis en pausa; después escanea (así
// aparecen en la biblioteca) y analiza. El escaneo se pide: con un análisis corriendo no arrancaba y se perdía. Lo registra ipc/inbox.ts.
import type { InboxFlow } from '@paila/core/inboxflow'
import { conTuyoAlLado } from '@paila/shared/llegadas'
import type { InboxAddPlan, InboxResult } from '@paila/shared/types'
import type { Ctx } from '../context'
import { pedido } from '../pedidos'

export function registerPasar(c: Ctx, d: { flow: InboxFlow; resultados: () => InboxResult[]; carpeta: () => string | null; alTerminar: () => void }) {
  pedido('inbox:addPlan', (_e, solo?: string[]) => {
    const rs = d.resultados()
    return conTuyoAlLado(c.inboxAdd.plan(rs, d.carpeta(), solo), rs)
  })
  pedido('inbox:addApply', async (_e, plan: InboxAddPlan, chosen: string[], lista?: string) => { // lista: la playlist de lo que pasó
    // con la Bandeja elegida, también saca los ZIP que quedaron sin temas (core/inboxflow.ts, addToMusic)
    const r = await c.withPaused(() => {
      const carpeta = d.carpeta()
      return carpeta ? d.flow.addToMusic(carpeta, c.inboxAdd, plan, chosen) : c.inboxAdd.apply(plan, chosen)
    })
    d.alTerminar()
    if (r.added) c.pedirEscaneo(lista?.trim() ? { tanda: r.batch, lista } : undefined, r.folder) // la playlist se arma con ese escaneo entero (main.ts)
    return r
  })
}
