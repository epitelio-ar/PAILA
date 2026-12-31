// Las secciones de NAPIA (el menú de arriba, Arriba.tsx: «un lugar fijo y claro para cada cosa») y el indicador de la bajada que se
// ve desde cualquiera de ellas. Puro: lo prueba tests/napia-menu-secciones.test.tsx sin Electron ni reloj.
import type { IconName } from '@paila/diseno'
import type { EntradaHistorial, RunStatus, TandaEstado } from '@paila/shared/napia'
import { cant, num, textos } from '@paila/shared/idioma'
import { contarTanda } from '@paila/shared/napia-cuantos'
import { avanceDe, fraseEscuchar } from '@paila/shared/napia-en-curso'

export type Seccion = 'buscar' | 'bajando' | 'historial' | 'compartir' | 'ajustes'

const T = textos({
  buscar: { es: 'Buscar', en: 'Search' },
  buscarTip: { es: 'Buscá un tema, un artista o una playlist, o traé una lista de un archivo', en: 'Search for a track, an artist or a playlist, or bring a list from a file' },
  bajando: { es: 'Bajando', en: 'Downloading' },
  bajandoTip: { es: 'Las listas que bajan o esperan, con su avance', en: 'The lists downloading or waiting, with their progress' },
  historial: { es: 'Historial', en: 'History' },
  historialTip: { es: 'Lo que ya se bajó, y lo que no se consiguió para buscarlo de otra forma', en: "What was already downloaded, and what couldn't be obtained so you can search for it another way" },
  compartir: { es: 'Compartir', en: 'Share' },
  compartirTip: { es: 'Qué compartís en Soulseek y quién se lo baja', en: 'What you share on Soulseek and who downloads it' },
  ajustes: { es: 'Ajustes', en: 'Settings' },
  ajustesTip: { es: 'Dónde se guarda, qué calidad, la cuenta de Soulseek y la velocidad', en: 'Where things are saved, which quality, the Soulseek account and the speed' },
  empezando: { es: 'Empezando', en: 'Starting' },
  deTantos: { es: (h: string, t: string) => `${h} de ${t}`, en: (h: string, t: string) => `${h} of ${t}` },
  listas: { es: (l: number) => cant(l, 'lista', 'listas'), en: (l: number) => cant(l, 'list', 'lists') },
  espera: { es: (l: number, t: number) => `${cant(l, 'lista', 'listas')} para bajar · ${cant(t, 'tema', 'temas')}`, en: (l: number, t: number) => `${cant(l, 'list', 'lists')} to download · ${cant(t, 'track', 'tracks')}` },
  bajandoLista: { es: (l: string) => `Bajando «${l}»`, en: (l: string) => `Downloading «${l}»` },
  llegaronDe: { es: (h: string, t: string) => `llegaron ${h} de ${t}`, en: (h: string, t: string) => `${h} of ${t} arrived` },
  // la carpeta entera de un disco: lo que ya bajó y falta revisar no cuenta en «llegaron»
  sinRevisar: { es: (k: number) => (k === 1 ? '1 bajado sin revisar' : `${num(k)} bajados sin revisar`), en: (k: number) => `${num(k)} downloaded, not checked` },
  listaDe: { es: (a: string, b: string) => `lista ${a} de ${b}`, en: (a: string, b: string) => `list ${a} of ${b}` },
  termino: { es: (b: number) => `Terminó: ${cant(b, 'llegó', 'llegaron')}`, en: (b: number) => `Finished: ${num(b)} arrived` },
  noConseguidos: { es: (x: number) => (x === 1 ? 'falta 1' : `faltan ${num(x)}`), en: (x: number) => `${num(x)} missing` },
})

export const SECCIONES: { key: Seccion; icono: IconName; readonly label: string; readonly tip: string }[] = [
  { key: 'buscar', icono: 'search', get label() { return T.buscar }, get tip() { return T.buscarTip } },
  { key: 'bajando', icono: 'import', get label() { return T.bajando }, get tip() { return T.bajandoTip } },
  { key: 'historial', icono: 'history', get label() { return T.historial }, get tip() { return T.historialTip } },
  { key: 'compartir', icono: 'globe', get label() { return T.compartir }, get tip() { return T.compartirTip } },
  { key: 'ajustes', icono: 'gear', get label() { return T.ajustes }, get tip() { return T.ajustesTip } },
]

