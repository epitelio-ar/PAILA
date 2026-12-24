// El aviso de la clave personal de AcoustID (core/online/acoustid.ts): desde el 1/1/2027 AcoustID la pide en cada búsqueda y,
// sin ella, el reconocimiento por huella queda apagado. Va en Track ID, en el tracklist de sets, en los nombres oficiales, en
// «Disco, año y pista» y en la Bandeja (`que`: qué deja de hacerse por el sonido en esa pantalla) y en Configuración (`antes`:
// también el aviso de que va a hacer falta). No se muestra si está la clave o si no hay AcoustID. Una vez por pantalla.
import { useEffect, useState } from 'react'
import { Aviso, Info } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'

const T = textos({
  ya: {
    es: 'AcoustID ahora pide también tu clave personal: sin ella, el reconocimiento por la huella del sonido queda apagado. Es gratis; cargala en Configuración → Servicios de internet.',
    en: 'AcoustID now also asks for your personal key: without it, recognizing tracks by their sound fingerprint is turned off. It is free; add it in Settings → Internet services.',
  },
  yaNombre: {
    es: 'AcoustID ahora pide también tu clave personal: sin ella, PAILA busca el disco, el año y la pista solo por el nombre, no por cómo suena el tema. Es gratis; cargala en Configuración → Servicios de internet.',
    en: 'AcoustID now also asks for your personal key: without it, PAILA looks up the album, year and track number by name only, not by how the track sounds. It is free; add it in Settings → Internet services.',
  },
  yaBandeja: {
    es: 'AcoustID ahora pide también tu clave personal: sin ella, los temas que baja NAPIA y no tenés se reconocen solo por el nombre, no por cómo suenan. Es gratis; cargala en Configuración → Servicios de internet.',
    en: 'AcoustID now also asks for your personal key: without it, the tracks NAPIA downloads that you do not have are recognized by name only, not by how they sound. It is free; add it in Settings → Internet services.',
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

/** Qué deja de hacerse por el sonido sin la clave: el reconocimiento (Track ID, sets, nombres), el disco, año y pista, o la Bandeja. */
export type QueAcoustid = 'huella' | 'nombre' | 'bandeja'
const YA: Record<QueAcoustid, () => string> = { huella: () => T.ya, nombre: () => T.yaNombre, bandeja: () => T.yaBandeja }

export default function AvisoAcoustid({ antes = false, falta: dada, que = 'huella' }: { antes?: boolean; falta?: 'ya' | 'pronto' | null; que?: QueAcoustid }) {
  const [leida, setLeida] = useState<'ya' | 'pronto' | null>(null)
  useEffect(() => { if (dada === undefined) window.paila.onlineKeys().then((s) => setLeida(s.acoustidFalta)).catch(() => setLeida(null)) }, [dada])
  const falta = dada === undefined ? leida : dada
  if (!falta || (falta === 'pronto' && !antes)) return null
  return (
    <Aviso tone="atencion">
      {falta === 'ya' ? YA[que]() : T.pronto} <button type="button" className="link" onClick={() => void window.paila.onlineAbrirSitio('acoustidClave')}>{T.sacar}</button> <Info tip={T.tip} />
    </Aviso>
  )
}
