// Los pedidos al reproductor desde App.tsx y desde cualquier pantalla (pedidosTema.ts): que suene un tema, varios o un disco, y
// sumar uno o varios a la cola. Un tema que suena desde Tu música (la tabla o su ficha) sigue con la lista que se ve; desde otra
// pantalla (Duplicados, la Bandeja, Separar voz…) suena solo, en vez de seguir con una lista de Tu música que no estabas mirando.
import { useCallback, useEffect, useRef, useState } from 'react'
import { cant, textos } from '@paila/shared/idioma'
import { pedidoDeSonar, type ListaVista, type PlayRequest } from '../playerprefs'
import { alPedirEncolar, alPedirTocar, nombreDelTema } from '../pedidosTema'
import { toast } from '../toast'

const T = textos({
  // los avisos de la cola, siempre con la misma forma y nombrando el tema (antes eran cuatro maneras distintas y ninguno decía cuál)
  suenaLuego: { es: (k: number, t: string | null) => (k === 1 && t ? `«${t}» suena a continuación` : `${cant(k, 'tema suena', 'temas suenan')} a continuación`), en: (k: number, t: string | null) => (k === 1 && t ? `"${t}" plays next` : `${cant(k, 'track plays', 'tracks play')} next`) },
  alFinal: { es: (k: number, t: string | null) => (k === 1 && t ? `«${t}» va al final de la cola` : `${cant(k, 'tema va', 'temas van')} al final de la cola`), en: (k: number, t: string | null) => (k === 1 && t ? `"${t}" goes to the end of the queue` : `${cant(k, 'track goes', 'tracks go')} to the end of the queue`) },
  loElegido: { es: 'lo que elegiste', en: 'your selection' },
  elDisco: { es: (nombre: string) => `el disco «${nombre}»`, en: (nombre: string) => `the album "${nombre}"` },
})

export function useReproducir(vista: ListaVista) {
  const [playReq, setPlayReq] = useState<PlayRequest | null>(null)
  const [playingId, setPlayingId] = useState<number | null>(null)
  const vistaRef = useRef(vista); vistaRef.current = vista
  const sonandoRef = useRef(playingId); sonandoRef.current = playingId

  /** Que suene un tema: con la lista de Tu música si sale de ahí; si no, solo (lo que diga «Seguir con» sigue mandando). */
  const playId = useCallback((id: number) => setPlayReq(pedidoDeSonar(vistaRef.current, id)), [])
  /** Que suenen estos temas en este orden (varios elegidos, un disco). */
  const playIds = useCallback((ids: number[], label?: string) => {
    if (ids.length === 1 && !label) return playId(ids[0])
    if (ids.length) setPlayReq({ kind: 'play', id: ids[0], ids, label: label ?? T.loElegido, at: Date.now(), todo: true })
  }, [playId])
  /** Que suene un disco entero, en orden, a partir de uno de sus temas. */
  const playAlbum = useCallback(async (id: number, nombre: string) => { const ids = await window.paila.playerAlbum(id); setPlayReq({ kind: 'play', id: ids[0] ?? id, ids, label: T.elDisco(nombre), at: Date.now(), todo: true }) }, [])
  /** Sumar a la cola: si no suena nada, empiezan a sonar; si suena algo, un cartelito lo dice (la cola no se abre sola). */
  const queueIds = useCallback((ids: number[], where: 'next' | 'end') => {
    if (!ids.length) return
    setPlayReq({ kind: where, id: ids[0], ids, at: Date.now() })
    if (sonandoRef.current == null) return
    void (ids.length === 1 ? nombreDelTema(ids[0]) : Promise.resolve(null)).then((t) => toast(where === 'next' ? T.suenaLuego(ids.length, t) : T.alFinal(ids.length, t), 'ok'))
  }, [])

  useEffect(() => {
    const sinTocar = alPedirTocar(({ ids, de }) => playIds(ids, de))
    const sinEncolar = alPedirEncolar(({ ids, donde }) => queueIds(ids, donde))
    return () => { sinTocar(); sinEncolar() }
  }, [playIds, queueIds])

  return { playReq, setPlayReq, playingId, setPlayingId, playId, playIds, playAlbum, queueIds }
}
