// La tanda de NAPIA queda guardada (tanda.json, en sus datos): si NAPIA se cierra mientras baja (a mano, porque se instala una
// versión nueva o porque se apagó la compu), al volver a abrirla las listas siguen en la tanda y la que estaba bajando sigue
// sola, donde quedó: sockseek saltea lo que ya bajó (su índice), así que no se repite ni se desordena nada (el autor, 1/11).
// Si la tanda se había frenado a propósito (Parar) o por un problema, vuelve frenada: no arranca sola.
// Una lista que se frenó por un problema con temas sin bajar también se guarda (E211, 23/12: se perdía al cerrar NAPIA; el historial dice
// cuántos faltaban, no cuáles). Si era la conexión y estaba esperando para probar de nuevo (reanudar.ts), vuelve en espera y sigue sola;
// si no, vuelve como estaba, frenada y con su motivo. Lo que cortaste no se guarda.
// Si al abrir el archivo está tomado por otro programa, no se pisa: lo nuevo espera al lado y, apenas se deja leer, las listas de antes
// se suman a las que haya y siguen (datos/archivo-cuidado.ts). Tests: tests/napia-huella.test.ts, napia-cierre.test.ts, archivo-cuidado.test.ts.
import type { NapiaList, TandaItem } from '@paila/shared/napia'
import { ArchivoCuidado, type Definicion } from '../datos/archivo-cuidado'
import { conPrimera, type Tanda } from './tanda'
import { anotarCarpeta } from './carpetas'

/** La foto de lo que falta. `parcial`: se sacó sin haber podido leer lo guardado, así que no reemplaza: se suma. */
interface Guardada { items: TandaItem[]; frenada: Tanda['frenada']; parcial?: boolean }

const LISTAS: Definicion<Guardada, Guardada> = {
  que: 'listas', foto: true, vacio: () => ({ items: [], frenada: null }),
  valido: (v) => Array.isArray((v as Guardada | null)?.items),
  aplicar: (antes, { parcial, ...foto }) => {
    if (!parcial) return JSON.stringify(antes) === JSON.stringify(foto) ? antes : foto
    const nuevas = new Set(foto.items.map((i) => i.id))
    return { items: [...antes.items.filter((i) => !nuevas.has(i.id)), ...foto.items], frenada: foto.frenada ?? antes.frenada }
  },
}

export class TandaGuardada {
  private readonly disco: ArchivoCuidado<Guardada, Guardada>
  /** Lo guardado ya está en la tanda: desde acá, la foto reemplaza. */
  private entera = false
  /** NAPIA se está cerrando: la foto de ese momento, las listas que había y si lo que llegó después tenía que arrancar. */
  private alCerrar: { foto: Guardada; habia: Map<string, NapiaList>; arranca: boolean } | null = null

  /** `alSeguir`: las listas de antes se pudieron leer recién ahora y ya están en la tanda; true si hay que seguir sola. */
  constructor(file: string, private readonly t: Tanda, private readonly alSeguir: (sigue: boolean) => void = () => {}) {
    this.disco = new ArchivoCuidado(file, LISTAS, (habia) => { this.entera = true; if (!this.alCerrar) this.alSeguir(this.cargar(habia)) })
  }

  /** Guarda lo que falta de la tanda (lo que espera, lo que está bajando y lo que se frenó sin terminar), entero o nada. */
  guardar() {
    if (this.alCerrar) this.sumarAlCerrar(this.alCerrar)
    else this.escribir(this.t.paraGuardar())
  }
  private escribir(g: Guardada) { this.disco.cambiar({ ...g, ...(this.entera ? {} : { parcial: true }) }) }

  /**
   * Una lista que llega mientras NAPIA se cierra (PAILA manda una justo ahí) se suma a la foto; lo demás no cambia. Hasta el 24/12 no
   * se guardaba y PAILA creía que NAPIA la tenía. Si tenía que bajar sola (nada la frenaba), la próxima vez la tanda sigue sola.
   */
  private sumarAlCerrar(c: NonNullable<TandaGuardada['alCerrar']>) {
    const nuevas = this.t.items.filter((i) => i.estado === 'espera' && c.habia.get(i.id) !== i.list)
    if (!nuevas.length) return
    c.arranca ||= !this.t.frenada
    const items = [...c.foto.items.map((i) => nuevas.find((n) => n.id === i.id) ?? i), ...nuevas.filter((n) => !c.foto.items.some((i) => i.id === n.id))]
    this.escribir(c.arranca ? { items: conPrimera(items), frenada: null } : { items, frenada: c.foto.frenada })
  }

  /**
   * NAPIA se está cerrando **del todo**: se guarda la tanda como está ahora (la lista que baja, bajando) y ya no se toca más, salvo para sumar una lista nueva. No es para
   * cuando se cierra la ventana y sigue en la bandeja: lo que cambiara después se perdía sin aviso (23/12; Tanda.pausar). Cerrar corta
   * sockseek y marca la lista como cortada, pero eso es por cerrar, no un Parar: la próxima vez tiene que seguir sola.
   */
  congelar() {
    if (this.alCerrar) return
    const foto = JSON.parse(JSON.stringify(this.t.paraGuardar())) as Guardada // copia: cerrar cambia las listas, y si el archivo está tomado se escribe después
    this.alCerrar = { foto, habia: new Map(this.t.items.map((i) => [i.id, i.list])), arranca: false }
    this.escribir(foto)
  }
  /** NAPIA se está cerrando: ya no arranca nada. */
  get cerrada() { return !!this.alCerrar }

  /**
   * Carga la tanda guardada. Devuelve true si hay que seguir sola: una lista estaba bajando cuando NAPIA se cerró y la tanda no
   * estaba frenada, o estaba frenada por la conexión y esperaba para probar de nuevo. Esa lista vuelve primera, en espera.
   */
  retomar(): boolean {
    const g = this.disco.leer()
    this.entera = this.disco.sabido
    return this.cargar(g)
  }

  /** Suma lo guardado a la tanda, adelante de lo que espera y sin repetir. */
  private cargar(g: Guardada): boolean {
    const t = this.t, estan = new Set(t.items.map((i) => i.id)), quieta = !t.actual && !t.frenada
    const sigue = g.frenada?.sigue, primera = (i: TandaItem) => i.estado === 'bajando' || i.id === sigue
    const guardadas = g.items.filter((i) => !estan.has(i.id))
    if (!guardadas.length) return false
    const corto = guardadas.some((i) => i.estado === 'bajando' || i.id === sigue)
    const vuelven = [...guardadas.filter(primera), ...guardadas.filter((i) => !primera(i))]
      .map((i) => (i.estado === 'frenada' && i.id !== sigue ? i : { ...i, estado: 'espera' as const, resumen: null, problema: null, ...(i.estado === 'bajando' && i.folder ? { retomada: true } : {}) }))
    for (const i of vuelven) anotarCarpeta(i.list)
    const j = t.items.findIndex((i) => i.estado === 'espera')
    t.items = j < 0 ? [...t.items, ...vuelven] : [...t.items.slice(0, j), ...vuelven, ...t.items.slice(j)]
    if (quieta) t.frenada = sigue ? null : g.frenada ?? null
    return corto && !t.frenada
  }
}
