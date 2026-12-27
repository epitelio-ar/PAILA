// Adónde se puede ir y qué se puede hacer escribiendo: pantallas, playlists, ajustes y acciones. Una sola lista para Ctrl+K
// (CommandPalette.tsx) y para el buscador de arriba cuando no encuentra temas (SinResultados.tsx). Cómo se busca: palette-buscar.ts.
import { useMemo } from 'react'
import type { PlaylistNode } from '@paila/shared/types'
import { DJ_TOOLS_HELP } from '@paila/shared/profile'
import { cant, textos } from '@paila/shared/idioma'
import { ponerCabina, leerCabina, leerEstilo, ponerEstilo } from '@paila/diseno'
import { leerAvanzado, ponerAvanzado } from './avanzado'
import { compartirEstilo } from './EstiloChooser'
import type { IconName } from './icons'
import { SOLAPAS, paginaDe } from './marco'
import { CONFIG_SECCIONES, irASeccion, NAV_AVANZADO, NAV_GROUPS, NAV_HERRAMIENTAS, NAV_HISTORY, NAV_PLAYLISTS, NAV_SETTINGS, NAV_TOP, NAV_TRASH, type PageKey } from './nav'
import { useProfile } from './profile'
import { verRecorrido } from './Recorrido'

const T = textos({
  playlistN: { es: (n: number) => `Playlist · ${cant(n, 'tema', 'temas')}`, en: (n: number) => `Playlist · ${cant(n, 'track', 'tracks')}` },
  escanear: { es: 'Escanear cambios', en: 'Scan for changes' },
  escanearHint: { es: 'Busca archivos nuevos, modificados o borrados', en: 'Looks for new, changed or deleted files' },
  escanearEspera: { es: 'Espera: PAILA está escaneando o analizando (arriba ves cómo va)', en: 'Waiting: PAILA is scanning or analyzing (its progress is at the top)' },
  cabinaOff: { es: 'Apagar el modo cabina', en: 'Turn off Booth mode' },
  cabinaOn: { es: 'Prender el modo cabina', en: 'Turn on Booth mode' },
  cabinaHint: { es: 'Alto contraste y letra más grande, para leer de lejos o con poca luz (Ctrl+Mayús+C)', en: 'High contrast and bigger letters, to read from far away or in low light (Ctrl+Shift+C)' },
  haciaSobrio: { es: 'Pasar al estilo sobrio', en: 'Switch to the Studio style' },
  haciaHistorieta: { es: 'Pasar al estilo historieta', en: 'Switch to the Comic style' },
  estiloHint: { es: 'Cómo se ve PAILA (y NAPIA): sobrio o historieta. Los dos son oscuros', en: 'How PAILA (and NAPIA) look: Studio or Comic. Both are dark' },
  djOff: { es: 'Apagar la Vista de DJ', en: 'Turn off the DJ view' },
  djOn: { es: 'Prender la Vista de DJ', en: 'Turn on the DJ view' },
  avOff: { es: 'Apagar el modo avanzado', en: 'Turn off Advanced mode' },
  avOn: { es: 'Prender el modo avanzado', en: 'Turn on Advanced mode' },
  avHint: { es: 'Muestra el inspector de un tema, la cola del análisis y el registro de operaciones. No cambia cómo trabaja PAILA', en: "Shows the track inspector, the analysis queue, and the operations log. It doesn't change how PAILA works" },
  modoAv: { es: (h: string) => `Modo avanzado · ${h}`, en: (h: string) => `Advanced mode · ${h}` },
  reanalizar: { es: 'Reanalizar el tema elegido', en: 'Re-analyze the selected track' },
  reanalizarHint: { es: 'Modo avanzado · vuelve a analizar el tema que tenés elegido (calidad, BPM, tono y huellas del sonido); no toca el archivo', en: "Advanced mode · analyzes the track you've selected again (quality, BPM, key and sound fingerprints); the file isn't touched" },
  recorrido: { es: 'Ver el recorrido', en: 'Take the tour' },
  recorridoHint: { es: 'La oreja te muestra, paso a paso, lo que podés hacer con tu música', en: 'PAILA shows you, step by step, what you can do with your music' },
  enConfig: { es: (h: string) => `Configuración · ${h}`, en: (h: string) => `Settings · ${h}` },
})

