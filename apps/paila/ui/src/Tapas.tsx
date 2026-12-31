// Tapas para mostrar música: la de un tema (chica, guardada), la que falta (iniciales con el color del nombre) y el mosaico
// de cuatro tapas de una playlist. Un disco sin tapa lleva un vinilo, así se ve de lejos que es un disco y que la tapa falta.
import { useEffect, useState } from 'react'
import type { PlaylistNode } from '@paila/shared/types'
import { Icon } from './icons'
import { colorDe, iniciales, thumb, thumbYa, useTieneTapa } from './thumbs'

/** Sin tapa: las iniciales sobre un color propio de cada nombre (siempre el mismo), nunca un cuadro gris vacío. */
export function SinTapa({ name }: { name: string }) {
  return <div className="sin-tapa" style={{ background: colorDe(name) }}>{iniciales(name)}</div>
}

/** `disco`: si no tiene, el vinilo con el borde punteado en vez de las iniciales. `adentro`: solo la del archivo, o nada. */
export function Tapa({ id, name, className, disco, adentro }: { id: number | null; name: string; className?: string; disco?: boolean; adentro?: boolean }) {
  const src = useTieneTapa(id, 0, adentro), falta = disco && src === null
  if (adentro && !src) return null
  return <div className={`tapa${falta ? ' sin-disco' : ''} ${className ?? ''}`}>{src ? <img src={src} alt="" /> : falta ? <Icon name="disc" size={64} /> : disco ? null : <SinTapa name={name} />}</div>
}

/** La de un artista: la primera que haya entre las de sus discos; si no tiene ninguna, sus iniciales. */
export function TapaArtista({ ids, name, className }: { ids: number[]; name: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(() => (ids.length ? thumbYa(ids[0]) ?? null : null))
  const cuales = ids.join()
  useEffect(() => {
    let ok = true
    void (async () => {
      for (const id of ids) { const s = await thumb(id); if (!ok) return; if (s) { setSrc(s); return } }
      setSrc(null)
    })()
    return () => { ok = false }
  }, [cuales]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className={`tapa ${className ?? ''}`}>{src ? <img src={src} alt="" /> : <SinTapa name={name} />}</div>
}

/** Las primeras cuatro tapas que aparezcan en la playlist (buscando entre sus primeros temas). */
export function Mosaico({ node }: { node: PlaylistNode }) {
  const [tapas, setTapas] = useState<string[] | null>(null)
  useEffect(() => {
    let ok = true
    void (async () => {
      const ids = (await window.paila.playlistTracks(node.id)).slice(0, 16)
      const out: string[] = []
      for (const id of ids) { if (out.length >= 4) break; const s = await thumb(id); if (s && !out.includes(s)) out.push(s) }
      if (ok) setTapas(out)
    })()
    return () => { ok = false }
  }, [node.id, node.count])
  if (!tapas || !tapas.length) return <div className="mosaico"><SinTapa name={node.name} /></div>
  // con menos de cuatro tapas distintas va una sola grande (repetidas en mosaico parecen un error)
  if (tapas.length < 4) return <div className="mosaico uno"><img src={tapas[0]} alt="" /></div>
  return <div className="mosaico">{tapas.map((s, i) => <img key={i} src={s} alt="" />)}</div>
}

