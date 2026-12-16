// Lo de tu música en la caja de «Lista» (el autor, 09/12: "¿prioriza los archivos que sí están y luego la búsqueda general?"):
// mientras escribís, los temas, artistas y discos que ya tenés, al instante y sin internet (core/buscar-local.ts, por
// `buscar:local`). Va arriba de lo de internet. Un tema abre su ficha; un artista o un disco abre Tu música con esa búsqueda.
import { useEffect, useState } from 'react'
import { Info } from '@paila/diseno'
import type { EnTuMusica } from '@paila/shared/buscar'
import { cant, num, textos } from '@paila/shared/idioma'
import { buscarEnBiblioteca, irAlArtista, irAlDisco } from './buscarEn'
import { TemaFicha } from './ficha'

const T = textos({
  titulo: { es: 'En tu música', en: 'In your music' },
  tituloTip: {
    es: 'Lo que ya tenés, buscado en tu música sin internet. Tocá un tema para ver su ficha, o un artista o un disco para verlos en Tu música.',
    en: 'What you already have, searched in your music without internet. Click a track to see its details, or an artist or album to see them in Your music.',
  },
  nada: { es: 'No está en tu música.', en: "It's not in your music." },
  artistas: { es: 'Artistas', en: 'Artists' },
  discos: { es: 'Discos', en: 'Albums' },
  temas: { es: 'Temas', en: 'Tracks' },
  nTemas: { es: (n: number) => cant(n, 'tema', 'temas'), en: (n: number) => cant(n, 'track', 'tracks') },
  verTodos: { es: (n: string) => `Ver los ${n} en Tu música`, en: (n: string) => `See all ${n} in Your music` },
  comoCorregido: { es: (q: string) => `Buscado como «${q}».`, en: (q: string) => `Searched as "${q}".` },
  enTuMusica: { es: (q: string) => `Ver «${q}» en Tu música`, en: (q: string) => `See "${q}" in Your music` },
})

const ESPERA = 150
const mmss = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}` : '')
/** Un link no se busca en tu música (va directo a internet). */
const esLink = (q: string) => /^\s*(?:https?:\/\/|www\.)/i.test(q)

export function TuMusicaCaja({ texto }: { texto: string }) {
  const q = texto.trim()
  const [r, setR] = useState<{ q: string; en: EnTuMusica } | null>(null)
  useEffect(() => {
    if (q.length < 2 || esLink(q)) { setR(null); return }
    let vale = true
    const t = setTimeout(() => { window.paila.buscarLocal(q).then((en) => { if (vale) setR({ q, en }) }).catch(() => { if (vale) setR(null) }) }, ESPERA)
    return () => { vale = false; clearTimeout(t) }
  }, [q])
  if (!r || q.length < 2 || esLink(q)) return null
  const { temas, artistas, discos, total } = r.en
  if (!total && !artistas.length && !discos.length) return <p className="muted small">{T.nada}</p>
  return (
    <div className="buscar-resultados buscar-tuya">
      <h3>{T.titulo}<Info tip={T.tituloTip} /></h3>
      {r.en.corregido && <p className="muted small">{T.comoCorregido(r.en.corregido)}</p>}
      {artistas.length > 0 && <section><h4>{T.artistas}</h4>
        {artistas.map((a) => (
          <div key={a.nombre} className="row buscar-item">
            <button type="button" className="tocable" title={T.enTuMusica(a.nombre)} onClick={() => irAlArtista(a.nombre)}><b>{a.nombre}</b></button>
            <span className="muted small">{T.nTemas(a.temas)}</span>
          </div>
        ))}
      </section>}
      {discos.length > 0 && <section><h4>{T.discos}</h4>
        {discos.map((d) => (
          <div key={`${d.nombre}|${d.artista ?? ''}`} className="row buscar-item">
            <button type="button" className="tocable ellipsis" title={T.enTuMusica(d.nombre)} onClick={() => irAlDisco(d.nombre)}><b>{d.nombre}</b></button>
            <span className="muted small ellipsis">{[d.artista, T.nTemas(d.temas)].filter(Boolean).join(' · ')}</span>
          </div>
        ))}
      </section>}
      {temas.length > 0 && <section><h4>{T.temas}</h4>
        {temas.map((t) => (
          <div key={t.id} className="row buscar-item">
            <TemaFicha id={t.id} className="ellipsis">{t.artist ? `${t.artist} - ` : ''}{t.title}</TemaFicha>
            <span className="muted small ellipsis">{[mmss(t.duration), t.album].filter(Boolean).join(' · ')}</span>
          </div>
        ))}
        {total > temas.length && <div className="row"><button type="button" className="link small" onClick={() => buscarEnBiblioteca(r.en.corregido ?? q)}>{T.verTodos(num(total))}</button></div>}
      </section>}
    </div>
  )
}
