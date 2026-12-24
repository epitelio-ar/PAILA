// Sección Buscar de NAPIA: el buscador con tapas (siempre arriba y con el cursor adentro) y, debajo, las otras formas de traer una
// lista: soltar o elegir un archivo (CSV de Exportify, Chosic, TuneMyMusic o Spotify; .txt; lo que exporta PAILA desde «Mejorar
// calidad» o una lista traída), pegar un texto con un "Artista - Tema" por renglón o buscar un disco. Se leen con el lector de
// listas de @paila/core, el mismo de "Traer una lista" de PAILA. Lo que se busca o trae se suma solo a la tanda: el aviso dice qué
// entró, lleva a Bajando y se puede deshacer.
import { useEffect, useState } from 'react'
import { Aviso, Boton, BuscarMusica, Info, Pestanas, ZonaSoltar } from '@paila/diseno'
import type { Calidad, NapiaList, TandaEstado } from '@paila/shared/napia'
import { dirImagen, listaDeHallada, widgetDeezer, type BuscarApi, type Marca } from '@paila/shared/buscar'
import { textos } from '@paila/shared/idioma'
import UnDisco from './UnDisco'

const T = textos({
  sumadaA: { es: (n: string, t: number) => (t > 1 ? `Se sumaron ${t} temas a la tanda: «${n}».` : `Se sumó «${n}» a la tanda.`), en: (n: string, t: number) => (t > 1 ? `${t} tracks were added to the batch: "${n}".` : `"${n}" was added to the batch.`) },
  irBajando: { es: 'Ir a Bajando', en: 'Go to Downloading' },
  irBajandoTip: { es: 'Ahí está el botón para bajarla, con las demás listas de la tanda', en: "The button to download it is there, with the other lists in the batch" },
  deshacer: { es: 'Deshacer', en: 'Undo' },
  deshacerTip: { es: 'La saca de la tanda otra vez', en: 'Takes it out of the batch again' },
  otrasFormas: { es: '¿Ya tenés la lista? Traela de un archivo, pegala o buscá un disco', en: 'Already have the list? Bring it from a file, paste it or look up an album' },
  otrasFormasTip: { es: 'Cualquier cosa que busques o traigas se suma sola a la tanda: no hace falta apretar nada antes.', en: 'Anything you search for or bring in is added to the batch by itself: you do not need to press anything first.' },
  sinTemas: {
    es: (nombre: string) => `No encontramos temas en "${nombre}". Fijate que tenga columnas de artista y título, o un "Artista - Tema" por renglón.`,
    en: (nombre: string) => `We didn't find any tracks in "${nombre}". Make sure it has artist and title columns, or one "Artist - Track" per line.`,
  },
  noSePudoLeer: { es: (m: string) => `No se pudo leer la lista: ${m}`, en: (m: string) => `Couldn't read the list: ${m}` },
  deDonde: { es: 'De dónde viene la lista', en: 'Where the list comes from' },
  unArchivo: { es: 'Un archivo', en: 'A file' },
  pegarTexto: { es: 'Pegar texto', en: 'Paste text' },
  unDisco: { es: 'Un disco', en: 'An album' },
  soltaAca: { es: 'Soltá acá tu lista', en: 'Drop your list here' },
  tocaElegir: { es: 'o tocá para elegirla', en: 'or click to choose it' },
  formatos: {
    es: 'CSV de Exportify, Chosic, TuneMyMusic o Spotify · un .txt con un "Artista - Tema" por renglón · lo que exporta PAILA desde «Mejorar calidad» o desde una lista que trajiste',
    en: 'CSV from Exportify, Chosic, TuneMyMusic or Spotify · a .txt with one "Artist - Track" per line · what PAILA exports from "Improve quality" or from a list you brought in',
  },
  placeholder: {
    es: 'Un tema por renglón, por ejemplo:\nSoda Stereo - De Música Ligera\nVirus - Wadu Wadu',
    en: 'One track per line, for example:\nSoda Stereo - De Música Ligera\nVirus - Wadu Wadu',
  },
  usarTexto: { es: 'Usar este texto', en: 'Use this text' },
  sumarTanda: { es: 'Sumar a la tanda', en: 'Add to the batch' },
  sumar: { es: 'Sumar', en: 'Add' },
})

