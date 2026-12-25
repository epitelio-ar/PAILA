// NAPIA: ¿hay una lista en marcha? Desde que empieza (aunque sockseek todavía no arrancó) para que la pantalla muestre ya el panel de la
// bajada, con cada tema «Preparando…». Antes valía «hay una corrida de sockseek» y el panel esperaba su primer aviso (14/12: el autor
// veía «Bajando» arriba y el recuadro de los temas recién al reabrir NAPIA).
import type { RunStatus, TrackProgress, TrackState } from '@paila/shared/napia'
import type { RevisionCalidad } from '@paila/shared/napia-calidad'
import { textos } from '@paila/shared/idioma'
import { claveTema, sinRevisarDe, type TemaVivo } from '@paila/core/sockseek/disco-avance'

const T = textos({
  truchoDeCarpeta: { es: 'La copia que vino con la carpeta era trucha: se busca suelto después.', en: 'The copy that came with the folder was bogus: it is searched for on its own afterwards.' },
  sinTemaDeCarpeta: {
    es: 'Bajó con la carpeta, pero no se pudo reconocer cuál de los archivos era este tema: se busca suelto después.',
    en: 'It was downloaded with the folder, but none of the files could be recognised as this track: it is searched for on its own afterwards.',
  },
})

/** El tema de la carpeta que se está revisando ahora (todavía no se sabe nada de él). */
const REVISANDO: RevisionCalidad = { estado: 'revisando', nota: null, es: null, motivo: null, descartadas: 0, intentos: 0 }

/** Cada estado en 0 (antes de que sockseek diga nada). */
export const cero = (): Record<TrackState, number> => ({ espera: 0, buscando: 0, bajando: 0, bajado: 0, yaEstaba: 0, noEncontrado: 0, fallo: 0, cancelado: 0 })

/**
 * El problema de la lista, con nombre y solución: el que dijo sockseek o, si no, el router trabado (visto en vivo) o «no se conecta
 * con nadie» (el patrón del registro).
 */
export function problemaVivo(dicho: RunStatus['problem'] | undefined, nadie: boolean, trabado: boolean, textos: { routerTrabado: () => string; noConecta: () => string }): RunStatus['problem'] {
  return dicho ?? (trabado ? { kind: 'routerTrabado', text: textos.routerTrabado() } : nadie ? { kind: 'noConecta', text: textos.noConecta() } : null)
}

/** La lista actual empezó y no terminó. `finished` es null mientras corre. */
export const enMarcha = (c: { id: string | null; finished: unknown }) => c.id !== null && !c.finished

/** Está en marcha pero sockseek todavía no hizo nada: no hay corrida y ningún tema se movió de «en espera». */
export const preparando = (c: { id: string | null; finished: unknown }, lista: { actual: unknown; tracks: { state: TrackState }[] } | null) =>
  enMarcha(c) && !!lista && !lista.actual && lista.tracks.every((t) => t.state === 'espera')

/**
 * Mientras se prueba la carpeta entera de un disco (disco.ts), la lista ya está en marcha: Bajando muestra «Cortar» y sus temas (los
 * que llegaron con la carpeta, como bajados; el resto, en espera). Hasta el 15/12 (1.1.6) esa etapa no contaba como en marcha: la
 * pantalla seguía mostrando la lista anterior, con «Volver a bajar», y el panel recién aparecía al reabrir NAPIA (nota del autor).
 * `vivos` (E177, 22/12): cómo va cada tema de la carpeta que se busca o baja ahora (core/sockseek/disco-avance.ts): los que se buscan,
 * los que esperan en la cola del otro y el que se revisa (E208, 23/12: decía «0 en curso» todo ese tiempo); el que está llegando, con
 * su barra; el que ya bajó, como bajado pero con `faltaRevisar` (todavía no se revisó ni pasó a la lista: la pantalla no lo cuenta
 * como «llegó»); el que se revisó y era trucho vuelve a esperar, y lo dice. Antes quedaban todos «en espera» hasta el final.
 * Dos temas con el mismo artista y título (la versión mono y la estéreo): `llegaron` y `vivos` traen uno por tema, y cada fila se
 * queda con uno, en el orden de la lista (antes, con que llegara uno, los dos decían «Llegó»). `yaEstaban`: los de una vez anterior.
 * En las cuentas (`counts`), lo bajado sin revisar va con lo que está en curso y no con lo bajado: así ningún «x de y» de avance (la
 * barra lateral, la barra de Bajando, la tanda, lo que lee PAILA) lo cuenta como hecho ni retrocede si después sale un trucho.
 */
export function enCarpeta(v: { id: string; nombre: string; folder: string; temas: { artist: string; title: string }[]; llegaron?: string[]; yaEstaban?: string[]; sinRevisar?: Record<string, string>; vivos?: TemaVivo[]; log: string[]; fama?: RunStatus['fama'] }): RunStatus {
  const llego = new Map<string, number>(), estaba = new Map<string, number>(), vivos = new Map<string, TemaVivo[]>()
  for (const k of v.yaEstaban ?? []) estaba.set(k, (estaba.get(k) ?? 0) + 1)
  for (const k of v.llegaron ?? []) llego.set(k, (llego.get(k) ?? 0) + 1)
  for (const x of v.vivos ?? []) vivos.set(x.clave, [...(vivos.get(x.clave) ?? []), x])
  const tracks: TrackProgress[] = v.temas.map((r) => {
    const k = claveTema(r), fila: TrackProgress = { artist: r.artist, title: r.title, state: 'espera', percent: null, detail: null, path: null, format: null }
    if (estaba.get(k)) { estaba.set(k, estaba.get(k)! - 1); return { ...fila, state: 'yaEstaba' } }
    if (llego.get(k)) { llego.set(k, llego.get(k)! - 1); const sr = sinRevisarDe(v, k); return { ...fila, state: 'bajado', ...(sr ? { calidad: sr } : {}) } }
    const x = vivos.get(k)?.shift(), a = x?.archivo
    if (!x) return fila
    if (x.estado === 'trucho' || x.estado === 'sinTema') return { ...fila, detail: x.estado === 'trucho' ? T.truchoDeCarpeta : T.sinTemaDeCarpeta }
    if (x.estado === 'buscando') return { ...fila, state: 'buscando' }
    const suyo = { format: a?.format ?? null, fuente: a?.fuente, total: a?.total, anuncio: a?.anuncio }
    return x.estado === 'bajando' || x.estado === 'cola' ? { ...fila, ...suyo, state: 'bajando', percent: a?.percent ?? 0, bytes: a?.bytes } : { ...fila, ...suyo, state: 'bajado', percent: 100, faltaRevisar: true, ...(x.estado === 'revisando' ? { calidad: REVISANDO } : {}) }
  })
  const counts = cero()
  for (const t of tracks) counts[t.faltaRevisar ? 'bajando' : t.state]++
  return { running: true, preparando: false, tandaId: v.id, listName: v.nombre, folder: v.folder, tracks, counts, peerErrors: 0, problem: null, puerto: null, finished: null, log: v.log.slice(-200), calidad: null, fama: v.fama ?? null, sacar: false }
}
