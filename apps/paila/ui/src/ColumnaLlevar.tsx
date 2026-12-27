// Los destinos de «Llevar la música» (pendrive o auto, celular, programas de la compu, servidor) en la columna de la izquierda de esa
// pantalla. «Otra compu» también va acá: lleva a Configuración → Pasar a otra compu.
import { textos } from '@paila/shared/idioma'
import { DESTINO_TEXTO, OTRA_COMPU } from './Carry'
import { Columna } from './Columna'
import { DESTINOS, elegirDestino, useDestino } from './llevarDestino'
import { irASeccion, type PageKey } from './nav'

const T = textos({ titulo: { es: 'Llevar la música', en: 'Take your music' } })

export default function ColumnaLlevar({ onPage }: { onPage: (p: PageKey) => void }) {
  const destino = useDestino()
  return (
    <Columna titulo={T.titulo} partes={[
      DESTINOS.map((d) => ({ id: d, icon: DESTINO_TEXTO[d].icono, label: DESTINO_TEXTO[d].label(), help: DESTINO_TEXTO[d].help(), on: destino === d, abrir: () => elegirDestino(d) })),
      [{ id: 'compu', icon: 'import', label: OTRA_COMPU.label(), help: OTRA_COMPU.help(), on: false, abrir: () => irASeccion('cfg-mudanza', () => onPage('settings')) }],
    ]} />
  )
}
