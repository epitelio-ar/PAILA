// El modo creador en PAILA (core/creador.ts): prenderlo con la clave desde Configuración y, con él prendido, el registro de tropiezos
// (core/tropiezos.ts): cada tarea que termina con errores, lo que se deshace y lo que se marca "No son repetidos" queda anotado solo.
// Y el registro de uso (core/uso.ts): cada clic y cada tramo de scroll, para `npm run uso`.
import { app } from 'electron'
import { pedido } from './pedidos'
import { apagarCreador, creadorActivo, prenderCreador } from '@paila/core/creador'
import { anotarTropiezo, type Tropiezo } from '@paila/core/tropiezos'
import { anotarUso } from '@paila/core/uso'
import type { Ctx } from './context'

let datos: string | null = null

/** Anota un tropiezo de PAILA (solo si el modo creador está prendido; nunca falla). */
export function tropiezo(tipo: Tropiezo['tipo'], detalle: Record<string, unknown>) {
  if (datos) anotarTropiezo(datos, { app: 'PAILA', tipo, detalle }, app.getVersion())
}

export function registerCreador(c: Ctx) {
  datos = c.userData
  pedido('creador:activo', () => creadorActivo(c.userData))
  pedido('creador:prender', (_e, clave: string) => prenderCreador(c.userData, String(clave ?? '')))
  pedido('creador:apagar', () => { apagarCreador(c.userData); return false })
  // cada clic y cada tramo de scroll (@paila/diseno uso.ts), limpio al llegar (@paila/shared/uso); un clic suelto va también a los tropiezos
  pedido('creador:uso', (_e, x: unknown) => { anotarUso(c.userData, 'PAILA', app.getVersion(), x) })
  // cada tarea que termina con error o con archivos que no se pudieron (sin pisar el aviso del Chequeo, que ya estaba)
  const antes = c.jobs.alTerminar
  c.jobs.alTerminar = (j) => {
    antes?.(j)
    if (j.failed || j.problems.length) tropiezo('tarea', { tarea: j.label, resumen: j.summary, problemas: j.problems.slice(0, 40) })
  }
}
