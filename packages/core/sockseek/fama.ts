// NAPIA aprende de cada usuario de Soulseek (DECISIONES 09/12): a quién evitar porque reparte truchos y a quién preferir porque
// entrega bien y rápido. Cada archivo que llega se revisa (calidad.ts) y se compara con lo que anunciaba (anuncio.ts, `cumplio`):
// de ahí sale la ficha de su usuario, que se guarda en los datos de NAPIA (`fuentes.json`). Es solo de esta compu: no va a PAILA,
// ni al enlace, ni a ningún lado.
// Con las fichas se arma el archivo que lee sockseek mientras busca (--user-notes, 3.1.0-napia.3; lo vuelve a leer cuando cambia,
// así lo aprendido en un tema vale para los que siguen en la misma lista):
// - `+usuario` preferido: entre dos archivos iguales, primero el suyo;
// - `-usuario` dudoso: sus archivos van al fondo (se bajan solo si nadie más lo tiene);
// - `!usuario` vetado: no se le baja nada;
// - `!usuario<tab>archivo`: ese archivo ya se bajó y era trucho: no se vuelve a bajar, pase lo que pase con el resto de ese usuario.
// Un usuario con una biblioteca grande puede tener algún trucho sin saberlo (en la prueba del 11/12, uno con 29 buenas y 1
// trucho): por eso uno solo no lo veta ni lo manda al fondo, y las buenas pesan; lo que sí se recuerda siempre es el archivo trucho.
// La memoria de servicio (13/12, estrategia 2 del informe «de quién bajar»; docs/pruebas/2026-12-13-napia-elegir-copia.md) no
// juzga la calidad sino si contesta y a qué velocidad, que es lo que de verdad se repite en cada persona:
// - `~usuario` lento: su velocidad típica (la real, de sus últimas bajadas, con olvido: lo de hace dos semanas pesa la mitad) anda
//   por debajo de 500 kB/s. Va después de los demás del mismo formato (sockseek 3.1.0-napia.5, CopyChoice), nunca se descarta. Reemplaza
//   a «lento dos veces → al fondo un mes», que no saltó nunca en las 6 tandas del 11/12;
// - no conectó dos veces y nunca dio nada: al fondo (`-`) por 7 días desde la última vez. Con eso se evitaban 27 de 68 intentos
//   fallidos sin perder ni una bajada buena. Los cortes con el servidor no cuentan (lo decide quien anota) y si cambia el puerto
//   (por ejemplo, si se abre en el router) se olvida todo lo de conexiones (`olvidarConexiones`).
// Tests: tests/napia-fama.test.ts.
import type { Definicion } from '../datos/archivo-cuidado'
import type { ClaseUsuario, CuentaFama } from '@paila/shared/napia'
import type { Entrega } from './anuncio'
import { falloDe, type EventoIntento } from './intento'

/** Lo que pasó con un usuario: un archivo bueno (con lo que pesaba y lo que tardó), uno trucho, uno dañado, o iba tan lento que se cortó. */
export type Hecho = { tipo: 'buena'; bytes?: number | null; ms?: number | null } | { tipo: Exclude<Entrega, 'buena'> | 'lenta'; /** El archivo trucho, como se llama en lo de ese usuario. */ archivo?: string | null }
  /** No se pudo conectar con él (ni directa ni indirectamente). */
  | { tipo: 'sinConexion' }

export interface Ficha {
  buenas: number
  truchas: number
  danadas: number
  lentas: number
  /** Lo que mandó en las buenas y cuánto tardó (para su velocidad real, no la que anuncia). */
  bytes: number
  ms: number
  /** La última vez que pasó algo con él y la última vez que iba lento (fechas ISO). */
  visto: string
  lenta?: string
  /** Sus archivos que ya se bajaron y eran truchos (la ruta entera, como la anuncia): no se vuelven a bajar. Los últimos MAX_ARCHIVOS. */
  archivos?: string[]
  /** Las últimas veces que no se pudo conectar con él (fechas ISO, las de los últimos OLVIDO_CONEXION_MS). */
  sinConexion?: string[]
  /**
   * Su velocidad típica con olvido: el promedio del logaritmo de la velocidad real de cada bajada (`log`, en log10 de bytes por
   * segundo), cada una con un peso que se reduce a la mitad cada MEDIA_VIDA_VEL_MS (`peso`, a la fecha `at`); `n`: cuántas.
   */
  vel?: { log: number; peso: number; at: string; n: number }
}

