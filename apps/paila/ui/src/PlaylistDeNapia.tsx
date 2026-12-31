// «¿Armo la playlist?»: NAPIA terminó una lista y pidió su playlist (ipc/playlist-napia.ts). Se ve tema por tema y en orden qué entra ya, qué se
// mueve de la Bandeja a tu música (con adónde va y su casilla) y qué falta; nada pasa hasta confirmar. Los archivos los mueve «Pasar a tu
// música», el camino de siempre: queda en el Historial y se deshace. Si PAILA estaba cerrada, pregunta al abrir.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Boton, Cargando, Ventana } from '@paila/diseno'
import { artistaYTitulo } from '@paila/shared/nombre-tema'
import { archivosQuePasan, type PlanPlaylist, type TemaPlan } from '@paila/shared/napia-playlist'
import { AlLado } from './BandejaFilas'
import { ConfirmarBoton } from './Confirmar'
import { mensajeDe } from './format'
import { useTope } from './ListaLarga'
import { T } from './PlaylistDeNapia.textos'
import { toast } from './toast'

/** Cada cuánto se vuelve a mirar mientras la Bandeja revisa lo que llegó: cada vez un poco más espaciado. */
const OTRA_VEZ_MS = 3000, TOPE_MS = 15_000
const archivo = (rel: string) => rel.split('/').pop() ?? rel

export default function PlaylistDeNapia({ onLista }: { onLista: (playlistId: number) => void }) {
  const [esperan, setEsperan] = useState<{ id: string; nombre: string }[]>([])
  // «Ahora no»: por esta vez; al abrir PAILA de nuevo se vuelve a preguntar
  const [despues, setDespues] = useState<string[]>([])
  const mirar = useCallback(() => { window.paila.playlistsDeNapia().then(setEsperan, () => { /* se mira en la próxima */ }) }, [])
  useEffect(() => { mirar(); window.addEventListener('focus', mirar); const dejar = window.paila.onPlaylistDeNapia(mirar); return () => { window.removeEventListener('focus', mirar); dejar() } }, [mirar])
  const p = esperan.find((x) => !despues.includes(x.id))
  if (!p) return null
  return <Pregunta key={p.id} id={p.id} nombre={p.nombre} onNo={() => { void window.paila.playlistDeNapiaNo(p.id).then(mirar) }} onDespues={() => setDespues((d) => [...d, p.id])}
    onHecha={(pl) => { mirar(); if (pl != null) onLista(pl) }} />
}

