// Dos ventanas de la Bandeja, las dos con su vista previa: «Sacarlos de acá» (lo que ya tenés igual o mejor va a la carpeta no-sirvió) y
// «Pasar a tu música». Nada se mueve hasta confirmar. Cambiar las tuyas por las que llegaron es otra: CopiasMejores.tsx.
import { Icon } from './icons'
import { useEffect, useRef, useState } from 'react'
import type { InboxAddPlan, InboxPlan } from '@paila/shared/types'
import { mensajeDe as clean, n } from './format'
import { toast } from './toast'
import { Ventana, Boton, Pildora, Rico, Cargando } from '@paila/diseno'
import { cant, textos } from '@paila/shared/idioma'
import { esNuevo } from '@paila/shared/llegadas'
import { ConfirmarBoton, type ResultadoTanda } from './Confirmar'
import { AlLado } from './BandejaFilas'
import { useTope } from './ListaLarga'

const T = textos({
  titulo: { es: 'Sacarlos de la Bandeja', en: 'Take them out of the Inbox' },
  desc: {
    es: 'Todavía no se tocó nada. Ya los tenés igual o mejor: van a la carpeta **no-sirvió**, adentro de la Bandeja, con el motivo en {motivos}. No se borra nada.',
    en: "Nothing has been touched yet. You already have them, just as good or better: they go to the **no-sirvió** folder, inside the Inbox, with the reason in {motivos}. Nothing is deleted.",
  },
  armando: { es: 'Armando la vista previa…', en: 'Building the preview…' },
  nadaApartar: { es: 'No hay nada para sacar.', en: 'There is nothing to take out.' },
  aplicando: { es: 'Sacando…', en: 'Taking them out…' },
  apartar: { es: (c: string, k: number) => `Sacar ${c} ${k === 1 ? 'archivo' : 'archivos'}`, en: (c: string, k: number) => `Take out ${c} ${k === 1 ? 'file' : 'files'}` },
  apartarPreg: { es: (c: string, k: number) => `¿Sacar ${c} ${k === 1 ? 'archivo' : 'archivos'} a la carpeta «no-sirvió»?`, en: (c: string, k: number) => `Take ${c} ${k === 1 ? 'file' : 'files'} out to the «no-sirvió» folder?` },
  cerrar: { es: 'Cerrar', en: 'Close' },
  hecho: { es: (rej: number) => `${cant(rej, 'archivo salió', 'archivos salieron')} de la Bandeja: ${rej === 1 ? 'está' : 'están'} en «no-sirvió».`, en: (rej: number) => `${cant(rej, 'file', 'files')} taken out of the Inbox, now in «no-sirvió».` },
  // Pasar a tu Música
  tituloPasar: { es: 'Pasar a tu música', en: 'Move to your music' },
  descPasar: {
    es: 'Todavía no se movió nada. Quedan en la carpeta **Recibidos**; después los acomodás desde **Arreglar**, como al resto.',
    en: 'Nothing has moved yet. They stay in the **Recibidos** folder; later you put them away from **Fix**, like the rest.',
  },
  armandoVista: { es: 'Armando la vista previa…', en: 'Building the preview…' },
  noConectada: { es: 'La carpeta de tu Música no está conectada.', en: "Your Music folder isn't connected." },
  van: { es: 'Van a {carpeta}', en: 'They go to {carpeta}' },
  sinNuevos: { es: 'No hay temas nuevos para pasar.', en: 'There are no new tracks to move.' },
  teFaltaba: { es: 'te faltaba', en: 'you were missing it' },
  nuevo: { es: 'nuevo', en: 'new' },
  // lo que no es nuevo y se eligió a mano (D231)
  pMirar: { es: 'se parece a uno tuyo', en: 'looks like one of yours' },
  pNoSirve: { es: 'ya lo tenés', en: 'you already have it' },
  pReemplazar: { es: 'mejor que el tuyo', en: 'better than yours' },
  pError: { es: 'no se pudo revisar', en: "couldn't be checked" },
  conSuDisco: {
    es: (k: number) => (k === 1 ? 'Ya tenés un tema parecido a 1 de estos. Si lo pasás, quedan los dos.' : `Ya tenés temas parecidos a ${k} de estos. Si los pasás, quedan los dos.`),
    en: (k: number) => (k === 1 ? 'You already have a track like 1 of these. If you move it, you keep both.' : `You already have tracks like ${k} of these. If you move them, you keep both.`),
  },
  hacerLista: { es: 'Hacer una playlist con estos temas', en: 'Make a playlist with these tracks' },
  hacerListaTip: { es: 'Cuando PAILA termina de leerlos en tu Música, quedan juntos en una playlist con este nombre (si ya existe, se reemplaza su contenido).', en: 'Once PAILA has read them in your Music, they are put together in a playlist with this name (if it already exists, its content is replaced).' },
  listaDe: { es: (d: string) => `Recibidos ${d}`, en: (d: string) => `Received ${d}` },
  pasando: { es: 'Pasando…', en: 'Moving…' },
  pasar: { es: (c: string, k: number) => `Pasar ${c} ${k === 1 ? 'tema' : 'temas'} a tu música`, en: (c: string, k: number) => `Move ${c} ${k === 1 ? 'track' : 'tracks'} to your music` },
  pasarPreg: { es: (c: string, k: number) => `¿Pasar ${c} ${k === 1 ? 'tema' : 'temas'} a tu música?`, en: (c: string, k: number) => `Move ${c} ${k === 1 ? 'track' : 'tracks'} to your music?` },
  pasaron: {
    es: (c: string, k: number, folder: string) => `${c} ${k === 1 ? 'tema pasó' : 'temas pasaron'} a tu música (${folder}).`,
    en: (c: string, k: number, folder: string) => `${c} ${k === 1 ? 'track' : 'tracks'} moved to your music (${folder}).`,
  },
})

