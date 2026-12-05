// Pausar el reproductor de abajo desde otra pantalla: al escuchar una comparación (A/B de Reemplazar, Bandeja o Duplicados) el
// tema que sonaba se pausa solo, para no oír dos cosas a la vez (el autor, 04/12).
const EVENTO = 'paila:pausar-reproductor'

export const pausarReproductor = () => window.dispatchEvent(new Event(EVENTO))

/** Lo escucha el reproductor; devuelve cómo dejar de escuchar. */
export function alPedirPausa(f: () => void): () => void {
  window.addEventListener(EVENTO, f)
  return () => window.removeEventListener(EVENTO, f)
}
