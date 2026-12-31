// La puerta «Tengo una lista»: un archivo (CSV de Exportify, Chosic, TuneMyMusic o Spotify; .txt; lo que exporta PAILA) o un texto pegado con
// un «Artista - Tema» por renglón. Se leen con el lector de listas de @paila/core, el mismo de «Traer una lista» de PAILA. Si lo pegado es
// un link, va a la caja de arriba, que es la que los lee. Soltar un archivo anda en toda la ventana, no solo acá.
import { useState } from 'react'
import { Aviso, Boton, Pestanas, ZonaSoltar } from '@paila/diseno'
import type { NapiaList } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'

const T = textos({
  sinTemas: {
    es: (nombre: string) => `No encontramos temas en "${nombre}". Fijate que tenga columnas de artista y título, o un "Artista - Tema" por renglón.`,
    en: (nombre: string) => `We didn't find any tracks in "${nombre}". Make sure it has artist and title columns, or one "Artist - Track" per line.`,
  },
  noSePudoLeer: { es: (m: string) => `No se pudo leer la lista: ${m}`, en: (m: string) => `Couldn't read the list: ${m}` },
  deDonde: { es: 'De dónde viene la lista', en: 'Where the list comes from' },
  unArchivo: { es: 'Un archivo', en: 'A file' },
  pegarTexto: { es: 'Pegar texto', en: 'Paste text' },
  soltaAca: { es: 'Soltá acá tu lista', en: 'Drop your list here' },
  tocaElegir: { es: 'o tocá para elegirla', en: 'or click to choose it' },
  formatos: {
    es: 'CSV de Exportify, Chosic, TuneMyMusic o Spotify · un .txt con un "Artista - Tema" por renglón · lo que exporta PAILA',
    en: 'CSV from Exportify, Chosic, TuneMyMusic or Spotify · a .txt with one "Artist - Track" per line · what PAILA exports',
  },
  link: { es: '¿Es un link de Deezer? Pegalo en la caja de arriba.', en: 'Is it a Deezer link? Paste it in the box above.' },
  placeholder: {
    es: 'Un tema por renglón, por ejemplo:\nSoda Stereo - De Música Ligera\nVirus - Wadu Wadu',
    en: 'One track per line, for example:\nSoda Stereo - De Música Ligera\nVirus - Wadu Wadu',
  },
  usarTexto: { es: 'Usar este texto', en: 'Use this text' },
})

/** ¿Lo pegado es un link solo, y no una lista? */
export const esUnLink = (texto: string) => /^(?:https?:\/\/|www\.|spotify:)\S+$/i.test(texto.trim())

// el nombre de la lista pegada es el de su carpeta: se escribe siempre igual, en cualquier idioma
// idioma-ok
const nombrePegada = () => `Lista pegada ${new Date().toLocaleDateString('es-AR').replace(/\//g, '-')}`

export default function TraerLista({ onList, onLink }: { onList: (l: NapiaList) => void; onLink: (link: string) => void }) {
  const [tab, setTab] = useState<'archivo' | 'texto'>('archivo')
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const take = (l: NapiaList | null) => {
    if (!l) return
    if (!l.tracks.length) { setError(T.sinTemas(l.name)); return }
    setError(null); onList(l)
  }
  const open = async (path?: string) => { try { take(await window.napia.openList(path)) } catch (e) { setError(T.noSePudoLeer((e as Error).message)) } }
  const usar = async () => { if (esUnLink(text)) { onLink(text.trim()); return } take(await window.napia.parseText(text, nombrePegada())); setText('') }
  return (
    <div className="traer-lista">
      <div className="row"><Pestanas label={T.deDonde} value={tab} onChange={setTab} items={[{ key: 'archivo', label: T.unArchivo }, { key: 'texto', label: T.pegarTexto }]} />
        <span className="muted small push-right">{T.link}</span></div>
      {tab === 'archivo' ? (
        <ZonaSoltar onElegir={() => void open()} onSoltar={(f) => void open(window.napia.pathForFile(f))}>
          <b>{T.soltaAca}</b><span className="small">{T.tocaElegir}</span><span className="small muted">{T.formatos}</span>
        </ZonaSoltar>
      ) : <>
        <textarea className="pegar" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={T.placeholder}
          onPaste={(e) => { const p = e.clipboardData.getData('text'); if (!text.trim() && esUnLink(p)) { e.preventDefault(); onLink(p.trim()) } }} />
        <div className="row"><Boton disabled={!text.trim()} onClick={() => void usar()}>{T.usarTexto}</Boton></div>
      </>}
      {error && <Aviso tone="error">{error}</Aviso>}
    </div>
  )
}