/**
 * Cerrar la ventana si la vista previa no se pudo armar. La Bandeja y Sonido pasan un `onClose` nuevo cada vez que se redibujan (y la
 * Bandeja se redibuja con cada archivo que llega): si el efecto que pide la vista previa dependiera de él, la pediría de nuevo cada vez.
 * Pasó el 19/12 con 498 temas: 396 pedidos en 5 minutos, con la ventana trabada.
 */
function useCerrar(onClose: () => void) {
  const cerrar = useRef(onClose)
  cerrar.current = onClose
  return cerrar
}

/** Lo que se aparta desde la Bandeja: solo lo que no sirve (y, con `solo`, solo lo que se ve). Las copias mejores van por CopiasMejores.tsx. */
export const soloApartar = (p: InboxPlan, solo?: string[]): InboxPlan => {
  const quiero = solo && new Set(solo)
  return { ...p, replace: [], reject: quiero ? p.reject.filter((r) => quiero.has(r.path)) : p.reject, rekordbox: 0 }
}

export function InboxPlanModal({ solo, onClose, onDone }: { solo?: string[]; onClose: () => void; onDone: (r: ResultadoTanda) => void }) {
  const [plan, setPlan] = useState<InboxPlan | null>(null)
  const [busy, setBusy] = useState(false)
  const { tope, Mas } = useTope()
  const cerrar = useCerrar(onClose), pedidos = useRef(solo)
  useEffect(() => { window.paila.inboxPlan().then((p) => setPlan(soloApartar(p, pedidos.current))).catch((e) => { toast(clean(e), 'error'); cerrar.current() }) }, [cerrar])

  const apply = async () => {
    if (!plan) return
    setBusy(true)
    try {
      const r = await window.paila.inboxApply(plan)
      onDone({ hechos: T.hecho(r.rejected), fallados: r.failed, ...(r.rejected ? { deshacer: 'noSirvio' } : {}) })
    } catch (e) { toast(clean(e), 'error'); setBusy(false) }
  }

  return (
    <Ventana onClose={onClose} busy={busy} className="rep-modal">
        <h2>{T.titulo}</h2>
        <p className="muted small">
          <Rico texto={T.desc} partes={{ motivos: <i>motivos.txt</i> }} />
        </p>
        {!plan ? <Cargando>{T.armando}</Cargando> : (
          <>
            {plan.reject.length === 0 && <p className="muted small">{T.nadaApartar}</p>}
            <div className="box-list">
              {plan.reject.slice(0, tope).map((r) => <div key={r.path} className="box-row muted small" style={{ gridTemplateColumns: '1fr', cursor: 'default' }}><span><b>{r.name}</b>: {r.reason}</span></div>)}
            </div>
            <Mas total={plan.reject.length} />
            <div className="modal-pie">
              <ConfirmarBoton disabled={busy || !plan.reject.length} onSi={apply} deshacer="noSirvio" pregunta={T.apartarPreg(n(plan.reject.length), plan.reject.length)}>
                {busy ? T.aplicando : T.apartar(n(plan.reject.length), plan.reject.length)}</ConfirmarBoton>
              <Boton variant="ghost" disabled={busy} onClick={onClose}>{T.cerrar}</Boton>
            </div>
          </>
        )}
    </Ventana>
  )
}

/**
 * «Pasar a tu música» (decidido el 22/10): primero adónde va cada uno (la carpeta Recibidos), con casillas; al confirmar se mueven, quedan en
 * el Historial y se deshacen. Después PAILA los escanea y los analiza. `solo`: esos archivos y ninguno más (la Bandeja manda siempre los
 * que cuenta su botón). `comoNuevos`: los que la Bandeja muestra como nuevos aunque se parezcan un poco a uno tuyo (llegadas.ts, `parteDe`).
 * El que hoy ya tenés con el mismo artista y título viene sin tildar y dice cuál, salvo que lo hayas tildado viéndolo (`aSabiendas`).
 */
const PILDORA: Record<InboxAddPlan['items'][number]['decision'], string> = {
  falta: T.teFaltaba, 'sin-pareja': T.nuevo, mirar: T.pMirar, 'no-sirve': T.pNoSirve, reemplazar: T.pReemplazar, error: T.pError,
}

