// Ventanas de la Bandeja. "Apartar los que no sirven": primero la vista previa de lo que va a no-sirvió, y recién al confirmar se mueve.
// Las copias mejores ya no se reemplazan desde acá: se proponen solo en Sonido de un vistazo y en la barra de arriba (el autor, 13/11).
import { Icon } from './icons'
import { useEffect, useRef, useState } from 'react'
import type { InboxAddPlan, InboxPlan } from '@paila/shared/types'
import { n } from './format'
import { toast } from './toast'
import { Ventana, Boton, Pildora, Rico, Cargando } from '@paila/diseno'
import { cant, textos } from '@paila/shared/idioma'
import { ConfirmarBoton, type ResultadoTanda } from './Confirmar'

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
const T = textos({
  titulo: { es: 'Apartar los que no sirven', en: "Set aside the ones that don't qualify" },
  desc: {
    es: 'Esto es una **vista previa**: todavía no se tocó nada. Son el mismo tema que uno tuyo pero no son mejores: al confirmar pasan a la carpeta **no-sirvió** de la Bandeja, con el motivo en {motivos}. No se borra nada, y queda en el Historial. Las copias mejores no están acá: se aplican desde **Sonido de un vistazo** o la barra de arriba.',
    en: "This is a **preview**: nothing has been touched yet. They're the same track as one of yours but they aren't better: when you confirm they move to the Inbox's **no-sirvió** folder, with the reason in {motivos}. Nothing is deleted, and it goes into History. Better copies aren't here: they're applied from **Sound at a glance** or the bar at the top.",
  },
  armando: { es: 'Armando la vista previa…', en: 'Building the preview…' },
  nadaApartar: { es: 'No hay nada para apartar.', en: 'There is nothing to set aside.' },
  vanNoSirvio: { es: (c: string) => `Van a «no-sirvió» (${c})`, en: (c: string) => `Going to «no-sirvió» (${c})` },
  aplicando: { es: 'Apartando…', en: 'Setting aside…' },
  apartar: { es: (c: string, k: number) => `Apartar ${c} ${k === 1 ? 'archivo' : 'archivos'}`, en: (c: string, k: number) => `Set aside ${c} ${k === 1 ? 'file' : 'files'}` },
  apartarPreg: { es: (c: string, k: number) => `¿Apartar ${c} ${k === 1 ? 'archivo' : 'archivos'} en «no-sirvió»?`, en: (c: string, k: number) => `Set aside ${c} ${k === 1 ? 'file' : 'files'} in «no-sirvió»?` },
  cerrar: { es: 'Cerrar', en: 'Close' },
  hecho: { es: (rej: number) => `${cant(rej, 'archivo apartado', 'archivos apartados')} en «no-sirvió».`, en: (rej: number) => `${cant(rej, 'file', 'files')} set aside in «no-sirvió».` },
  // Pasar a tu Música
  tituloPasar: { es: 'Pasar a tu Música', en: 'Move to your Music' },
  descPasar: {
    es: 'Esto es una **vista previa**: todavía no se tocó nada. Los temas que llegaron y no tenías pasan a la carpeta **Recibidos** de tu Música, con el mismo nombre (si ya hay uno igual, le suma un número). Después PAILA los escanea y los analiza; con **Carpetas** (en Ordenar) los acomodás como al resto. Queda en el Historial y se puede deshacer: vuelven a la Bandeja.',
    en: "This is a **preview**: nothing has been touched yet. The tracks that arrived and you didn't have move to the **Recibidos** folder in your Music, with the same name (if one already exists, it adds a number). After that PAILA scans and analyzes them; with **Folders** (in Organize) you put them away like the rest. It goes into History and you can undo it: they go back to the Inbox.",
  },
  armandoVista: { es: 'Armando la vista previa…', en: 'Building the preview…' },
  noConectada: { es: 'La carpeta de tu Música no está conectada.', en: "Your Music folder isn't connected." },
  van: { es: 'Van a {carpeta}', en: 'They go to {carpeta}' },
  sinNuevos: { es: 'No hay temas nuevos para pasar.', en: 'There are no new tracks to move.' },
  teFaltaba: { es: 'te faltaba', en: 'you were missing it' },
  nuevo: { es: 'nuevo', en: 'new' },
  // lo que no es nuevo: vino con su disco o se eligió a mano (el autor, 18/12: que el disco no se parta)
  pMirar: { es: 'para mirar', en: 'to check' },
  pNoSirve: { es: 'no mejora el tuyo', en: "doesn't beat yours" },
  pReemplazar: { es: 'mejor que el tuyo', en: 'better than yours' },
  pError: { es: 'no se pudo revisar', en: "couldn't be checked" },
  conSuDisco: {
    es: (k: number) => `${k === 1 ? 'Uno no es nuevo: viene' : `${k} no son nuevos: vienen`} con su disco para que no quede partido. Si ya tenés ese tema, después aparece en Repetidos; destildalo si no lo querés.`,
    en: (k: number) => `${k === 1 ? "One isn't new: it comes" : `${k} aren't new: they come`} with its album so it doesn't end up split. If you already have that track, it shows up in Duplicates later; uncheck it if you don't want it.`,
  },
  hacerLista: { es: 'Hacer una playlist con estos temas', en: 'Make a playlist with these tracks' },
  hacerListaTip: { es: 'Cuando PAILA termina de leerlos en tu Música, quedan juntos en una playlist con este nombre (si ya existe, se reemplaza su contenido).', en: 'Once PAILA has read them in your Music, they are put together in a playlist with this name (if it already exists, its content is replaced).' },
  listaDe: { es: (d: string) => `Recibidos ${d}`, en: (d: string) => `Received ${d}` },
  pasando: { es: 'Pasando…', en: 'Moving…' },
  pasar: { es: (c: string, k: number) => `Pasar ${c} ${k === 1 ? 'tema' : 'temas'} a tu Música`, en: (c: string, k: number) => `Move ${c} ${k === 1 ? 'track' : 'tracks'} to your Music` },
  pasarPreg: { es: (c: string, k: number) => `¿Pasar ${c} ${k === 1 ? 'tema' : 'temas'} a tu Música?`, en: (c: string, k: number) => `Move ${c} ${k === 1 ? 'track' : 'tracks'} to your Music?` },
  pasaron: {
    es: (c: string, k: number, folder: string) => `${c} ${k === 1 ? 'tema pasó' : 'temas pasaron'} a tu Música (${folder}).`,
    en: (c: string, k: number, folder: string) => `${c} ${k === 1 ? 'track' : 'tracks'} moved to your Music (${folder}).`,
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

/** Lo que se aparta desde la Bandeja: solo lo que no sirve. Las copias mejores se proponen en Sonido y en la barra de arriba (13/11). */
export const soloApartar = (p: InboxPlan): InboxPlan => ({ ...p, replace: [], rekordbox: 0 })

export function InboxPlanModal({ onClose, onDone }: { onClose: () => void; onDone: (r: ResultadoTanda) => void }) {
  const [plan, setPlan] = useState<InboxPlan | null>(null)
  const [busy, setBusy] = useState(false)
  const cerrar = useCerrar(onClose)
  useEffect(() => { window.paila.inboxPlan().then((p) => setPlan(soloApartar(p))).catch((e) => { toast(clean(e), 'error'); cerrar.current() }) }, [cerrar])

  const apply = async () => {
    if (!plan) return
    setBusy(true)
    try {
      const r = await window.paila.inboxApply(plan)
      onDone({ hechos: T.hecho(r.rejected), fallados: r.failed, deshacer: 'historial' })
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
            <h4>{T.vanNoSirvio(n(plan.reject.length))}</h4>
            {plan.reject.length === 0 && <p className="muted small">{T.nadaApartar}</p>}
            <div className="box-list">
              {plan.reject.map((r) => <div key={r.path} className="box-row muted small" style={{ gridTemplateColumns: '1fr', cursor: 'default' }}><span><b>{r.name}</b>: {r.reason}</span></div>)}
            </div>
            <div className="modal-pie">
              <ConfirmarBoton disabled={busy || !plan.reject.length} onSi={apply} deshacer="historial" pregunta={T.apartarPreg(n(plan.reject.length), plan.reject.length)}>
                {busy ? T.aplicando : T.apartar(n(plan.reject.length), plan.reject.length)}</ConfirmarBoton>
              <Boton variant="ghost" disabled={busy} onClick={onClose}>{T.cerrar}</Boton>
            </div>
          </>
        )}
    </Ventana>
  )
}

/**
 * "Pasar a tu Música" (decidido el 22/10): los temas de la Bandeja que no tenías, con casillas. Primero la
 * vista previa (adónde va cada uno, en la carpeta Recibidos de tu Música); al confirmar se mueven, quedan en el Historial
 * y se pueden deshacer (vuelven a la Bandeja). Después PAILA los escanea y los analiza como a cualquier tema.
 */
/** `solo`: solo esos archivos (un disco de la Bandeja, con su botón «Pasar el disco»); sin `solo`, todo lo nuevo. */
const PILDORA: Record<InboxAddPlan['items'][number]['decision'], string> = {
  falta: T.teFaltaba, 'sin-pareja': T.nuevo, mirar: T.pMirar, 'no-sirve': T.pNoSirve, reemplazar: T.pReemplazar, error: T.pError,
}

export function InboxAddModal({ onClose, onDone, solo }: { onClose: () => void; onDone: (r: ResultadoTanda) => void; solo?: string[] }) {
  const [plan, setPlan] = useState<InboxAddPlan | null>(null)
  const [off, setOff] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [lista, setLista] = useState<string | null>(null) // null = sin playlist
  const soloClave = solo?.join('\n')
  const cerrar = useCerrar(onClose)
  useEffect(() => {
    window.paila.inboxAddPlan(soloClave ? soloClave.split('\n') : undefined).then((p) => {
      setPlan(p)
      // el nombre que se propone: el del disco si es uno solo, si no «Recibidos» con la fecha
      const discos = [...new Set(p.items.map((x) => x.disco))]
      setNombreLista(discos.length === 1 && discos[0] ? discos[0] : T.listaDe(new Date().toLocaleDateString(undefined, { day: '2-digit', month: '2-digit' })))
    }).catch((e) => { toast(clean(e), 'error'); cerrar.current() })
  }, [cerrar, soloClave])
  const [nombreLista, setNombreLista] = useState('')
  const noNuevos = plan ? plan.items.filter((x) => x.decision !== 'falta' && x.decision !== 'sin-pareja').length : 0
  const chosen = plan ? plan.items.filter((x) => !off.has(x.path)) : []
  const flip = (p: string) => setOff((s) => { const o = new Set(s); if (o.has(p)) o.delete(p); else o.add(p); return o })

  const apply = async () => {
    if (!plan) return
    setBusy(true)
    try {
      const r = await window.paila.inboxAddApply(plan, chosen.map((x) => x.path), lista ?? undefined)
      onDone({ hechos: T.pasaron(n(r.added), r.added, r.folder), fallados: r.failed, deshacer: 'historial' })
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
            {plan.items.map((x) => (
              <label key={x.path} className="box-row" style={{ gridTemplateColumns: 'auto 1fr auto', cursor: 'pointer' }} title={x.why}>
                <input type="checkbox" checked={!off.has(x.path)} disabled={busy} onChange={() => flip(x.path)} />
                <span className="small"><b>{x.artist && x.title ? `${x.artist} - ${x.title}` : x.name}</b> <span className="muted">→ {x.rel}</span></span>
                <Pildora tone={x.decision === 'falta' ? 'ok' : x.decision === 'sin-pareja' ? 'neutro' : 'atencion'}>{PILDORA[x.decision]}</Pildora>
              </label>
            ))}
          </div>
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
