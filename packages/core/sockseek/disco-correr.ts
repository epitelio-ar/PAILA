// "Un disco", el primer intento (DECISIONES 07/11): la carpeta entera de una sola persona. sockseek busca el disco y baja la carpeta que
// tiene la cantidad exacta de temas de la edición elegida (disco.ts, filaCarpeta). Lo que llega pasa por el control de calidad de
// siempre (lo trucho va a <lista>/descartados) y por los nombres de la lista; lo bueno queda en la carpeta "Artista - Disco" y se anota
// en el índice de la lista: después NAPIA baja tema por tema solo lo que falta (sockseek saltea lo anotado). Se prueba con el sockseek
// de mentira (tests/napia-disco.test.ts). Mientras baja (E177, 22/12) cuenta por qué archivo va y cuánto del disco entero (disco-avance.ts),
// qué tema es cada archivo que llega (`enVivo`), y al terminar de bajar, la revisión tema por tema; todo queda en el registro (`registro`).
// Cada archivo de la carpeta es un renglón propio del avance, por su ruta (progress-carpeta.ts): dos mezclas del mismo título no se pisan,
// y si sockseek deja una carpeta y baja otra (de otra persona o de la misma), el avance vuelve a empezar y se dice (`otra`).
// Si empezó a llegar y deja de avanzar, se corta y se guarda lo que ya estaba entero (carpeta-quieta.ts, E203).
// De cada disco, salga bien o mal, sale un apunte con la causa, los MB y el tiempo (`anotar`; apuntes-carpeta.ts, E203).
import fs from 'node:fs'
import path from 'node:path'
import { rutasTrabajo, yaEntregados } from './carpetas'
import { apartarTrucho, entregarEnLista } from './entregas'
import { confirmarConCalma } from './indice-anotar'
import { emparejar, filaCarpeta, nombreDisco } from './disco'
import { otrosNombres, type PedidoCarpeta } from './disco-pedido'
import { alFrenar, apunteDe, cuentaNueva, type ApunteCarpeta, type ComoTermino, type CuentaCarpeta } from './apuntes-carpeta'
import { audios, CARPETA_QUIETA_MS, LoEntero, sacar, VigiaQuieta } from './carpeta-quieta'
import { archivosDeCarpeta, avanceDeDisco, claveTema, LoQueBaja, paresVivos, temasVivos, type TemaVivo } from './disco-avance'
import type { EventoIntento } from './intento'
import { mirar } from './noesmusica'
import { ArchivosCarpeta } from './progress-carpeta'
import type { NapiaList, IntentoCarpeta, TemaDisco, FaseCarpeta, RunStatus, TrackProgress } from '@paila/shared/napia'

export * from './disco-pedido'

export interface CorridaCarpeta { done: Promise<{ cancelled: boolean }>; cancel: () => Promise<unknown>
  /** El Progress de la corrida (run.ts): se le enchufa el lector de la carpeta, que reconoce cada archivo por su ruta (progress-carpeta.ts), y quien escucha los archivos que fallan. */
  progress?: { carpeta: ArchivosCarpeta | null; alEvento?: ((e: EventoIntento) => void) | null } }

