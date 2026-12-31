// Sección Buscar de NAPIA (rediseño del 30/12, D254): una caja grande, con el cursor adentro. Vacía, la portada (Portada.tsx): lo que
// está bajando, cuatro puertas y lo que llegó hace poco; con algo escrito, los resultados (Resultados.tsx), para elegir. Las puertas «Tengo una lista» (TraerLista.tsx)
// y «Quiero un disco entero» (UnDisco.tsx) se abren acá mismo, y lo que traen va a la tanda y se ve en Bajando.
import { useEffect, useState } from 'react'
import { Aviso, Boton, BuscarMusica } from '@paila/diseno'
import type { Calidad, NapiaList, TandaEstado } from '@paila/shared/napia'
import { listaDeHallada } from '@paila/shared/buscar'
import { cant, textos } from '@paila/shared/idioma'
import Portada, { type PortadaProps, type Puerta } from './Portada'
import Resultados from './Resultados'
import { API_BUSCAR, losQueTengo } from './apiBuscar'
import { claveDe, type LoElegido } from './loElegido'
import TraerLista from './TraerLista'
import UnDisco from './UnDisco'

const T = textos({
  titulo: { es: '¿Qué te falta?', en: 'What are you missing?' },
  ejemplo: { es: 'Un tema, un artista, un disco o el link de una playlist', en: 'A track, an artist, an album or a playlist link' },
  sumadaA: { es: (n: string, t: number) => (t > 1 ? `Se sumaron ${t} temas a la tanda: «${n}».` : `Se sumó «${n}» a la tanda.`), en: (n: string, t: number) => (t > 1 ? `${t} tracks were added to the batch: "${n}".` : `"${n}" was added to the batch.`) },
  irBajando: { es: 'Ir a Bajando', en: 'Go to Downloading' },
  irBajandoTip: { es: 'Ahí está el botón para bajarla, con las demás listas de la tanda', en: "The button to download it is there, with the other lists in the batch" },
  deshacer: { es: 'Deshacer', en: 'Undo' },
  deshacerTip: { es: 'La saca de la tanda otra vez', en: 'Takes it out of the batch again' },
  yaEnteros: { es: (n: number) => `${cant(n, 'disco ya lo tenés entero', 'discos ya los tenés enteros')}: no se ${n === 1 ? 'eligió' : 'eligieron'}.`, en: (n: number) => `You already have ${cant(n, 'whole album', 'whole albums')}: not picked.` },
  elegirDiscos: { es: 'Elegir estos discos', en: 'Pick these albums' },
  sumar: { es: 'Sumar', en: 'Add' },
  volver: { es: '‹ Volver', en: '‹ Back' },
  lista: { es: 'Tengo una lista', en: 'I have a list' },
  disco: { es: 'Quiero un disco entero', en: 'I want a whole album' },
})

interface Props extends Omit<PortadaProps, 'onPuerta' | 'onBajando'> {
  tanda: TandaEstado
  onTanda: (t: TandaEstado) => void
  /** Lo elegido en los resultados (vive en App: no se pierde al cambiar de sección). */
  elegido: LoElegido
  onBajando: () => void
  inicial?: { texto: string; n: number }
}

