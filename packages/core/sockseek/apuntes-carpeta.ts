// NAPIA: un apunte por cada intento de bajar la carpeta entera de un disco (E203, 23/12), TAMBIÉN de los que salen bien: hasta la
// 1.1.13 solo quedaban los fracasos, sin la causa, y no se podía contestar cuántas veces anda. Va en <datos de NAPIA>/carpetas-enteras.jsonl,
// un renglón JSON por disco, aparte de registro-bajadas (que guarda 40 archivos y se come lo viejo): acá quedan los últimos MAX_APUNTES.
// Lleva el disco, de dónde salió el pedido, cuántos temas se pidieron, llegaron o eran truchos, los MB que bajaron, los segundos y por
// qué no llegó completa. **Sin nombres ni rutas de nadie:** cada persona es un código con la sal de esta compu, el mismo de apuntes.ts.
// Lo arma disco-correr.ts, lo guarda apps/napia/electron/disco.ts y lo cuenta `npm run flujo`. Tests: tests/napia-carpeta-apuntes.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { esCola } from './busqueda-valida'
import { falloDe } from './intento'
import type { FaseCarpeta, NapiaList, ProblemKind, TrackProgress } from '@paila/shared/napia'

export const MAX_APUNTES = 500
export const archivoApuntes = (datos: string) => path.join(datos, 'carpetas-enteras.jsonl')

/** Por qué una carpeta no llegó completa (en palabras, para `npm run flujo`). */
export const CAUSAS = {
  nadie: 'nadie la comparte (la búsqueda terminó bien y volvió vacía)',
  noAsi: 'alguien la comparte, pero no así (otra calidad u otra cantidad de temas)',
  noSeSabe: 'no apareció, y no se sabe si nadie la tiene o la búsqueda no llegó entera',
  noEmpezo: 'se cortó por tiempo: nadie empezó a mandarla',
  dejoDeAvanzar: 'se cortó por tiempo: un archivo quedó a la mitad y dejó de avanzar',
  noSiguio: 'se cortó por tiempo: mandó una parte y no empezó lo que seguía (su cola, o no contestaba)',
  sinConexion: 'el otro se desconectó o no se pudo conectar',
  rechazo: 'quien la tiene no la quiso mandar',
  seCorto: 'se cortó mientras la mandaba',
  faltaronTemas: 'la carpeta no traía todos los temas pedidos',
  sinReconocer: 'faltaron temas, y trajo archivos que NAPIA no reconoció (puede ser un nombre distinto o un tema de más)',
  noAparecio: 'trajo los temas, pero alguno no apareció al ir a guardarlo',
  truchos: 'llegaron temas truchos',
  error: 'un error (de la cuenta, de Soulseek o de NAPIA)',
  laCortaste: 'la cortaste o la salteaste',
} as const
export type CausaCarpeta = keyof typeof CAUSAS

/**
 * Cómo terminó una corrida de la carpeta (disco-correr.ts, unNombre). «quieta»: NAPIA la cortó porque dejó de avanzar; «dejada»: la dejó
 * sockseek por un archivo que no llegó, y quedó lo que ya estaba entero; «error»: se rompió antes de terminar.
 */
export type ComoTermino = 'cortada' | 'vacia' | 'encontrada' | 'llego' | 'tarde' | 'quieta' | 'dejada' | 'error'

/** Lo que se va juntando mientras corre (los nombres de las personas quedan en la memoria: al apunte van como código). */
export interface CuentaCarpeta {
  nombres: number; bytes: number; personas: Set<string>
  /** El último intento de archivo que falló (`empezado`: ya había llegado algo de ese archivo), la última fase y el código del error si se rompió. */
  fallo: { error: string; mensaje: string; empezado?: boolean } | null; fase: FaseCarpeta | null; roto: string | null
  /** El problema que dijo sockseek, mientras después no llegue ni falle ningún archivo; y el último que hubo, aunque se haya pasado. */
  problema: ProblemKind | null; hubo: ProblemKind | null
  /** Por cada nombre buscado que volvió vacío, qué dijo sockseek (null: nada). */
  motivos: (string | null)[]
  /** Al cortarla por quieta: si un archivo había quedado a la mitad, y cuántos dijo tener antes quien la mandaba. Y los archivos de audio que sobraron. */
  aMedias: boolean; cola: number | null; sobraron: number
  /** Los que habían llegado y no estaban más al ir a guardarlos. */
  perdidos: number
}
export const cuentaNueva = (): CuentaCarpeta => ({ nombres: 0, bytes: 0, personas: new Set(), fallo: null, fase: null, roto: null, problema: null, hubo: null, motivos: [], aMedias: false, cola: null, sobraron: 0, perdidos: 0 })