/** Tres truchos y ninguna buena: no se le baja más. */
export const VETO_TRUCHAS = 3
/** Más de un trucho cada cuatro buenas: sus archivos van al fondo. */
export const BUENAS_POR_TRUCHA = 4
/**
 * Desde cuántos truchos cuenta esa proporción. Con uno solo no se lo manda al fondo (el autor, 15/12: «no creo que un usuario que
 * tenga un archivo malo, aunque entregue rápido, signifique que no va a tener buenos»): ese archivo sí queda vetado para siempre.
 */
export const TRUCHAS_PARA_DUDAR = 2
/** Dos veces dañado y más veces que buenas: al fondo. */
export const VECES_LENTO = 2
/** Lo viejo de las conexiones se olvida al mes. */
export const OLVIDO_CONEXION_MS = 30 * 24 * 3600_000
/** No conectó tantas veces y nunca dio nada: al fondo por SIN_CONEXION_MS desde la última. */
export const VECES_SIN_CONEXION = 2
export const SIN_CONEXION_MS = 7 * 24 * 3600_000
/** La velocidad típica: lo de hace dos semanas pesa la mitad. */
export const MEDIA_VIDA_VEL_MS = 14 * 24 * 3600_000
/**
 * Por debajo de esto (bytes por segundo), con dos bajadas medidas o más, es lento: va después de los demás. Se olvida cuando lo
 * que se sabe pesa menos que PESO_MINIMO (dos bajadas, a los 28 días sin saber nada más de él).
 */
export const LENTO_TIPICO = 500_000
export const VECES_LENTO_TIPICO = 2
export const PESO_MINIMO = 0.5
/** Una fuente cortada por lenta (lentitud.ts) cuenta como una bajada a esta velocidad (no se sabe la justa: era muy poca). */
export const VEL_CORTADA = 50_000
/** Para preferirlo tiene que haber entregado a 100 kB por segundo o más (un MP3 en un minuto y medio). */
export const RAPIDO = 100_000
/** Cuántos archivos truchos se recuerdan de cada usuario. */
export const MAX_ARCHIVOS = 50
/** Cuántas fallas de conexión se recuerdan de cada usuario. */
export const MAX_SIN_CONEXION = 5
/** Cuántos usuarios se guardan como mucho (los que no dicen nada y hace más que no aparecen se van primero). */
export const MAX_USUARIOS = 5000

const vacia = (): Ficha => ({ buenas: 0, truchas: 0, danadas: 0, lentas: 0, bytes: 0, ms: 0, visto: '' })
const entero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)

/** La velocidad real de sus entregas, en bytes por segundo (null: no se sabe). */
export const velocidadDe = (f: Ficha): number | null => (f.ms > 0 && f.bytes > 0 ? (f.bytes / f.ms) * 1000 : null)

/** El peso que le queda a lo anotado en `at` (la mitad cada MEDIA_VIDA_VEL_MS). */
const olvido = (at: string, ahora: number) => { const t = Date.parse(at); return Number.isFinite(t) ? 0.5 ** (Math.max(0, ahora - t) / MEDIA_VIDA_VEL_MS) : 0 }

/** Su velocidad típica a hoy (bytes por segundo) y cuánto pesa lo que se sabe (null: no se sabe nada). */
export function velocidadTipica(f: Ficha, ahora: number = Date.now()): { bps: number; peso: number } | null {
  if (!f.vel || !(f.vel.peso > 0)) return null
  return { bps: 10 ** f.vel.log, peso: f.vel.peso * olvido(f.vel.at, ahora) }
}

/** Suma una bajada a su velocidad típica. */
function sumarVelocidad(f: Ficha, bps: number, ahora: number) {
  if (!(bps > 0) || !Number.isFinite(bps)) return
  const antes = velocidadTipica(f, ahora)
  const peso = (antes?.peso ?? 0) + 1
  f.vel = { log: ((antes ? Math.log10(antes.bps) * antes.peso : 0) + Math.log10(bps)) / peso, peso, at: new Date(ahora).toISOString(), n: (f.vel?.n ?? 0) + 1 }
}

