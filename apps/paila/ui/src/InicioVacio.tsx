// El Inicio con la carpeta sin música (base nueva o carpeta equivocada): dice cuál es la carpeta y por dónde empezar.
import { cuentaLlegadas } from '@paila/shared/llegadas'
import { textos } from '@paila/shared/idioma'
import { Boton } from '@paila/diseno'
import { SalidasSinMusica } from './escanear'
import { n } from './format'
import { useBandeja } from './hooks/useBandeja'
import { T } from './Inicio.textos'
import type { PageKey } from './nav'
import { Oreja } from './Oreja'
import { avisarError } from './toast'

const TV = textos({
  llegaron: { es: (k: number) => (k === 1 ? 'Llegó 1 tema: verlo en la Bandeja' : `Llegaron ${n(k)} temas: verlos en la Bandeja`), en: (k: number) => (k === 1 ? '1 track arrived: see it in the Inbox' : `${n(k)} tracks arrived: see them in the Inbox`) },
})

export default function InicioVacio({ carpeta, onGo }: { carpeta: string | null; onGo: (p: PageKey) => void }) {
  const nuevos = cuentaLlegadas(useBandeja().llegaron).nuevos // lo que ya llegó y espera pasar a tu música
  return (
    <section className="ini-vacio">
      <Oreja nivel={0} />
      <div>
        <h2 className="titulo">{T.todavia}<br /><span className="acento">{T.sinMusica}</span></h2>
        <p className="muted">{T.sinMusicaTxt(carpeta)}</p>
        <SalidasSinMusica />
        <div className="ini-botones">{nuevos > 0 && <Boton onClick={() => onGo('inbox')}>{TV.llegaron(nuevos)}</Boton>}<Boton variant="ghost" title={T.buscarNapiaTip} onClick={() => void window.paila.traerNapia(true).catch(avisarError)}>{T.buscarNapia}</Boton></div>
      </div>
    </section>
  )
}
