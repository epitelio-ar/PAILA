// El aviso de la clave personal de AcoustID (core/online/acoustid.ts): desde el 1/1/2027 AcoustID la pide en cada búsqueda y,
// sin ella, el reconocimiento por huella queda apagado. Va en Track ID, en el tracklist de sets, en los nombres oficiales y en
// Configuración (`antes`: también el aviso de que va a hacer falta). No se muestra si está la clave o si no hay AcoustID.
import { useEffect, useState } from 'react'
import { Aviso, Info } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'

const T = textos({
  ya: {
    es: 'AcoustID ahora pide también tu clave personal: sin ella, el reconocimiento por la huella del sonido queda apagado. Es gratis; cargala en Configuración → Servicios de internet.',
    en: 'AcoustID now also asks for your personal key: without it, recognizing tracks by their sound fingerprint is turned off. It is free; add it in Settings → Internet services.',
  },
  pronto: {
    es: 'Desde el 1 de enero de 2027 AcoustID va a pedir también tu clave personal. Es gratis: si la cargás ahora, el reconocimiento por huella sigue andando sin cortes.',
    en: 'From 1 January 2027 AcoustID will also ask for your personal key. It is free: if you add it now, recognizing by fingerprint keeps working without a break.',
  },
  sacar: { es: 'Sacar mi clave (gratis)', en: 'Get my key (free)' },
  tip: {
    es: 'AcoustID es una base abierta de huellas de sonido. La clave personal sale de tu cuenta de AcoustID (se entra con una cuenta de Google o de MusicBrainz) y sirve para cualquier programa. PAILA la guarda cifrada en esta compu.',
    en: 'AcoustID is an open database of sound fingerprints. The personal key comes from your AcoustID account (you sign in with a Google or MusicBrainz account) and works with any program. PAILA keeps it encrypted on this computer.',
  },
})

export default function AvisoAcoustid({ antes = false, falta: dada }: { antes?: boolean; falta?: 'ya' | 'pronto' | null }) {
  const [leida, setLeida] = useState<'ya' | 'pronto' | null>(null)
  useEffect(() => { if (dada === undefined) window.paila.onlineKeys().then((s) => setLeida(s.acoustidFalta)).catch(() => setLeida(null)) }, [dada])
  const falta = dada === undefined ? leida : dada
  if (!falta || (falta === 'pronto' && !antes)) return null
  return (
    <Aviso tone="atencion">
      {falta === 'ya' ? T.ya : T.pronto} <button type="button" className="link" onClick={() => void window.paila.onlineAbrirSitio('acoustidClave')}>{T.sacar}</button> <Info tip={T.tip} />
    </Aviso>
  )
}
