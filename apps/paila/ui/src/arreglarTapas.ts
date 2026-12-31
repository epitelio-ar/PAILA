// De qué tema sale la tapa de cada muestra de Arreglar («Quedan así» y los dibujos de las puertas): de los que se muestran, el primero
// que tenga. Antes se miraba uno solo por renglón, y salía el disco genérico habiendo tapa. Tests: tests/arreglar-tapas.test.ts.
import { useEffect, useState } from 'react'
import type { FilaParte } from '@paila/shared/arreglar-partes'
import { thumb } from './thumbs'

/** De un repetido, la tapa es la de la copia que queda; si esa la toma de la que se va (core/heredar.ts), sirve la de la que se va. */
export function candidatasRepetido(f: FilaParte, hereda: FilaParte[]): number[] {
  if (f.quedaId == null) return [f.fileId]
  return hereda.some((h) => h.campo === 'cover' && h.fileId === f.quedaId && h.on && !h.error) ? [f.quedaId, f.fileId] : [f.quedaId]
}

/** Cada uno con su tema (`tapa`): el primero de `tapas` que tenga imagen, o el primero si ninguno. Primero quedan los que tienen. */
export async function elegirTapas<X extends { tapas: number[] }>(xs: X[], pedir: (id: number) => Promise<string | null>): Promise<(X & { tapa: number })[]> {
  const con = await Promise.all(xs.map(async (x) => {
    for (const id of x.tapas) if (await pedir(id)) return { x: { ...x, tapa: id }, hay: true }
    return { x: { ...x, tapa: x.tapas[0] }, hay: false }
  }))
  return [...con.filter((c) => c.hay), ...con.filter((c) => !c.hay)].map((c) => c.x)
}

/** De `xs`, `k` para mostrar (se miran los primeros 8; mientras llegan las imágenes, en el orden en que vienen). */
export function useConTapa<X extends { tapas: number[] }>(xs: X[], k: number): (X & { tapa: number })[] {
  const cuales = xs.slice(0, 8), clave = cuales.map((x) => x.tapas.join()).join(';')
  const [elegidas, setElegidas] = useState<{ clave: string; orden: { i: number; tapa: number }[] }>({ clave: '', orden: [] })
  useEffect(() => {
    let vivo = true
    void elegirTapas(cuales.map((x, i) => ({ i, tapas: x.tapas })), thumb).then((r) => { if (vivo) setElegidas({ clave, orden: r.map(({ i, tapa }) => ({ i, tapa })) }) })
    return () => { vivo = false }
  }, [clave]) // eslint-disable-line react-hooks/exhaustive-deps
  const orden = elegidas.clave === clave ? elegidas.orden : cuales.map((x, i) => ({ i, tapa: x.tapas[0] }))
  return orden.slice(0, k).map(({ i, tapa }) => ({ ...cuales[i], tapa }))
}
