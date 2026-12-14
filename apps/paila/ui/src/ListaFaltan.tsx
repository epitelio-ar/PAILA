// Lo que falta, con su lista (el autor, 09/12): en «Lista», cada lista traída dice cuántos y cuáles le faltan ("te faltan 8") y cada
// disco que pediste completar, lo mismo ("de Signos te faltan 3 temas"), con su "Bajar con NAPIA" (con el aviso antes de algo
// grande). Si nunca trajiste una lista ni pediste completar un disco, no aparece nada. Los datos: core/faltan-grupos.ts.
import { useState } from 'react'
import { Aviso, Boton, Info, Rico, ayudaGrande, textoGrande } from '@paila/diseno'
import { estimar, type Estimacion } from '@paila/shared/buscar'
import type { GrupoQueFalta } from '@paila/shared/faltan'
import { cant, num, textos } from '@paila/shared/idioma'
import { toast } from './toast'

const T = textos({
  teFaltan: { es: (k: number) => `te ${k === 1 ? 'falta' : 'faltan'} ${cant(k, 'tema', 'temas')}`, en: (k: number) => `you're missing ${cant(k, 'track', 'tracks')}` },
  yVersiones: { es: (v: number, conTemas: boolean) => conTemas ? ` (y ${cant(v, 'versión que pediste', 'versiones que pediste')})` : `te ${v === 1 ? 'falta' : 'faltan'} ${cant(v, 'versión que pediste', 'versiones que pediste')}`, en: (v: number, conTemas: boolean) => conTemas ? ` (and ${cant(v, 'version you asked for', 'versions you asked for')})` : `you're missing ${cant(v, 'version you asked for', 'versions you asked for')}` },
  versionTip: { es: 'Elegiste "Los dos": te quedás con la tuya y pedís también la de la lista. NAPIA la busca aunque ya tengas un tema con ese nombre.', en: 'You chose "Both": you keep yours and also ask for the one on the list. NAPIA looks for it even if you already have a track with that name.' },
  esVersion: { es: 'otra versión que pediste', en: 'another version you asked for' },
  deDisco: { es: (d: string, a: string | null, k: number) => `De ${d}${a ? ` (${a})` : ''} te ${k === 1 ? 'falta' : 'faltan'} ${cant(k, 'tema', 'temas')}`, en: (d: string, a: string | null, k: number) => `From ${d}${a ? ` (${a})` : ''} you're missing ${cant(k, 'track', 'tracks')}` },
  cuales: { es: 'Cuáles', en: 'Which ones' },
  ocultar: { es: 'Ocultar', en: 'Hide' },
  bajar: { es: (k: string) => `Bajar con NAPIA (${k})`, en: (k: string) => `Download with NAPIA (${k})` },
  bajarTip: { es: 'Abre NAPIA con lo que falta de acá, nada más. Lo que baje llega a la Bandeja y entra solo a la playlist.', en: 'Opens NAPIA with only what is missing here. What it downloads arrives in the Inbox and goes into the playlist by itself.' },
  yMas: { es: (k: string) => `y ${k} más`, en: (k: string) => `and ${k} more` },
  abriendo: { es: (k: number, n: string) => `Abriendo NAPIA con ${cant(k, 'tema', 'temas')} de «${n}». Ahí tocás "Bajar".`, en: (k: number, n: string) => `Opening NAPIA with ${cant(k, 'track', 'tracks')} from "${n}". There you tap "Download".` },
  bandeja: { es: (d: string) => ` La Bandeja ahora vigila ${d}.`, en: (d: string) => ` The Inbox now watches ${d}.` },
  nada: { es: 'Ya no falta nada de acá.', en: 'Nothing is missing here anymore.' },
  si: { es: 'Sí, mandarlo a NAPIA', en: 'Yes, send it to NAPIA' },
  no: { es: 'No', en: 'No' },
  deMas: { es: 'Son los que le faltan al disco según internet. Habías anotado otros que hoy ya no le faltan.', en: 'These are the ones the album is missing according to the internet. You had noted others it no longer needs.' },
  discos: { es: (k: number) => `Discos para completar (${num(k)})`, en: (k: number) => `Albums to complete (${num(k)})` },
  discosTip: { es: 'Los discos que pediste completar (desde Ordenar o desde Tapas → Discos completos), con los temas que todavía les faltan. Este es el único lugar donde están.', en: 'The albums you asked to complete (from Organize or from Covers → Complete albums), with the tracks they are still missing. This is the only place they are.' },
  irDiscos: { es: (k: number) => `**${cant(k, 'disco', 'discos')} para completar** ${k === 1 ? 'está' : 'están'} en Sonido de un vistazo, en «Te faltan».`, en: (k: number) => `**${cant(k, 'album', 'albums')} to complete** ${k === 1 ? 'is' : 'are'} in Sound at a glance, under "You're missing".` },
  irDiscosBoton: { es: 'Ir a Te faltan', en: "Go to You're missing" },
})