/** `espera`: ahora no se puede; se ve igual y `hint` dice por qué. */
export interface Comando { id: string; label: string; hint: string; icon: IconName; run: () => void; espera?: boolean }

/** Lo que hace falta para armarlos: qué hay y cómo se llega. */
export interface Lugares {
  playlists: PlaylistNode[]; scanning: boolean
  /** Reanalizar el tema que está elegido en la biblioteca (modo avanzado); sin tema elegido no se ofrece. */
  onReanalyze?: () => void
  onPage: (p: PageKey) => void; onPlaylist: (id: number) => void; onScan: () => void
}

export function useComandos({ playlists, scanning, onPage, onPlaylist, onScan, onReanalyze }: Lugares): Comando[] {
  const { djTools, setDjTools } = useProfile()
  return useMemo<Comando[]>(() => {
    // «Tu música» y «Arreglar» son solapas y no están en ninguna lista: sin esto, Ctrl+K no las encontraba
    const solapas = SOLAPAS.filter((x) => x.id === 'musica' || x.id === 'arreglar').map((x): Comando => ({ id: `solapa:${x.id}`, label: x.label, hint: x.help, icon: x.icon, run: () => onPage(paginaDe(x.id)) }))
    const pages = [...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items), NAV_PLAYLISTS, NAV_HERRAMIENTAS, NAV_HISTORY, NAV_TRASH, NAV_SETTINGS].map((it): Comando => ({ id: it.page, label: it.label, hint: it.help, icon: it.icon, run: () => onPage(it.page) }))
    const lists = playlists.filter((p) => p.kind !== 'folder').map((p): Comando => ({ id: `pl${p.id}`, label: p.name, hint: T.playlistN(p.count), icon: 'list', run: () => onPlaylist(p.id) }))
    const acts: Comando[] = [{ id: 'scan', label: T.escanear, hint: scanning ? T.escanearEspera : T.escanearHint, icon: 'search', run: onScan, espera: scanning }]
    const on = leerCabina()
    acts.push({ id: 'cabina', label: on ? T.cabinaOff : T.cabinaOn, hint: T.cabinaHint, icon: 'headphones', run: () => ponerCabina(!on) })
    const hist = leerEstilo() === 'historieta'
    acts.push({ id: 'estilo', label: hist ? T.haciaSobrio : T.haciaHistorieta, hint: T.estiloHint, icon: 'sparkle', run: () => ponerEstilo(hist ? 'actual' : 'historieta', compartirEstilo) })
    acts.push({ id: 'djtools', label: djTools ? T.djOff : T.djOn, hint: DJ_TOOLS_HELP, icon: 'headphones', run: () => { void setDjTools(!djTools) } })
    const adv = leerAvanzado()
    acts.push({ id: 'avanzado', label: adv ? T.avOff : T.avOn, hint: T.avHint, icon: 'gear', run: () => ponerAvanzado(!adv) })
    if (adv) {
      acts.push(...NAV_AVANZADO.map((it): Comando => ({ id: it.page, label: it.label, hint: T.modoAv(it.help), icon: it.icon, run: () => onPage(it.page) })))
      if (onReanalyze) acts.push({ id: 'reanalizar', label: T.reanalizar, hint: T.reanalizarHint, icon: 'activity', run: onReanalyze })
    }
    acts.push({ id: 'recorrido', label: T.recorrido, hint: T.recorridoHint, icon: 'sparkle', run: verRecorrido })
    // cada sección de Configuración, para llegar escribiendo "idioma", "respaldos" o "otra compu"
    const config = CONFIG_SECCIONES.filter((x) => !x.soloDj || djTools).map((x): Comando => ({ id: x.id, label: x.label, hint: T.enConfig(x.help), icon: 'gear', run: () => irASeccion(x.id, () => onPage('settings')) }))
    return [...acts, ...solapas, ...pages, ...config, ...lists]
  }, [playlists, scanning, onPage, onPlaylist, onScan, onReanalyze, djTools, setDjTools])
}
