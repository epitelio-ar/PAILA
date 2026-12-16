// Herramientas para un tema, desde su menú (MenuTema.tsx) y desde la ficha, sin saber dónde vive la herramienta
// (el autor, 13/12, D200): «¿Qué tema es?» (Track ID) y «Separar voz». Los temas quedan anotados acá hasta que la pantalla
// los toma (como separar-soltar.ts), y se va a la pantalla con el aviso `paila:ir-a` (atajos.ts). Con la vista de DJ, también
// «Calcular la grilla…» de lo seleccionado o del disco, sin armar playlist (nota del autor en la 1.1.0, 14/12; grillaPedida.ts).
import { Boton } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import type { PageKey } from './nav'
import { soltarParaSeparar } from './separar-soltar'
import { useProfile } from './profile'
import { DJ_TOOLS_HELP, DJ_TOOLS_NAME } from '@paila/shared/profile'
import { cant } from '@paila/shared/idioma'
import { irACalcularGrillaDe } from './grillaPedida'

export const T = textos({
  queEs: { es: '¿Qué tema es?', en: 'What track is this?' },
  queEsTip: { es: 'Track ID: PAILA lo escucha y lo busca por cómo suena, en tu biblioteca y por internet', en: 'Track ID: PAILA listens to it and looks it up by how it sounds, in your library and on the internet' },
  separar: { es: 'Separar voz', en: 'Separate vocals' },
  separarTip: { es: 'La voz por un lado y la música por el otro (para karaoke, practicar o mezclar)', en: 'Vocals on one side and the music on the other (for karaoke, practice or mixing)' },
  // los puntos suspensivos: abre Programas de DJ → Grilla y cues con esos temas elegidos; ahí dice cuánto tarda y se arranca
  grilla: { es: (k: number) => (k === 1 ? 'Calcular la grilla de este tema…' : `Calcular la grilla de estos ${k} temas…`), en: (k: number) => (k === 1 ? 'Calculate the beat grid of this track…' : `Calculate the beat grid of these ${k} tracks…`) },
  grillaDisco: { es: 'Calcular la grilla del disco…', en: 'Calculate the beat grid of the album…' },
  grillaTip: { es: 'Abre Programas de DJ → Grilla y cues con estos temas elegidos, sin armar una playlist. Antes de arrancar dice cuánto tarda.', en: 'Opens DJ software → Beat grid and cues with these tracks chosen, without making a playlist. It tells you how long it takes before starting.' },
  grillaDiscoTip: { es: 'Abre Programas de DJ → Grilla y cues con todos los temas de este disco, sin armar una playlist. Antes de arrancar dice cuánto tarda.', en: 'Opens DJ software → Beat grid and cues with every track of this album, without making a playlist. It tells you how long it takes before starting.' },
  // cómo se llama lo elegido en el selector de Grilla y cues y en el título de la tanda
  elegidos: { es: (k: number) => cant(k, 'tema elegido', 'temas elegidos'), en: (k: number) => cant(k, 'chosen track', 'chosen tracks') },
  elDisco: { es: (d: string) => `el disco ${d}`, en: (d: string) => `the album ${d}` },
})

/** El tema tocado (para «la grilla del disco» y para nombrar lo elegido). */
export interface TemaTocado { id: number; titulo: string | null; disco?: string | null }

/** El nombre de lo elegido para la grilla: el título si es un tema solo, o cuántos. */
export const nombreElegidos = (ids: number[], tema?: TemaTocado): string =>
  ids.length === 1 && tema && tema.id === ids[0] && tema.titulo?.trim() ? tema.titulo.trim() : T.elegidos(ids.length)

/** «Calcular la grilla del disco…»: los temas del disco del tema tocado (los mismos que suenan con «Escuchar el disco»). */
export async function grillaDelDisco(tema: TemaTocado) {
  const ids = await window.paila.playerAlbum(tema.id)
  irACalcularGrillaDe(ids.length ? ids : [tema.id], T.elDisco(tema.disco?.trim() || tema.titulo?.trim() || ''))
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

/** El interruptor «Vista de DJ», a mano en el menú de columnas de la tabla (también está en Configuración y en Ctrl+K). */
export function VistaDj() {
  const { djTools, setDjTools } = useProfile()
  return <label className="cols-vista-dj" title={DJ_TOOLS_HELP}><input type="checkbox" checked={djTools} onChange={() => { void setDjTools(!djTools) }} /><b>{DJ_TOOLS_NAME}</b></label>
}