function Pregunta({ id, nombre, onNo, onDespues, onHecha }: { id: string; nombre: string; onNo: () => void; onDespues: () => void; onHecha: (playlistId: number | null) => void }) {
  const [plan, setPlan] = useState<PlanPlaylist | null>(null)
  const [cambio, setCambio] = useState<Map<string, boolean>>(new Map())
  const [busy, setBusy] = useState(false)
  const { tope, Mas } = useTope()
  const vueltas = useRef(0), cerrar = useRef(onDespues); cerrar.current = onDespues
  const pedir = useCallback(() => window.paila.playlistDeNapiaPlan(id).then((x) => { if (x) setPlan(x); else cerrar.current() }), [id])
  useEffect(() => { pedir().catch((e) => { toast(mensajeDe(e), 'error'); cerrar.current() }) }, [pedir])
  // terminó de escanear (al abrir PAILA pregunta mientras escanea): puede haber temas tuyos que recién ahora se conocen
  useEffect(() => { let iba = false; return window.paila.onScanStatus((s) => { if (iba && !s.running) void pedir().catch(() => { /* queda lo que se veía */ }); iba = s.running }) }, [pedir])
  // lo recién bajado que la Bandeja está revisando: apenas está, se ve adónde va
  const falta = !!plan && !busy && !plan.sinBandeja && plan.temas.some((t) => t.donde === 'mirando' || t.donde === 'sumando')
  useEffect(() => { if (!falta) return; const t = setTimeout(() => { void pedir().catch(() => { /* se prueba de nuevo */ }) }, Math.min(TOPE_MS, OTRA_VEZ_MS * ++vueltas.current)); return () => clearTimeout(t) }, [falta, plan, pedir])

  const va = new Map((plan?.pasar.items ?? []).map((x) => [x.path, x]))
  const pasa = (t: TemaPlan) => { const x = t.donde === 'bandeja' && plan?.pasar.root ? va.get(t.path!) : undefined; return !!x && (cambio.get(x.path) ?? t.tilda) }
  const temas = plan?.temas ?? [], pasan = plan ? archivosQuePasan(plan, pasa) : [], cuantos = (f: (t: TemaPlan) => boolean) => temas.filter(f).length
  const armar = async () => {
    setBusy(true)
    try {
      const hecha = await window.paila.playlistDeNapiaArmar(id, pasan)
      let r = { added: 0, failed: [] as { name: string; error: string }[] }
      // la playlist ya está: si mover falla, los temas siguen en la Bandeja y entran cuando los pases
      if (pasan.length) try { r = await window.paila.inboxAddApply(plan!.pasar, pasan) } catch (e) { r.failed = pasan.map((f) => ({ name: f, error: mensajeDe(e) })) }
      toast(T.lista(hecha.playlistName ?? nombre) + (r.added ? T.entrando(r.added) : ''))
      if (r.failed.length) toast(T.fallaron(r.failed.length, r.failed[0].error), 'error')
      onHecha(hecha.playlistId)
    } catch (e) { toast(mensajeDe(e), 'error'); setBusy(false) }
  }
  const vigilar = () => { window.paila.useNapiaFolder().then((si) => { if (si) void pedir(); else toast(T.noSePuede, 'error') }).catch((e) => toast(mensajeDe(e), 'error')) }

  const partes = plan ? ([
    [T.yaEstan, cuantos((t) => t.donde === 'musica')], [T.pasan, pasan.length],
    [T.esperan, cuantos((t) => t.donde === 'sumando' || t.donde === 'mirando' || (t.donde === 'bandeja' && !pasa(t)))], [T.deciden, cuantos((t) => t.donde === 'decidir')], [T.dudan, cuantos((t) => t.donde === 'dudoso')], [T.faltan, cuantos((t) => t.donde === 'falta')],
  ] as const).flatMap(([f, k]) => (k ? [f(k)] : [])) : []
  const idTitulo = 'playlist-napia-titulo' // idioma-ok: el id del título
  const boton = busy ? T.armando : plan?.existe ? T.completarla : T.armar
  return (
    <Ventana onClose={onDespues} busy={busy} className="rep-modal playlist-napia" titulo={idTitulo}>
      <h2 id={idTitulo}>{plan?.existe ? T.completar(plan.sera) : T.titulo(nombre)}</h2>
      <p className="muted small">{T.sub(plan && !plan.sinOrden)}</p>
      {plan && !plan.existe && plan.sera !== nombre && <p className="small">{T.yaHay(nombre, plan.sera)}</p>}
      {!plan ? <Cargando>{T.mirando}</Cargando> : <>
        <p className="pn-cuenta">{partes.join(' · ')}.</p>
        {plan.sinBandeja && <p className="warn-inline">{T.sinBandeja} <Boton size="sm" onClick={vigilar}>{T.vigilar}</Boton></p>}
        {cuantos((t) => t.donde === 'bandeja') > 0 && !plan.pasar.root && <p className="warn-inline">{T.sinMusica}</p>}
        <div className="box-list">
          {temas.slice(0, tope).map((t, i) => {
            const x = t.donde === 'bandeja' && plan.pasar.root ? va.get(t.path!) : undefined, si = pasa(t)
            return (
              <label key={i} className={`box-row${t.donde === 'falta' ? ' pn-falta' : ''}`} style={x ? undefined : { cursor: 'default' }}>
                <span className="muted small">{i + 1}</span>
                {x ? <input type="checkbox" checked={si} disabled={busy} aria-label={T.pasar(t.item.title)} onChange={() => setCambio((m) => new Map(m).set(x.path, !si))} /> : <span />}
                <span className="small"><b>{artistaYTitulo(t.item.artist, t.item.title)}</b> <span className="muted">{x && si ? <>→ {x.rel}</> : <>· {donde(t)}</>}{t.escuchar && t.donde !== 'falta' && <> · {T.escuchar}</>}{t.dice && <> · {T.dice(t.dice)}</>}<AlLado x={x?.tuyo} /></span></span>
              </label>
            )
          })}
        </div>
        <Mas total={temas.length} tildados={temas.slice(tope).filter(pasa).length} />
        {cuantos((t) => t.donde === 'falta') > 0 && <p className="muted small">{T.seSuman}</p>}
        <div className="modal-pie">
          {pasan.length ? <ConfirmarBoton disabled={busy} onSi={() => void armar()} deshacer="historial" pregunta={T.pasarPreg(pasan.length)}>{boton}</ConfirmarBoton> : <Boton disabled={busy} onClick={() => void armar()}>{boton}</Boton>}
          <Boton variant="ghost" disabled={busy} onClick={onDespues} title={T.ahoraNoTip}>{T.ahoraNo}</Boton>
          <button type="button" className="link small" disabled={busy} onClick={onNo}>{T.noLaQuiero}</button>
        </div>
      </>}
    </Ventana>
  )
}

const donde = (t: TemaPlan): string => (t.donde === 'musica' ? (t.mejor ? T.dMejor : t.otraCopia ? T.dOtraCopia : T.dMusica) : t.donde === 'bandeja' ? T.dQueda : t.donde === 'sumando' ? T.dSumando : t.donde === 'mirando' ? T.dMirando : t.donde === 'decidir' ? T.dDecidir
  : t.donde === 'dudoso' ? T.dDudoso(archivo(t.item.file?.rel ?? '')) : T.dFalta)