/** Al cortarla por quieta, qué faltaba: un archivo a la mitad, o esperaba que empezara el que sigue (y cuántos dijo tener antes esa persona). */
export function alFrenar(c: CuentaCarpeta, tracks: TrackProgress[]) {
  const faltan = tracks.filter((t) => t.state === 'bajando')
  c.aMedias = faltan.some((t) => (t.bytes ?? 0) > 0)
  c.cola = faltan.reduce((m, t) => Math.max(m, t.anuncio?.libre === false ? t.anuncio.cola ?? 0 : 0), 0) || null
}

export interface ApunteCarpeta {
  disco: string
  pedidos: number; llegaron: number; truchos: number
  resultado: 'completa' | 'incompleta' | 'nada'
  /** null: llegó completa. `detalle`: en qué estaba al cortarla, o qué error fue. `cola`: cuántos tenía antes. */
  causa: CausaCarpeta | null; detalle?: string; cola?: number
  /** Un problema de conexión que hubo en el medio y no fue la causa (después llegó o falló algún archivo). */
  huboProblema?: string
  /** Con cuántos nombres del artista se buscó, y de quiénes se pidió (códigos). */
  nombres: number; personas: string[]
  /** Todo lo que bajó, también lo que después no se usó. */
  mb: number; seg: number
}
/** Lo que queda escrito: el apunte con la hora, la versión de NAPIA y de dónde salió el pedido. */
export interface ApunteGuardado extends ApunteCarpeta { at: string; version: string; origen: 'paila' | 'unDisco' | 'lista'; lista: string }

function causaDe(como: ComoTermino, c: CuentaCarpeta, x: { pedidos: number; llegaron: number; truchos: number }): { causa: CausaCarpeta | null; detalle?: string } {
  if (x.llegaron >= x.pedidos) return { causa: null }
  if (como === 'cortada') return { causa: 'laCortaste' }
  if (como === 'error') return { causa: 'error', detalle: c.roto ?? undefined }
  if (como === 'quieta') return { causa: c.aMedias ? 'dejoDeAvanzar' : 'noSiguio', detalle: c.fase?.tipo }
  if (como === 'llego') {
    if (x.truchos && x.llegaron + x.truchos >= x.pedidos) return { causa: 'truchos' }
    if (c.perdidos && x.llegaron + x.truchos + c.perdidos >= x.pedidos) return { causa: 'noAparecio' }
    return c.sobraron ? { causa: 'sinReconocer', detalle: `sobraron ${c.sobraron}` } : { causa: 'faltaronTemas' }
  }
  // hubo un problema, pero la búsqueda igual terminó y dijo algo: vale lo que dijo, con la duda
  if (como === 'vacia' && c.motivos.some(Boolean)) return porQueVacia(c)
  // esperar el turno para buscar no es un error: lo dice la fase
  if (c.problema && c.problema !== 'pausaBusquedas') return { causa: 'error', detalle: c.problema }
  if (como === 'tarde') return { causa: 'noEmpezo', detalle: c.fase?.tipo }
  if (como === 'vacia') return porQueVacia(c)
  // la encontró y no llegó (o llegó una parte y sockseek la dejó): por el último archivo que falló
  if (!c.fallo) return como === 'dejada' ? { causa: 'seCorto' } : { causa: 'error', detalle: 'sinMotivo' }
  const f = falloDe(c.fallo.error, c.fallo.mensaje), detalle = c.fallo.error.slice(0, 80) || undefined
  return { causa: esCola(c.fallo.error) ? (!c.bytes ? 'noEmpezo' : c.fallo.empezado ? 'dejoDeAvanzar' : 'noSiguio') : f === 'otro' ? 'seCorto' : f, detalle }
}

/** Lo que dice sockseek cuando la búsqueda llegó entera y lo que hay no sirve (busqueda-valida.ts, FAILURES). */
const NO_ASI = new Set(['NoMatchingResults', 'NoSuitableFileFound'])
/** «Nadie la comparte» es una respuesta de Soulseek: solo si lo dijo en todos los nombres y sin que pidiera esperar en el medio. */
function porQueVacia(c: CuentaCarpeta): { causa: CausaCarpeta; detalle?: string } {
  const raro = c.motivos.length ? c.motivos.find((m) => m !== 'NoSearchResults' && !NO_ASI.has(m ?? '')) : null
  if (raro !== undefined) return { causa: 'noSeSabe', detalle: raro ?? 'sockseek no dijo por qué' }
  if (c.hubo) return { causa: 'noSeSabe', detalle: c.hubo }
  return { causa: c.motivos.some((m) => NO_ASI.has(m!)) ? 'noAsi' : 'nadie' }
}

