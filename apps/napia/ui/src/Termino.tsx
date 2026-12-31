// Bajando, cuando terminó (rediseño del 30/12, D254): cuántos llegaron de los que se pidieron (contando la búsqueda a fondo que NAPIA hace
// sola: packages/shared/napia-quedo.ts), qué hacer con eso (la playlist en PAILA, o solo pasarlos a tu música), los que faltan —cada uno con su salida— y lo que llegó, con su tapa y su nota.
// Nada se esconde: lo que quedó para escuchar y lo que ya tenías se dice aparte. Con varias listas, las cuentas son de todas y cada una
// tiene su renglón (Entrada.tsx).
import { useState, type ReactNode } from 'react'
import { Aviso, Boton, Info, Nota, TapaDeDisco } from '@paila/diseno'
import { cant, textos } from '@paila/shared/idioma'
import type { TandaEstado } from '@paila/shared/napia'
import { escucharTip } from '@paila/shared/napia-en-curso'
import { dirTapa } from '@paila/shared/napia-portada'
import { cuentaDe, type ListaQuedo, type TemaQuedo } from '@paila/shared/napia-quedo'
import { useVerMas } from './verMas'
import Heroe from './Heroe'
import QuedaAsi from './QuedaAsi'
import { noComoLoPediste } from './FilaTema'
import type { ParaReintentar } from './Reintentar'
import { imagenDe } from './tapas'
import { useElegir } from './useElegir'
import { n } from './textos'

const T = textos({
  llegaron: { es: (k: number, a: string, b: string) => `${k === 1 ? 'Llegó' : 'Llegaron'} ${a} de ${b}.`, en: (_k: number, a: string, b: string) => `${a} of ${b} arrived.` },
  ninguno: { es: (b: string, k: number) => (k === 1 ? 'No llegó.' : `No llegó ninguno de los ${b}.`), en: (b: string, k: number) => (k === 1 ? "It didn't arrive." : `None of the ${b} arrived.`) },
  yaTenias: { es: (k: number): string => (k === 1 ? 'Ya lo tenías.' : 'Ya los tenías todos.'), en: (k: number): string => (k === 1 ? 'You already had it.' : 'You already had them all.') },
  enListas: { es: (l: string) => `En ${l} listas.`, en: (l: string) => `In ${l} lists.` },
  tenias: { es: (k: number) => `${cant(k, 'ya lo tenías', 'ya los tenías')}: no se ${k === 1 ? 'bajó' : 'bajaron'} de nuevo.`, en: (k: number) => `You already had ${n(k)}: not downloaded again.` },
  estan: { es: 'Están en la Bandeja de PAILA, para que los escuches y los pases a tu música.', en: "They're in PAILA's Inbox, for you to listen to and move into your music." },
  esta: { es: 'Está en la Bandeja de PAILA, para que lo escuches y lo pases a tu música.', en: "It's in PAILA's Inbox, for you to listen to and move into your music." },
  abrila: { es: 'Abrí PAILA: te ofrece vigilar la carpeta de NAPIA y pasarlos a tu música.', en: "Open PAILA: it offers to watch NAPIA's folder and move them into your music." },
  teLaArmo: { es: (l: string) => `¿Te armo la playlist «${l}» en PAILA?`, en: (l: string) => `Shall I make the playlist «${l}» in PAILA?` },
  enOrden: { es: (k: number, x: string): string => (!k ? 'En el mismo orden.' : k === 1 ? 'En el mismo orden. El que falta se suma si llega.' : `En el mismo orden. Los ${x} que faltan se suman si llegan.`), en: (k: number, x: string): string => (!k ? 'In the same order.' : k === 1 ? 'In the same order. The missing one joins if it arrives.' : `In the same order. The ${x} missing ones join if they arrive.`) },
  armar: { es: 'Armar la playlist', en: 'Make the playlist' },
  armarCon: { es: 'Armar una playlist con estos', en: 'Make a playlist with these' },
  armarDe: { es: (l: string) => `Armar la playlist «${l}»`, en: (l: string) => `Make the playlist «${l}»` },
  armarTip: { es: 'Se abre PAILA y te muestra cómo queda antes de armarla.', en: 'PAILA opens and shows you how it looks before making it.' },
  soloPasar: { es: 'Solo pasarlos a mi música', en: 'Just move them into my music' },
  soloPasarUno: { es: 'Solo pasarlo a mi música', en: 'Just move it into my music' },
  pasar: { es: 'Pasarlos a mi música', en: 'Move them into my music' },
  pasarUno: { es: 'Pasarlo a mi música', en: 'Move it into my music' },
  otraForma: { es: 'Buscar de otra forma', en: 'Search another way' },
  otraFormaTodos: { es: 'Buscarlos de otra forma', en: 'Search for them another way' },
  faltan: { es: (k: number, x: string) => `${k === 1 ? 'Falta' : 'Faltan'} ${x}`, en: (_k: number, x: string) => `${x} missing` },
  hoyNadie: { es: 'Hoy no lo tiene nadie conectado', en: 'Nobody online has it today' },
  llegaronN: { es: (k: number, x: string) => `${k === 1 ? 'Llegó' : 'Llegaron'} ${x}`, en: (_k: number, x: string) => `${x} arrived` },
  escuchar: { es: (x: string) => `Para que escuches ${x}`, en: (x: string) => `${x} for you to listen to` },
  verEnPaila: { es: 'Ver en PAILA', en: 'See in PAILA' },
  verTodos: { es: (x: string) => `Ver los ${x}`, en: (x: string) => `See all ${x}` },
  yMas: { es: (x: string) => `y ${x} más`, en: (x: string) => `and ${x} more` },
})

