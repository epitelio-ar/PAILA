// El recorrido: la oreja muestra, en globos, lo que se puede (y conviene) hacer con la música. Nunca arranca solo: la primera vez lo
// ofrece un renglón del Inicio (OfrecerRecorrido), y después está en Ctrl+K y en Configuración. Cambia de pantalla solo con un clic que lo dice.
// Cada paso ilumina una parte de la pantalla (si no está a la vista, el globo va al centro).
import { useEffect, useRef, useState } from 'react'
import { Boton } from '@paila/diseno'
import { SOLAPAS, solapaDe } from './marco'
import type { PageKey } from './nav'
import oreja from './assets/oreja-1.png'
import { tr, textos } from '@paila/shared/idioma'

const T = textos({
  rotulo: { es: (a: number, b: number) => `${a} de ${b}`, en: (a: number, b: number) => `${a} of ${b}` },
  aria: { es: (a: number, b: number) => `Recorrido, paso ${a} de ${b}`, en: (a: number, b: number) => `Tour, step ${a} of ${b}` },
  cerrar: { es: 'Cerrar', en: 'Close' },
  saltear: { es: 'Saltear', en: 'Skip' },
  atras: { es: 'Atrás', en: 'Back' },
  siguiente: { es: 'Siguiente', en: 'Next' },
  listo: { es: 'Listo', en: 'Done' },
  irA: { es: (d: string) => `Seguir en ${d}`, en: (d: string) => `Go on to ${d}` },
  ofrece: { es: (k: number) => `¿Primera vez acá? Te muestro PAILA en ${k} pasos.`, en: (k: number) => `First time here? I'll show you PAILA in ${k} steps.` },
  ver: { es: 'Ver el recorrido', en: 'Take the tour' },
  no: { es: 'No, gracias', en: 'No, thanks' },
  noTip: { es: 'Cuando quieras, está en Configuración.', en: "Whenever you like, it's in Settings." },
})

const KEY = 'paila.recorrido'
const EV = 'paila-recorrido'
const ofrecido = () => { try { return localStorage.getItem(KEY) === 'pendiente' } catch { return false } }
const yaVisto = () => { try { localStorage.setItem(KEY, 'visto') } catch { /* nada */ } }

/** La primera vez que se elige la carpeta: el Inicio lo ofrece hasta que se diga que sí o que no. */
export function pedirRecorrido() { try { if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, 'pendiente') } catch { /* nada */ } }
/** Abrirlo (el Inicio, Ctrl+K, Configuración). */
export function verRecorrido() { window.dispatchEvent(new CustomEvent(EV)) }

