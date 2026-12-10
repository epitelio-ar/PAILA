// Las listas largas con casillas muestran un tramo y un «Ver más» que dice cuánto falta y cuántos de los que no se ven están
// tildados: lo tildado que no se ve entra igual en el botón, y antes no se podía ver ni destildar (auditoría del 09/12).
import { useState } from 'react'
import { cant, num, textos } from '@paila/shared/idioma'

const T = textos({
  mas: { es: (k: number) => `… y ${num(k)} más.`, en: (k: number) => `… and ${num(k)} more.` },
  tildados: { es: (k: number) => ` De esos, ${cant(k, 'está tildado y entra', 'están tildados y entran')} igual.`, en: (k: number) => ` Of those, ${cant(k, 'is checked and is', 'are checked and are')} included too.` },
  ver: { es: (k: number) => `Ver ${num(k)} más`, en: (k: number) => `Show ${num(k)} more` },
  verTodos: { es: 'Ver todos', en: 'Show all' },
})

export const TRAMO = 400

/** Cuántos de los que quedan después del tope están tildados (los que el botón incluye sin que se vean). */
export const ocultosTildados = <X,>(lista: readonly X[], tope: number, tildado: (x: X) => boolean): number => lista.slice(tope).filter(tildado).length

/** Lo tildado de entrada va primero, así se ve lo que el botón va a hacer; dentro de cada parte, el orden de siempre. */
export const tildadosPrimero = <X,>(lista: readonly X[], tildado: (x: X) => boolean): X[] => [...lista.filter(tildado), ...lista.filter((x) => !tildado(x))]

/** `tope`: hasta dónde dibujar. `Mas`: el renglón de abajo (nada si entra todo). */
export function useTope(paso = TRAMO) {
  const [tope, setTope] = useState(paso)
  const Mas = ({ total, tildados = 0 }: { total: number; tildados?: number }) => {
    const faltan = total - tope
    if (faltan <= 0) return null
    return (
      <p className="muted small">
        {T.mas(faltan)}{tildados > 0 && <b>{T.tildados(tildados)}</b>}{' '}
        <button className="link" onClick={() => setTope(tope + paso)}>{T.ver(Math.min(paso, faltan))}</button>
        {faltan > paso && <>{' · '}<button className="link" onClick={() => setTope(total)}>{T.verTodos}</button></>}
      </p>
    )
  }
  return { tope, Mas }
}
