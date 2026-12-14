// El estado de la colección en la ventana (core/estado.ts): un solo pedido compartido por el Inicio, las pestañas y Organizar.
// Se vuelve a pedir cuando cambian los temas (`clave`: los números de la biblioteca), cuando se aplica o deshace algo, cuando el
// proceso principal avisa (terminaron los repetidos) y después de "Dejar como está". Nada se guarda en la ventana.
import { useEffect, useState } from 'react'
import type { EstadoColeccion, GrupoEstado } from '@paila/shared/types'
import { useAlCambiarCambios } from './useChanges'
import { ordenRecordado } from '../ordenUltimo'
import { NOTA_DESDE_FABRICA, type NotaDesde } from '@paila/shared/nota-mala'

let actual: EstadoColeccion | null = null
const avisar = new Set<() => void>()
let pidiendo = false, otraVez = false, otraVezYa = false, ultimoPedido = 0, espera: ReturnType<typeof setTimeout> | null = null
/** Entre un pedido y otro, al menos esto (el análisis avisa con cada tema; cada pedido costaba ~170 ms en el proceso principal: 14/12). */
export const ENTRE_PEDIDOS_MS = 2000

/** Pide el estado de nuevo (si ya hay un pedido en camino, se repite al terminar: nunca dos a la vez, y no más de uno cada 2 s). */
export function refrescarEstado(ya = false) {
  if (pidiendo) { otraVez = true; otraVezYa ||= ya; return }
  const falta = ya ? 0 : ultimoPedido + ENTRE_PEDIDOS_MS - Date.now()
  if (falta > 0) { espera ??= setTimeout(() => { espera = null; refrescarEstado() }, falta); return }
  ultimoPedido = Date.now()
  pidiendo = true
  void window.paila.estado()
    // quien ordenó antes del 02/11 tenía la regla solo en esta ventana: pasa a la base una vez, para contar con la suya
    .then((e) => { const o = !e.reglaGuardada && ordenRecordado(); return o ? window.paila.estadoRegla(o) : e })
    .then((e) => { actual = e; for (const f of avisar) f() }, () => { /* sin estado: queda el último */ })
    .finally(() => { pidiendo = false; if (otraVez) { const y = otraVezYa; otraVez = otraVezYa = false; refrescarEstado(y) } })
}

/** "Dejar como está" (o volver a contar) y el estado nuevo, para todos. */
export async function dejarComoEsta(grupo: GrupoEstado, ids: number[] | 'todos', si = true) {
  actual = await window.paila.dejarComoEsta(grupo, ids, si)
  for (const f of avisar) f()
}

export function useEstado(clave?: unknown): EstadoColeccion | null {
  const [e, setE] = useState(actual)
  useEffect(() => { const f = () => setE(actual); avisar.add(f); return () => { avisar.delete(f) } }, [])
  useEffect(() => window.paila.onEstado(() => refrescarEstado()), [])
  useEffect(() => refrescarEstado(), [clave])
  useAlCambiarCambios(() => refrescarEstado(true)) // lo que hiciste vos se ve al toque
  return e
}

/** Desde qué nota cuenta como mala ahora (fuera de React: las etiquetas de problems.ts). */
export const notaDesdeActual = (): NotaDesde => actual?.notaDesde ?? NOTA_DESDE_FABRICA

/** Desde qué nota cuenta como mala, según el último estado (sin pedirlo de nuevo): la tabla, los números y los avisos lo siguen. */
export function useNotaDesde(): NotaDesde {
  const [d, setD] = useState(actual?.notaDesde ?? NOTA_DESDE_FABRICA)
  useEffect(() => { const f = () => setD(actual?.notaDesde ?? NOTA_DESDE_FABRICA); f(); avisar.add(f); return () => { avisar.delete(f) } }, [])
  return d
}
