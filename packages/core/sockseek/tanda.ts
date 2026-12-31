// NAPIA: bajar en tanda (varias listas, una detrás de otra) y el historial de lo bajado. Sin procesos ni ventanas: el
// proceso principal de NAPIA (apps/napia/electron/ipc.ts) corre sockseek y le avisa a la tanda cuándo empieza y cómo
// termina cada lista. Tests: tests/napia-tanda.test.ts.
// - La tanda: listas en espera, la que está bajando y las terminadas (con su resumen). Se pueden sumar listas mientras baja.
//   Si una lista termina con un problema que va a pasar igual con las siguientes (la cuenta, el router trabado, no se
//   conecta con nadie), la tanda se frena y las que faltan quedan en espera. "Saltear esta" corta la actual y sigue.
// - El historial (historial.json en los datos de NAPIA): qué lista, cuándo, cuántos llegaron, cuántos no se encontraron,
//   adónde fueron y cuáles faltan (para reintentarlos con otra búsqueda: reintento.ts). Lo que solo llegó en calidad falsa
//   (control.ts) va con lo que falta, y se cuenta cuántos llegaron truchos y cuántos se reemplazaron por otra fuente.
import fs from 'node:fs'
import type { EntradaHistorial, EstadoTanda, IntentoCarpeta, NapiaList, ProblemKind, ResumenLista, TandaItem, TrackProgress } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { detalleNoMusica, faltaPasar, fraseOtraSinMirar, llegoBien, paraEscuchar, sePuedeElegir, sinSaber, sinValor, yaLlego } from '@paila/shared/napia-en-curso'
import { archivoCuidado, verArchivo, type Definicion } from '../datos/archivo-cuidado'
import { anotarCarpeta } from './carpetas'
import { claveTema, sinRevisarDe } from './disco-avance'
import { T as TC } from './control.textos'
import { cuentaCalidad } from './control-partes'
import { buscarPedido, conRenglones } from '@paila/shared/como-se-pide'
import { fraseMezcla } from '@paila/shared/canales'
import { parseIndex } from './indexcsv'
import type { DeAntes } from './de-antes'

const T = textos({
  cortaste: { es: 'Paraste la bajada.', en: 'You stopped the download.' },
  soloFalsa: { es: 'Solo se encontró en calidad falsa.', en: 'Only found in fake quality.' },
  noSigue: { es: 'No vuelve a probar sola.', en: "It won't try again on its own." },
  sinMejor: { es: 'No se encontró una copia mejor que la tuya.', en: "Couldn't find a copy better than yours." },
  // con copia tuya, que lo último que apareció sea otra versión también termina «sin mejora»: que se sepa por qué
  yOtra: { es: (v: string) => ` Apareció otra versión${v ? ` (${v})` : ''}.`, en: (v: string) => ` Another version turned up${v ? ` (${v})` : ''}.` },
})

/** Problemas que no dependen de la lista: si pasan con una, van a pasar con la siguiente. La pausa de búsquedas no frena. */
const FRENAN: ProblemKind[] = ['sinCuenta', 'claveMal', 'caido', 'login', 'echado', 'noArranco', 'noConecta', 'routerTrabado']
export const frenaLaTanda = (p: ProblemKind | null | undefined) => !!p && FRENAN.includes(p)

/**
 * Llegó, pero solo en calidad falsa, o no apareció una copia mejor que la tuya (core/sockseek/control.ts): no cuenta como
 * bajado, va con lo que falta.
 */
const noSirvio = sinValor

/**
 * Cómo terminó, para contarlo: lo que bajó (o «ya estaba» en la carpeta de trabajo) y no se pudo pasar a tu carpeta (`sinPasar`: carpetas.ts, Reparto) no llegó, no se pudo.
 * Al cerrar la lista ya queda así; esto es por si se cuenta antes (una lista que se cierra con un error). Por lo mismo, lo que todavía no
 * se sabe si sirve queda sin terminar.
 */
const estadoDe = (t: Pick<TrackProgress, 'state' | 'calidad' | 'sinPasar' | 'faltaRevisar'>): TrackProgress['state'] => (faltaPasar(t) ? 'fallo' : sinSaber(t) ? 'buscando' : t.state)

