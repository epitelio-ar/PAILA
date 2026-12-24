// Pantalla Tapas (antes «Discos y tapas»; D189, 13/12: Ordenar va por lo que se arregla): las tapas, con su búsqueda en internet y su
// avance adentro, y en la otra pestaña Discos completos (qué temas faltan o están repetidos, según la lista oficial). El volumen parejo tiene su pantalla (Volume.tsx). Lo que toca archivos va a Cambios pendientes.
import { Cabecera, Rico, Pestanas } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { useState } from 'react'
import type { Visto } from '@paila/shared/types'
import type { PageKey } from './nav'
import AlbumsComplete from './AlbumsComplete'
import AlbumsCovers from './AlbumsCovers'

const T = textos({
  titulo: { es: 'Tapas', en: 'Covers' },
  sub: { es: 'Una tapa en buena resolución para cada disco, y qué le falta a cada uno.', en: 'A good-resolution cover for each album, and what each one is missing.' },
  ayuda: {
    es: 'Para los que guardan discos enteros. PAILA reconoce un disco por los temas de una misma carpeta con el mismo álbum en el tag; las carpetas de sueltos, los sets y los sample packs no cuentan.',
    en: "For people who keep whole albums. PAILA spots an album by the tracks in one folder that share the same album tag; folders of loose tracks, sets and sample packs don't count.",
  },
  completos: { es: 'Discos completos', en: 'Complete albums' },
  completosAyuda: { es: 'Compara cada disco con su lista de temas oficial: qué te falta y qué tenés duplicado', en: "Compares each album with its official track list: what you're missing and what you have twice" },
  tapas: { es: 'Tapas', en: 'Covers' },
  tapasAyuda: { es: 'Una tapa en buena resolución para cada disco, dentro de cada tema y como cover.jpg en la carpeta', en: 'A good-resolution cover for each album, inside each track and as cover.jpg in the folder' },
})

import { tomarPestana } from './albumsPestana'

type Tab = 'completos' | 'tapas'
const TABS: { id: Tab; label: string; help: string }[] = [
  { id: 'tapas', get label() { return T.tapas }, get help() { return T.tapasAyuda } },
  { id: 'completos', get label() { return T.completos }, get help() { return T.completosAyuda } },
]

export default function Albums({ onGo, onStaged, onDescartar }: { onGo: (p: PageKey) => void; onStaged: () => void; onDescartar: (vistos: Visto[]) => Promise<void> }) {
  const [tab, setTab] = useState<Tab>(() => tomarPestana() ?? 'tapas') // abre en Tapas (lo que se arregla); Discos completos es la otra
  return (
    <div className="page">
      <Cabecera nivel={2} titulo={T.titulo} sub={T.sub} ayuda={<Rico texto={T.ayuda} />} />
      <Pestanas items={TABS.map((t) => ({ key: t.id, label: t.label, title: t.help }))} value={tab} onChange={setTab} />
      {tab === 'completos' && <AlbumsComplete onGo={onGo} />}
      {tab === 'tapas' && <AlbumsCovers onStaged={onStaged} onDescartar={onDescartar} />}
    </div>
  )
}