interface Paso { pagina?: PageKey; donde?: () => Element | null; titulo: string; texto: string }
const q = (s: string) => () => document.querySelector(s)
const lado = (pagina: PageKey) => q(`.side-item[data-page="${pagina}"], .side-pie-btn[data-page="${pagina}"]`) // Historial y Configuración están al pie del costado
const PASOS: Paso[] = [
  { pagina: 'home', donde: q('.ini-cera'), titulo: tr({ es: 'Hola, soy la oreja', en: "Hi, I'm PAILA" }), texto: tr({ es: 'Escucho tu música, tema por tema, mientras vos seguís usando PAILA. Acá ves cuánta cera tiene tu música: cuanto más la arreglás, menos cera me queda.', en: "I listen to your music, track by track, while you keep using PAILA. Here you see how much wax your music has: the more you fix it, the less wax I have left." }) },
  { pagina: 'library', donde: () => [...document.querySelectorAll('button.th')].find((x) => /nota|grade/i.test(x.textContent ?? '')) ?? null, titulo: tr({ es: 'La nota de cada tema', en: 'The grade of each track' }), texto: tr({ es: 'De la A a la F según cómo suena de verdad, no según lo que dice el archivo: un MP3 "de 320" que en realidad es de 128 se saca una nota baja. Elegí un tema y en su ficha te explico por qué.', en: 'From A to F based on how it really sounds, not on what the file says: a "320" MP3 that is really a 128 gets a low grade. Pick a track and I\'ll explain why in its details.' }) },
  { donde: q('.solapas'), titulo: tr({ es: 'Cuatro lugares', en: 'Four places' }), texto: tr({ es: 'Inicio, Tu música, la Bandeja (lo que llegó y todavía no está en tu música) y Arreglar. Al costado tenés tus playlists y las herramientas, siempre a mano.', en: 'Home, Your music, the Inbox (what arrived and is not in your music yet) and Fix. On the side you have your playlists and the tools, always at hand.' }) },
  { pagina: 'arreglar', donde: q('.arr-puertas'), titulo: tr({ es: 'Arreglar', en: 'Fix' }), texto: tr({ es: 'Arriba te propongo una sola cosa. Si te molesta otra (repetidos, lo que suena mal, nombres, carpetas), entrás por acá. Antes de tocar un archivo te muestro qué va a cambiar.', en: "At the top I suggest just one thing. If something else bothers you (repeats, what sounds bad, names, folders), go in here. Before I touch a file I'll show you what will change." }) },
  { donde: q('.player'), titulo: tr({ es: 'Escuchar', en: 'Listen' }), texto: tr({ es: 'Doble clic en un tema (o la barra espaciadora) y suena. En Escuchando lo ves en grande, con la cola de lo que sigue.', en: 'Double-click a track (or press Space) and it plays. In Now playing you see it big, with the queue of what comes next.' }) },
  { donde: lado('history'), titulo: tr({ es: 'No rompo nada', en: "I don't break anything" }), texto: tr({ es: 'Ningún cambio se hace sin que lo veas antes: arriba a la derecha está lo que vas a aplicar. Todo queda en el Historial, con Deshacer, y lo que sacás va a la Papelera de PAILA, salvo que elijas borrarlo definitivo.', en: "No change happens without you seeing it first: the top right shows what you are going to apply. Everything stays in History, with Undo, and what you remove goes to PAILA's Trash, unless you choose to delete it for good." }) },
  { donde: q('.side-pie-btn[data-page="settings"]'), titulo: tr({ es: 'Dos cosas para elegir', en: 'Two things you can choose' }), texto: tr({ es: 'En Configuración (este botón, abajo en la barra lateral) están la Vista de DJ (BPM, tono, programas de DJ), que viene apagada, y el estilo: historieta o sobrio. Los cambiás cuando quieras.', en: 'In Settings (this button, at the bottom of the sidebar) you find the DJ view (BPM, key, DJ software), which starts turned off, and the style: Comic or Studio. You can change them any time.' }) },
  { donde: q('.searchbox'), titulo: tr({ es: 'Y todo lo demás, con Ctrl+K', en: 'And everything else, with Ctrl+K' }), texto: tr({ es: 'Escribí lo que querés hacer ("duplicados", "pendrive", "tapas") y te llevo. Este recorrido lo volvés a ver desde Ctrl+K o Configuración.', en: 'Type what you want to do ("duplicates", "USB stick", "covers") and I\'ll take you there. You can see this tour again from Ctrl+K or Settings.' }) },
]

/** El nombre de esa pantalla, como en las solapas de arriba. */
const nombreDe = (p: PageKey) => SOLAPAS.find((s) => s.id === solapaDe(p))!.label
type Caja = { top: number; left: number; width: number; height: number }

/** El renglón del Inicio que lo ofrece, la primera vez: no tapa nada y espera a que la persona diga. */
export function OfrecerRecorrido() {
  const [va, setVa] = useState(ofrecido)
  if (!va) return null
  return (
    <section className="ini-cera ini-recorrido">
      <img src={oreja} alt="" /><span>{T.ofrece(PASOS.length)}</span>
      <Boton size="sm" variant="ghost" onClick={() => { yaVisto(); setVa(false); verRecorrido() }}>{T.ver}</Boton>
      <button type="button" className="link" title={T.noTip} onClick={() => { yaVisto(); setVa(false) }}>{T.no}</button>
    </section>
  )
}

