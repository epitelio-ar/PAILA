// Los datos de unos temas sueltos (sus tags, el formato, la nota) para mostrarlos por su nombre y no por el del archivo. Los pide una vez y
// los guarda mientras la pantalla está abierta. Lo usan las puertas de Arreglar.
import { useEffect, useRef, useState } from 'react'
import type { Track } from '@paila/shared/types'
import { toTrack } from './useBigTable'

const VACIO: ReadonlyMap<number, Track> = new Map()
/** De a cuántos se piden. */
const TANDA = 500

/** Null mientras llegan los primeros. Si no se pudieron leer, lo que haya: la pantalla se arregla con el nombre del archivo. */
export function useTemas(ids: number[]): ReadonlyMap<number, Track> | null {
  const [temas, setTemas] = useState<ReadonlyMap<number, Track> | null>(null)
  const pedidos = useRef(new Set<number>()), clave = ids.join()
  useEffect(() => {
    const faltan = [...new Set(ids)].filter((id) => !pedidos.current.has(id))
    if (!faltan.length) return
    for (const id of faltan) pedidos.current.add(id)
    void (async () => {
      const llegaron: Track[] = []
      try { for (let i = 0; i < faltan.length; i += TANDA) llegaron.push(...(await window.paila.playerTracks(faltan.slice(i, i + TANDA))).map(toTrack)) } catch { /* sin los tags, el nombre del archivo */ }
      setTemas((m) => new Map([...(m ?? VACIO), ...llegaron.map((t) => [t.id, t] as const)]))
    })()
  }, [clave]) // eslint-disable-line react-hooks/exhaustive-deps -- la clave son los ids
  return temas ?? (ids.length ? null : VACIO)
}
