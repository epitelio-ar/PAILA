// «Borrar definitivo» al aplicar (la casilla de la confirmación; el autor, 05/12): se aplica todo en orden (core/aplicar.ts) y, si se
// pidió, lo que ESE Aplicar mandó a la papelera se borra para siempre enseguida (core/purge.ts: solo las carpetas exactas que creó).
// Vale igual con una lista de cambios elegidos que sin lista: desde la barra de arriba, con lista, no borraba aunque la pantalla dijera
// «no vuelve» (E190). Si el Aplicar se canceló a la mitad, no se borra nada: lo que llegó a la papelera queda ahí y el resultado lo
// dice (revisión de E192). Estaba en ipc/aplicar.ts; acá se puede probar (tests/aplicar-borrar.test.ts).
import { aplicarTodo, type AplicarDeps, type ResultadoAplicar } from './aplicar'
import { purgeCarpetas, type RootLike } from './purge'

type Opciones = NonNullable<Parameters<typeof aplicarTodo>[1]>

/**
 * Aplica (todo, o solo `ids`) y, con `borrar`, borra para siempre lo que este Aplicar mandó a la papelera: temas, lo de Espacio y
 * ZIP/RAR. Lo que ya estaba en la papelera y lo que no se aplicó no se tocan. Lo que no se pudo borrar vuelve en `failed` y sigue en
 * la papelera. El Historial sabe qué se borró (`purged_at`): lo demás se puede deshacer y dice cuántos archivos no vuelven (D229).
 * Si se canceló (a la mitad, o justo al final), del lado seguro: no se borra nada, todo lo que llegó a la papelera sigue ahí y se
 * puede deshacer, y `sinBorrar` dice cuántas cosas quedaron (antes se borraba igual lo que había alcanzado a ir).
 */
export async function aplicarYBorrar(d: AplicarDeps, roots: () => RootLike[], opts: Opciones & { borrar?: boolean } = {}): Promise<ResultadoAplicar> {
  const { borrar, ...o } = opts
  const a = await aplicarTodo(d, o)
  if (!borrar || !a.papeleraCarpetas?.length) return a
  if (o.isCancelled?.()) {
    a.sinBorrar = a.partes.papelera + a.partes.limpieza + a.partes.comprimidos
    if (a.recibo) a.recibo.sinBorrar = a.sinBorrar
    return a
  }
  const p = purgeCarpetas(d.db, roots, a.papeleraCarpetas)
  a.borrado = { deleted: p.deleted, bytes: p.bytes }
  if (a.recibo) Object.assign(a.recibo, { borrado: a.borrado, ...(p.failed.length ? { sinPoderBorrar: p.failed.map((f) => ({ rel: f.rel, error: f.error })) } : {}) })
  a.failed.push(...p.failed.map((f) => ({ fileId: 0, rel: f.rel, error: f.error })))
  return a
}