export function InboxAddModal({ onClose, onDone, solo, comoNuevos, aSabiendas }: { onClose: () => void; onDone: (r: ResultadoTanda) => void; solo?: string[]; comoNuevos?: string[]; aSabiendas?: string[] }) {
  const [plan, setPlan] = useState<InboxAddPlan | null>(null)
  const [off, setOff] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [lista, setLista] = useState<string | null>(null) // null = sin playlist
  const soloClave = solo?.join('\n')
  const cerrar = useCerrar(onClose), viste = useRef(aSabiendas)
  useEffect(() => {
    window.paila.inboxAddPlan(soloClave ? soloClave.split('\n') : undefined).then((p) => {
      setPlan(p)
      setOff(new Set(p.items.filter((x) => x.tuyo?.igual && !viste.current?.includes(x.path)).map((x) => x.path)))
      // el nombre que se propone: el del disco si es uno solo, si no «Recibidos» con la fecha
      const discos = [...new Set(p.items.map((x) => x.disco))]
      setNombreLista(discos.length === 1 && discos[0] ? discos[0] : T.listaDe(new Date().toLocaleDateString(undefined, { day: '2-digit', month: '2-digit' })))
    }).catch((e) => { toast(clean(e), 'error'); cerrar.current() })
  }, [cerrar, soloClave])
  const [nombreLista, setNombreLista] = useState('')
  const deOtro = new Set(comoNuevos), nuevo = (x: InboxAddPlan['items'][number]) => esNuevo(x) || deOtro.has(x.path)
  const chosen = plan ? plan.items.filter((x) => !off.has(x.path)) : []
  const noNuevos = chosen.filter((x) => !nuevo(x)).length
  const { tope, Mas } = useTope()
  const flip = (p: string) => setOff((s) => { const o = new Set(s); if (o.has(p)) o.delete(p); else o.add(p); return o })

  const apply = async () => {
    if (!plan) return
    setBusy(true)
    try {
      const r = await window.paila.inboxAddApply(plan, chosen.map((x) => x.path), lista ?? undefined)
      onDone({ hechos: T.pasaron(n(r.added), r.added, r.folder), fallados: r.failed, ...(r.added ? { deshacer: 'historial' } : {}) })
    } catch (e) { toast(clean(e), 'error'); setBusy(false) }
  }

  return (
    <Ventana onClose={onClose} busy={busy} className="rep-modal">
      <h2>{T.tituloPasar}</h2>
      <p className="muted small">
        <Rico texto={T.descPasar} />
      </p>
      {!plan ? <Cargando>{T.armandoVista}</Cargando> : !plan.root ? <p className="warn-inline"><Icon name="alert" size={13} className="ic-inline" /> {T.noConectada}</p> : (
        <>
          <p className="small"><Rico texto={T.van} partes={{ carpeta: <b>{plan.folder}</b> }} /></p>
          {plan.items.length === 0 && <p className="muted small">{T.sinNuevos}</p>}
          <div className="box-list">
            {plan.items.slice(0, tope).map((x) => (
              <label key={x.path} className="box-row" style={{ gridTemplateColumns: 'auto 1fr auto', cursor: 'pointer' }} title={x.why}>
                <input type="checkbox" checked={!off.has(x.path)} disabled={busy} onChange={() => flip(x.path)} />
                <span className="small"><b>{x.artist && x.title ? `${x.artist} - ${x.title}` : x.name}</b> <span className="muted">→ {x.rel}<AlLado x={x.tuyo} /></span></span>
                <Pildora tone={x.decision === 'falta' ? 'ok' : nuevo(x) ? 'neutro' : 'atencion'}>{nuevo(x) && x.decision !== 'falta' ? T.nuevo : PILDORA[x.decision]}</Pildora>
              </label>
            ))}
          </div>
          <Mas total={plan.items.length} tildados={plan.items.slice(tope).filter((x) => !off.has(x.path)).length} />
          {noNuevos > 0 && <p className="small muted">{T.conSuDisco(noNuevos)}</p>}
          {plan.items.length > 0 && (
            <div className="row small" title={T.hacerListaTip}>
              <label><input type="checkbox" checked={lista != null} disabled={busy} onChange={(e) => setLista(e.target.checked ? nombreLista : null)} />{T.hacerLista}</label>
              {lista != null && <input className="small" value={lista} disabled={busy} onChange={(e) => setLista(e.target.value)} aria-label={T.hacerLista} />}
            </div>
          )}
          <div className="modal-pie">
            <ConfirmarBoton disabled={busy || !chosen.length} onSi={apply} deshacer="historial" pregunta={T.pasarPreg(n(chosen.length), chosen.length)}>{busy ? T.pasando : T.pasar(n(chosen.length), chosen.length)}</ConfirmarBoton>
            <Boton variant="ghost" disabled={busy} onClick={onClose}>{T.cerrar}</Boton>
          </div>
        </>
      )}
    </Ventana>
  )
}