export interface CarpetaDeps {
  /** La carpeta de datos de NAPIA (ahí trabaja sockseek). */
  datos: string
  /** Dónde queda la lista ("Música\NAPIA\Plan B - Love and Sex"). */
  carpeta: string
  /**
   * Corre sockseek con ese CSV, esa carpeta de trabajo y ese índice (en la app: los argumentos de siempre más ARGS_CARPETA).
   * `avance`: cada vez que sockseek cuenta algo, sus temas y su problema (el Progress de la corrida), para decir en qué está.
   */
  correr: (csv: string, trabajo: string, indice: string, avance?: (p: AvanceCarpeta) => void) => CorridaCarpeta
  /**
   * La revisión de la calidad (null: sin ffmpeg, pasa sin revisar). `motivo`: por qué es trucho, o null si sirve. Si falla, como en una
   * lista (noesmusica.ts, `mirar`): con `NoEsMusica` se aparta igual; si no se llegó al archivo se vuelve a mirar; y si no se pudo, llega
   * «sin revisar» y se dice por qué (`IntentoCarpeta.sinRevisar`). Hasta el 25/12 una revisión que fallaba contaba como «llegó» (E211).
   */
  revisar?: ((archivo: string) => Promise<{ motivo: string | null }>) | null
  /** Cuánto se espera para volver a mirar un archivo al que no se llegó (ESPERA_MIRAR; los tests lo achican). */
  esperaMirar?: number
  /** El nombre con que llega (los tags de la lista): core/sockseek/nombres.ts. */
  arreglar?: (pedido: { artist: string; title: string }, archivo: string) => Promise<string | null>
  /** Cortar: si vuelve true, no sigue. */
  cortado?: () => boolean
  /** Lo que se va viendo ("Buscando la carpeta entera…", "3 de 12 llegaron"). */
  onCambio?: (i: IntentoCarpeta) => void
  /** Cuánto se espera a que alguien empiece a mandar la carpeta (ESPERA_CARPETA_MS; los tests lo achican). */
  esperaMs?: number
  /** Cuánto se espera sin que llegue nada, una vez que empezó (CARPETA_QUIETA_MS). */
  quietaMs?: number
  /**
   * Cómo va cada tema de la carpeta que baja ahora: una función para preguntarlo cuando haga falta (está llegando, ya bajó y falta
   * revisarlo, o se revisó y era trucho); null cuando ese intento terminó. Lo que llegó bien ya está en `IntentoCarpeta.temas`.
   */
  enVivo?: (ver: (() => TemaVivo[]) | null) => void
  /** Lo que pasa en esta etapa, para el registro de bajadas (registro-flujo.ts): cada intento, cada cambio de fase, cada tema revisado. */
  registro?: (que: string, datos?: Record<string, unknown>) => void
  /** Cómo salió cada disco, bien o mal (apuntes-carpeta.ts). `codigo`: el código de una persona, para no escribir su nombre. */
  anotar?: (a: ApunteCarpeta) => void
  codigo?: (usuario: string) => string | null
}

/**
 * Cuánto se espera a que alguien empiece a mandar la carpeta entera. Pasado eso, se deja y la lista sigue tema por tema (el autor,
 * 15/12: «se clava en uno o dos»: era la cola de quien tenía el disco, 21.747 antes, y en los tropiezos del 14 y 15/12 la carpeta
 * entera no trajo nada ni una vez). Buscar y que empiece a llegar, cuando hay alguien libre, tarda menos de un minuto.
 */
export const ESPERA_CARPETA_MS = 120_000
/** En una lista común, después de tantos discos seguidos sin que llegue nada, el resto va directo tema por tema. */
export const CARPETAS_SIN_SUERTE = 2

/** Lo que cuenta la corrida de sockseek de la carpeta (su Progress). */
export interface AvanceCarpeta { tracks: TrackProgress[]; problem: RunStatus['problem'] }

/**
 * En qué está el intento de la carpeta, por lo que contó sockseek (el autor, 14/12: «se clava la búsqueda por uno o dos
 * minutos»: era la cola del único que tenía el disco, sin nada en pantalla). Puro.
 * Bajando (E177, 22/12): por qué archivo va y cuánto del disco ENTERO (antes era el porcentaje del archivo que llegaba: iba de 0 a
 * 100 y volvía, una vez por tema), y una vez que llegó algo no vuelve a «conectando…» entre un archivo y el siguiente.
 * `cantidad`: cuántos archivos se pidieron; un número es el total de la carpeta, «5+» es solo un mínimo (no se sabe el total).
 */
export function faseDeCorrida(p: AvanceCarpeta | null, artista: string, otroNombre: boolean, cantidad?: number | string): FaseCarpeta {
  const bajando = p?.tracks.filter((t) => t.state === 'bajando') ?? []
  const a = avanceDeDisco(archivosDeCarpeta(p?.tracks ?? []), typeof cantidad === 'number' ? cantidad : null)
  if (a.empezo) {
    if (a.de != null) return { tipo: 'bajando', archivos: a.aLaVez, porcentaje: a.porcentaje ?? 0, va: a.va, de: a.de }
    // no se sabe cuántos archivos tiene la carpeta: el porcentaje es solo de lo que está llegando ahora
    const conBytes = bajando.filter((t) => (t.bytes ?? 0) > 0)
    const total = conBytes.reduce((s, t) => s + (t.total ?? 0), 0), van = conBytes.reduce((s, t) => s + (t.bytes ?? 0), 0)
    return { tipo: 'bajando', archivos: a.aLaVez, porcentaje: total ? Math.min(100, Math.round((van / total) * 100)) : 0, va: a.va, de: null }
  }
  if (bajando.length) {
    const an = bajando.find((t) => t.anuncio)?.anuncio
    // ya pidió los archivos (todos juntos) y ninguno empezó a llegar: esperan en la cola de quien los comparte
    return { tipo: 'enCola', cola: an?.libre === false && an.cola ? an.cola : null, ...(a.pedidos ? { archivos: a.pedidos } : {}) }
  }
  if (p?.problem?.kind === 'pausaBusquedas') return { tipo: 'turno' }
  return { tipo: 'buscando', artista, otroNombre }
}
const igual = (a: FaseCarpeta | null | undefined, b: FaseCarpeta) => JSON.stringify(a) === JSON.stringify(b)