export default function Recorrido({ page, onPage }: { /** La pantalla que está abierta: si el paso que sigue es de otra, el botón lo dice. */ page: PageKey; onPage: (p: PageKey) => void }) {
  const [paso, setPaso] = useState<number | null>(null)
  const [caja, setCaja] = useState<Caja | null>(null)

  /** La pantalla a la que hay que ir para ese paso; null si ya está ahí o el paso no es de ninguna. */
  const irse = (k: number) => { const q = PASOS[k]?.pagina; return q && q !== page ? q : null }
  const a = (k: number) => { const q = irse(k); if (q) onPage(q); setPaso(k) }
  const abrir = useRef(a); abrir.current = a
  useEffect(() => { const f = () => abrir.current(0); window.addEventListener(EV, f); return () => window.removeEventListener(EV, f) }, [])
  const p = paso != null ? PASOS[paso] : null
  // dónde está lo que se señala (se sigue mirando: la pantalla puede tardar en armarse o cambiar de tamaño)
  useEffect(() => {
    if (!p) return
    let primera = true
    const medir = () => {
      const el = p.donde?.()
      if (!el) { setCaja(null); return }
      if (primera) { el.scrollIntoView({ block: 'nearest' }); primera = false }
      const r = el.getBoundingClientRect()
      setCaja(r.width ? { top: r.top, left: r.left, width: r.width, height: r.height } : null)
    }
    medir()
    const t = setInterval(medir, 300)
    return () => clearInterval(t)
  }, [p])

  const cerrar = () => { setPaso(null); yaVisto() }
  useEffect(() => {
    if (paso == null) return
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar()
      // las flechas no cambian de pantalla: para eso, el botón que dice adónde va
      else if (e.key === 'ArrowRight' && paso < PASOS.length - 1 && !irse(paso + 1)) setPaso(paso + 1)
      else if (e.key === 'ArrowLeft' && paso > 0 && !irse(paso - 1)) setPaso(paso - 1)
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [paso, page]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!p || paso == null) return null
  const ultimo = paso === PASOS.length - 1, otra = irse(paso + 1)
  return (
    <div className="recorrido" role="dialog" aria-label={T.aria(paso + 1, PASOS.length)}>
      {caja ? <div className="rec-luz" style={{ top: caja.top - 6, left: caja.left - 6, width: caja.width + 12, height: caja.height + 12 }} /> : <div className="rec-velo" />}
      <div className="rec-globo-caja" style={lugar(caja)}>
        <img className="rec-oreja" src={oreja} alt="" />
        <div className="rec-globo">
          <div className="rotulo">{T.rotulo(paso + 1, PASOS.length)}</div>
          <b className="titulo">{p.titulo}</b>
          <p>{p.texto}</p>
          <div className="rec-botones">
            <Boton variant="ghost" size="sm" onClick={cerrar}>{ultimo ? T.cerrar : T.saltear}</Boton>
            <span className="grow" />
            {paso > 0 && <Boton variant="ghost" size="sm" onClick={() => a(paso - 1)}>{T.atras}</Boton>}
            <Boton size="sm" onClick={() => (ultimo ? cerrar() : a(paso + 1))}>{ultimo ? T.listo : otra ? T.irA(nombreDe(otra)) : T.siguiente}</Boton>
          </div>
        </div>
      </div>
    </div>
  )
}

/** El globo va al lado de lo que señala: a la derecha si entra, si no a la izquierda, abajo o arriba; sin nada, al centro. */
const ANCHO = 470, ALTO = 230, M = 16
function lugar(c: Caja | null): React.CSSProperties {
  const W = window.innerWidth, H = window.innerHeight
  const dentro = (top: number, left: number) => ({ top: Math.max(M, Math.min(top, H - ALTO - M)), left: Math.max(M, Math.min(left, W - ANCHO - M)) })
  if (!c) return dentro((H - ALTO) / 2, (W - ANCHO) / 2)
  if (c.left + c.width + M + ANCHO < W && c.width < W / 2) return dentro(c.top, c.left + c.width + M)
  if (c.left - M - ANCHO > 0 && c.width < W / 2) return dentro(c.top, c.left - M - ANCHO)
  if (c.top + c.height + M + ALTO < H) return dentro(c.top + c.height + M, c.left)
  if (c.top - M - ALTO > 0) return dentro(c.top - M - ALTO, c.left)
  return dentro(H, W) // no entra afuera: en la esquina, donde menos tapa el principio de lo que se señala
}