/** Las veces que no se pudo conectar con él en el último mes. */
const sinConexionRecientes = (f: Ficha, ahora: number) => (f.sinConexion ?? []).filter((d) => ahora - Date.parse(d) < OLVIDO_CONEXION_MS)

/** No conectó dos veces, nunca dio nada y la última fue hace menos de 7 días. */
export function noContesta(f: Ficha, ahora: number = Date.now()): boolean {
  if (f.buenas > 0) return false
  const r = sinConexionRecientes(f, ahora)
  return r.length >= VECES_SIN_CONEXION && ahora - Math.max(...r.map((d) => Date.parse(d))) < SIN_CONEXION_MS
}

/** Su velocidad típica es muy poca: sus archivos van después de los demás del mismo formato (`~` en las notas). */
export function esLento(f: Ficha, ahora: number = Date.now()): boolean {
  const v = velocidadTipica(f, ahora)
  return !!v && (f.vel?.n ?? 0) >= VECES_LENTO_TIPICO && v.peso >= PESO_MINIMO && v.bps < LENTO_TIPICO
}

/** Qué hacer con los archivos de un usuario, por su ficha (null: nada especial). */
export function claseDe(f: Ficha, ahora: number = Date.now()): ClaseUsuario | null {
  if (f.truchas >= VETO_TRUCHAS && f.buenas === 0) return 'vetado'
  if (f.truchas >= TRUCHAS_PARA_DUDAR && f.truchas * BUENAS_POR_TRUCHA > f.buenas) return 'dudoso'
  if (f.danadas >= VECES_LENTO && f.danadas > f.buenas) return 'dudoso'
  if (noContesta(f, ahora)) return 'dudoso'
  const t = velocidadTipica(f, ahora)
  const v = t && t.peso >= PESO_MINIMO ? t.bps : velocidadDe(f)
  if (f.buenas >= 1 && f.truchas === 0 && f.danadas <= f.buenas && f.lentas <= f.buenas && (v == null || v >= RAPIDO) && !esLento(f, ahora)) return 'preferido'
  return null
}

/**
 * Si un intento fallido cuenta como «no se pudo conectar con ese usuario»: solo si fue de conexión (no un rechazo ni otra cosa),
 * al primer intento (más de uno: sockseek reintentó porque se había cortado el servidor) y sin un problema con el servidor en ese
 * momento (`servidorCaido`): los cortes con el servidor no son culpa del otro.
 */
export const esSinConexion = (e: EventoIntento, servidorCaido: boolean) =>
  e.tipo === 'fallo' && !servidorCaido && e.intento <= 1 && e.maxIntentos <= 1 && falloDe(e.error, e.mensaje) === 'sinConexion'

/** Lo que hay en fuentes.json. */
export interface FichasGuardadas { v?: number; puerto?: unknown; usuarios?: Record<string, Partial<Ficha>> }
/** Cómo se guarda: una foto de todo lo que se sabe. `parcial`: se sacó sin haber podido leer lo de antes, así que se suma. */
export const FUENTES: Definicion<FichasGuardadas, FichasGuardadas & { parcial?: boolean }> = {
  que: 'memoria', foto: true, vacio: () => ({}), valido: (v) => !!v && typeof v === 'object' && !Array.isArray(v),
  aplicar: (antes, { parcial, ...foto }) => { if (!parcial) return foto; const f = Fama.de(foto); f.sumar(Fama.de(antes)); return f.fichas() },
}

const SIGNO: Record<ClaseUsuario, string> = { preferido: '+', dudoso: '-', vetado: '!' }
/** Lo que se escribe para sockseek: la clase y, si no es dudoso ni vetado, si es lento. */
const signoDe = (f: Ficha, ahora: number) => { const c = claseDe(f, ahora); return c === 'dudoso' || c === 'vetado' ? SIGNO[c] : esLento(f, ahora) ? '~' : c ? SIGNO[c] : null }

export class Fama {
  private readonly usuarios = new Map<string, Ficha>()
  /** Cambia cada vez que la clase de alguien cambia: para saber cuándo reescribir las notas de sockseek. */
  version = 0
  /** Hay algo sin guardar. */
  sucia = false

