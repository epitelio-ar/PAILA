// El pie de Buscar con lo elegido (la barra de PAILA, BarraElegidos): cuántos temas, adónde van y con qué calidad, y el botón que los baja.
// Si es algo grande, pregunta antes. Bajar suma lo elegido a la tanda, arranca y lleva a Bajando.
import { useEffect, useMemo, useState } from 'react'
import { BarraElegidos, Boton, Info, ayudaGrande, textoGrande } from '@paila/diseno'
import { estimar } from '@paila/shared/buscar'
import { cant, textos } from '@paila/shared/idioma'
import type { Destino, NapiaOptions } from '@paila/shared/napia'
import { CALIDAD } from './textos'
import { losQueBajan, type LoElegido } from './loElegido'

const T = textos({
  vanA: { es: 'Van a', en: 'They go to' },
  cambiar: { es: 'Cambiar', en: 'Change' },
  cambiarTip: { es: 'La carpeta, la calidad y las opciones están en Ajustes', en: 'The folder, the quality and the options are in Settings' },
  sacarTodos: { es: 'Sacar todos', en: 'Clear all' },
  bajar: { es: (n: number) => `Bajar ${cant(n, 'tema', 'temas')}`, en: (n: number) => `Download ${cant(n, 'track', 'tracks')}` },
  si: { es: 'Sí, bajarlos', en: 'Yes, download them' },
  no: { es: 'Mejor no', en: 'Better not' },
})

export default function PieElegidos({ elegido, error, destino, options, onAjustes, onBajar }: { elegido: LoElegido; /** Lo que no pudo entrar a la tanda. */ error?: string | null; destino: Destino | null; options: NapiaOptions | null; onAjustes: () => void; onBajar: () => void }) {
  const [seguro, setSeguro] = useState(false)
  useEffect(() => setSeguro(false), [elegido.x])
  const temas = useMemo(() => losQueBajan(elegido.x, options ?? undefined), [elegido.x, options]), n = temas.length // el número es lo que de verdad se baja
  if (!n) return null
  const e = estimar(temas, options?.calidad)
  if (seguro) {
    return <div className="napia-pie"><BarraElegidos cuantos={n} titulo={textoGrande(e)} dato={<Info tip={ayudaGrande()} />}>
      <Boton variant="ghost" onClick={() => setSeguro(false)}>{T.no}</Boton><Boton variant="primary" onClick={onBajar}>{T.si}</Boton>
    </BarraElegidos></div>
  }
  return (
    <div className="napia-pie">
      {error && <p className="napia-pie-error small" role="alert">{error}</p>}
      <BarraElegidos cuantos={n} soltar={T.sacarTodos} onSoltar={elegido.soltar} dato={destino && <>{T.vanA} <bdi title={destino.folder}>{destino.folder}</bdi>{options ? ` · ${CALIDAD[options.calidad]}` : ''} · <button type="button" className="link" title={T.cambiarTip} onClick={onAjustes}>{T.cambiar}</button></>}>
        <Boton variant="primary" className="napia-pie-bajar" onClick={() => (e.grande ? setSeguro(true) : onBajar())}>{T.bajar(n)}</Boton>
      </BarraElegidos>
    </div>
  )
}
