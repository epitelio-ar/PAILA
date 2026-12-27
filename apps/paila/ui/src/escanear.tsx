// Escanear a mano: el botón con su explicación, cómo terminó el último (Configuración → Tu música) y el cartel de la carpeta sin
// música, que ofrece las dos salidas (escanear o agregar otra carpeta) ahí mismo. PAILA ya escanea sola al abrirse.
import type { ScanStatus } from '@paila/shared/types'
import { Boton, Info } from '@paila/diseno'
import { fechaHora, textos } from '@paila/shared/idioma'
import EmptyState from './EmptyState'
import { irASeccion } from './nav'
import { avisarError, toast } from './toast'

const T = textos({
  escanear: { es: 'Escanear', en: 'Scan' },
  tip: {
    es: 'PAILA ya escanea sola cada vez que la abrís. Este botón es para cuando agregaste o moviste música con PAILA abierta: busca archivos nuevos, modificados o borrados, y lo que no cambió no se vuelve a leer.',
    en: "PAILA already scans on its own every time you open it. This button is for when you added or moved music with PAILA open: it looks for new, changed or deleted files, and what hasn't changed isn't read again.",
  },
  ocupada: { es: 'PAILA está escaneando o analizando. Cuando termine vas a poder escanear de nuevo (arriba ves cómo va).', en: 'PAILA is scanning or analyzing. You can scan again when it finishes (its progress is at the top).' },
  nada: { es: 'No hay nada nuevo en tus carpetas.', en: 'There is nothing new in your folders.' },
  enlace: { es: 'Escanear mis carpetas', en: 'Scan my folders' },
  carpetas: { es: 'Mis carpetas', en: 'My folders' },
  vaciaT: { es: 'Tu carpeta todavía no tiene música', en: 'Your folder has no music yet' },
  vacia: { es: 'Poné música en tu carpeta y tocá Escanear, o elegí otra carpeta.', en: 'Put music in your folder and press Scan, or choose another folder.' },
})

let dejar = () => {}
/** El escaneo que se pidió recién: cuando termina, cómo le fue. Sin cambios no se movía nada en pantalla y parecía que el botón no andaba. */
function contarComoTermina() {
  const desde = Date.now()
  dejar()
  const no = window.paila.onScanStatus((s) => {
    if (s.job !== 'scan' || s.running || (s.finishedAt ?? 0) < desde) return
    dejar()
    if (s.outcome === 'ok') toast(s.nada ? T.nada : s.phase, 'info') // detenido, lo hizo la persona; si falló, lo dice la tira de arriba
  })
  dejar = () => { no(); dejar = () => {} }
}
/** Escanear: si otra operación está moviendo o escribiendo archivos, PAILA dice qué y no escanea. Al terminar, dice qué encontró. */
export const escanear = () => {
  contarComoTermina()
  return window.paila.scanStart().then((why) => { if (why) { dejar(); toast(why, 'error') } }, (e) => { dejar(); avisarError(e) })
}

/** Los dos botones de una pantalla sin música. */
export const SalidasSinMusica = () => (
  <span className="row">
    <Boton onClick={() => void escanear()} title={T.tip}>{T.escanear}</Boton>
    <Boton variant="ghost" onClick={() => irASeccion('cfg-discos', () => window.dispatchEvent(new CustomEvent('paila:ir-a', { detail: 'settings' })))}>{T.carpetas}</Boton>
  </span>
)

export const SinMusica = () => <EmptyState title={T.vaciaT} acciones={<SalidasSinMusica />}>{T.vacia}</EmptyState>

/** El botón chico, para poner al lado de lo que se arregla escaneando. */
export const BotonEscanear = ({ ocupado }: { ocupado?: boolean }) => <Boton variant="ghost" size="sm" disabled={ocupado} onClick={() => void escanear()} title={ocupado ? T.ocupada : T.tip}>{T.escanear}</Boton>

/** En el «⋯» de Temas: es donde se nota que falta uno. */
export const OpcionEscanear = ({ ocupado, onListo }: { ocupado: boolean; onListo: () => void }) => <button type="button" disabled={ocupado} title={ocupado ? T.ocupada : T.tip} onClick={() => { onListo(); void escanear() }}>{T.enlace}</button>

/** En Configuración: el botón y, al lado, cómo terminó el último escaneo (o cómo va). */
export const EscanearAjuste = ({ scan: s }: { scan: ScanStatus }) => (
  <div className="row">
    <BotonEscanear ocupado={s.running} /><Info tip={T.tip} />
    <span className="muted small" title={s.finishedAt ? fechaHora(s.finishedAt) : undefined}>{s.phase}</span>
  </div>
)
