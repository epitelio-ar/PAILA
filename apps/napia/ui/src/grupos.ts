// En qué grupo va cada tema de la lista que baja (Bajando). El autor, 14/12: «los truchos o demás quedan en curso y hacen bulto»;
// 15/12: «bajando ya no muestra como antes, solo desplegables que son feos». Cada tema va a un grupo (en curso, por bajar, llegó, no
// se consiguió) y cada grupo es una solapa que se toca para ver esos (Temas.tsx). Puro: lo prueba
// tests/napia-menu-secciones.test.tsx. Mientras baja la carpeta entera de un disco hay un grupo más, «bajados sin revisar» (E177,
// 22/12): lo que ya bajó con la carpeta pero todavía no se revisó ni pasó a la lista. No es «llegó» ni cuenta como tal.
// Y otro, «para que escuches», si algo quedó en la Bandeja porque puede ser otra mezcla que la tuya: terminó, y no es «llegó» ni una falta.
// Tampoco lo que bajó, sirve y todavía no se pudo pasar a tu carpeta (`sinPasar`, E211): sigue «en curso» hasta que pasa.
// «Para elegir» (30/12): alguien lo tiene, pero no como se pidió; terminó, y cuenta con lo que falta.
import type { TrackProgress } from '@paila/shared/napia'
import { faltaPasar, noSePudoBuscar, paraEscuchar, sePuedeElegir } from '@paila/shared/napia-en-curso'

/** Llegó, pero solo en calidad falsa (o no apareció una copia mejor que la tuya): va con lo que no se bajó. */
export const falsa = (t: TrackProgress) => t.calidad?.estado === 'soloFalsa' || t.calidad?.estado === 'sinMejor'
/** Se está revisando o la está bajando de otra fuente: todavía puede servir. */
export const enRevision = (t: TrackProgress) => t.calidad?.estado === 'revisando' || t.calidad?.estado === 'otraFuente'
/** Llegó trucha y espera otra fuente al final: no baja ahora, así que no va con lo que está bajando. */
export const truchoEsperando = (t: TrackProgress) => t.calidad?.estado === 'trucho'

/**
 * Todavía no terminó: espera, baja, falta revisarlo, llegó trucho y se vuelve a buscar, o no se pudo buscar por un corte de conexión (se
 * busca de nuevo en la misma lista, continua.ts, o la próxima vez). Lo que se buscó bien y no se consiguió ya terminó.
 */
export const sinTerminar = (t: TrackProgress) => grupoDe(t) !== 'listo' && grupoDe(t) !== 'escuchar' && grupoDe(t) !== 'elegir' && (grupoDe(t) !== 'falta' || truchoEsperando(t) || noSePudoBuscar(t))

export type Grupo = 'elegir' | 'curso' | 'espera' | 'revisar' | 'listo' | 'escuchar' | 'falta'

export function grupoDe(t: TrackProgress): Grupo {
  if (t.faltaRevisar) return enRevision(t) ? 'curso' : 'revisar'
  if (faltaPasar(t)) return 'curso'
  if (paraEscuchar(t)) return 'escuchar'
  if (sePuedeElegir(t)) return 'elegir'
  if (falsa(t) || t.state === 'noEncontrado' || t.state === 'fallo' || truchoEsperando(t)) return 'falta'
  if (t.state === 'buscando' || t.state === 'bajando' || enRevision(t)) return 'curso'
  if (t.state === 'bajado' || t.state === 'yaEstaba') return 'listo'
  return 'espera' // en espera, o parado (sigue la próxima vez)
}

/** Bajó ahora y ya está en la carpeta de la lista: no falta revisarlo (la carpeta entera de un disco) ni pasarlo (`sinPasar`). Una copia reemplazada también es «bajado». */
export const enLaCarpeta = (t: TrackProgress) => t.state === 'bajado' && !t.faltaRevisar && !t.sinPasar

/** Las cifras de arriba (sin lo trucho que todavía espera otra fuente: eso no terminó). */
export const FILTRO = {
  faltan: (t: TrackProgress) => t.state === 'noEncontrado' || t.state === 'fallo' || falsa(t),
  listos: (t: TrackProgress) => !falsa(t) && grupoDe(t) === 'listo',
}

/** Qué temas muestra la lista de Bajando: todos o los de un grupo. */
export type Filtro = 'todos' | Grupo
export const filtrar = (ts: TrackProgress[], f: Filtro) => (f === 'todos' ? ts : ts.filter((t) => grupoDe(t) === f))

/** Cuántos hay en cada grupo. */
export function contar(ts: TrackProgress[]): Record<Grupo, number> {
  const c: Record<Grupo, number> = { elegir: 0, curso: 0, espera: 0, revisar: 0, listo: 0, escuchar: 0, falta: 0 }
  for (const t of ts) c[grupoDe(t)]++
  return c
}

/** Sockseek ya lo pidió y todavía no llegó ni un byte: espera en la cola de quien lo tiene. */
export const enCola = (t: TrackProgress) => t.state === 'bajando' && !t.bytes && !t.percent

export type Haciendo = 'bajando' | 'cola' | 'buscando' | 'revisando' | 'pasando'
/** Qué está pasando con cada uno de los que están «en curso» (E208, 23/12: con cientos de temas, el número solo no decía nada). */
export function haciendo(ts: TrackProgress[]): Record<Haciendo, number> {
  const c: Record<Haciendo, number> = { bajando: 0, cola: 0, buscando: 0, revisando: 0, pasando: 0 }
  for (const t of ts) if (grupoDe(t) === 'curso') c[faltaPasar(t) ? 'pasando' : t.calidad?.estado === 'revisando' ? 'revisando' : t.calidad?.estado === 'otraFuente' || t.state === 'buscando' ? 'buscando' : enCola(t) ? 'cola' : 'bajando']++
  return c
}

/** Lo que está pasando, arriba de todo: lo que espera que elijas, lo que baja (antes que lo que hace cola), lo que llegó, lo que falta. */
const LUGAR: Record<Grupo, number> = { elegir: 0, curso: 1, revisar: 3, listo: 4, espera: 5, escuchar: 6, falta: 7 }
/**
 * La lista como se ve (rediseño del 30/12): en vez de perseguir con el scroll lo que baja, lo que baja está arriba. `llegadas`: en qué turno
 * llegó cada uno mientras se miraba (lo último, primero); lo demás, en el orden de la lista.
 */
export function enOrden(ts: TrackProgress[], llegadas: ReadonlyMap<string, number> = new Map()): TrackProgress[] {
  const de = ts.map((t, i) => { const g = grupoDe(t); return { t, i, lugar: LUGAR[g] + (g === 'curso' && enCola(t) ? 1 : 0), turno: g === 'listo' ? llegadas.get(claveFila(t)) ?? 0 : 0 } })
  return de.sort((a, b) => a.lugar - b.lugar || b.turno - a.turno || a.i - b.i).map((x) => x.t)
}
export const claveFila = (t: Pick<TrackProgress, 'artist' | 'title'>) => `${t.artist}|${t.title}`
