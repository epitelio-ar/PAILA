// Los pedidos de elegir tema por tema en un disco de la Bandeja (core/inbox-elegidos.ts). Los registra ipc/inbox.ts.
import { cambiarElegidos, planElegidos, type ElegidosDeps } from '@paila/core/inbox-elegidos'
import { cant, textos } from '@paila/shared/idioma'
import type { ElegidoPlan } from '@paila/shared/types'
import type { Ctx } from '../context'
import { pedido } from '../pedidos'

const T = textos({
  reemplazando: { es: 'Reemplazar los elegidos', en: 'Replace the chosen ones' },
  hecho: { es: (k: number, f: number, cancelado?: boolean) => `${cancelado ? 'Cancelado: ' : ''}${cant(k, 'reemplazado', 'reemplazados')}${f ? ` · ${f} no se ${f === 1 ? 'pudo' : 'pudieron'}` : ''}`, en: (k: number, f: number, cancelado?: boolean) => `${cancelado ? 'Cancelled: ' : ''}${k} replaced${f ? ` · ${f} couldn't be` : ''}` },
  sinBandeja: { es: 'No hay carpeta de Bandeja', en: "There's no Inbox folder" },
})

export function registerElegidos(c: Ctx, d: ElegidosDeps & { carpeta: () => string | null; alTerminar: () => void }) {
  pedido('bandeja:elegidosPlan', (_e, paths: string[]) => planElegidos(d, paths))
  pedido('bandeja:elegidosCambiar', (_e, plan: ElegidoPlan[]) => {
    const carpeta = d.carpeta()
    if (!carpeta) throw new Error(T.sinBandeja)
    return c.jobs.run('inbox', T.reemplazando,
      (h) => c.withPaused(() => cambiarElegidos(d, carpeta, plan, { progress: (done, total, current) => h.update({ done, total, current }), cancelled: h.cancelled }), h),
      (r) => T.hecho(r.hechos, r.failed.length, r.cancelado)).finally(d.alTerminar)
  })
}
