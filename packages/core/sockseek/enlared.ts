// NAPIA, «Ver qué hay en la red» (DECISIONES 12/12 L y 13/12): antes de bajar un tema, preguntarle a Soulseek quién lo comparte
// ahora, sin bajar nada. Acá, lo puro:
// - los argumentos de sockseek para solo buscar (`--print json-all`: imprime los resultados y termina) y leer lo que imprime como
//   un resumen: cuántas personas (la pantalla lo dice con barras; el número va en la ⓘ), cuántas con lugar libre y en qué calidades;
// - `ColaRed`, el orden de las consultas. Cada una es una entrada a Soulseek con la cuenta de la persona, así que: de a una; nunca
//   mientras NAPIA baja (la segunda entrada saca a la primera y cortaría la bajada: se puede dejar esperando a que termine); con
//   unos segundos entre una y otra (muchas entradas seguidas las frena el servidor: medido el 13/12); descontando cada una de las
//   34 búsquedas cada 220 s que deja Soulseek (presupuesto.ts, el mismo de las bajadas); y recordando lo que contestó la red un
//   rato, con la hora, porque cambia según quién esté conectado. Todo se puede cancelar.
// Correr sockseek es de apps/napia/electron/red.ts. Tests: tests/enlared.test.ts.
import type { CalidadRed, EnLaRed, FaseRed, RespuestaRed } from '@paila/shared/buscar'
import type { Presupuesto } from './presupuesto'
import { SEPARAR_BUSQUEDAS } from './args'
import { calidadArchivo, candidatosRed, type Candidato } from './mirado'

/** Solo buscar: lo escrito va como texto (`string`) y como un tema (`--song`: sin eso sockseek busca discos, y «Virus - Wadu
 * Wadu» contaba a todos los que tienen el disco, 42, en vez de los 5 que tienen el tema: medido el 13/12); sin barras de avance.
 * `repite` (sockseek 3.1.0-napia.9, config.ts aceptaRepetir): no sale pegada a otra búsqueda y, si mientras buscaba el freno
 * descartó respuestas y trajo pocas, busca otra vez (si no, una consulta al lado de una bajada podía decir «nadie lo tiene» en
 * falso: bajada real del 14/12). */
export const argsRed = (texto: string, repite = false) => [texto, '--input-type', 'string', '--song', '--print', 'json-all', '--no-progress', ...(repite ? SEPARAR_BUSQUEDAS : [])]

interface Archivo { Filename?: string; Bitrate?: number; BitDepth?: number }
/** Un resultado: de un tema trae `File`; de un disco (como buscaba antes), `Files`. */
interface Grupo { User?: { Username?: string; HasFreeUploadSlot?: boolean }; File?: Archivo; Files?: Archivo[] }

const ORDEN: CalidadRed[] = ['flac24', 'flac', 'mp3320', 'mp3', 'otro']

/** De cuántas personas a cuántas barras: 0 nadie · 1 una o dos · 2 unas pocas · 3 bastantes · 4 muchísimas. */
export const nivelRed = (personas: number): EnLaRed['nivel'] => (personas <= 0 ? 0 : personas <= 2 ? 1 : personas <= 9 ? 2 : personas <= 39 ? 3 : 4)

/** Lo que imprimió sockseek, resumido. `null`: no imprimió resultados (no pudo entrar a Soulseek, o no era eso). */
export function leerRed(salida: string, cuando = 0): EnLaRed | null {
  const desde = salida.indexOf('[')
  if (desde < 0) return null
  let grupos: Grupo[]
  try { grupos = JSON.parse(salida.slice(desde, salida.lastIndexOf(']') + 1)) as Grupo[] } catch { return null }
  if (!Array.isArray(grupos)) return null
  const personas = new Set<string>(), conLugar = new Set<string>(), hay = new Set<CalidadRed>()
  for (const g of grupos) {
    const cs = [...(g.File ? [g.File] : []), ...(g.Files ?? [])].map(calidadArchivo).filter((c): c is CalidadRed => !!c)
    const quien = g.User?.Username
    if (!cs.length || !quien) continue // una carpeta sin audio (tapas, letras) no cuenta
    personas.add(quien)
    if (g.User?.HasFreeUploadSlot) conLugar.add(quien)
    for (const c of cs) hay.add(c)
  }
  return { personas: personas.size, conLugar: conLugar.size, nivel: nivelRed(personas.size), calidades: ORDEN.filter((c) => hay.has(c)), cuando }
}