/** Las de arriba a la izquierda, y Ajustes, que va a la derecha (Arriba.tsx). */
export const SOLAPAS = SECCIONES.filter((s) => s.key !== 'ajustes')
export const AJUSTES = SECCIONES.find((s) => s.key === 'ajustes')!

/** Lo que pasa con la bajada, para el indicador de arriba (en todas las secciones) y el renglón de Buscar. null: no hay nada en la tanda. */
export type EstadoBajada =
  | { tipo: 'bajando'; /** La única cuenta (`avanceDe`): la misma de Bajando y de PAILA. */ llegaron: number; total: number; lista: string; nLista: number; listas: number; preparando: boolean
    /** Lo que ya bajó con la carpeta entera de un disco y falta revisar: no cuenta en `llegaron` (se dice aparte). */
    sinRevisar?: number }
  | { tipo: 'espera'; listas: number; temas: number }
  | { tipo: 'termino'; bajados: number; noConseguidos: number; listas: number; /** Quedaron en la Bandeja para que los escuches. */ paraEscuchar?: number }

/** `historial`: de ahí sale cuántos temas llegaron, contando también lo de antes de un corte (napia-cuantos.ts). */
export function estadoBajada(tanda: TandaEstado, status: RunStatus | null, historial: EntradaHistorial[] = []): EstadoBajada | null {
  const items = tanda.items
  if (status?.running) {
    const i = items.findIndex((x) => x.id === status.tandaId)
    return { tipo: 'bajando', ...avanceDe(status.tracks), lista: status.listName ?? items[i]?.list.name ?? '', nLista: i + 1, listas: items.length, preparando: !!status.preparando, sinRevisar: status.tracks.filter((t) => t.faltaRevisar).length }
  }
  const espera = items.filter((x) => x.estado === 'espera')
  if (espera.length) return { tipo: 'espera', listas: espera.length, temas: espera.reduce((s, x) => s + (x.aBajar ?? x.list.tracks.length), 0) }
  const hechas = items.filter((x) => x.resumen)
  if (!hechas.length) return null
  const { bajados, noConseguidos, paraEscuchar } = contarTanda(items, historial)
  return {
    tipo: 'termino', listas: hechas.length, bajados, noConseguidos,
    ...(paraEscuchar ? { paraEscuchar } : {}),
  }
}

/** La pastilla de «Bajando», arriba: «3 de 12» mientras baja, las listas en espera, o nada (terminó: no hay nada andando). */
export function pastillaBajada(e: EstadoBajada | null): string | null {
  if (e?.tipo === 'bajando') return e.preparando && !e.llegaron ? T.empezando : T.deTantos(num(e.llegaron), num(e.total))
  return e?.tipo === 'espera' ? T.listas(e.listas) : null
}

/** Lo que dice la pastilla al pasar el mouse: qué lista es, y lo que no entra en «3 de 12». null: no hay nada. */
export function detalleBajada(e: EstadoBajada | null): string | null {
  if (!e) return null
  if (e.tipo === 'espera') return T.espera(e.listas, e.temas)
  if (e.tipo === 'termino') return [T.termino(e.bajados), e.paraEscuchar ? fraseEscuchar(e.paraEscuchar) : '', e.noConseguidos ? T.noConseguidos(e.noConseguidos) : ''].filter(Boolean).join(' · ')
  return [T.bajandoLista(e.lista), T.llegaronDe(num(e.llegaron), num(e.total)), e.sinRevisar ? T.sinRevisar(e.sinRevisar) : '', e.listas > 1 ? T.listaDe(num(e.nLista), num(e.listas)) : ''].filter(Boolean).join(' · ')
}

/** La sección con que abre NAPIA: Bajando si ya está bajando o le llegó una lista (desde PAILA); si no, Buscar. */
export const seccionInicial = (bajando: boolean, conLista: boolean): Seccion => (bajando || conLista ? 'bajando' : 'buscar')

/**
 * ¿Hay que volver a leer el historial? Solo cuando NAPIA le sumó algo (`TandaEstado.historial` cambió). Antes se releía entero con
 * cada aviso de la tanda: más de 100 veces por archivo mientras bajaba la carpeta de un disco (E177, 22/12). Sin el número (no
 * debería pasar), se relee como antes.
 */
export const hayQueReleerHistorial = (visto: number | undefined, ahora: number | undefined) => ahora === undefined || ahora !== visto