type Con = TemaQuedo & { q: ListaQuedo }
const tapaDe = (t: TemaQuedo): string | null => (t.path && t.estado !== 'falta' ? dirTapa(t.path) : imagenDe(t.tapa))
/** Por qué falta, corto. Lo que sockseek explicó distinto (no se pudo conectar, llegó trucho) va como lo dijo. */
const porQue = (t: TemaQuedo) => (t.falta?.elegir ? (t.falta.estado === 'noEncontrado' || !t.falta.detalle ? noComoLoPediste() : t.falta.detalle) : t.falta?.estado === 'noEncontrado' || !t.falta?.detalle ? T.hoyNadie : t.falta.detalle)

export interface PropsTermino {
  listas: ListaQuedo[]
  /** PAILA ya vigila la carpeta donde quedaron: están en su Bandeja. */
  vigila: boolean
  /** Abre la Bandeja de PAILA con lo que llegó a esa carpeta. */
  onVerEnPaila: (folder: string) => void
  onOpenPaila: () => void
  /** Le pide a PAILA la playlist de esa lista (PAILA muestra cómo queda y pregunta). */
  onArmar: (q: ListaQuedo) => void
  onReintentar: (p: ParaReintentar) => void
  /** Se eligió a mano la versión de un tema (ElegirCual.tsx). */
  onElegida: (t: TandaEstado) => void
  children?: ReactNode
}

const norm = (p: string) => p.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase()
/** ¿Esa carpeta es la Bandeja que vigila PAILA, o está adentro? */
export const vigila = (bandeja: string | null | undefined, folder: string | null | undefined) => !!bandeja && !!folder && (norm(folder) === norm(bandeja) || norm(folder).startsWith(norm(bandeja) + '/'))

const TAPAS = 60, FILAS = 200

