// La línea de arriba de la caja (el autor, 09/12, diseño final): en grande, lo mejor con lo que se va a bajar ("Virus - Wadu Wadu
// · 2:30 · del disco Wadu Wadu  [Bajar]") y Enter lo baja. Si lo escrito tenía un error, "Mostrando resultados de…"; si los
// catálogos no encuentran nada, "Bajar «lo escrito» tal como lo escribiste". Se puede cambiar a mano ("Artista - Tema") por si
// el catálogo lo separó mal. De dónde baja no se dice acá (solo en la ⓘ de la caja).
import { useState, type ReactNode } from 'react'
import { literal, type Arriba, type TemaHallado } from '@paila/shared/buscar'
import { cant, textos } from '@paila/shared/idioma'
import { Boton } from './Boton'
import { Info } from './Info'

const T = textos({
  mostrando: { es: (q: string) => `Mostrando resultados de «${q}»`, en: (q: string) => `Showing results for "${q}"` },
  delDisco: { es: (d: string) => `del disco ${d}`, en: (d: string) => `from the album ${d}` },
  masEscuchado: { es: (n: number) => `lo más escuchado · ${cant(n, 'tema', 'temas')}`, en: (n: number) => `most played · ${cant(n, 'track', 'tracks')}` },
  temas: { es: (n: number) => cant(n, 'tema', 'temas'), en: (n: number) => cant(n, 'track', 'tracks') },
  talCual: { es: (q: string) => `Bajar «${q}» tal como lo escribiste`, en: (q: string) => `Download "${q}" just as you typed it` },
  talCualTip: { es: 'No lo encontramos en los catálogos de música (puede ser un edit, un bootleg o algo poco conocido): se busca con esas mismas palabras.', en: "We didn't find it in the music catalogs (it may be an edit, a bootleg or something little known): it is searched with those same words." },
  cambiar: { es: 'Cambiar', en: 'Change' },
  cambiarTip: { es: 'Corregí cómo se busca: lo que va antes del guion es el artista y lo de después, el tema ("Virus - Wadu Wadu").', en: 'Fix how it is searched: what goes before the dash is the artist and what comes after, the track ("Virus - Wadu Wadu").' },
  comoEstaba: { es: 'Como estaba', en: 'As it was' },
})

const mmss = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '')
const nombre = (t: TemaHallado) => (t.artist ? `${t.artist} - ${t.title}` : t.title)

export interface BuscarArribaProps {
  arriba: Arriba
  corregido?: string | null
  /** La marca de lo que ya tenés (PAILA: "Ya lo tenés", y entonces sin botón). */
  marca?: ReactNode
  sinBoton?: boolean
  etiqueta: string
  ocupado: boolean
  /** `tema`: lo cambiado a mano ("Artista - Tema"), si se cambió. */
  onBajar: (tema?: TemaHallado) => void
}

export function BuscarArriba({ arriba, corregido, marca, sinBoton, etiqueta, ocupado, onBajar }: BuscarArribaProps) {
  const editable = arriba.tipo === 'tema' || arriba.tipo === 'literal'
  const [edit, setEdit] = useState<string | null>(null)
  const bajar = () => onBajar(edit != null && edit.trim() ? literal(edit) : undefined)
  const titulo = arriba.tipo === 'tema' ? nombre(arriba.tema) : arriba.tipo === 'artista' ? arriba.artista.nombre : arriba.tipo === 'lista' ? arriba.lista.nombre : T.talCual(arriba.texto)
  const detalle = arriba.tipo === 'tema' ? [mmss(arriba.tema.duration), arriba.tema.album && T.delDisco(arriba.tema.album)].filter(Boolean).join(' · ')
    : arriba.tipo === 'artista' ? T.masEscuchado(arriba.cuantos) : arriba.tipo === 'lista' ? `${T.temas(arriba.lista.temas.length)} · ${arriba.lista.fuente}` : ''
  return (
    <div className="buscar-arriba">
      {corregido && <p className="muted small">{T.mostrando(corregido)}</p>}
      <div className="buscar-arriba-linea">
        {edit != null ? (
          <input autoFocus value={edit} aria-label={T.cambiar} title={T.cambiarTip} onChange={(e) => setEdit(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && edit.trim() && !ocupado) bajar(); if (e.key === 'Escape') setEdit(null) }} />
        ) : (
          <span className="buscar-arriba-que">
            <b>{titulo}</b>{arriba.tipo === 'literal' && <Info tip={T.talCualTip} />}
            {detalle && <span className="muted"> · {detalle}</span>}
          </span>
        )}
        {marca}
        {!sinBoton && <Boton disabled={ocupado || (edit != null && !edit.trim())} onClick={bajar}>{etiqueta}</Boton>}
        {editable && edit == null && <button className="link small" title={T.cambiarTip}
          onClick={() => setEdit(arriba.tipo === 'tema' ? nombre(arriba.tema) : nombre(literal(arriba.texto)))}>{T.cambiar}</button>}
        {edit != null && <button className="link small" onClick={() => setEdit(null)}>{T.comoEstaba}</button>}
      </div>
    </div>
  )
}