  /** El puerto de escucha la última vez que se supo (abierto o cerrado): si cambia, se olvida lo de conexiones. */
  puerto: string | null = null

  constructor(inicial?: Iterable<[string, Ficha]>) { for (const [u, f] of inicial ?? []) this.usuarios.set(u, f) }

  /** Las fichas de lo guardado (fuentes.json; lo lee y lo guarda apps/napia/electron/fuentes.ts). */
  static de(j: FichasGuardadas): Fama {
    const fama = new Fama(Object.entries(j.usuarios ?? {}).filter(([u, f]) => u && f && typeof f === 'object').map(([u, f]) => [u, {
      buenas: entero(f.buenas), truchas: entero(f.truchas), danadas: entero(f.danadas), lentas: entero(f.lentas), bytes: entero(f.bytes), ms: entero(f.ms),
      visto: typeof f.visto === 'string' ? f.visto : '', ...(typeof f.lenta === 'string' ? { lenta: f.lenta } : {}),
      ...(Array.isArray(f.archivos) ? { archivos: f.archivos.filter((a): a is string => typeof a === 'string' && !!a).slice(-MAX_ARCHIVOS) } : {}),
      ...(Array.isArray(f.sinConexion) ? { sinConexion: f.sinConexion.filter((d): d is string => typeof d === 'string' && Number.isFinite(Date.parse(d))).slice(-MAX_SIN_CONEXION) } : {}),
      ...(f.vel && typeof f.vel === 'object' && Number.isFinite(f.vel.log) && f.vel.peso > 0 && typeof f.vel.at === 'string' ? { vel: { log: f.vel.log, peso: f.vel.peso, at: f.vel.at, n: entero(f.vel.n) || 1 } } : {}),
    }]))
    if (j.puerto === 'abierto' || j.puerto === 'cerrado') fama.puerto = j.puerto
    return fama
  }

  /** Suma lo que se sabía de antes (el archivo se pudo leer recién ahora): de quien está en los dos, se juntan las cuentas. */
  sumar(otra: Fama) {
    for (const [u, a] of otra.usuarios) {
      const f = this.usuarios.get(u)
      this.usuarios.set(u, !f ? a : { ...a, ...f, buenas: a.buenas + f.buenas, truchas: a.truchas + f.truchas, danadas: a.danadas + f.danadas, lentas: a.lentas + f.lentas, bytes: a.bytes + f.bytes, ms: a.ms + f.ms,
        ...(a.archivos || f.archivos ? { archivos: [...new Set([...(a.archivos ?? []), ...(f.archivos ?? [])])].slice(-MAX_ARCHIVOS) } : {}),
        ...(a.sinConexion || f.sinConexion ? { sinConexion: [...(a.sinConexion ?? []), ...(f.sinConexion ?? [])].slice(-MAX_SIN_CONEXION) } : {}) })
    }
    this.puerto ??= otra.puerto
    this.version++
  }

  /** Las fichas para guardar. */
  fichas(): FichasGuardadas {
    let filas = [...this.usuarios]
    if (filas.length > MAX_USUARIOS) {
      // se quedan los que dicen algo; del resto, los que aparecieron hace menos
      const dice = (f: Ficha) => claseDe(f) !== null || !!f.archivos?.length || esLento(f) || !!f.sinConexion?.length
      const dicen = filas.filter(([, f]) => dice(f)), callan = filas.filter(([, f]) => !dice(f)).sort((a, b) => b[1].visto.localeCompare(a[1].visto))
      filas = [...dicen, ...callan].slice(0, MAX_USUARIOS)
    }
    return { v: 1, ...(this.puerto ? { puerto: this.puerto } : {}), usuarios: Object.fromEntries(filas) }
  }

  ficha(usuario: string): Ficha | null { return this.usuarios.get(usuario) ?? null }
  clase(usuario: string | null | undefined, ahora: number = Date.now()): ClaseUsuario | null { const f = usuario ? this.usuarios.get(usuario) : null; return f ? claseDe(f, ahora) : null }

