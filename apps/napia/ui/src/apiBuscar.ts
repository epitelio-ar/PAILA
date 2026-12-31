// Lo que la caja de búsqueda le pide al programa en NAPIA (@paila/diseno, BuscarMusica): todo va por el proceso principal (Deezer, la base
// de PAILA, Soulseek); la pantalla nunca sale a internet. Las imágenes, por napia://.
import { widgetDeezer, type BuscarApi, type Marca, type TemaHallado } from '@paila/shared/buscar'
import type { NapiaList } from '@paila/shared/napia'
import { claveDe } from './loElegido'
import { imagenDe } from './tapas'

const lo = (temas: Pick<TemaHallado, 'artist' | 'title' | 'album' | 'duration'>[]) => window.napia.loTuyo(temas.map((t) => ({ artist: t.artist, title: t.title, album: t.album, duration: t.duration })))
/** Lo de esa lista que ya tenés bien, por su clave (loElegido.ts). Se pregunta en el momento: así vale también para lo que no está abierto. */
export const losQueTengo = async (l: NapiaList): Promise<Set<string>> => { const m = await lo(l.tracks).catch(() => []); return new Set(l.tracks.filter((_, i) => m[i]?.marca === 'tenes').map(claveDe)) }
export const API_BUSCAR: BuscarApi = {
  buscar: (t, talCual) => window.napia.buscarMusica(t, talCual),
  masEscuchado: (a, n) => window.napia.masEscuchado(a, n),
  playlist: (p) => window.napia.playlistDeezer(p),
  discografia: (a) => window.napia.discografia(a),
  temasDeDisco: (d, a) => window.napia.temasDeDisco(d, a),
  disco: (d) => window.napia.discoDeezer(d), tapasDeArtista: (a) => window.napia.tapasDeArtista(a),
  imagen: (url) => imagenDe(url)!,
  red: { ver: (t, o) => window.napia.enLaRed(t, o), cancelar: (t) => void window.napia.cancelarRed(t), onFase: (cb) => window.napia.onRed(cb) },
  escucha: widgetDeezer,
  loTuyo: lo,
  marcar: async (temas) => (await lo(temas)).map((x): Marca | null => x?.marca ?? null),
}