const VISTA = 30
const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

/** Lo que le falta a una lista traída o a un disco: cuántos, cuáles y el botón. */
export function FaltanGrupo({ g }: { g: GrupoQueFalta }) {
  const [ver, setVer] = useState(false)
  const [grande, setGrande] = useState<Estimacion | null>(null)
  const k = g.temas.length, v = g.temas.filter((t) => t.version).length
  // una lista sin su playlist no se puede mandar sola (mandaría todo lo que falta de todas): sin botón
  const puede = g.tipo === 'disco' || g.playlistId != null
  const bajar = async (seguro = false) => {
    const e = estimar(g.temas)
    if (e.grande && !seguro) { setGrande(e); return }
    setGrande(null)
    try {
      const r = g.tipo === 'disco' ? await window.paila.discoANapia(g.clave) : await window.paila.wantedToNapia(false, g.playlistId, 'faltan', g.nombre)
      if (!r) { toast(T.nada); return }
      toast(T.abriendo(r.count, g.nombre) + (r.bandeja ? T.bandeja(r.bandeja) : ''))
    } catch (x) { toast(clean(x), 'error') }
  }
  return (
    <div className="faltan-grupo">
      <div className="row">
        <span className="small">{g.tipo === 'disco' ? T.deDisco(g.nombre, g.artista, k) : <>{k > v && T.teFaltan(k - v)}{v > 0 && <>{T.yVersiones(v, k > v)}<Info tip={T.versionTip} /></>}</>}</span>
        <button className="link small" onClick={() => setVer((x) => !x)}>{ver ? T.ocultar : T.cuales}</button>
        {puede && <Boton size="sm" disabled={!!grande} onClick={() => void bajar()} title={T.bajarTip}>{T.bajar(num(k))}</Boton>}
      </div>
      {ver && <ul className="faltan-temas small">
        {g.temas.slice(0, VISTA).map((t, i) => <li key={i}>{t.artist ? `${t.artist} - ` : ''}{t.title}{t.version && <span className="muted"> · {T.esVersion}</span>}</li>)}
        {k > VISTA && <li className="muted">{T.yMas(num(k - VISTA))}</li>}
      </ul>}
      {g.anotadosDeMas && <p className="muted small" style={{ margin: 0 }}>{T.deMas}</p>}
      {grande && <Aviso tone="atencion">{textoGrande(grande)} <Info tip={ayudaGrande()} />
        <div className="row" style={{ marginTop: 'var(--sp-2)' }}><Boton size="sm" onClick={() => void bajar(true)}>{T.si}</Boton><Boton size="sm" variant="ghost" onClick={() => setGrande(null)}>{T.no}</Boton></div>
      </Aviso>}
    </div>
  )
}

/**
 * Los discos que pediste completar y todavía les falta algo (nada si no hay). Viven en un solo lugar, Sonido de un vistazo →
 * «Te faltan» (pasada de diseño 13/12, P5): antes estaban también en Traer una lista, en Ordenar y en Tapas, y parecían cuatro
 * tareas. Los otros lugares muestran `IrADiscosQueFaltan`: el mismo número y un enlace.
 */
export function DiscosQueFaltan({ grupos }: { grupos: GrupoQueFalta[] }) {
  const discos = grupos.filter((g) => g.tipo === 'disco')
  if (!discos.length) return null
  return (
    <>
      <h4 className="son-sub">{T.discos(discos.length)}<Info tip={T.discosTip} /></h4>
      <div className="lista-filas">{discos.map((g) => <div key={g.clave} className="box"><div className="box-row" style={{ gridTemplateColumns: '1fr', cursor: 'default' }}><FaltanGrupo g={g} /></div></div>)}</div>
    </>
  )
}

/** En los otros lugares: cuántos discos para completar hay y un enlace a Sonido → Te faltan (P5). */
export function IrADiscosQueFaltan({ grupos, onIr }: { grupos: GrupoQueFalta[]; onIr: () => void }) {
  const k = grupos.filter((g) => g.tipo === 'disco').length
  if (!k) return null
  return <p className="small"><Rico texto={T.irDiscos(k)} /> <button className="link small" onClick={onIr}>{T.irDiscosBoton}</button></p>
}