/** La caja le pregunta a Deezer por el proceso principal; lo que ya tenés en PAILA, con el mismo control que saltea al bajar. */
const API_BUSCAR: BuscarApi = {
  buscar: (t) => window.napia.buscarMusica(t),
  masEscuchado: (a, n) => window.napia.masEscuchado(a, n),
  playlist: (p) => window.napia.playlistDeezer(p),
  discografia: (a) => window.napia.discografia(a),
  temasDeDisco: (d, a) => window.napia.temasDeDisco(d, a),
  // un disco de Deezer, y las imágenes y la muestra por el programa (napia://), nunca directo a internet
  disco: (d) => window.napia.discoDeezer(d), tapasDeArtista: (a) => window.napia.tapasDeArtista(a),
  imagen: (url) => dirImagen('napia', url),
  red: { ver: (t, o) => window.napia.enLaRed(t, o), cancelar: (t) => void window.napia.cancelarRed(t), onFase: (cb) => window.napia.onRed(cb) },
  escucha: widgetDeezer,
  marcar: async (temas) => {
    const ya = await window.napia.yaTenes({ name: '', source: '', skipped: [], tracks: temas.map((t) => ({ artist: t.artist, title: t.title, album: t.album, duration: t.duration })) })
    const k = (x: { artist: string; title: string }) => `${x.artist}|${x.title}`
    const tenes = new Set(ya.tenes.map(k)), mejorar = new Set(ya.mejorar.map(k))
    return temas.map((t): Marca => (tenes.has(k(t)) ? 'tenes' : mejorar.has(k(t)) ? 'mejorar' : 'falta'))
  },
}
/** Lo elegido en la caja, como cualquier lista de la tanda. */
const aLista = listaDeHallada // un disco entero va con su edición: se baja la carpeta completa

export default function Buscar({ tanda, onTanda, onBajando, inicial }: { tanda: TandaEstado; onTanda: (t: TandaEstado) => void; onBajando: () => void; inicial?: { texto: string; n: number } }) {
  const [sumada, setSumada] = useState<{ ids: string[]; nombre: string; temas: number } | null>(null)
  // lo que se busca o trae se suma solo a la tanda; el aviso dice qué entró y se puede deshacer (se va solo a los 10 s)
  const avisar = (antes: TandaEstado, ahora: TandaEstado) => {
    const nuevas = ahora.items.filter((i) => !antes.items.some((a) => a.id === i.id)) // pueden ser varias: varios discos, o el mismo tema de dos (otro-disco.ts)
    setSumada(nuevas.length ? { ids: nuevas.map((i) => i.id), nombre: nuevas[0].list.name, temas: nuevas.reduce((n, i) => n + i.list.tracks.length, 0) } : null)
  }
  useEffect(() => { if (!sumada) return; const t = setTimeout(() => setSumada(null), 10000); return () => clearTimeout(t) }, [sumada])
  const sumar = async (l: NapiaList) => { const t = await window.napia.sumarATanda(l); avisar(tanda, t); onTanda(t) }
  // artista entero: una lista por disco, cada una en su carpeta "Artista/Disco"
  const sumarVarias = async (ls: NapiaList[]) => { let t: TandaEstado | null = null; for (const l of ls) t = await window.napia.sumarATanda(l); if (t) { avisar(tanda, t); onTanda(t) } }
  return (
    <div className="napia-buscar">
      {sumada && tanda.items.some((i) => sumada.ids.includes(i.id)) && (
        <Aviso tone="ok" className="napia-sumada"><span className="row">{T.sumadaA(sumada.nombre, sumada.temas)}
          <Boton size="sm" onClick={onBajando} title={T.irBajandoTip}>{T.irBajando}</Boton>
          <Boton size="sm" variant="ghost" title={T.deshacerTip} onClick={async () => { for (const id of sumada.ids) onTanda(await window.napia.sacarDeTanda(id)); setSumada(null) }}>{T.deshacer}</Boton></span></Aviso>
      )}
      <NuevaLista onList={sumar} onListas={sumarVarias} inicial={inicial} />
    </div>
  )
}