/** El apunte de un disco. `codigo`: el código de cada persona (sin él, «p1», «p2»…: nunca su nombre). */
export function apunteDe(disco: string, como: ComoTermino, c: CuentaCarpeta, x: { pedidos: number; llegaron: number; truchos: number; ms: number }, codigo?: (usuario: string) => string | null): ApunteCarpeta {
  const { causa, detalle } = causaDe(como, c, x), cola = (c.fase?.tipo === 'enCola' ? c.fase.cola : null) ?? c.cola
  return {
    disco, pedidos: x.pedidos, llegaron: x.llegaron, truchos: x.truchos,
    resultado: x.llegaron >= x.pedidos ? 'completa' : x.llegaron ? 'incompleta' : 'nada',
    causa, ...(detalle ? { detalle } : {}), ...(causa && cola ? { cola } : {}), ...(c.hubo && detalle !== c.hubo ? { huboProblema: c.hubo } : {}),
    nombres: c.nombres, personas: [...c.personas].map((u, i) => codigo?.(u) ?? `p${i + 1}`),
    mb: Math.round(c.bytes / 1e5) / 10, seg: Math.round(x.ms / 1000),
  }
}

/** De dónde salió el pedido: una lista que mandó PAILA («PAILA - lo que falta»), «Un disco» de NAPIA u otra lista. */
export const origenDe = (l: Pick<NapiaList, 'name' | 'disco'>): ApunteGuardado['origen'] => (l.disco ? 'unDisco' : /^PAILA - /.test(l.name) ? 'paila' : 'lista')

export function leerApuntes(datos: string): ApunteGuardado[] {
  let texto = ''
  try { texto = fs.readFileSync(archivoApuntes(datos), 'utf8') } catch { return [] }
  // un renglón roto, o que no es un apunte, se saltea: no puede dejar sin la cuenta de los demás
  return texto.split('\n').flatMap((l) => { try { const a = JSON.parse(l) as ApunteGuardado | null; return typeof a?.at === 'string' && typeof a.disco === 'string' ? [a] : [] } catch { return [] } })
}

/** Suma un apunte y deja los últimos MAX_APUNTES. */
export function guardarApunte(datos: string, a: ApunteGuardado) {
  const f = archivoApuntes(datos)
  fs.mkdirSync(datos, { recursive: true })
  fs.appendFileSync(f, JSON.stringify(a) + '\n')
  const todos = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)
  if (todos.length <= MAX_APUNTES) return
  fs.writeFileSync(`${f}.nuevo`, todos.slice(-MAX_APUNTES).join('\n') + '\n')
  fs.renameSync(`${f}.nuevo`, f)
}

const ORIGENES: Record<ApunteGuardado['origen'], string> = { paila: 'listas de PAILA', unDisco: '«Un disco» de NAPIA', lista: 'otras listas' }

/** La cuenta de todos los intentos, en renglones para leer. Lo que cortaste vos se dice aparte: no es que haya fallado. */
export function contarCarpetas(todos: ApunteGuardado[]): string[] {
  if (!todos.length) return ['Carpetas enteras: todavía no hay ningún intento anotado.']
  const xs = todos.filter((a) => a.causa !== 'laCortaste'), son = (r: ApunteCarpeta['resultado'], de = xs) => de.filter((a) => a.resultado === r).length
  const cuenta = (de: ApunteGuardado[]) => `${de.length} (${son('completa', de)} completas, ${son('incompleta', de)} con temas de menos, ${son('nada', de)} sin nada)`
  const out = [`Carpetas enteras, desde el ${todos[0].at.slice(0, 10)}: ${cuenta(xs)}${todos.length > xs.length ? `, y ${todos.length - xs.length} que cortaste vos` : ''}.`]
  for (const o of Object.keys(ORIGENES) as ApunteGuardado['origen'][]) { const de = xs.filter((a) => a.origen === o); if (de.length) out.push(`  De ${ORIGENES[o]}: ${cuenta(de)}`) }
  const causas = new Map<CausaCarpeta, number>()
  for (const a of xs) if (a.causa) causas.set(a.causa, (causas.get(a.causa) ?? 0) + 1)
  if (causas.size) out.push('  Por qué no llegaron completas:', ...[...causas].sort((a, b) => b[1] - a[1]).map(([c, n]) => `    ${n} · ${CAUSAS[c] ?? c}`))
  out.push('  Las últimas:', ...todos.slice(-10).reverse().map((a) => `    ${a.at.slice(0, 16).replace('T', ' ')}  ${a.disco}: ${a.llegaron} de ${a.pedidos}, ${a.mb} MB, ${a.seg} s${a.causa ? ` · ${CAUSAS[a.causa] ?? a.causa}${a.detalle ? ` [${a.detalle}]` : ''}` : ''}`))
  return out
}
