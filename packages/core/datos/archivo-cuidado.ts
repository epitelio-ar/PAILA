// Un archivo de datos de NAPIA que no se pierde porque una vez no se dejó leer (E211): las listas, los ajustes, el historial y lo que
// aprende. Nada se guarda «entero encima»: se guarda un cambio, y el cambio se aplica sobre lo que hay en el disco.
// - Si otro programa tiene tomado el archivo (el antivirus, una copia de respaldo), no se pisa: el cambio espera al lado
//   (`<archivo>.pendiente`), se prueba de nuevo cada dos segundos y también la próxima vez que se abra NAPIA.
// - Si tampoco se puede escribir al lado, el cambio queda en memoria y la persona lo ve (`avisosDeDatos`): si cierra, lo pierde.
// - Si no se entiende (un corte de luz), queda aparte con la fecha y se empieza otro; también se avisa.
// Leer, apartar y guardar entero o nada: ajustes.ts. Ningún otro escribe estos archivos (tests/estilo.test.ts).
// Tests: tests/archivo-cuidado.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import type { AvisoDatos } from '@paila/shared/napia'
import { anotarFalla } from '../fallas'
import { apartarArchivo, escribirArchivo, leerArchivoJson, modificarArchivo } from './ajustes'

/** Cada cuánto se prueba de nuevo. Recién si el primer intento también falla se le dice a la persona: un instante tomado no es noticia. */
export const REINTENTO_MS = 2_000

export interface Definicion<T, C> {
  /** De qué son, para decírselo a la persona. */
  que: AvisoDatos['que']
  vacio: () => T
  /** Además de leerse, tiene que ser esto; si no, está roto. */
  valido: (v: unknown) => boolean
  /** Lo de antes con el cambio puesto. Devuelve lo mismo que recibió si no cambia nada. No modifica lo que recibe. */
  aplicar: (antes: T, cambio: C) => T
  /** Cada cambio es una foto de todo lo que hay en memoria: de los que esperan vale el último. */
  foto?: boolean
}

const lista = (v: unknown) => Array.isArray(v)
const pendienteDe = (archivo: string) => `${archivo}.pendiente`

/** Lo que hay, con lo que esperaba al lado ya puesto. Solo lee: es para quien mira datos que no son suyos (PAILA, el historial de NAPIA). */
export function verArchivo<T, C>(archivo: string, d: Definicion<T, C>): T {
  const r = leerArchivoJson<T>(archivo, d.valido), p = leerArchivoJson<C[]>(pendienteDe(archivo), lista)
  return (p.estado === 'ok' ? p.valor : []).reduce(d.aplicar, r.estado === 'ok' ? r.valor : d.vacio())
}

/**
 * Lo mismo, para quien no puede tomar «no se dejó leer» por «no hay nada»: null si el archivo o lo que espera al lado están tomados
 * (se prueba después), undefined si no hay ninguno de los dos.
 */
export function verSiSeDeja<T, C>(archivo: string, d: Definicion<T, C>): T | null | undefined {
  const r = leerArchivoJson<T>(archivo, d.valido), p = leerArchivoJson<C[]>(pendienteDe(archivo), lista)
  if (r.estado === 'tomado' || p.estado === 'tomado') return null
  if (r.estado !== 'ok' && p.estado !== 'ok') return undefined
  return (p.estado === 'ok' ? p.valor : []).reduce(d.aplicar, r.estado === 'ok' ? r.valor : d.vacio())
}

// ---------- lo que ve la persona ----------
const avisos = new Map<string, AvisoDatos>()
let alAvisar: () => void = () => {}
/** Lo que pasa ahora con los datos de NAPIA (vacío: todo bien). */
export const avisosDeDatos = (): AvisoDatos[] => [...new Map([...avisos.values()].map((a) => [JSON.stringify(a), a])).values()]
export const alCambiarAvisos = (f: () => void) => { alAvisar = f }
function avisar(clave: string, a: AvisoDatos | null) {
  if (JSON.stringify(avisos.get(clave)) === JSON.stringify(a ?? undefined)) return
  if (a) avisos.set(clave, a); else avisos.delete(clave)
  alAvisar()
}
const abiertos = new Set<ArchivoCuidado<never, never>>()
/** NAPIA se cierra: un último intento con lo que esperaba. */
export const guardarLoQueEspera = () => { for (const a of abiertos) a.reintentar() }

const compartidos = new Map<string, ArchivoCuidado<never, never>>()
/** El mismo para todos los que tocan ese archivo (así ninguno pisa lo que otro dejó esperando). */
export function archivoCuidado<T, C>(archivo: string, d: Definicion<T, C>): ArchivoCuidado<T, C> {
  let a = compartidos.get(archivo) as unknown as ArchivoCuidado<T, C> | undefined
  if (!a) compartidos.set(archivo, (a = new ArchivoCuidado(archivo, d)) as never)
  return a
}

export class ArchivoCuidado<T, C> {
  /** Lo de esta vez que todavía no está en el archivo. */
  private espera: C[] = []
  /** Lo que quedó al lado de otra vez que se abrió NAPIA: va antes que lo de ahora, y quien carga lo tiene que recibir (`alSaber`). */
  private deAntes: C[] = []
  /** Lo que había en `.pendiente` ya está en `deAntes` (o no había). */
  private pendienteLeido = false
  /** Hay un `.pendiente` nuestro en el disco. */
  private alLado = false
  /** Lo último que se supo del archivo (null: nunca se pudo leer desde que abrió NAPIA). */
  private base: T | null = null
  private reloj: NodeJS.Timeout | null = null
  private intentos = 0
  /** Lo nuevo no se pudo dejar ni al lado: si NAPIA se cierra, se pierde. */
  private enMemoria = false
  /** Ya falló alguna lectura: cuando ande, hay que avisar (`alSaber`). */
  private tarde = false