/** El primer intento de un disco. Devuelve cuántos llegaron bien y cuántos truchos, de cuántos tiene la edición. */
export async function bajarCarpetaEntera(list: NapiaList, d: CarpetaDeps): Promise<IntentoCarpeta> {
  const disco = list.disco!
  const oficial: TemaDisco[] = list.tracks.map((t, i) => ({ n: i + 1, artist: t.artist, title: t.title, duration: t.duration }))
  const intento: IntentoCarpeta = { llegaron: 0, truchos: 0, de: oficial.length }
  d.onCambio?.(intento)
  await unaCarpeta(list.name, { artista: disco.artista, titulo: disco.titulo, temas: oficial, cantidad: oficial.length, otros: otrosNombres(disco.artista, disco.escrito) }, d, intento)
  return intento
}

/** El primer intento de una lista común: la carpeta entera de cada disco del que se piden varios temas (ver `discosDeLista`). */
export async function bajarCarpetasDeLista(list: NapiaList, discos: PedidoCarpeta[], d: CarpetaDeps): Promise<IntentoCarpeta> {
  const intento: IntentoCarpeta = { llegaron: 0, truchos: 0, de: discos.reduce((a, g) => a + g.temas.length, 0) }
  d.onCambio?.(intento)
  let seguidas = 0
  for (const g of discos) {
    if (d.cortado?.() || seguidas >= CARPETAS_SIN_SUERTE) break
    const antes = intento.llegaron
    if (await unaCarpeta(list.name, g, d, intento)) seguidas = intento.llegaron > antes ? 0 : seguidas + 1
  }
  return intento
}

/** false: no hizo falta pedirla (todos sus temas ya estaban en la lista). */
async function unaCarpeta(lista: string, g: PedidoCarpeta, d: CarpetaDeps, intento: IntentoCarpeta): Promise<boolean> {
  // lo que ya se había entregado (la cortaste y la retomaste) no se entrega de nuevo; si estaba todo, ni se busca
  await confirmarConCalma(rutasTrabajo(d.datos, lista).indice)
  const ya = yaEntregados(rutasTrabajo(d.datos, lista).indice, g.temas, g.titulo), pedidos = g.temas.length - ya.size
  if (ya.size) {
    intento.de -= ya.size; intento.yaEstaban = [...(intento.yaEstaban ?? []), ...g.temas.filter((t) => ya.has(t.n)).map(claveTema)]
    d.registro?.('carpetaYa', { disco: `${g.artista} - ${g.titulo}`, estaban: ya.size, faltan: pedidos }); d.onCambio?.({ ...intento })
  }
  if (!pedidos) return false
  // con el nombre oficial primero; si no llegó nada, con los otros ("Alma fuerte" → "Almafuerte"; el seudónimo o el nombre de siempre)
  // si con un nombre la encontró pero no llegó (la cola de quien la tiene, sin conexión), otro nombre es la misma búsqueda de nuevo:
  // con «Los Gardelitos» y «LosGardelitos» eran dos vueltas de la misma cola (14/12)
  const nombres = [g.artista, ...(g.otros ?? [])]
  const cuenta = cuentaNueva(), t0 = Date.now(), { llegaron, truchos } = intento
  let como: ComoTermino = 'error'
  try {
    for (const [i, artista] of nombres.entries()) {
      como = 'error'; cuenta.nombres++ // si se rompe en el medio, es un error
      como = await unNombre(lista, { ...g, artista }, d, intento, cuenta, ya, i > 0)
      if (como !== 'vacia' || d.cortado?.()) return true
    }
    return true
  } catch (e) {
    cuenta.roto = (e as NodeJS.ErrnoException)?.code ?? (e as Error)?.name ?? 'error' // el mensaje puede traer una ruta: no va
    throw e
  } finally {
    if (como === 'quieta' && intento.llegaron - llegaron < pedidos) intento.frenadas = (intento.frenadas ?? 0) + 1
    delete intento.fase; d.onCambio?.({ ...intento })
    d.anotar?.(apunteDe(`${g.artista} - ${g.titulo}`, d.cortado?.() ? 'cortada' : como, cuenta, { pedidos, llegaron: intento.llegaron - llegaron, truchos: intento.truchos - truchos, ms: Date.now() - t0 }, d.codigo))
  }
}

