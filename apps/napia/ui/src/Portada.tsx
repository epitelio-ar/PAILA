// La portada de Buscar, con la caja vacía (rediseño del 30/12, D254): lo que está bajando en un renglón, las cuatro puertas para quien viene
// con otra cosa y las tapas de lo que llegó hace poco. Todo con datos de verdad: una puerta sin nada lo dice, y un número que NAPIA no
// puede saber no se muestra (@paila/shared/napia-portada).
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Barra, Icon, Nota, TapaDeDisco } from '@paila/diseno'
import type { EntradaHistorial } from '@paila/shared/napia'
import { contarTemas } from '@paila/shared/napia-cuantos'
import { dirTapa, llegaronHacePoco } from '@paila/shared/napia-portada'
import { num, textos } from '@paila/shared/idioma'
import { detalleBajada, type EstadoBajada } from './secciones'

const T = textos({
  bajando: { es: (l: string) => `Bajando «${l}»`, en: (l: string) => `Downloading «${l}»` },
  llegaron: { es: (h: string, t: string) => `Llegaron ${h} de ${t}`, en: (h: string, t: string) => `${h} of ${t} arrived` },
  esperan: { es: 'Falta apretar «Bajar»', en: 'You still have to press "Download"' },
  termino: { es: 'Terminó lo último que bajaste', en: 'Your last download finished' },
  ver: { es: 'Ver', en: 'See' },
  otraCosa: { es: '¿O venís con otra cosa?', en: 'Or do you have something else?' },
  lista: { es: 'Tengo una lista', en: 'I have a list' },
  listaSub: { es: 'Un archivo, un texto o un link', en: 'A file, some text or a link' },
  disco: { es: 'Quiero un disco entero', en: 'I want a whole album' },
  discoSub: { es: 'Con todos sus temas', en: 'With all its tracks' },
  mal: { es: 'Algunos míos suenan mal', en: 'Some of mine sound bad' },
  malSub: { es: (k: number) => (k === 1 ? '1 en tu música podría mejorar' : `${num(k)} en tu música podrían mejorar`), en: (k: number) => `${num(k)} in your music could be better` },
  malNada: { es: 'Hoy no hay ninguno para mejorar', en: 'Nothing to improve today' },
  malSinDato: { es: 'Los elegís en PAILA', en: 'You pick them in PAILA' },
  malTip: { es: 'Abre PAILA en «Algunos suenan mal»: elegís cuáles y vuelven acá como una lista', en: 'Opens PAILA in "Some sound bad": you pick which ones and they come back here as a list' },
  faltan: { es: 'Lo que no apareció', en: "What didn't show up" },
  faltanSub: { es: (k: number) => `${num(k)} de otras veces, para probar de nuevo`, en: (k: number) => `${num(k)} from other times, to try again` },
  faltanNada: { es: 'Nada pendiente', en: 'Nothing pending' },
  hacePoco: { es: 'Llegaron hace poco', en: 'Just arrived' },
  dondeQuedo: { es: (t: string) => `${t}: ver en PAILA dónde quedó`, en: (t: string) => `${t}: see in PAILA where it ended up` },
})

export type Puerta = 'lista' | 'disco'
export interface PortadaProps {
  bajada: EstadoBajada | null
  /** La tapa de lo último que llegó de la lista que baja (o la de la lista), si hay. */
  tapa: string | null
  historial: EntradaHistorial[]
  onBajando: () => void
  onPuerta: (p: Puerta) => void
  onFaltan: () => void
  onSuenanMal: () => void
  onVerRastro: (id: string) => void
}

/** Lo que pasa con la bajada, en un renglón: la lista y la misma cuenta que dicen el menú y Bajando. */
function RenglonBajada({ e, tapa, onVer }: { e: EstadoBajada; tapa: string | null; onVer: () => void }) {
  const baja = e.tipo === 'bajando'
  return (
    <section className="portada-bajada" role="status">
      <TapaDeDisco src={tapa} nombre={baja ? e.lista : 'NAPIA'} lado={42} />
      <div className="portada-bajada-que">
        <b className="ellipsis">{baja ? T.bajando(e.lista) : e.tipo === 'espera' ? detalleBajada(e) : T.termino}</b>
        <span className="muted">{baja ? T.llegaron(num(e.llegaron), num(e.total)) : e.tipo === 'espera' ? T.esperan : detalleBajada(e)}</span>
      </div>
      {baja && <Barra value={e.total ? Math.round((e.llegaron / e.total) * 100) : null} />}
      <button type="button" className="link" onClick={onVer}>{T.ver}</button>
    </section>
  )
}

function Tarjeta({ dibujo, titulo, sub, tip, nada, onIr }: { dibujo: ReactNode; titulo: string; sub: string; tip?: string; nada?: boolean; onIr: () => void }) {
  return (
    <button type="button" className="puerta" disabled={nada} title={tip} onClick={onIr}>
      <span className="puerta-dibujo" aria-hidden="true">{dibujo}</span><b>{titulo}</b><span className="muted">{sub}</span>
    </button>
  )
}

export default function Portada({ bajada, tapa, historial, ...p }: PortadaProps) {
  const [mal, setMal] = useState<number | null | undefined>(undefined) // undefined: todavía contando
  useEffect(() => { let vivo = true; void window.napia.suenanMal().then((k) => { if (vivo) setMal(k) }, () => { if (vivo) setMal(null) }); return () => { vivo = false } }, [])
  // la misma cuenta que «No conseguidos» del Historial, que es adonde lleva
  const faltan = useMemo(() => contarTemas(historial).noConseguidos, [historial])
  const llegaron = useMemo(() => llegaronHacePoco(historial, 14), [historial])
  return (
    <div className="portada">
      {bajada && <RenglonBajada e={bajada} tapa={tapa} onVer={p.onBajando} />}
      <h2 className="titulo">{T.otraCosa}</h2>
      <div className="puertas">
        <Tarjeta dibujo={<><Icon name="list" size={20} /><i className="puerta-flecha" /></>} titulo={T.lista} sub={T.listaSub} onIr={() => p.onPuerta('lista')} />
        <Tarjeta dibujo={<Icon name="disc" size={30} />} titulo={T.disco} sub={T.discoSub} onIr={() => p.onPuerta('disco')} />
        <Tarjeta dibujo={<><Nota grade="D" /><i className="puerta-flecha" /><Nota grade="A" /></>} titulo={T.mal} tip={mal === 0 ? undefined : T.malTip} nada={mal === 0}
          sub={mal === undefined ? '…' : mal === null ? T.malSinDato : mal ? T.malSub(mal) : T.malNada} onIr={p.onSuenanMal} />
        <Tarjeta dibujo={<span className="puerta-pregunta">?</span>} titulo={T.faltan} nada={!faltan} sub={faltan ? T.faltanSub(faltan) : T.faltanNada} onIr={p.onFaltan} />
      </div>
      {llegaron.length > 0 && <>
        <h2 className="titulo">{T.hacePoco}</h2>
        <div className="portada-tapas">
          {llegaron.map((t) => (
            <button type="button" key={`${t.artist}|${t.title}`} title={T.dondeQuedo(t.artist ? `${t.artist} - ${t.title}` : t.title)} onClick={() => p.onVerRastro(t.entrada)}>
              <TapaDeDisco src={t.path ? dirTapa(t.path) : null} nombre={t.artist || t.title} lado={112} /><b className="ellipsis">{t.title}</b>
            </button>
          ))}
        </div>
      </>}
    </div>
  )
}