  /** `alSaber`: no se había podido leer al principio y ahora sí; recibe lo que había, con lo que esperaba de otra vez y sin lo de ahora. */
  constructor(private readonly archivo: string, private readonly d: Definicion<T, C>, private readonly alSaber: (habia: T) => void = () => {}) {}

  /** false: el archivo todavía no se pudo leer ni una vez (no es lo mismo que vacío). */
  get sabido() { return this.base !== null }

  /**
   * Lo que hay ahora, con lo que espera puesto. Si está tomado, lo último que se supo. De una `foto` que todavía no se pudo leer no
   * se muestra lo que esperaba de otra vez: llega entero, y una sola vez, por `alSaber`.
   */
  leer(): T {
    const listo = this.traerPendientes(), r = leerArchivoJson<T>(this.archivo, this.d.valido)
    if (listo && (r.estado === 'ok' || r.estado === 'falta' || (r.estado === 'roto' && this.apartar()))) {
      this.saber(r.estado === 'ok' ? r.valor : this.d.vacio())
      if (!this.espera.length && !this.alLado) this.calmar()
    } else this.insistir(r.estado === 'tomado' ? r.error : null)
    return (this.d.foto && !this.sabido ? this.espera : this.cola).reduce(this.d.aplicar, this.base ?? this.d.vacio())
  }
  private get cola() { return [...this.deAntes, ...this.espera] }

  /** Guarda un cambio. true: ya está en su archivo; false: espera (al lado o, si tampoco se puede, en memoria) y se prueba de nuevo solo. */
  cambiar(c: C): boolean {
    this.traerPendientes()
    if (this.d.foto && this.sabido) this.deAntes = [] // la foto ya lo trae: quien carga lo recibió
    this.espera = this.d.foto ? [c] : [...this.espera, c]
    return this.volcar()
  }

  /** Prueba de nuevo (lo hace solo cada REINTENTO_MS; también al cerrar NAPIA). */
  reintentar() {
    if (this.reloj) clearTimeout(this.reloj)
    this.reloj = null
    if (!abiertos.has(this as never)) return
    this.intentos++
    if (this.espera.length || this.alLado) this.volcar(); else this.leer()
  }

  private volcar(): boolean {
    if (!this.traerPendientes()) { this.insistir(null); return false }
    let habia: T | null = null
    const r = modificarArchivo<T>(this.archivo, (antes) => {
      const desde = habia = antes ?? this.d.vacio(), queda = this.cola.reduce(this.d.aplicar, desde)
      return queda === desde ? antes : queda
    }, this.d.valido)
    if (r.aparte) this.quedoAparte(r.aparte)
    if (r.estado === 'tomado') { this.guardarAlLado(); this.insistir(r.error); return false }
    const primera = !this.sabido, deAntes = this.deAntes
    this.base = r.valor ?? this.d.vacio()
    this.espera = []; this.deAntes = []
    // con el cambio ya guardado, el de al lado sobra; si justo está tomado se borra en el próximo intento (nunca se vuelve a leer)
    if (this.alLado) { try { fs.rmSync(pendienteDe(this.archivo), { force: true }); this.alLado = false } catch { /* sigue ahí */ } }
    if (this.alLado) this.insistir(null); else this.calmar()
    if (primera && this.tarde) this.alSaber(deAntes.reduce(this.d.aplicar, habia ?? this.d.vacio()))
    return true
  }

  private saber(v: T) { const primera = !this.sabido && this.tarde; this.base = v; if (primera) this.alSaber(this.deAntes.reduce(this.d.aplicar, v)) }

  /** Lo que quedó esperando al lado, de esta vez o de otra. false: también está tomado. */
  private traerPendientes(): boolean {
    if (this.pendienteLeido) return true
    const p = pendienteDe(this.archivo), r = leerArchivoJson<C[]>(p, lista)
    if (r.estado === 'tomado') return false
    if (r.estado === 'roto') { try { apartarArchivo(p) } catch { return false } }
    if (r.estado === 'ok') { this.deAntes = r.valor; this.alLado = true }
    return this.pendienteLeido = true
  }

  private guardarAlLado() {
    try { escribirArchivo(pendienteDe(this.archivo), JSON.stringify(this.cola)); this.alLado = true; this.enMemoria = false } catch { this.enMemoria = true }
  }

  private apartar(): boolean { try { this.quedoAparte(apartarArchivo(this.archivo)); return true } catch { return false } }
  private quedoAparte(donde: string) {
    anotarFalla(`leer los datos de NAPIA (${this.d.que})`, new Error('no se entendía: quedó aparte con la fecha y se empezó otro'))
    avisar(`${this.archivo} roto`, { que: this.d.que, pasa: 'roto', aparte: path.basename(donde) })
  }

  /** No se pudo: se prueba de nuevo solo y, desde el segundo intento, la persona lo ve. */
  private insistir(error: unknown) {
    abiertos.add(this as never); this.tarde = true
    if (error && !this.intentos) anotarFalla(`abrir los datos de NAPIA (${this.d.que})`, error)
    if (this.intentos) avisar(this.archivo, { que: this.d.que, pasa: this.espera.length && (this.enMemoria || !this.pendienteLeido) ? 'sinGuardar' : 'espera' })
    if (!this.reloj) { this.reloj = setTimeout(() => this.reintentar(), REINTENTO_MS); this.reloj.unref?.() }
  }
  private calmar() {
    if (this.reloj) clearTimeout(this.reloj)
    this.reloj = null; this.intentos = 0; this.enMemoria = false
    abiertos.delete(this as never)
    avisar(this.archivo, null)
  }
}