export default function Termino({ listas, vigila: enBandeja, onVerEnPaila, onOpenPaila, onArmar, onReintentar, onElegida, children }: PropsTermino) {
  const [todas, setTodas] = useState(false)
  const temas: Con[] = listas.flatMap((q) => q.temas.flatMap((t) => (t.repite ? [] : [{ ...t, q }]))), c = cuentaDe({ temas })
  const llegaron = temas.filter((t) => t.estado === 'llego'), faltan = temas.filter((t) => t.estado === 'falta'), escuchar = temas.filter((t) => t.estado === 'escuchar')
  const { tope, mas } = useVerMas(faltan.length, FILAS)
  const una = listas.length === 1 ? listas[0] : null, carpeta = una?.folder ?? null
  /** Con qué nombre se pidió (en la lista puede decir «Remaster»). */
  const pedido = (t: Con) => (t.falta ? t.falta.origen ?? { artist: t.falta.artist, title: t.falta.title } : { artist: t.artist, title: t.title })
  const otraForma = (ts: Con[]) => onReintentar({ nombre: ts[0].q.nombre, de: ts[0].q.id, carpeta: ts[0].q.folder, faltan: ts.map((t) => ({ estado: 'noEncontrado', detalle: null, ...t.falta, ...pedido(t), renglones: t.falta?.renglones ?? t.renglones, album: t.album })) })
  const elegir = useElegir<Con>({ temas: faltan.filter((t) => t.falta?.elegir), onOtraForma: (t) => otraForma([t]), onElegida, deCual: (t) => ({ lista: t.q.id, duration: t.duration, pedido: pedido(t) }) })
  const hay = c.llegaron + c.escuchar > 0, pasar = () => (carpeta ? onVerEnPaila(carpeta) : onOpenPaila())
  // la playlist: con algo que poner adentro. Una lista se pregunta de entrada; un disco, temas sueltos o varias listas, sin insistir
  const conAlgo = listas.filter((q) => q.playlist && q.temas.some((t) => t.estado === 'llego' || t.estado === 'tenias')), principal = una && una.playlist === 'principal' && conAlgo.length ? una : null
  const noEsta = temas.length - c.llegaron - c.tenias
  return (
    <>
      <Heroe titulo={!c.total ? T.yaTenias(c.tenias) : c.llegaron ? T.llegaron(c.llegaron, n(c.llegaron), n(c.total)) : T.ninguno(n(c.total), c.total)}
        sub={principal ? T.teLaArmo(principal.nombre) : una ? `«${una.nombre}»` : T.enListas(n(listas.length))} derecha={principal && <QuedaAsi temas={principal.temas} tapaDe={tapaDe} />}>
        {principal && <p className="heroe-nota">{T.enOrden(noEsta, n(noEsta))}</p>}
        {hay && !principal && <p className="heroe-nota">{!enBandeja ? T.abrila : c.llegaron + c.escuchar === 1 ? T.esta : T.estan}</p>}
        {c.tenias > 0 && c.total > 0 && <p className="heroe-nota">{T.tenias(c.tenias)}</p>}
        {(hay || conAlgo.length > 0) && <div className="heroe-botones">
          {principal ? <Boton size="lg" title={T.armarTip} onClick={() => onArmar(principal)}>{T.armar}</Boton> : hay && <Boton size="lg" onClick={pasar}>{c.llegaron + c.escuchar === 1 ? T.pasarUno : T.pasar}</Boton>}
          {principal && hay && <button type="button" className="link" onClick={pasar}>{c.llegaron + c.escuchar === 1 ? T.soloPasarUno : T.soloPasar}</button>}
          {!principal && conAlgo.map((q) => <button type="button" className="link" key={q.id} title={T.armarTip} onClick={() => onArmar(q)}>{una ? T.armarCon : T.armarDe(q.nombre)}</button>)}
        </div>}
      </Heroe>
      {children}
      {faltan.length > 0 && <section className="termino-parte">
        <header className="res-cab"><h2 className="titulo">{T.faltan(faltan.length, n(faltan.length))}</h2>{faltan.length > 1 && una && <button type="button" className="link" onClick={() => otraForma(faltan)}>{T.otraFormaTodos}</button>}</header>
        <div className="caja-temas">
          {faltan.slice(0, tope).map((t, i) => <Fila key={i} t={t} dice={porQue(t)} abajo={t.falta?.elegir ? elegir.panel(t) : null}>{t.falta?.elegir ? elegir.accion(t) : <Boton variant="ghost" onClick={() => otraForma([t])}>{T.otraForma}</Boton>}</Fila>)}
          {mas}
        </div>
      </section>}
      {escuchar.length > 0 && <section className="termino-parte">
        <header className="res-cab"><h2 className="titulo">{T.escuchar(n(escuchar.length))}</h2><Info tip={escucharTip()} /></header>
        <div className="caja-temas">{escuchar.map((t, i) => <Fila key={i} t={t} dice="">{t.q.folder && <Boton variant="ghost" onClick={() => onVerEnPaila(t.q.folder!)}>{T.verEnPaila}</Boton>}</Fila>)}</div>
      </section>}
      {llegaron.length > 0 && <section className="termino-parte">
        <header className="res-cab"><h2 className="titulo">{T.llegaronN(llegaron.length, n(llegaron.length))}</h2>{llegaron.length > TAPAS && !todas && <button type="button" className="link" onClick={() => setTodas(true)}>{T.verTodos(n(llegaron.length))}</button>}</header>
        <div className="llegaron-tapas">
          {(todas ? llegaron : llegaron.slice(0, TAPAS)).map((t, i) => (
            <button type="button" key={i} title={`${t.artist ? `${t.artist} - ` : ''}${t.title} · ${T.verEnPaila}`} onClick={() => t.q.folder && onVerEnPaila(t.q.folder)}>
              <span className="llegaron-tapa"><TapaDeDisco src={tapaDe(t)} nombre={t.artist || t.title} lado={100} />{t.nota && <Nota grade={t.nota} />}</span><b className="ellipsis">{t.title}</b>
            </button>
          ))}
        </div>
      </section>}
      {!temas.length && <Aviso>{T.yaTenias(0)}</Aviso>}
    </>
  )
}

function Fila({ t, dice, children, abajo }: { t: Con; dice: string; children?: ReactNode; abajo?: ReactNode }) {
  return (
    <div className={`fila-tema${abajo ? ' ft-atencion abierta' : ''}`}><div className="fila-tema-renglon">
      <TapaDeDisco src={tapaDe(t)} nombre={t.artist || t.title} lado={38} />
      <span className="fila-tema-que"><b className="ellipsis" title={t.title}>{t.title}</b><span className="muted fila-tema-sub">{[t.artist, dice].filter(Boolean).join(' · ')}</span></span>
      {children}
    </div>{abajo}</div>
  )
}