  /**
   * Anota lo que pasó con un usuario. Devuelve su clase si con esto cambiaron las notas para sockseek (cambió su clase, o se
   * sumó un archivo trucho), o undefined si quedan igual.
   */
  anotar(usuario: string | null | undefined, hecho: Hecho, ahora: Date = new Date()): ClaseUsuario | null | undefined {
    if (!usuario) return undefined
    const f = this.usuarios.get(usuario) ?? vacia()
    const t = ahora.getTime()
    const antes = signoDe(f, t)
    let cambioArchivo = false
    f.visto = ahora.toISOString()
    if (hecho.tipo === 'buena') {
      f.buenas++
      if (hecho.bytes && hecho.ms && hecho.bytes > 0 && hecho.ms > 0) { f.bytes += Math.floor(hecho.bytes); f.ms += Math.floor(hecho.ms); sumarVelocidad(f, (hecho.bytes / hecho.ms) * 1000, t) }
    }
    else if (hecho.tipo === 'sinConexion') f.sinConexion = [...sinConexionRecientes(f, t), f.visto].slice(-MAX_SIN_CONEXION)
    else if (hecho.tipo === 'trucha') {
      f.truchas++
      // el archivo trucho se recuerda aparte: cambia las notas aunque la clase del usuario siga igual
      if (hecho.archivo && !/[\r\n\t]/.test(hecho.archivo) && !f.archivos?.includes(hecho.archivo)) { f.archivos = [...(f.archivos ?? []), hecho.archivo].slice(-MAX_ARCHIVOS); this.version++; cambioArchivo = true }
    }
    else if (hecho.tipo === 'danada') f.danadas++
    else { f.lentas++; f.lenta = f.visto; sumarVelocidad(f, VEL_CORTADA, t) }
    this.usuarios.set(usuario, f)
    this.sucia = true
    const ahoraEs = claseDe(f, t)
    // cambia lo que lee sockseek: su clase o su «~»
    if (signoDe(f, t) === antes) return cambioArchivo ? ahoraEs : undefined
    this.version++
    return ahoraEs
  }

  /** Si es lento (`~` en las notas). */
  lento(usuario: string | null | undefined, ahora: number = Date.now()): boolean { const f = usuario ? this.usuarios.get(usuario) : null; return !!f && esLento(f, ahora) }

  /**
   * Cambió el puerto (se abrió o se cerró en el router): quién conecta y quién no cambia, así que se olvida lo de conexiones.
   * Devuelve si cambió algo.
   */
  /** Cómo está el puerto ahora: si cambió desde la última vez, se olvida lo de conexiones. Devuelve si se olvidó algo. */
  verPuerto(estado: 'abierto' | 'cerrado'): boolean {
    if (this.puerto === estado) return false
    const antes = this.puerto
    this.puerto = estado; this.sucia = true
    return antes != null && this.olvidarConexiones()
  }

  olvidarConexiones(): boolean {
    let n = 0
    for (const f of this.usuarios.values()) if (f.sinConexion?.length) { delete f.sinConexion; n++ }
    if (n) { this.version++; this.sucia = true }
    return n > 0
  }

  /**
   * El archivo para sockseek (--user-notes): un usuario por renglón con su signo, y un renglón por cada archivo trucho
   * («!usuario<tab>archivo»). Un nombre con salto de línea o tabulación no se puede anotar.
   */
  notas(ahora: number = Date.now()): string {
    const lineas: string[] = []
    for (const [u, f] of this.usuarios) {
      if (/[\r\n\t]/.test(u)) continue
      const signo = signoDe(f, ahora)
      if (signo) lineas.push(signo + u)
      if (signo !== '!') for (const a of f.archivos ?? []) lineas.push(`!${u}\t${a}`)
    }
    return lineas.join('\n') + (lineas.length ? '\n' : '')
  }

  cuenta(ahora: number = Date.now()): CuentaFama {
    const c: CuentaFama = { conocidos: this.usuarios.size, preferidos: 0, dudosos: 0, vetados: 0 }
    for (const f of this.usuarios.values()) { const k = claseDe(f, ahora); if (k === 'preferido') c.preferidos++; else if (k === 'dudoso') c.dudosos++; else if (k === 'vetado') c.vetados++ }
    return c
  }
}
