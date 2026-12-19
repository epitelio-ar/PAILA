// «Grilla y cues» en su propia pantalla, en Herramientas (el autor, 16/12 con la 1.1.8: «la parte para analizar grilla está muy
// escondida y se confunde con un botón superior al ir»): antes era la última sección de Programas de DJ, debajo de exportar, y al
// llegar desde el menú del tema quedaba a la vista el botón de exportar de arriba. Lo que se pide desde otras pantallas (los que
// faltan, un disco, lo seleccionado) llega acá (grillaPedida.ts).
import type { PlaylistNode } from '@paila/shared/types'
import { Cabecera, Info } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { GridSection, TIPS } from './RekordboxPro'

const T = textos({
  titulo: { es: 'Grilla y cues', en: 'Beat grid and cues' },
  sub: { es: 'Las marcas de cada golpe y los puntos de cue, para los programas de DJ', en: 'The marks of every beat and the cue points, for DJ software' },
})

export default function GrillaPagina({ playlists }: { playlists: PlaylistNode[] }) {
  return (
    <div className="page">
      <Cabecera nivel={2} titulo={T.titulo} sub={T.sub} ayuda={<Info tip={TIPS.grilla} />} />
      <GridSection playlists={playlists} />
    </div>
  )
}
