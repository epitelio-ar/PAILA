// Cómo busca y ordena Ctrl+K. Antes no ordenaba: las acciones iban primero y escribir el nombre exacto «Programas de DJ» dejaba
// arriba (lo que hace Enter) «Apagar las herramientas para DJ»; con «Análisis», «Prender el modo avanzado» (prueba de usabilidad
// con teclado, 27/10/2026). Ahora: nombre exacto, después el que empieza así, después todas las palabras en el nombre, después
// las otras palabras con que se la busca («deshacer» → Historial), y al final lo que solo coincide por la ayuda. Un plural encuentra el singular («repetidos» → «repetido»).
import { textos } from '@paila/shared/idioma'

export interface Buscable { id: string; label: string; hint: string }

/** Palabras con que la gente busca una pantalla y que no están en su nombre ni en su ayuda. También los nombres de antes: las partes
 * «Ordenar», «Sonido», «Playlists», «Conocer» y «Llevar» ya no están en el menú, y quien las recuerda llega igual. */
const T = textos({
  dups: { es: 'repetidos repetidas iguales dobles', en: 'repeated twice same doubles' },
  requests: { es: 'spotify youtube apple deezer tidal csv m3u importar pegar lista de un amigo', en: 'spotify youtube apple deezer tidal csv m3u import paste a friend list' },
  servidor: { es: 'plex jellyfin navidrome streaming', en: 'plex jellyfin navidrome streaming' },
  carry: { es: 'llevar la musica pendrive usb celular telefono auto exportar copiar', en: 'taking music along usb stick phone car export copy' },
  tidy: { es: 'nombres raros feos mayusculas track 01', en: 'weird ugly names uppercase track 01' },
  wishlist: { es: 'bajar descargar comprar mejor calidad sonido suena mal', en: 'download buy better quality sound bad' },
  inbox: { es: 'llego bajado descargas nuevo sonido entrada', en: 'arrived downloaded downloads new sound' },
  volumen: { es: 'sonido fuerte bajo nivelar', en: 'sound loud quiet level' },
  silencios: { es: 'sonido', en: 'sound' },
  stats: { es: 'conocer coleccion numeros cuantos', en: 'discover collection numbers how many' },
  space: { es: 'conocer disco lugar liberar', en: 'discover disk room free up' },
  playlists: { es: 'listas armar ver todas m3u8 foobar musicbee vlc itunes otro programa', en: 'lists build see all m3u8 foobar musicbee vlc itunes another program' },
  grilla: { es: 'cues golpes bpm calcular', en: 'cues beats bpm calculate' },
  rekordbox: { es: 'playlists armar', en: 'playlists build' },
  setbuilder: { es: 'playlists', en: 'playlists' },
  history: { es: 'deshacer volver atras', en: 'undo go back' },
  trash: { es: 'borrados recuperar tacho', en: 'deleted recover bin' },
  settings: { es: 'ajustes opciones preferencias', en: 'options preferences' },
  scan: { es: 'agregar actualizar musica nueva', en: 'add refresh new music' },
  'solapa:arreglar': { es: 'ordenar sonido partes', en: 'organize sound parts' },
})
const EXTRA: Record<string, string> = T

const plano = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') // idioma-ok
/** Una palabra buscada, sin la s del plural (si es larga): «repetidos» también encuentra «repetido». */
const raiz = (w: string) => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w)

export function buscarComandos<C extends Buscable>(todos: C[], q: string, max = 12): C[] {
  const qp = plano(q).trim()
  const words = qp.split(/\s+/).filter(Boolean).map(raiz)
  if (!words.length) return todos.slice(0, max)
  const nota = (c: C) => {
    const label = plano(c.label)
    if (label === qp) return 0
    if (label.startsWith(qp)) return 1
    if (words.every((w) => label.includes(w))) return 2
    const apodo = `${label} ${EXTRA[c.id] ?? ''}`, todo = `${apodo} ${plano(c.hint)}`
    return words.every((w) => apodo.includes(w)) ? 3 : words.every((w) => todo.includes(w)) ? 4 : -1
  }
  return todos.map((c, i) => ({ c, i, n: nota(c) })).filter((x) => x.n >= 0).sort((a, b) => a.n - b.n || a.i - b.i).slice(0, max).map((x) => x.c)
}

/** Los discos que ya tenés (de `buscarLocal`) como renglones de Ctrl+K: tocar uno lleva a ese disco en Tu música. Como mucho 4. */
export function discosComoComandos(discos: { nombre: string; artista: string | null; temas: number }[], hint: (h: string) => string, ir: (disco: string) => void) {
  return discos.slice(0, 4).map((d) => ({
    id: `disco:${d.nombre}|${d.artista ?? ''}`, label: d.nombre, hint: hint([d.artista, `${d.temas}`].filter(Boolean).join(' · ')), icon: 'disc' as const,
    run: () => ir(d.nombre),
  }))
}