export interface DepsRed {
  ahora: () => number
  /** Espera cancelable (rechaza si se corta). */
  dormir: (ms: number, corte: AbortSignal) => Promise<void>
  /** Corre sockseek solo para buscar y devuelve lo que imprimió ('' si no anduvo). Al cortar, lo mata. */
  correr: (texto: string, corte: AbortSignal) => Promise<string>
  /** `bajando`: hay un sockseek de NAPIA andando. */
  estado: () => 'listo' | 'bajando' | 'sinSockseek' | 'sinCuenta'
  presupuesto: Presupuesto
  /** En qué anda la consulta de ese texto, para la pantalla. */
  avisar: (texto: string, fase: FaseRed) => void
  /** Entre el final de una consulta y el principio de la otra (ms), cada cuánto se mira si terminó la bajada, y cuánto vale una respuesta. */
  entre?: number
  mirarCada?: number
  vale?: number
}
export interface PedidoRed { deNuevo?: boolean; esperarBajada?: boolean }

const clave = (texto: string) => texto.trim().toLowerCase()

export class ColaRed {
  private fila: Promise<unknown> = Promise.resolve()
  private enFila = 0
  private ultima = -Infinity
  private sabidas = new Map<string, EnLaRed>()
  /** Los archivos que trajo cada consulta (mirado.ts: «bajar lo ya mirado»). */
  private archivos = new Map<string, Candidato[]>()
  private pedidas = new Map<string, { promesa: Promise<RespuestaRed>; corte: AbortController }>()
  constructor(private d: DepsRed) {}

  /** Lo que ya se sabe de ese texto, si todavía vale. */
  sabida(texto: string): EnLaRed | null {
    const r = this.sabidas.get(clave(texto))
    return r && this.d.ahora() - r.cuando < (this.d.vale ?? 10 * 60_000) ? r : null
  }

  /** Los archivos que se vieron de ese texto, si la consulta todavía vale (10 minutos). */
  candidatos(texto: string): Candidato[] {
    return this.sabida(texto) ? this.archivos.get(clave(texto)) ?? [] : []
  }

  ver(texto: string, o: PedidoRed = {}): Promise<RespuestaRed> {
    const k = clave(texto)
    if (!k) return Promise.resolve({ error: 'sinRespuesta' })
    const ya = !o.deNuevo && this.sabida(texto)
    if (ya) return Promise.resolve(ya)
    const pedida = this.pedidas.get(k)
    if (pedida) return pedida.promesa
    // lo que se puede decir ya, sin hacer fila
    const e = this.d.estado()
    if (e === 'sinSockseek' || e === 'sinCuenta') return Promise.resolve({ error: e })
    if (e === 'bajando' && !o.esperarBajada) return Promise.resolve({ error: 'ocupado' })
    const corte = new AbortController()
    if (this.enFila > 0) this.d.avisar(texto, { fase: 'cola' })
    this.enFila++
    const una = () => this.una(texto, k, o, corte.signal).catch((): RespuestaRed => ({ error: corte.signal.aborted ? 'cancelada' : 'sinRespuesta' }))
    const promesa = this.fila.then(una, una).finally(() => { this.enFila--; this.pedidas.delete(k) })
    this.fila = promesa
    this.pedidas.set(k, { promesa, corte })
    return promesa
  }

  cancelar(texto: string) { this.pedidas.get(clave(texto))?.corte.abort() }
  cancelarTodo() { for (const p of this.pedidas.values()) p.corte.abort() }

  private async una(texto: string, k: string, o: PedidoRed, corte: AbortSignal): Promise<RespuestaRed> {
    const { d } = this, cortada = (): RespuestaRed => ({ error: 'cancelada' })
    for (;;) {
      if (corte.aborted) return cortada()
      const e = d.estado()
      if (e === 'sinSockseek' || e === 'sinCuenta') return { error: e }
      if (e === 'bajando') {
        if (!o.esperarBajada) return { error: 'ocupado' }
        d.avisar(texto, { fase: 'bajando' })
        await d.dormir(d.mirarCada ?? 2000, corte)
        continue
      }
      const pausa = this.ultima + (d.entre ?? 8000) - d.ahora()
      if (pausa > 0) { d.avisar(texto, { fase: 'pausa', hasta: d.ahora() + pausa }); await d.dormir(pausa, corte); continue }
      const cupo = d.presupuesto.paraCorrida(d.ahora(), 1).espera
      if (cupo > 0) { d.avisar(texto, { fase: 'cupo', hasta: d.ahora() + cupo }); await d.dormir(cupo, corte); continue }
      break
    }
    d.avisar(texto, { fase: 'buscando', desde: d.ahora() })
    d.presupuesto.anotar(d.ahora())
    let salida = ''
    try { salida = await d.correr(texto, corte) } finally { this.ultima = d.ahora() }
    if (corte.aborted) return cortada()
    const r = leerRed(salida, d.ahora())
    if (!r) return { error: 'sinRespuesta' }
    this.sabidas.set(k, r)
    this.archivos.set(k, candidatosRed(salida))
    return r
  }
}
