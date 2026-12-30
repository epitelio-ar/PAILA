// Herramientas para un tema, desde su menú (MenuTema.tsx) y desde la ficha, sin saber dónde vive la herramienta
// (el autor, 13/12, D200): «¿Qué tema es?» (Track ID) y «Separar voz». Los temas quedan anotados acá hasta que la pantalla
// los toma (como separar-soltar.ts), y se va a la pantalla con el aviso `paila:ir-a` (atajos.ts). Con la vista de DJ, también
// «Analizar la grilla» de lo elegido o del disco, ahí mismo y sin cambiar de pantalla (D248; AnalizarGrilla.tsx).
import { Boton } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import type { PageKey } from './nav'
import { soltarParaSeparar } from './separar-soltar'
import { useProfile } from './profile'
import { DJ_TOOLS_HELP, DJ_TOOLS_NAME } from '@paila/shared/profile'
import { cant } from '@paila/shared/idioma'
import { analizarGrilla } from './AnalizarGrilla'

export const T = textos({
  queEs: { es: '¿Qué tema es?', en: 'What track is this?' },
  queEsTip: { es: 'Track ID: PAILA lo escucha y lo busca por cómo suena, en tu biblioteca y por internet', en: 'Track ID: PAILA listens to it and looks it up by how it sounds, in your library and on the internet' },
  separar: { es: 'Separar voz', en: 'Separate vocals' },
  separarTip: { es: 'La voz por un lado y la música por el otro (para karaoke, practicar o mezclar)', en: 'Vocals on one side and the music on the other (for karaoke, practice or mixing)' },
  grilla: { es: 'Analizar grilla', en: 'Analyze grid' },
  grillaDisco: { es: 'Analizar la grilla del disco', en: "Analyze the album's grid" },
  grillaTip: { es: 'La grilla (las marcas de cada golpe) y los cues sugeridos, para los programas de DJ. Arranca acá y el avance se ve arriba; si tarda más de 20 minutos, pregunta antes.', en: 'The beat grid (the marks of every beat) and the suggested cues, for DJ software. It starts right here and the progress shows at the top; if it takes more than 20 minutes, it asks first.' },
  // cómo se llama lo elegido, en el título del avance
  elegidos: { es: (k: number) => cant(k, 'tema elegido', 'temas elegidos'), en: (k: number) => cant(k, 'chosen track', 'chosen tracks') },
  elDisco: { es: (d: string) => `el disco ${d}`, en: (d: string) => `the album ${d}` },
})

/** El tema tocado (para «la grilla del disco» y para nombrar lo elegido). */
export interface TemaTocado { id: number; titulo: string | null; disco?: string | null }

/** El nombre de lo elegido para la grilla: el título si es un tema solo, o cuántos. */
export const nombreElegidos = (ids: number[], tema?: TemaTocado): string =>
  ids.length === 1 && tema && tema.id === ids[0] && tema.titulo?.trim() ? tema.titulo.trim() : T.elegidos(ids.length)

/** «Analizar la grilla del disco»: los temas del disco del tema tocado (los mismos que suenan con «Escuchar el disco»). */
export async function grillaDelDisco(tema: TemaTocado) {
  const ids = await window.paila.playerAlbum(tema.id)
  void analizarGrilla({ ids: ids.length ? ids : [tema.id], nombre: T.elDisco(tema.disco?.trim() || tema.titulo?.trim() || '') })
}

const ir = (page: PageKey) => window.dispatchEvent(new CustomEvent('paila:ir-a', { detail: page }))
let pedidos: number[] = []
let avisar: (() => void) | null = null

/** Manda estos temas a Track ID y abre la pantalla. */
export function queTemaEs(ids: number[]) { pedidos = ids; ir('tracklist'); avisar?.() }
/** Manda estos temas a Separar voz y abre la pantalla. */
export function separarTemas(ids: number[]) { soltarParaSeparar(ids); ir('separar') }
/** Track ID se anota al abrirse (y toma lo que ya estuviera pedido); devuelve cómo dejar de escuchar. */
export function alPedirTrackId(cb: (ids: number[]) => void): () => void {
  const f = () => { if (pedidos.length) { const ids = pedidos; pedidos = []; cb(ids) } }
  avisar = f
  f()
  return () => { if (avisar === f) avisar = null }
}

/** Los dos botones, para la ficha. */
export function AccionesTema({ ids }: { ids: number[] }) {
  return (<>
    <Boton variant="ghost" onClick={() => queTemaEs(ids)} title={T.queEsTip}>{T.queEs}</Boton>
    <Boton variant="ghost" onClick={() => separarTemas(ids)} title={T.separarTip}>{T.separar}</Boton>
  </>)
}

/** El interruptor «Vista de DJ», a la vista en Temas y en el «⋯» de una playlist (también está en Configuración y en Ctrl+K). */
export function VistaDj() {
  const { djTools, setDjTools } = useProfile()
  return <button type="button" role="switch" aria-checked={djTools} className="interr" title={DJ_TOOLS_HELP} onClick={() => { void setDjTools(!djTools) }}><i />{DJ_TOOLS_NAME}</button>
}