/** El buscador y, debajo, elegir o soltar una lista, pegar un texto o buscar un disco. */
function NuevaLista({ onList, onListas, inicial }: { onList: (l: NapiaList) => void; onListas: (ls: NapiaList[]) => Promise<void>; inicial?: { texto: string; n: number } }) {
  const [tab, setTab] = useState<'archivo' | 'texto' | 'disco'>('archivo')
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [calidad, setCalidad] = useState<Calidad>('buena')
  const [exige, setExige] = useState<Calidad>('buena') // lo que se exige al bajar, con la nota mínima (para «Ver qué hay en la red»)
  useEffect(() => { void window.napia.options().then((o) => { setCalidad(o.calidad); setExige(o.notaMinima === 'A' || o.notaMinima === 'A+' ? 'sinperdida' : o.notaMinima === 'B' && o.calidad === 'cualquiera' ? 'buena' : o.calidad) }).catch(() => {}) }, [])
  const take = (l: NapiaList | null) => {
    if (!l) return
    if (!l.tracks.length) { setError(T.sinTemas(l.name)); return }
    setError(null); onList(l)
  }
  // el nombre de la lista pegada es el de su carpeta: se escribe siempre igual, en cualquier idioma
  // idioma-ok
  const nombrePegada = () => `Lista pegada ${new Date().toLocaleDateString('es-AR').replace(/\//g, '-')}`
  const open = async (path?: string) => { try { take(await window.napia.openList(path)) } catch (e) { setError(T.noSePudoLeer((e as Error).message)) } }
  return (
    <>
      <BuscarMusica foco linkSuma api={API_BUSCAR} accion={T.sumarTanda} avisarGrande calidad={calidad} onElegir={(l) => take(aLista(l))}
        bajar={{ etiqueta: T.sumar, fn: (l) => onList(aLista(l)) }} discos={{ accion: T.sumarTanda, onListas }} exige={exige} inicial={inicial} />
      <section className="napia-otras">
        <div className="row napia-otras-cab">
          <span className="muted small">{T.otrasFormas}<Info tip={T.otrasFormasTip} /></span>
          <Pestanas label={T.deDonde} value={tab} onChange={setTab} items={[{ key: 'archivo', label: T.unArchivo }, { key: 'texto', label: T.pegarTexto }, { key: 'disco', label: T.unDisco }]} />
        </div>
        {tab === 'disco' ? <UnDisco onList={take} /> : tab === 'archivo' ? (
          <ZonaSoltar onElegir={() => void open()} onSoltar={(f) => void open(window.napia.pathForFile(f))}>
            <b>{T.soltaAca}</b>
            <span className="small">{T.tocaElegir}</span>
            <span className="small muted">{T.formatos}</span>
          </ZonaSoltar>
        ) : (
          <>
            <textarea className="pegar" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={T.placeholder} />
            <div className="row" style={{ marginTop: 'var(--sp-2)' }}>
              <Boton disabled={!text.trim()} onClick={async () => { take(await window.napia.parseText(text, nombrePegada())); setText('') }}>{T.usarTexto}</Boton>
            </div>
          </>
        )}
      </section>
      {error && <Aviso tone="error" style={{ marginTop: 'var(--sp-3)' }}>{error}</Aviso>}
    </>
  )
}
