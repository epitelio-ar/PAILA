// Pantalla Nombres y tags (D189, 13/12): todo lo que arregla nombres y tags, en un solo lugar. «Nombres»: arriba los nombres
// oficiales desde internet (OfficialNames.tsx) y abajo lo que PAILA deduce (Tidy.tsx), donde también se revisa lo que trajo internet
// (nivel «Oficial»). «Disco, año y pista»: lo que le falta a cada tema, desde MusicBrainz (DiscoAnioPista.tsx). Antes se buscaba en
// «Completar desde internet» y se revisaba acá.
import { useState } from 'react'
import { Cabecera, Pestanas } from '@paila/diseno'
import type { PageKey } from './nav'
import { T } from './Tidy.textos'
import Tidy from './Tidy'
import OfficialNames from './OfficialNames'
import DiscoAnioPista from './DiscoAnioPista'
import { tomarPestanaNombres, type PestanaNombres } from './albumsPestana'

export default function NombresYTags({ total, onStaged, onGo }: { total: number; onStaged: () => void; onGo: (p: PageKey) => void }) {
  const [tab, setTab] = useState<PestanaNombres>(() => tomarPestanaNombres() ?? 'nombres') // desde el cartelito «Buscando en MusicBrainz» abre en su pestaña
  const [verOficial, setVerOficial] = useState(0)
  return (
    <div className="page">
      <Cabecera nivel={2} titulo={T.titulo} sub={T.sub} ayuda={<>{T.a1}<b>{T.a1b}</b>{T.a2}<b>{T.a3}</b>{T.a4}</>} />
      <Pestanas items={[{ key: 'nombres', label: T.pNombres, title: T.pNombresTip }, { key: 'datos', label: T.pDatos, title: T.pDatosTip }]} value={tab} onChange={setTab} />
      {tab === 'nombres' && <>
        <OfficialNames onGo={onGo} onVer={() => setVerOficial((v) => v + 1)} />
        <Tidy total={total} onStaged={onStaged} onGo={onGo} verOficial={verOficial} />
      </>}
      {tab === 'datos' && <DiscoAnioPista onStaged={onStaged} onGo={onGo} />}
    </div>
  )
}
