// Un tema para elegir en Buscar (NAPIA): la casilla (tocar el renglón también la tilda), la tapa con la muestra de 30 segundos encima, el
// título, y a la derecha lo que ya tenés con su nota. «Ver qué hay en la red» se abre abajo del renglón. `FilaEscrita` es lo mismo para lo
// que se escribió tal cual: se puede corregir ahí mismo.
import { useState, type MouseEvent, type ReactNode } from 'react'
import { CasillaElegir, EnLaRedBoton, Icon, Info, Nota, TapaDeDisco, mmss, type Escucha } from '@paila/diseno'
import type { Marca, RedApi, TemaHallado } from '@paila/shared/buscar'
import type { Calidad } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { claveDe, type LoElegido } from './loElegido'

const T = textos({
  elegir: { es: (t: string) => `Elegir «${t}»`, en: (t: string) => `Pick "${t}"` },
  yaLaTenes: { es: 'Ya la tenés', en: 'You have it' },
  yaTip: { es: 'Está en tu música. Si la elegís igual, se baja otra copia.', en: "It's in your music. If you pick it anyway, another copy is downloaded." },
  peor: { es: 'La tuya suena peor', en: 'Yours sounds worse' },
  peorTip: { es: 'Está en tu música, en baja calidad. Si la elegís, se cambia solo por una claramente mejor.', en: "It's in your music, in low quality. If you pick it, it's only replaced by a clearly better one." },
  escuchar: { es: 'Escuchar 30 segundos', en: 'Listen to 30 seconds' },
  parar: { es: 'Parar', en: 'Stop' },
  red: { es: 'Ver qué hay en la red', en: 'See what the network has' },
  talCual: { es: 'Tal cual lo escribiste', en: 'Exactly as you typed it' },
  talCualTip: {
    es: 'Mucha música que comparte la gente no está en ningún catálogo (un edit, un bootleg, el remix de un DJ, un tema inédito). Acá no se corrige nada: se busca exactamente eso. Si ponés "Artista - Tema", lo de antes del guion es el artista.',
    en: 'A lot of the music people share is in no catalog (an edit, a bootleg, a DJ remix, an unreleased track). Nothing is corrected here: exactly that is searched. If you write "Artist - Track", what goes before the dash is the artist.',
  },
  cambiar: { es: 'Cambiar', en: 'Change' },
  listo: { es: 'Listo', en: 'Done' },
})
type Red = { red?: RedApi; exige?: Calidad }
/** Tocar el renglón es tocar la casilla, salvo que se toque otra cosa. */
const alTocar = (fn: (tramo: boolean) => void) => (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('button, input, a, .info')) fn(e.shiftKey) }

function Fila({ si, nombre, onTocar, tapa, que, derecha, red, exige, texto, n }: Red & { si: boolean; nombre: string; onTocar: (tramo: boolean) => void; tapa: ReactNode; que: ReactNode; derecha?: ReactNode; texto: string; n?: number }) {
  const [mirar, setMirar] = useState(false)
  return (
    <div className={`fila-elegir${si ? ' si' : ''}`}>
      <div className="fila-elegir-renglon" onClick={alTocar(onTocar)}>
        <CasillaElegir si={si} nombre={T.elegir(nombre)} conTab onTocar={onTocar} />
        {n != null && <span className="num muted fila-elegir-n">{n}</span>}{tapa}
        <span className="fila-elegir-que">{que}</span>
        {derecha}
        {red && <button type="button" className={`fila-elegir-red${mirar ? ' on' : ''}`} title={T.red} aria-label={T.red} aria-expanded={mirar} onClick={() => setMirar(!mirar)}><Icon name="globe" size={16} /></button>}
      </div>
      {mirar && <EnLaRedBoton red={red} exige={exige} texto={texto} />}
    </div>
  )
}

export default function FilaElegir({ t, n, tapa, tuya, si, onTocar, escucha, onDisco, ...red }: Red & { t: TemaHallado; /** Su número en una lista abierta. */ n?: number; tapa: string | null; tuya: { marca: Marca; nota: string | null } | null
  si: boolean; onTocar: (tramo: boolean) => void; escucha: Escucha; onDisco?: () => void }) {
  const suena = !!t.id && escucha.sonando === t.id, puede = escucha.hay && !!t.id && !!t.escucha
  const mal = tuya?.marca === 'mejorar', tenes = tuya?.marca === 'tenes'
  return (
    <Fila {...red} n={n} si={si} nombre={t.title} onTocar={onTocar} texto={`${t.artist} - ${t.title}`}
      tapa={<span className={`fila-elegir-tapa${suena ? ' suena' : ''}`}><TapaDeDisco src={tapa} nombre={t.album || t.artist || t.title} lado={38} />
        {puede && <button type="button" title={suena ? T.parar : T.escuchar} aria-label={suena ? T.parar : T.escuchar} onClick={() => escucha.tocar(t.id!)}><Icon name={suena ? 'pause' : 'play'} size={16} /></button>}</span>}
      que={<><b className="ellipsis" title={t.title}>{t.title}</b>
        <span className="muted ellipsis">{t.artist}{t.album ? ' · ' : ''}{t.album && onDisco ? <button type="button" className="link bv-disco-link" onClick={onDisco}>{t.album}</button> : t.album}{t.duration ? ` · ${mmss(t.duration)}` : ''}</span></>}
      derecha={(mal || tenes) && <span className={`fila-elegir-tuya${mal ? ' mal' : ''}`} title={mal ? T.peorTip : T.yaTip}>{mal ? T.peor : T.yaLaTenes}{tuya?.nota && <Nota grade={tuya.nota} />}</span>} />
  )
}

/** Lo escrito, tal cual: igual de elegible que lo del catálogo. */
export function FilaEscrita({ texto, elegido, leer, ...red }: Red & { texto: string; elegido: LoElegido; leer: (t: string) => TemaHallado }) {
  const [dicho, setDicho] = useState(texto), [edita, setEdita] = useState(false)
  const t = leer(dicho), id = claveDe(t), si = elegido.tiene(id)
  const tocar = (tramo = false) => { if (dicho.trim()) elegido.tocar(id, new Map([[id, { tema: t }]]), tramo) }
  // si ya estaba elegido y se corrige, queda elegido lo corregido
  const cambiar = (x: string) => { if (si) tocar(); setDicho(x) }
  return (
    <Fila {...red} si={si} nombre={dicho} onTocar={() => tocar()} texto={dicho} tapa={<span className="fila-elegir-tapa"><TapaDeDisco nombre={texto} lado={38} dibujo="onda" /></span>}
      que={edita ? <input autoFocus value={dicho} aria-label={T.cambiar} onChange={(e) => cambiar(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && dicho.trim()) setEdita(false); if (e.key === 'Escape') { cambiar(texto); setEdita(false) } }} />
        : <><b className="ellipsis" title={dicho}>«{dicho}»</b><span className="muted ellipsis">{T.talCual}<Info tip={T.talCualTip} /></span></>}
      derecha={<button type="button" className="link small" onClick={() => { if (edita && !dicho.trim()) cambiar(texto); setEdita(!edita) }}>{edita ? T.listo : T.cambiar}</button>} />
  )
}
