// Cuándo el reproductor de abajo pasa solo al tema que sigue porque el que tiene puesto no se pudo reproducir (E213): solo si tenía que
// estar sonando. En pausa se avisa y nada más: un tema quieto no hace arrancar otro. «Tenía que estar sonando» es cómo se lo cargó y,
// después, el último play o pausa que se pidió. No es lo que dice el botón: un <audio> que no pudo cargar queda en pausa por su cuenta
// (Chromium lo pausa solo y avisa «pausa» con su error ya puesto; medido el 25/12).
import { useEffect, useRef } from 'react'

/** Cuánto se ve el cartel «no se pudo reproducir» antes de pasar al que sigue. */
export const ESPERA_MS = 1800

/** `fallo`: el tema puesto no se pudo reproducir. `seguir`: pasar al que sigue. `alDia`: poner el botón al día con lo que suena. */
export function useSigueSolo(fallo: boolean, seguir: (manual: boolean) => void, alDia: () => void) {
  const quiere = useRef(false)
  const pasa = fallo && quiere.current
  useEffect(() => {
    if (!pasa) return
    const t = setTimeout(() => seguir(true), ESPERA_MS)
    return () => clearTimeout(t)
  }, [pasa, seguir])
  return {
    /** El tema que falló pasa solo al que sigue (el cartel lo dice). */
    pasa,
    /** Se cargó un tema, sonando o en pausa. */
    cargado: (pausado: boolean) => { quiere.current = !pausado },
    /** Se pidió play o pausa. */
    sono: (si: boolean) => { quiere.current = si; alDia() },
    /** El <audio> avisó «pausa»: si trae su error puesto es la de la falla, y no cuenta como pedida. */
    pausaDelAudio: (a: Pick<HTMLAudioElement, 'error'>) => { if (!a.error) quiere.current = false; alDia() },
  }
}