/** Cuántos de cada cosa, del avance de sockseek (y de la revisión de calidad). */
export function resumir(todos: Pick<TrackProgress, 'state' | 'calidad' | 'sacado' | 'sinPasar' | 'faltaRevisar'>[], yaEnPaila = 0): ResumenLista {
  const tracks = todos.filter((t) => !t.sacado) // lo que sacaste de la lista con la X no cuenta (ni como sin terminar)
  const c = (s: TrackProgress['state'][]) => tracks.filter((t) => s.includes(estadoDe(t)) && !noSirvio(t)).length
  const q = cuentaCalidad(tracks.map((t) => ({ ...t, state: estadoDe(t) })))
  return {
    total: tracks.length, bajados: tracks.filter(llegoBien).length, yaEstaban: c(['yaEstaba']), noEncontrados: c(['noEncontrado']), noSePudieron: c(['fallo']), sinTerminar: c(['espera', 'buscando', 'bajando', 'cancelado']), yaEnPaila,
    descartados: q.descartados, reemplazados: q.reemplazados, soloFalsa: q.soloFalsa, sinMejor: q.sinMejor, sinRevisar: q.sinRevisar, paraEscuchar: q.paraEscuchar,
  }
}

/** Con la tanda en marcha, la que tiene que arrancar al volver a abrir NAPIA va como «bajando» (tanda-guardada.ts, `cargar`). */
export function conPrimera(items: TandaItem[]): TandaItem[] {
  const i = items.some((x) => x.estado === 'bajando') ? -1 : items.findIndex((x) => x.estado === 'espera')
  return i < 0 ? items : items.map((x, j) => (j === i ? { ...x, estado: 'bajando' } : x))
}

