// Con varios temas elegidos (el panel de la derecha), los mismos botones de la ficha de un tema: que suenen, que suenen a
// continuación o al final de la cola. Antes, con varios elegidos no se podía hacer sonar ninguno desde ahí.
import { Boton } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { Icon } from './icons'
import { encolarTemas, reproducirTemas } from './pedidosTema'

const T = textos({
  reproducir: { es: (k: number) => `Reproducir los ${k}`, en: (k: number) => `Play these ${k}` },
  aContinuacion: { es: 'A continuación', en: 'Play next' },
  aContinuacionTip: { es: 'Que suenen después del tema que está sonando, en este orden', en: 'Play them after the current track, in this order' },
  alFinal: { es: 'Al final de la cola', en: 'End of queue' },
  alFinalTip: { es: 'Sumarlos al final de la cola', en: 'Add them to the end of the queue' },
})

export function ElegidosSuenan({ ids }: { ids: number[] }) {
  if (!ids.length) return null
  return (
    <div className="row elegidos-suenan">
      <Boton size="sm" onClick={() => reproducirTemas(ids)}><Icon name="play" size={13} /> {T.reproducir(ids.length)}</Boton>
      <Boton size="sm" variant="ghost" onClick={() => encolarTemas(ids, 'next')} title={T.aContinuacionTip}>{T.aContinuacion}</Boton>
      <Boton size="sm" variant="ghost" onClick={() => encolarTemas(ids, 'end')} title={T.alFinalTip}>{T.alFinal}</Boton>
    </div>
  )
}
