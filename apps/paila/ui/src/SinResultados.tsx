// La búsqueda de arriba no encontró temas: además de decirlo, ofrece las pantallas, los ajustes y las acciones que se llaman así, las
// mismas de Ctrl+K. Enter elige la primera, como en Ctrl+K. Escribir «escanear» o «expulsar» ahí daba «0 temas» y nada más (revisión del 26/12).
import { useEffect, useRef } from 'react'
import { textos } from '@paila/shared/idioma'
import EmptyState from './EmptyState'
import { useComandos, type Comando, type Lugares } from './comandos'
import { Icon } from './icons'
import { buscarComandos } from './palette-buscar'

const T = textos({
  nada: { es: 'No hay temas con esa búsqueda', en: 'No tracks match that search' },
  otra: { es: 'Probá con otra palabra.', en: 'Try another word.' },
  quizas: { es: '¿Buscabas esto?', en: 'Were you looking for this?' },
})
const CUANTOS = 5
/** Enter en la caja de búsqueda (Buscador.tsx). */
export const ENTER = 'paila:buscar-enter'

/** `onFue`: se tocó uno (la búsqueda se vacía: ya no era de temas). */
export default function SinResultados({ query, lugares, onFue }: { query: string; lugares: Lugares; onFue: () => void }) {
  const hay = buscarComandos(useComandos(lugares), query, CUANTOS)
  const elegir = (c?: Comando) => { if (c && !c.espera) { onFue(); c.run() } }
  const primera = useRef(() => {})
  useEffect(() => { primera.current = () => elegir(hay[0]) })
  useEffect(() => { const e = () => primera.current(); window.addEventListener(ENTER, e); return () => window.removeEventListener(ENTER, e) }, [])
  if (!hay.length) return <EmptyState title={T.nada}>{T.otra}</EmptyState>
  return (
    <EmptyState title={T.nada} acciones={
      <div className="sin-res">
        {hay.map((c, i) => <button key={c.id} type="button" className={`cmd${i ? '' : ' on'}`} aria-disabled={c.espera || undefined} onClick={() => elegir(c)}><Icon name={c.icon} size={16} /><span className="cmd-label">{c.label}</span><span className="muted small cmd-hint">{c.hint}</span>{!i && !c.espera && <kbd>Enter</kbd>}</button>)}
      </div>}>{T.quizas}</EmptyState>
  )
}
