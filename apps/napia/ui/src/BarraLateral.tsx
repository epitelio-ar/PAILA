// La barra lateral de NAPIA (14/12): el logo (lleva a Buscar), las cinco secciones con su contador y, abajo, el indicador de la
// bajada, que se ve desde cualquier sección y lleva a Bajando. Abajo de todo, Abrir PAILA (y Anotar, solo con el modo creador).
import type { ReactNode } from 'react'
import { Barra, Boton, Icon, Info } from '@paila/diseno'
import { cant, textos } from '@paila/shared/idioma'
import { fraseEscuchar } from '@paila/shared/napia-en-curso'
import logo from './assets/logo.png'
import { SECCIONES, contadorBajando, type EstadoBajada, type Seccion } from './secciones'
import { TIP, n } from './textos'

const T = textos({
  secciones: { es: 'Secciones de NAPIA', en: 'NAPIA sections' },
  inicio: { es: 'Ir a Buscar, con el buscador listo para escribir o pegar', en: 'Go to Search, with the search box ready to type or paste into' },
  panel: { es: 'Baja la música que te falta', en: "Downloads the music you're missing" },
  abrirPaila: { es: 'Abrir PAILA', en: 'Open PAILA' },
  abrirPailaTip: { es: 'Abre PAILA: su Bandeja revisa lo que baja NAPIA', en: 'Opens PAILA: its Inbox checks what NAPIA downloads' },
  bajando: { es: (h: string, t: string) => `Bajando ${h} de ${t}`, en: (h: string, t: string) => `Downloading ${h} of ${t}` },
  preparando: { es: 'Empezando…', en: 'Starting…' },
  // la carpeta entera de un disco: lo que ya bajó y falta revisar no cuenta en «Bajando x de y» (se dice aparte)
  sinRevisar: { es: (k: number) => (k === 1 ? '1 bajado sin revisar' : `${n(k)} bajados sin revisar`), en: (k: number) => `${n(k)} downloaded, not checked` },
  listaDe: { es: (a: string, b: string) => `lista ${a} de ${b}`, en: (a: string, b: string) => `list ${a} of ${b}` },
  espera: { es: (l: number) => `${cant(l, 'lista', 'listas')} para bajar`, en: (l: number) => `${cant(l, 'list', 'lists')} to download` },
  esperaTemas: { es: (t: number) => cant(t, 'tema', 'temas'), en: (t: number) => cant(t, 'track', 'tracks') },
  termino: { es: (b: number) => `Terminó: ${cant(b, 'bajado', 'bajados')}`, en: (b: number) => `Finished: ${b} downloaded` },
  noConseguidos: { es: (x: number) => `${x} no se ${x === 1 ? 'consiguió' : 'consiguieron'}`, en: (x: number) => `${x} couldn't be obtained` },
  irBajando: { es: 'Ver en Bajando', en: 'See in Downloading' },
  compartiendo: { es: 'Compartiendo', en: 'Sharing' },
})

interface Props {
  seccion: Seccion
  onSeccion: (s: Seccion) => void
  onInicio: () => void
  bajada: EstadoBajada | null
  historial: number
  compartiendo: boolean
  onAbrirPaila: () => void
  /** Lo que va abajo de todo (Anotar, el aviso de Abrir PAILA). */
  pie?: ReactNode
}

export default function BarraLateral({ seccion, onSeccion, onInicio, bajada, historial, compartiendo, onAbrirPaila, pie }: Props) {
  const contador = (s: Seccion) => s === 'bajando' ? contadorBajando(bajada) : s === 'historial' && historial ? n(historial) : null
  return (
    <aside className="napia-barra">
      <div className="napia-marca">
        <button type="button" className="napia-logo" onClick={onInicio} title={T.inicio}><img src={logo} alt="" /><span className="napia-nombre">NAPIA</span></button>
        <span className="muted small napia-lema">{T.panel}<Info tip={TIP.sockseek} /></span>
      </div>
      <nav aria-label={T.secciones} className="napia-secciones">
        {SECCIONES.map((s) => {
          const c = contador(s.key)
          return (
            <button key={s.key} type="button" data-seccion={s.key} className={`napia-sec${seccion === s.key ? ' on' : ''}`} aria-current={seccion === s.key ? 'page' : undefined} title={s.tip} onClick={() => onSeccion(s.key)}>
              <Icon name={s.icono} size={18} />
              <span className="napia-sec-nombre">{s.label}</span>
              {c && <span className="napia-sec-cuenta num">{c}</span>}
              {s.key === 'compartir' && compartiendo && <span className="napia-sec-punto" title={T.compartiendo} aria-label={T.compartiendo} />}
            </button>
          )
        })}
      </nav>
      <div className="napia-barra-pie">
        {bajada && <Indicador e={bajada} onIr={() => onSeccion('bajando')} />}
        {pie}
        <Boton variant="ghost" size="sm" onClick={onAbrirPaila} title={T.abrirPailaTip}>{T.abrirPaila}</Boton>
      </div>
    </aside>
  )
}

/** Lo que está pasando con la bajada, desde cualquier sección: tocarlo lleva a Bajando. */
export function Indicador({ e, onIr }: { e: EstadoBajada; onIr: () => void }) {
  return (
    <button type="button" className={`napia-indicador ${e.tipo}`} data-indicador={e.tipo} onClick={onIr} title={T.irBajando}>
      {e.tipo === 'bajando' && <>
        <b>{e.preparando && !e.hechos ? T.preparando : T.bajando(n(e.hechos), n(e.total))}</b>
        <Barra value={e.total ? (e.hechos / e.total) * 100 : null} />
        {!!e.sinRevisar && <span className="muted small">{T.sinRevisar(e.sinRevisar)}</span>}
        <span className="muted small dos-renglones">«{e.lista}»{e.listas > 1 ? ` · ${T.listaDe(n(e.nLista), n(e.listas))}` : ''}</span>
      </>}
      {e.tipo === 'espera' && <>
        <b>{T.espera(e.listas)}</b>
        <span className="muted small">{T.esperaTemas(e.temas)}</span>
      </>}
      {e.tipo === 'termino' && <>
        <b>{T.termino(e.bajados)}</b>
        {!!e.paraEscuchar && <span className="small">{fraseEscuchar(e.paraEscuchar)}</span>}
        {e.noConseguidos > 0 && <span className="muted small">{T.noConseguidos(e.noConseguidos)}</span>}
      </>}
    </button>
  )
}
