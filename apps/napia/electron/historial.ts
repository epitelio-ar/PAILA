// NAPIA, los pedidos del Historial: leerlo, sacar una entrada y borrarlo entero (el autor, 15/12: no había cómo; con
// confirmación en la pantalla, y lo bajado no se toca). Lo guarda core/sockseek/tanda.ts; aparte de ipc.ts por su tope de renglones.
// Y cuántas veces NAPIA le sumó una lista terminada: ese número viaja con la tanda (`TandaEstado.historial`) y la pantalla relee el
// historial solo cuando cambia (antes lo releía entero, casi 1 MB, con cada aviso de la tanda: E177, 22/12).
import path from 'node:path'
import { listFileName } from '@paila/core/sockseek/args'
import { rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { llegadosSinAvisar } from '@paila/core/sockseek/de-antes'
import type { FinLista } from '@paila/core/sockseek/enlace'
import { finDe } from '@paila/core/sockseek/fines'
import { historialDeNapia, historialSabido, sacarDelHistorial, sumarAlHistorial, vaciarHistorial } from '@paila/core/sockseek/tanda'
import type { EntradaHistorial, TandaItem, TrackProgress } from '@paila/shared/napia'
import { pedido } from './pedidos'

let veces = 0
/** Cuántas veces se le sumó algo al historial desde que abrió NAPIA. */
export const vecesHistorial = () => veces
/** Lo que ya está de una lista y nunca se avisó (core/sockseek/de-antes.ts). Los datos de NAPIA están al lado del historial. */
export function sinAvisarDe(archivo: string, item: TandaItem, tracks: TrackProgress[] = []) {
  const { indice, trabajo } = rutasTrabajo(path.dirname(archivo), listFileName(item.list.name))
  return llegadosSinAvisar(item, tracks, { indice, trabajo, historial: historialSabido(archivo) })
}
/** Suma la lista terminada al historial y lo cuenta (si el archivo está tomado, espera al lado: tanda.ts). */
export function sumarContando(archivo: string, e: EntradaHistorial) {
  sumarAlHistorial(archivo, { ...e, conFin: true })
  veces++
}
interface Avisos { sinAvisar: (e: EntradaHistorial | undefined) => boolean; termino: (f: Omit<FinLista, 'hora'>) => void }
/** La lista terminada: primero al Historial (PAILA cuenta de ahí) y después el aviso. */
export function terminoLista(archivo: string, enlace: Avisos, e: EntradaHistorial, carpeta: string | null | undefined) {
  avisarLoPendiente(archivo, enlace)
  try { sumarContando(archivo, e) } catch { /* sin permiso: no se guarda */ }
  enlace.termino({ ...finDe(e), ...(carpeta ? { carpeta } : {}) })
}
/** Si la PC se apagó justo entre el Historial y el aviso, el aviso sale ahora: al abrir NAPIA, o antes del próximo. */
export function avisarLoPendiente(archivo: string, enlace: Avisos) {
  const e = historialSabido(archivo)?.[0]
  if (e && enlace.sinAvisar(e)) enlace.termino({ ...finDe(e), ...(e.carpeta ? { carpeta: e.carpeta } : {}) })
}
/** Todo lo que llegó alguna vez, del más nuevo al más viejo (vacío si ahora no se deja leer). */
export const llegaronSiempre = (archivo: string) => (historialSabido(archivo) ?? []).flatMap((e) => e.llegaron)

export function registrarHistorial(archivo: () => string) {
  pedido('napia:historial', () => historialDeNapia(archivo()))
  pedido('napia:sacarDelHistorial', (_e, id: string) => sacarDelHistorial(archivo(), id))
  pedido('napia:vaciarHistorial', () => vaciarHistorial(archivo()))
}