let seq = 0
const nuevoId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`

/** La lista de ese ítem, con sus renglones numerados: `sumar` ya los pone, salvo a una guardada por una NAPIA de antes o a la que PAILA mandó de nuevo. */
export function numerada(it: TandaItem): NapiaList {
  if (!it.reintento) it.list = { ...it.list, tracks: conRenglones(it.list.tracks) }
  return it.list
}

export class Tanda {
  items: TandaItem[] = []
  /** Se frenó por un problema (o la cortaste): no arranca la siguiente sola. */
  frenada: { motivo: string; sigue?: string } | null = null
  /** La que estás cortando: hasta que cierra sigue «bajando». `vuelve`: probaba la carpeta entera de un disco y no se pierde, vuelve a esperar. */
  private cortando: { id: string; saltear: boolean; vuelve: boolean } | null = null
  /** Está en marcha: al terminar una lista arranca la próxima sola (también en el rato entre una y otra). */
  private corre = false

  /** Suma una lista al final. `aBajar`: cuántos temas se van a buscar (sin lo que ya tenés en PAILA), si se sabe. Sus renglones quedan numerados; los de un reintento ya traen los de la suya. */
  sumar(l: NapiaList, extra: { aBajar?: number | null; reintento?: boolean; ronda?: number } = {}): TandaItem {
    const list = extra.reintento ? l : { ...l, tracks: conRenglones(l.tracks.map(({ renglones: _, ...t }) => t)) }
    anotarCarpeta(list)
    const it: TandaItem = { id: nuevoId(), list, estado: 'espera', aBajar: extra.aBajar ?? null, reintento: !!extra.reintento, ...(extra.ronda != null ? { ronda: extra.ronda } : {}), resumen: null, folder: null, problema: null }
    this.items.push(it)
    return it
  }

  get(id: string) { return this.items.find((i) => i.id === id) ?? null }
  get actual() { return this.items.find((i) => i.estado === 'bajando') ?? null }
  get enEspera() { return this.items.filter((i) => i.estado === 'espera') }

  /** Saca una lista que no está bajando. */
  sacar(id: string): boolean {
    const i = this.items.findIndex((x) => x.id === id && x.estado !== 'bajando')
    if (i < 0) return false
    this.items.splice(i, 1)
    return true
  }

  /** Cambia el nombre (y con él la carpeta: un disco de un artista entero deja "Artista/Disco" y va con el nombre nuevo) de una lista que todavía no empezó. */
  renombrar(id: string, name: string) {
    const it = this.get(id)
    if (it && it.estado === 'espera') { const { carpeta: _, ...list } = it.list; it.list = { ...list, name } }
  }

  /** Sube o baja una lista en espera (delta -1 / +1), sin pasar adelante de lo que ya empezó. */
  mover(id: string, delta: number) {
    const i = this.items.findIndex((x) => x.id === id)
    const j = i + delta
    if (i < 0 || j < 0 || j >= this.items.length || this.items[i].estado !== 'espera' || this.items[j].estado !== 'espera') return
    ;[this.items[i], this.items[j]] = [this.items[j], this.items[i]]
  }

  /** Pasa una lista en espera al final de la tanda («Saltear esta lista» mientras se prueba la carpeta entera de un disco: no se pierde, va última). */
  alFinal(id: string) {
    const i = this.items.findIndex((x) => x.id === id && x.estado === 'espera')
    if (i >= 0) this.items.push(...this.items.splice(i, 1))
  }

  /** La próxima para bajar (null: no queda ninguna, o la tanda está frenada). */
  siguiente(): TandaItem | null {
    if (this.frenada || this.actual) return null
    return this.enEspera[0] ?? null
  }

  /** Arranca a bajar esa lista. `habia`: si ya tiene temas en su carpeta que nunca se avisaron (de-antes.ts). */
  empezar(id: string, folder: string, habia?: () => boolean) {
    const it = this.get(id)
    if (!it) return
    if (!it.retomada && habia) it.yaHabia = habia()
    it.estado = 'bajando'; it.folder = folder; it.resumen = null; it.problema = null
    this.cortando = null; this.corre = true
  }

  /** «Cortar» o «Saltear esta lista» sobre la que baja: todavía tarda en cerrar, pero desde ahora cuenta como cortada (`paraGuardar`). */
  cortar(saltear: boolean, vuelve = false) { if (this.actual) { this.cortando = { id: this.actual.id, saltear, vuelve }; this.corre = saltear } }
  /** No quedó ninguna para arrancar. */
  quieta() { this.corre = false }

  /**
   * Lo que falta, como tiene que volver si NAPIA se cierra ahora, de golpe o no: la que baja (o la que está por arrancar) queda
   * «bajando» y sigue sola; la que estás cortando, no: hasta el 24/12, si NAPIA se cerraba en ese momento, revivía.
   */
  paraGuardar(): { items: TandaItem[]; frenada: Tanda['frenada'] } {
    const c = this.cortando?.id === this.actual?.id ? this.cortando : null, espera = (i: TandaItem): TandaItem => ({ ...i, estado: 'espera', carpeta: null })
    let items = this.items.filter((i) => i.estado === 'espera' || i.estado === 'bajando' || i.estado === 'frenada' || i.id === this.frenada?.sigue)
    if (c && !c.saltear && c.vuelve) items = items.map((i) => (i.id === c.id ? espera(i) : i))
    else if (c) items = [...items.filter((i) => i.id !== c.id), ...(c.vuelve ? [espera(this.actual!)] : [])]
    const frenada = this.frenada ?? (c && !c.saltear && !c.vuelve ? { motivo: T.cortaste } : null)
    return { items: this.corre && !frenada ? conPrimera(items) : items, frenada }
  }

  /**
   * Terminó la que estaba bajando. `saltear`: la cortaste para seguir con la próxima. Cortada sin saltear, o con un problema
   * que frena, la tanda se para (las que faltan quedan en espera). Con un problema y temas sin bajar, la lista queda "frenada"
   * (sin terminar) aunque la tanda siga.
   */
  terminar(id: string, r: { resumen: ResumenLista; cortada: boolean; saltear?: boolean; problema?: { kind?: ProblemKind; text: string } | null }): EstadoTanda {
    const it = this.get(id)
    if (!it) return 'terminada'
    it.resumen = r.resumen
    it.problema = r.problema?.text ?? null
    // con un problema y temas sin bajar, se frenó sola aunque el problema no frene la tanda: no cuenta como terminada (05/12: tres
    // colas frenadas por la conexión quedaron en el historial como si nada, con casi mil temas sin bajar cada una)
    const quedaron = r.resumen.sinTerminar > 0 && !!r.problema
    it.estado = r.cortada ? 'cortada' : frenaLaTanda(r.problema?.kind) || quedaron ? 'frenada' : 'terminada'
    if (r.cortada && !r.saltear) { if (this.frenada?.sigue !== id) this.frenada = { motivo: T.cortaste } } // `sigue`: la paró cerrar la ventana (pausar)
    else if (frenaLaTanda(r.problema?.kind)) this.frenada = { motivo: r.problema!.text }
    return it.estado
  }

  /** Quedó frenada por la conexión y esa lista vuelve a probar sola: se anota, por si NAPIA se cierra antes (tanda-guardada.ts). */
  sigueSola(id: string, aviso: string) { if (this.frenada) { this.porQue = this.frenada.motivo; this.frenada = { motivo: `${this.porQue} ${aviso}`, sigue: id } } }
  /** El motivo del freno, sin el «Vuelvo a probar sola…». */
  private porQue = ''

  /** La paraste a mano mientras esperaba para probar de nuevo: sigue frenada, lo dice, y tampoco arranca sola al volver a abrir. */
  noSigueSola() { if (this.frenada?.sigue) this.frenada = { motivo: `${this.porQue} ${T.noSigue}`.trim() } }

  /**
   * Se cerró la ventana y NAPIA sigue en la bandeja, compartiendo: la que baja se para, pero no la cortaste. Queda anotada como la que
   * sigue, también en el disco (tanda-guardada.ts): al reabrir la ventana, o la próxima vez que se abra NAPIA, sigue donde quedó.
   */
  pausar(motivo: string) {
    // si la estabas cortando, esa no sigue: cortada, tampoco las demás; salteada, sigue la próxima. Entre una lista y otra, la próxima
    const c = this.cortando?.id === this.actual?.id ? this.cortando : null
    const it = !c ? this.actual ?? (this.corre && !this.frenada ? this.enEspera[0] : null) : !c.saltear ? null : this.enEspera[0] ?? (c.vuelve ? this.actual : null)
    if (it) { this.porQue = motivo; this.frenada = { motivo, sigue: it.id } }
  }
  /** ¿Hay una lista que paró al cerrar la ventana? (La frenada por la conexión también `sigue`, pero a su hora: reanudar.ts.) */
  get pausada() { const it = this.frenada?.sigue ? this.get(this.frenada.sigue) : null; return !!it && it.estado !== 'frenada' }

  /** Volver a arrancar después de un freno (las listas en espera siguen, y la que paró al cerrar la ventana). */
  seguir() { const s = this.frenada?.sigue; if (s && this.get(s)?.estado === 'cortada') this.deNuevo(s); this.frenada = null }

  /** Vuelve a poner en espera una lista que ya terminó (por ejemplo para bajar lo nuevo de la misma lista). */
  deNuevo(id: string) {
    const it = this.get(id)
    if (it && it.estado !== 'bajando' && it.estado !== 'espera') {
      // esa pasada ya quedó en el Historial, con lo que había llegado antes
      if (it.resumen && it.resumen.total > it.resumen.sinTerminar) delete it.retomada
      it.estado = 'espera'; it.resumen = null; it.problema = null
    }
  }

  /** Saca de la vista las que ya terminaron. */
  limpiar() { this.items = this.items.filter((i) => i.estado === 'espera' || i.estado === 'bajando') }
}

/** El orden de la tanda y lo que nadie tenía hace poco (orden-tanda.ts). */
export { archivoNadie, leerNadie, ordenarTanda, recordarNadie } from './orden-tanda'

// ---------- historial ----------

/** Cómo terminó una lista del historial (vive en shared: lo usa también la interfaz de NAPIA). */
export { comoTermino } from '@paila/shared/napia-fin'

const MAX_HISTORIAL = 300

/**
 * Que una vez no se pueda leer no es lo mismo que vacío: hasta el 23/12, con que fallara una vez, lo siguiente que se guardaba pisaba
 * todo lo de antes (E211). Cada cambio espera al lado si el archivo está tomado, y uno roto queda aparte (datos/archivo-cuidado.ts).
 */
type CambioHistorial = { suma: EntradaHistorial } | { saca: string } | { vacia: true }
const HISTORIAL: Definicion<EntradaHistorial[], CambioHistorial> = {
  que: 'historial', vacio: () => [], valido: Array.isArray,
  aplicar: (h, c) => {
    if ('suma' in c) return [c.suma, ...h.filter((x) => x.id !== c.suma.id)].slice(0, MAX_HISTORIAL)
    if ('saca' in c) return h.some((x) => x.id === c.saca) ? h.filter((x) => x.id !== c.saca) : h
    return []
  },
}

/** El historial, sin tocar nada (también lo mira PAILA: rastro-napia.ts). */
export const leerHistorial = (file: string): EntradaHistorial[] => verArchivo(file, HISTORIAL)

const cambiar = (file: string, c: CambioHistorial): EntradaHistorial[] => { const h = archivoCuidado(file, HISTORIAL); h.cambiar(c); return h.leer() }
/** El historial para la pantalla de NAPIA: si está tomado, lo último que se supo. */
export const historialDeNapia = (file: string): EntradaHistorial[] => archivoCuidado(file, HISTORIAL).leer()
/** Lo mismo para saber qué se avisó: null si está y no se dejó leer ni una vez. */
export const historialSabido = (file: string): EntradaHistorial[] | null => { const a = archivoCuidado(file, HISTORIAL), h = a.leer(); return a.sabido ? h : null }
/** Suma una entrada (la más nueva primero). Se queda con las últimas 300. */
export const sumarAlHistorial = (file: string, e: EntradaHistorial): EntradaHistorial[] => cambiar(file, { suma: e })
/** Saca una entrada del historial (no toca lo bajado). */
export const sacarDelHistorial = (file: string, id: string): EntradaHistorial[] => cambiar(file, { saca: id })
/** Borra todo el historial (el autor, 14/12: «todavía no hay botón para borrar todo el historial»). No toca lo bajado. */
export const vaciarHistorial = (file: string): EntradaHistorial[] => cambiar(file, { vacia: true })

/**
 * Lo que trajo la carpeta entera de un disco ya está en la lista aunque la bajada se haya cortado antes de que sockseek dijera «ya
 * estaba»: esos temas pasan de sin terminar a bajados, con su ruta (la del índice de la lista), y los que ya estaban de una vez
 * anterior, a «ya estaba». Uno por cada uno que llegó: con dos temas del mismo nombre y uno solo que llegó, el otro sigue sin terminar.
 * Cambia `tracks` y lo devuelve.
 */
export function conLaCarpeta(tracks: TrackProgress[], c: Pick<IntentoCarpeta, 'temas' | 'yaEstaban' | 'sinRevisar'> | null | undefined, indice: string): TrackProgress[] {
  const antes = [...(c?.yaEstaban ?? [])], llegaron = [...antes, ...(c?.temas ?? [])]
  if (!llegaron.length) return tracks
  const quedan = new Map<string, number>(), rutas = new Map<string, string>()
  for (const k of llegaron) quedan.set(k, (quedan.get(k) ?? 0) + 1)
  try { for (const r of parseIndex(fs.readFileSync(indice, 'utf8'))) if (r.path && (r.state === 'bajado' || r.state === 'yaEstaba')) rutas.set(claveTema(r), r.path) } catch { /* sin el índice: bajados, sin la ruta */ }
  const llego = (t: TrackProgress) => t.state === 'bajado' || t.state === 'yaEstaba'
  for (const t of tracks) if (llego(t)) quedan.set(claveTema(t), (quedan.get(claveTema(t)) ?? 0) - 1)
  for (const t of tracks) {
    const k = claveTema(t)
    if (t.sacado || llego(t) || t.state === 'noEncontrado' || t.state === 'fallo' || !((quedan.get(k) ?? 0) > 0)) continue
    quedan.set(k, quedan.get(k)! - 1)
    const i = antes.indexOf(k)
    if (i >= 0) antes.splice(i, 1)
    const sr = i >= 0 ? null : sinRevisarDe(c, k)
    Object.assign(t, { state: i >= 0 ? 'yaEstaba' : 'bajado', percent: 100, detail: null, path: rutas.get(k) ?? null, ...(sr ? { calidad: sr } : {}) })
  }
  return tracks
}

const enUso = (t: TrackProgress) => (t.calidad?.otraSinMirar == null ? {} : { aviso: fraseOtraSinMirar(t.calidad).trim() })

/**
 * La entrada del historial de una lista que terminó, se frenó o se cortó. null si no llegó a pasar nada (se cortó antes de empezar);
 * `deAntes`: lo que ya estaba en la carpeta y nunca se avisó (de-antes.ts). Con `intento` (sockseek llegó a buscar algo) queda aunque no haya traído ninguno (E208: lo que cortaste también se ve).
 */
export function entradaDe(it: TandaItem, tracks: TrackProgress[], inicio: string, fin: string, intento = false, deAntes?: DeAntes): EntradaHistorial | null {
  const r = it.resumen ?? resumir(tracks)
  if (r.total - r.sinTerminar === 0 && r.yaEnPaila === 0 && !(intento && r.total) && !deAntes?.temas.length) return null
  const estaban = tracks.filter((t) => t.state === 'yaEstaba' && yaLlego(t))
  const pedido = buscarPedido(it.list.tracks)
  const tema = (t: TrackProgress) => { const p = pedido(t), renglones = t.renglones ?? p?.renglones; return { artist: t.artist, title: t.title, ...(p?.origen ? { origen: p.origen } : {}), ...(renglones ? { renglones } : {}) } }
  return {
    id: `${it.id}-${Date.parse(inicio).toString(36)}`, tandaId: it.id, ...(it.list.de ? { de: it.list.de } : {}), lista: it.list.name, reintento: !!it.reintento, inicio, fin, carpeta: it.folder,
    total: r.total, bajados: r.bajados, yaEstaban: r.yaEstaban, yaEnPaila: r.yaEnPaila, noEncontrados: r.noEncontrados, noSePudieron: r.noSePudieron, sinTerminar: r.sinTerminar,
    descartados: r.descartados ?? 0, reemplazados: r.reemplazados ?? 0, soloFalsa: r.soloFalsa ?? 0, sinMejor: r.sinMejor ?? 0, sinRevisar: r.sinRevisar ?? 0,
    cortada: it.estado === 'cortada', frenada: it.estado === 'frenada', problema: it.problema,
    faltan: [
      ...tracks.filter((t) => (estadoDe(t) === 'noEncontrado' || estadoDe(t) === 'fallo') && !noSirvio(t)).map((t) => ({ ...tema(t), estado: estadoDe(t) as 'noEncontrado' | 'fallo', detalle: t.sinPasar ? TC.noPaso : t.detail, ...(sePuedeElegir(t) ? { elegir: true as const } : {}) })),
      ...tracks.filter(noSirvio).map((t) => (t.calidad?.estado === 'sinMejor'
        ? { ...tema(t), estado: 'sinMejor' as const, detalle: `${T.sinMejor}${t.calidad.motivo === 'otraVersion' ? T.yOtra(t.calidad.otra ?? '') : t.calidad.motivo === 'otraMezcla' && t.calidad.mezcla ? ` ${fraseMezcla(t.calidad.mezcla)}.` : ''}${fraseOtraSinMirar(t.calidad)}`, ...enUso(t) }
        : { ...tema(t), estado: 'soloFalsa' as const, detalle: t.calidad?.motivo === 'noEsMusica' ? detalleNoMusica() : t.calidad?.motivo === 'otraVersion' ? TC.soloOtra(t.calidad.otra ?? '') : T.soloFalsa, ...(t.calidad?.motivo ? { motivo: t.calidad.motivo } : {}), ...(sePuedeElegir(t) ? { elegir: true as const } : {}) })),
    ],
    llegaron: tracks.filter(llegoBien).map((t) => ({ ...tema(t), path: t.path, ...(t.calidad?.nota ? { nota: t.calidad.nota } : {}), ...(t.elegido ? { elegido: true as const } : {}) })),
    ...(estaban.length ? { estaban: estaban.map((t) => ({ ...tema(t), path: t.path })) } : {}),
    ...(!it.reintento && it.list.tracks.length ? { pedida: it.list.tracks.map((t, i) => ({ artist: t.artist, title: t.title, ...(t.renglones && t.renglones[0] !== i ? { renglones: t.renglones } : {}), ...(t.album ? { album: t.album } : {}), ...(t.duration ? { duration: t.duration } : {}) })) } : {}),
    ...(tracks.some((t) => t.sacado) ? { sacados: tracks.filter((t) => t.sacado).map(tema) } : {}),
    ...(deAntes?.temas.length ? { deAntes: deAntes.temas, ...(deAntes.porCorte ? { porCorte: true } : {}) } : {}),
    ...(r.paraEscuchar ? { paraEscuchar: tracks.filter(paraEscuchar).map((t) => ({ ...tema(t), path: t.path, detalle: t.calidad!.otraSinMirar == null ? t.calidad!.es : `${t.calidad!.es}.${fraseOtraSinMirar(t.calidad)}`, ...enUso(t) })) } : {}),
  }
}