export default function Buscar({ tanda, onTanda, elegido, onBajando, inicial, ...portada }: Props) {
  const [sumada, setSumada] = useState<{ ids: string[]; nombre: string; temas: number } | null>(null)
  const [puerta, setPuerta] = useState<Puerta | null>(null)
  const [link, setLink] = useState<{ texto: string; n: number } | undefined>(inicial)
  useEffect(() => { if (inicial) setLink(inicial) }, [inicial])
  const [calidad, setCalidad] = useState<Calidad>('buena')
  const [exige, setExige] = useState<Calidad>('buena') // lo que se exige al bajar, con la nota mínima (para «Ver qué hay en la red»)
  useEffect(() => { void window.napia.options().then((o) => { setCalidad(o.calidad); setExige(o.notaMinima === 'A' || o.notaMinima === 'A+' ? 'sinperdida' : o.notaMinima === 'B' && o.calidad === 'cualquiera' ? 'buena' : o.calidad) }).catch(() => {}) }, [])
  // el link de una playlist se suma solo a la tanda; el aviso dice qué entró y se puede deshacer (se va solo a los 10 s)
  const avisar = (antes: TandaEstado, ahora: TandaEstado) => {
    const nuevas = ahora.items.filter((i) => !antes.items.some((a) => a.id === i.id)) // pueden ser varias: varios discos, o el mismo tema de dos (otro-disco.ts)
    setSumada(nuevas.length ? { ids: nuevas.map((i) => i.id), nombre: nuevas[0].list.name, temas: nuevas.reduce((n, i) => n + i.list.tracks.length, 0) } : null)
  }
  useEffect(() => { if (!sumada) return; const t = setTimeout(() => setSumada(null), 10000); return () => clearTimeout(t) }, [sumada])
  const sumar = async (l: NapiaList) => { const t = await window.napia.sumarATanda(l); avisar(tanda, t); onTanda(t) }
  // artista entero: una lista por disco, cada una en su carpeta "Artista/Disco"
  const [enteros, setEnteros] = useState(0) // los que ya tenés completos no se eligen, y se dice
  useEffect(() => { if (!enteros) return; const t = setTimeout(() => setEnteros(0), 10000); return () => clearTimeout(t) }, [enteros])
  const elegirVarias = async (ls: NapiaList[]) => {
    let ya = 0
    for (const l of ls.filter((x) => !elegido.tieneLista(`varios:${x.name}`))) {
      const tenes = await losQueTengo(l)
      if (l.tracks.length && l.tracks.every((t) => tenes.has(claveDe(t)))) ya++; else elegido.tocarLista(`varios:${l.name}`, l, tenes)
    }
    setEnteros(ya)
  }
  // una lista traída o un disco entero: a la tanda, y se ve en Bajando con su botón
  const traer = async (l: NapiaList) => { onTanda(await window.napia.sumarATanda(l)); onBajando() }
  return (
    <div className="napia-buscar">
      {sumada && tanda.items.some((i) => sumada.ids.includes(i.id)) && (
        <Aviso tone="ok" className="napia-sumada"><span className="row">{T.sumadaA(sumada.nombre, sumada.temas)}
          <Boton size="sm" onClick={onBajando} title={T.irBajandoTip}>{T.irBajando}</Boton>
          <Boton size="sm" variant="ghost" title={T.deshacerTip} onClick={async () => { for (const id of sumada.ids) onTanda(await window.napia.sacarDeTanda(id)); setSumada(null) }}>{T.deshacer}</Boton></span></Aviso>
      )}
      {enteros > 0 && <Aviso tone="ok" className="napia-sumada">{T.yaEnteros(enteros)}</Aviso>}
      <BuscarMusica foco linkSuma api={API_BUSCAR} accion={T.sumar} avisarGrande calidad={calidad} exige={exige} inicial={link} titulo={T.titulo} ejemplo={T.ejemplo}
        onElegir={(l) => sumar(listaDeHallada(l))} bajar={{ etiqueta: T.sumar, fn: (l) => sumar(listaDeHallada(l)) }} discos={{ accion: T.elegirDiscos, onListas: elegirVarias }} dibujar={(v) => <Resultados v={v} elegido={elegido} />}
        portada={puerta ? (
          <section className="puerta-abierta">
            <button type="button" className="link" onClick={() => setPuerta(null)}>{T.volver}</button>
            <h2 className="titulo">{puerta === 'lista' ? T.lista : T.disco}</h2>
            {puerta === 'lista' ? <TraerLista onList={(l) => void traer(l)} onLink={(texto) => { setPuerta(null); setLink({ texto, n: Date.now() }) }} /> : <UnDisco onList={(l) => void traer(l)} />}
          </section>
        ) : <Portada {...portada} onBajando={onBajando} onPuerta={setPuerta} />} />
    </div>
  )
}
