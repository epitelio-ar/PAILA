// La barra de arriba de NAPIA (rediseño del 30/12, D254: el menú arriba, como el de PAILA, con sus mismas piezas): el logo (lleva a
// Buscar), las cuatro solapas y, a la derecha, Ajustes y Abrir PAILA. El indicador de la bajada es la pastilla de Bajando: se ve desde
// cualquier sección, y al pasarle el mouse dice qué lista es y qué más pasa (secciones.ts).
import type { ReactNode } from 'react'
import { Boton, Marca, Solapas } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import logo from './assets/logo.png'
import { AJUSTES, SOLAPAS, detalleBajada, pastillaBajada, type EstadoBajada, type Seccion } from './secciones'

const T = textos({
  secciones: { es: 'Secciones de NAPIA', en: 'NAPIA sections' },
  inicio: { es: 'Ir a Buscar', en: 'Go to Search' },
  abrirPaila: { es: 'Abrir PAILA', en: 'Open PAILA' },
  abrirPailaTip: { es: 'Abre PAILA: su Bandeja revisa lo que baja NAPIA', en: 'Opens PAILA: its Inbox checks what NAPIA downloads' },
  compartiendo: { es: 'Compartiendo', en: 'Sharing' },
})

interface Props {
  seccion: Seccion
  onSeccion: (s: Seccion) => void
  onInicio: () => void
  bajada: EstadoBajada | null
  compartiendo: boolean
  onAbrirPaila: () => void
  /** Lo que va antes de Ajustes (Opinar, el aviso de Abrir PAILA). */
  children?: ReactNode
}

export default function Arriba({ seccion, onSeccion, onInicio, bajada, compartiendo, onAbrirPaila, children }: Props) {
  return (
    <header className="top">
      <Marca logo={logo} nombre="NAPIA" titulo={T.inicio} onClick={onInicio} />
      <Solapas etiqueta={T.secciones} aca={seccion} onIr={onSeccion} solapas={SOLAPAS.map((s) => ({
        id: s.key, label: s.label, tip: s.key === 'bajando' ? detalleBajada(bajada) ?? s.tip : s.tip,
        cuenta: s.key === 'bajando' ? pastillaBajada(bajada) : null, punto: s.key === 'compartir' && compartiendo ? T.compartiendo : null,
      }))} />
      <div className="napia-top-der">
        {children}
        <Solapas etiqueta={AJUSTES.label} aca={seccion} onIr={onSeccion} solapas={[{ id: AJUSTES.key, label: AJUSTES.label, tip: AJUSTES.tip }]} />
        <Boton variant="ghost" onClick={onAbrirPaila} title={T.abrirPailaTip}>{T.abrirPaila}</Boton>
      </div>
    </header>
  )
}