async function unNombre(lista: string, g: PedidoCarpeta, d: CarpetaDeps, intento: IntentoCarpeta, cuenta: CuentaCarpeta, ya: Set<number>, otroNombre = false): Promise<Exclude<ComoTermino, 'error'>> {
  const nombre = `${nombreDisco(g.artista, g.titulo)} - carpeta entera`
  const rt = rutasTrabajo(d.datos, nombre)
  fs.mkdirSync(rt.carpeta, { recursive: true }); fs.mkdirSync(path.dirname(rt.indice), { recursive: true })
  const csv = path.join(d.datos, 'listas', `${nombre}.csv`)
  fs.mkdirSync(path.dirname(csv), { recursive: true })
  fs.writeFileSync(csv, filaCarpeta(g.artista, g.titulo, g.cantidad))
  let encontrada = false, empezo = false, tarde = false, quieta = false
  const vigia = new VigiaQuieta(d.quietaMs ?? CARPETA_QUIETA_MS), entero = new LoEntero(rt.carpeta)
  // lo último que contó sockseek, el emparejado del final (con los archivos de verdad) y qué temas ya se revisaron (true: llegó)
  let visto: AvanceCarpeta | null = null, problema: AvanceCarpeta['problem'] = null, pares: Map<number, string> | null = null, tope = 0, vaTope = 0, carpetas = 0
  let mirando = 0 // el número del tema que se revisa ahora
  const revisados = new Map<number, boolean>(), lector = new ArchivosCarpeta(), baja = new LoQueBaja(), yaBajado = cuenta.bytes
  /** Los temas que se vieron «bajados» mientras bajaba (por el nombre del archivo en la compu del otro) y al final no se reconocieron entre los archivos de verdad. */
  let vistosBajar = new Set<number>()
  const poner = (f: FaseCarpeta) => {
    if (igual(intento.fase, f)) return
    if (f.tipo !== intento.fase?.tipo) d.registro?.('carpetaFase', { fase: f.tipo, ...(f.tipo === 'enCola' ? { cola: f.cola } : {}) })
    intento.fase = f; d.onCambio?.({ ...intento })
  }
  const fase = (p: AvanceCarpeta | null) => {
    visto = p
    if (p?.problem && p.problem !== problema) { problema = p.problem; cuenta.problema = cuenta.hubo = problema.kind }
    if (baja.mirar(p?.tracks ?? [])) { vigia.llego(); cuenta.problema = null } // después del problema llegó algo: no fue eso
    cuenta.bytes = yaBajado + baja.bytes
    for (const t of p?.tracks ?? []) if (t.fuente) cuenta.personas.add(t.fuente)
    if (p?.tracks.some((t) => t.fuente || t.state === 'bajando')) encontrada = true
    let f = faseDeCorrida(p, g.artista, otroNombre, g.cantidad)
    // sockseek dejó una carpeta (falló un archivo) y empezó con otra, de otra persona o de la misma: el avance es el de la nueva, desde cero
    if (lector.carpetas !== carpetas) {
      if (carpetas) d.registro?.('carpetaOtra', { carpeta: lector.carpetas, de: p?.tracks.find((t) => t.fuente)?.fuente ?? null, otra: lector.cambio })
      carpetas = lector.carpetas; tope = 0; vaTope = 0
    }
    if (carpetas > 1 && lector.cambio && (f.tipo === 'bajando' || f.tipo === 'enCola')) f = { ...f, otra: lector.cambio }
    if (f.tipo === 'bajando') {
      empezo = true
      // ni el número de archivo ni el porcentaje del disco retroceden (un archivo que falla y se pide de nuevo no los baja)
      vaTope = Math.max(vaTope, f.va ?? 0)
      if (f.de != null) tope = Math.max(tope, f.porcentaje)
      f = { ...f, va: vaTope, ...(f.de != null ? { porcentaje: tope } : {}), ...(vigia.haceRato ? { quieta: true } : {}) }
    }
    cuenta.fase = f; poner(f)
  }
  // mientras se busca, todos los del disco; mientras baja, por lo que cuenta sockseek; ya bajada, por los archivos de verdad: lo que falta revisar y lo que salió trucho
  const enVivo = (): TemaVivo[] => {
    if (!pares && intento.fase?.tipo === 'buscando') return g.temas.filter((t) => !ya.has(t.n)).map((t) => ({ clave: claveTema(t), estado: 'buscando' }))
    if (!pares) return temasVivos(g.temas, archivosDeCarpeta(visto?.tracks ?? []), g.artista, g.titulo, ya)
    const out: TemaVivo[] = []
    for (const tema of g.temas.filter((t) => !ya.has(t.n))) {
      const r = revisados.get(tema.n)
      if (r === false) out.push({ clave: claveTema(tema), estado: 'trucho' })
      else if (r === undefined && pares.has(tema.n)) out.push({ clave: claveTema(tema), estado: tema.n === mirando ? 'revisando' : 'faltaRevisar' })
      else if (r === undefined && vistosBajar.has(tema.n)) out.push({ clave: claveTema(tema), estado: 'sinTema' })
    }
    return out
  }
  const t0 = Date.now()
  const termina = <R extends string>(como: R, mas: Record<string, unknown> = {}): R => {
    d.registro?.('carpetaFin', { como, ms: Date.now() - t0, llegaron: intento.llegaron, truchos: intento.truchos, de: intento.de, ...mas }); return como
  }
  d.registro?.('carpeta', { disco: `${g.artista} - ${g.titulo}`, temas: g.temas.length, cantidad: g.cantidad, otroNombre })
  d.enVivo?.(enVivo)
  fase(null)
  const r = d.correr(csv, rt.trabajo, rt.indice, fase)
  if (r.progress) { // antes del primer aviso (sockseek recién arranca)
    r.progress.carpeta = lector
    r.progress.alEvento = (e) => { if (e.tipo === 'fallo') { cuenta.fallo = { error: e.error, mensaje: e.mensaje, empezado: (e.tema.bytes ?? 0) > 0 }; cuenta.problema = null } }
  }
  // si en ESPERA_CARPETA_MS nadie empezó a mandarla (la cola de quien la tiene, el turno para buscar), se deja: sigue tema por tema
  const reloj = setTimeout(() => { if (!empezo) { tarde = true; void r.cancel() } }, d.esperaMs ?? ESPERA_CARPETA_MS)
  // y si ya empezó pero hace rato que no llega nada (también si sockseek pasó a otra carpeta que no arranca), se corta: queda lo entero
  vigia.mirar(() => empezo, () => fase(visto), () => { quieta = true; alFrenar(cuenta, visto?.tracks ?? []); void r.cancel() })
  const fin = await r.done.finally(() => { clearTimeout(reloj); vigia.soltar() })
  const frenada = quieta && !d.cortado?.()
  try {
    if (tarde && !d.cortado?.()) { await sacar([rt.carpeta, rt.indice, csv]); return termina('tarde') }
    if (!frenada && (fin.cancelled || d.cortado?.())) return termina('cortada')
    let llegados = frenada ? await entero.alCortar((visto as AvanceCarpeta | null)?.tracks ?? []) : audios(rt.carpeta)
    // sockseek la dejó por un archivo que no llegó y no hubo otra: lo que ya había bajado entero lo apartó, y sirve igual
    const dejada = !frenada && !llegados.length && (llegados = entero.apartado()).length > 0
    if (!llegados.length && !frenada && !encontrada) cuenta.motivos.push(lector.motivo)
    if (!llegados.length) return termina(frenada ? 'quieta' : encontrada ? 'encontrada' : 'vacia')
    // lo que la pantalla mostraba como «bajado, falta revisar» justo antes de mirar los archivos de verdad: si alguno de esos temas
    // no se reconoce ahora, se dice (antes volvía a «por bajar» sin una palabra)
    const antes = paresVivos(g.temas, archivosDeCarpeta((visto as AvanceCarpeta | null)?.tracks ?? []), g.artista, g.titulo)
    const emparejados = pares = emparejar(g.temas, llegados, g.artista, g.titulo)
    vistosBajar = new Set([...antes].filter(([n, a]) => a.estado === 'bajado' && !emparejados.has(n) && !ya.has(n)).map(([n]) => n))
    if (vistosBajar.size) { intento.sinReconocer = (intento.sinReconocer ?? 0) + vistosBajar.size; d.onCambio?.({ ...intento }) }
    const usados = new Set(emparejados.values())
    entero.anotar(usados); cuenta.sobraron = llegados.length - emparejados.size
    // al índice de la lista, cada tema apenas se entrega: tema por tema, sockseek saltea lo que ya llegó, también si algo se rompe después
    const entrega = (tema: TemaDisco, a: string, como?: string | null) => entregarEnLista(rutasTrabajo(d.datos, lista).indice, { artist: tema.artist, title: tema.title, album: g.titulo, duration: tema.duration }, a, d.carpeta, como)
    // sockseek lo movió y no apareció más: ese tema se busca suelto, el disco sigue
    const perdido = (tema: TemaDisco) => { emparejados.delete(tema.n); cuenta.perdidos++; intento.perdidos = (intento.perdidos ?? 0) + 1; d.registro?.('carpetaTema', { tema: `${tema.artist} - ${tema.title}`, como: 'perdido' }); d.onCambio?.({ ...intento }) }
    // ya bajó: ahora se revisa cada tema y se pasa a la lista, de a uno (recién ahí «llegó»)
    const suyos = g.temas.filter((t) => !ya.has(t.n)), aRevisar = suyos.filter((t) => emparejados.has(t.n)).length
    let va = 0
    for (const tema of suyos) {
      const f = emparejados.get(tema.n)
      if (!f || d.cortado?.()) continue
      mirando = tema.n; poner({ tipo: 'revisando', va: ++va, de: aRevisar })
      const desde = Date.now(), nombre = `${tema.artist} - ${tema.title}`
      const rev = await entero.con(f, async (a) => {
        if (!d.revisar) return { motivo: null, fallo: null }
        const m = await mirar(() => d.revisar!(a), d.esperaMirar)
        return { motivo: m.noEsMusica ? 'noEsMusica' : m.r?.motivo ?? null, fallo: m.fallo }
      })
      if (!rev) { perdido(tema); continue }
      if (rev.r.motivo) {
        if (!await entero.con(f, (a) => apartarTrucho(a, d.carpeta), true)) { perdido(tema); continue }
        intento.truchos++; revisados.set(tema.n, false)
        d.registro?.('carpetaTema', { tema: nombre, como: 'trucho', motivo: rev.r.motivo, ms: Date.now() - desde }); d.onCambio?.({ ...intento }); continue
      }
      const como = d.arreglar ? await entero.con(f, (a) => d.arreglar!(tema, a).catch(() => null)) : null
      const queda = await entero.con(f, (a) => entrega(tema, a, como?.r), true)
      if (!queda) { perdido(tema); continue }
      intento.llegaron++; intento.temas = [...(intento.temas ?? []), claveTema(tema)]; revisados.set(tema.n, true)
      if (rev.r.fallo) intento.sinRevisar = { ...intento.sinRevisar, [claveTema(tema)]: rev.r.fallo }
      d.registro?.('carpetaTema', { tema: nombre, como: rev.r.fallo ? 'sinRevisar' : 'llego', ms: Date.now() - desde }); d.onCambio?.({ ...intento })
    }
    // los archivos de audio que no eran ningún tema de la lista (un bonus, o un título que no se pudo emparejar): para medirlo después
    const sinTema = llegados.filter((f) => !usados.has(f)).map((f) => path.basename(f))
    const sinReconocer = g.temas.filter((t) => vistosBajar.has(t.n)).map((t) => t.title)
    return termina(frenada ? 'quieta' : dejada ? 'dejada' : 'llego', { archivos: llegados.length, emparejados: emparejados.size, sinTema: sinTema.slice(0, 12), ...(sinReconocer.length ? { sinReconocer: sinReconocer.slice(0, 12) } : {}) })
  } finally {
    d.enVivo?.(null)
    // lo que sobró de la carpeta (bonus, tapas, lo que no se pareció a ningún tema) y el pedido: fuera, era solo para este intento
    if (!fin.cancelled || (frenada && !d.cortado?.())) await sacar([rt.carpeta, rt.indice, csv])
  }
}
