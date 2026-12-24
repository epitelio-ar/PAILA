// NAPIA: la cuenta de Soulseek sin dejar la contraseña escrita a la vista (E153, 22/12/2026). Hasta la 1.1.11 NAPIA la escribía
// tal cual en `sockseek.conf`, que cualquier programa de la PC puede leer y que va a los respaldos de la carpeta del usuario.
// Tres formas, según dónde corre (`donde`, que se mira una vez por operación):
// - «cofre»: en Windows, con NAPIA instalada y un sockseek que recibe la cuenta por el ambiente (aceptaCuenta, config.ts). El
//   usuario queda en claro y la contraseña sellada con la cuenta de Windows (datos/cofre.ts) en un archivo propio de los datos de
//   NAPIA; se abre una vez, después de «ready», y queda en memoria. A sockseek se le pasa por el ambiente (`paraMotor`), nunca
//   por argumentos (se ven en la lista de procesos) ni a un registro.
// - «archivo»: en Mac, en la portable, con un sockseek más viejo o si la persona eligió dejarla: todo como antes, en la config.
// - «prestada»: una NAPIA de prueba (otra carpeta de datos: NAPIA_USER_DATA, PAILA_PRUEBA). La config de sockseek que ve es la de
//   verdad de la persona: **no se escribe nunca** (ni pasar, ni sacar la línea, ni inventar) y el cofre no se toca. Una cuenta
//   cargada en las dos casillas vale en memoria hasta cerrarla.
// Pasar lo viejo a lo nuevo va en dos tiempos (`pasar`): en un arranque se sella, **se vuelve a abrir lo sellado y se compara**, y
// queda guardado; la config no se toca. Recién en un arranque posterior, cuando lo guardado se leyó del disco y abrió igual a lo
// de la config, se saca la línea de la contraseña. Con la cuenta que inventó NAPIA, en silencio; con una propia se pregunta una
// vez (`responder`): cifrarla, o dejarla en el archivo («uso sockseek por fuera de NAPIA»).
// La línea de la contraseña sale de la config **solo** así: en un arranque posterior al que selló (la llave del cofre la guarda el
// sistema unos segundos después del primer sellado, o al salir bien: si NAPIA muere antes, lo sellado no abre nunca más).
// Mientras la config tenga la cuenta entera, manda la config (no se pasa nada por el ambiente), salvo que la de NAPIA se haya
// puesto después a mano (`manda`): ahí vale la de NAPIA y la contraseña vieja sale de la config en el arranque siguiente.
// Nunca se pierde una cuenta guardada: si no abre (otro Windows, datos copiados de otra compu, NAPIA cerrada de golpe apenas la
// guardó) o su archivo no se puede leer, no se inventa otra ni se pisa; la pantalla lo dice y recién al elegir otra cuenta lo
// viejo se aparta (no se borra). Sin excepciones: ninguna cuenta se reemplaza callada.
// No importa Electron ni toca el disco por su cuenta: recibe la caja y los lugares (tests/napia-cuenta-cofre.test.ts).
import { createHmac, randomBytes } from 'node:crypto'
import { sellar, abrir, sePuedeCifrar, type CajaDelSistema } from '../datos/cofre'
import type { EstadoCuenta } from '@paila/shared/napia-cuenta'
import { aceptaCuenta, configConCuenta, cuentaAlAzar, ponerCuenta } from './config'
import { enConf, sacarClave, type CuentaEnConf } from './cuenta-texto'

export { leerCuenta, sacarClave } from './cuenta-texto'

export interface Cuenta { usuario: string; clave: string }

/** Las variables con las que sockseek recibe la cuenta (cuenta.patch): las lee y las borra de su proceso. */
export const VAR_USUARIO = 'SOCKSEEK_USERNAME', VAR_CLAVE = 'SOCKSEEK_PASSWORD'

/**
 * Lo que queda en el archivo de la cuenta: el usuario en claro, la contraseña sellada (`dpapi:…`), si eligió dejarla en la config,
 * y `manda`: la cuenta se puso desde NAPIA y la config todavía tiene la contraseña vieja (sale en el arranque siguiente), así que
 * vale la de NAPIA. Lo demás que traiga el archivo no se mira ni se vuelve a escribir.
 */
export interface CuentaGuardada { usuario?: string; clave?: string; dejar?: boolean; manda?: boolean }

export interface DepsCuenta {
  /** `safeStorage` de Electron. Solo se usa en modo «cofre», y siempre después de «ready» (lo cuida quien llama a `alDia`). */
  caja: CajaDelSistema
  /**
   * El archivo de la cuenta, en los datos de NAPIA. `leer`: null si no existe; **tira** si existe y no se pudo leer (eso nunca
   * cuenta como vacío). `apartar`: deja una copia de lo que hay en un archivo aparte, antes de reemplazarlo.
   */
  lugar: { leer(): CuentaGuardada | null; guardar(c: CuentaGuardada): void; apartar(): void }
  /** El sockseek.conf que usa NAPIA: su texto (null: no hay archivo; tira si no se pudo leer) y cómo escribirlo. */
  conf: { leer(): string | null; escribir(texto: string): void }
  /** `cuentaAuto` de napia.json: la cuenta la inventó NAPIA (true) o la puso la persona. */
  auto: { leer(): boolean; poner(v: boolean): void }
  /**
   * Dónde corre: el sistema, si es la portable, la versión del sockseek en uso, si se puede inventar una cuenta (hay sockseek) y
   * `prestada`: la carpeta de datos no es la normal de la NAPIA instalada (una de prueba).
   */
  donde(): { plataforma: string; portable: boolean; version: string | null; inventar: boolean; prestada?: boolean }
  azar(n: number): Uint8Array
}

interface Donde { modo: 'cofre' | 'archivo' | 'prestada'; version: string | null; inventar: boolean }
const igual = (a: Cuenta | null, b: { usuario: string | null; clave: string | null }) => !!a && a.usuario === b.usuario && a.clave === b.clave

export class CuentaNapia {
  private g: CuentaGuardada | null = null
  /** El archivo de la cuenta está y no se pudo leer. */
  private ilegible = false
  private mem: Cuenta | null = null
  /** Lo que se leyó del disco y abrió (al arrancar o al reintentar): solo contra eso se saca la contraseña de la config. */
  private deAntes: Cuenta | null = null
  private abierta = false
  private cifra = false
  /** Hay una cuenta guardada que no abrió, o su archivo no se pudo leer: no se inventa otra ni se pisa. */
  private noAbrio = false
  private sinGuardar = false
  /** La cuenta se puso en esta sesión (no quedó guardada, o la config todavía tiene la vieja): manda igual hasta cerrar. */
  private forzada = false
  /** La cuenta de esta sesión no quedó guardada: si la inventó NAPIA o no, sin cambiar lo anotado de la que sí está guardada. */
  private autoMem: boolean | null = null
  /** En este arranque se quiso sacar la contraseña de la config y no se pudo escribir (solo lectura, un antivirus). */
  private noSalio = false
  private cola: Promise<void> = Promise.resolve()
  /** Para la marca de la cuenta: una llave al azar por sesión, así la marca no sirve para adivinar la contraseña. */
  private readonly sal = randomBytes(32)

  constructor(private readonly d: DepsCuenta) {}

  private guardada(): CuentaGuardada {
    if (!this.g) { try { this.g = this.d.lugar.leer() ?? {}; this.ilegible = false } catch { this.g = {}; this.ilegible = true } }
    return this.g
  }

  /** Primero al disco: si no se pudo escribir, lo que se recuerda sigue siendo lo que hay en el disco. */
  private guardar(g: CuentaGuardada): void { this.d.lugar.guardar(g); this.g = g; this.ilegible = false }

  private hayGuardada(): boolean { const g = this.guardada(); return this.ilegible || !!(g.usuario && g.clave) }

  /** Dónde corre, mirado una sola vez por operación (la versión de sockseek puede llegar en el medio). */
  private donde(): Donde {
    const d = this.d.donde()
    const modo = d.prestada ? 'prestada' : d.plataforma === 'win32' && !d.portable && aceptaCuenta(d.version) && !this.guardada().dejar ? 'cofre' : 'archivo'
    return { modo, version: d.version, inventar: d.inventar }
  }

  /** La config de sockseek: su texto y la cuenta que dice. `ilegible`: está y no se pudo leer (no se inventa ni se escribe encima). */
  private conf(): { texto: string | null; c: CuentaEnConf; ilegible: boolean } {
    try { const texto = this.d.conf.leer(); return { texto, c: enConf(texto), ilegible: false } } catch { return { texto: null, c: enConf(null), ilegible: true } }
  }

  /** La cuenta que NAPIA le pasa a sockseek: la suya, si es la que vale. Con la cuenta entera en la config, manda la config. */
  private mia(modo: Donde['modo'], c: CuentaEnConf): Cuenta | null {
    if (!this.mem || modo === 'archivo') return null
    if (modo === 'prestada' || this.forzada || this.guardada().manda) return this.mem
    return c.hayUsuario && c.hayClave ? null : this.mem
  }

  /** Hay una cuenta en la config que NAPIA puede pasar al cofre y todavía no pasó. */
  private porPasar(c: CuentaEnConf): boolean { return !c.rara && !!c.usuario && !!c.clave && !igual(this.mem, c) && !this.guardada().manda }

  /**
   * Lo que sabe la pantalla (nunca la cuenta): `conf` es lo que dice la config de sockseek (readConfig). Antes de abrir el
   * cofre, «hay cuenta» si el archivo tiene una guardada (todavía no se sabe si abre).
   */
  estado(conf: { hasUser: boolean; hasPass: boolean }): EstadoCuenta {
    const { modo } = this.donde(), k = this.conf().c, g = this.guardada(), auto = this.autoMem ?? this.d.auto.leer(), cofre = modo === 'cofre'
    // la de NAPIA se puso después que la de la config y no abrió: la de la config es la vieja, no cuenta como «hay cuenta»
    const vieja = cofre && this.noAbrio && !this.mem && !!g.manda
    const hayUsuario = !vieja && (conf.hasUser || k.hayUsuario), hayClave = !vieja && (conf.hasPass || k.hayClave), entera = hayUsuario && hayClave
    const mia = cofre && !this.abierta ? !entera && !this.ilegible && !!(g.usuario && g.clave) : !!this.mia(modo, { ...k, hayUsuario, hayClave })
    const preguntar = cofre && this.abierta && this.cifra && !auto && this.porPasar(k)
    const escrita = cofre && this.abierta && !!this.mem && !this.sinGuardar && !k.rara && !!k.clave && (!!g.manda || igual(this.mem, k))
    return {
      hasUser: hayUsuario || mia, hasPass: hayClave || mia, cuentaAuto: auto, cuentaEnArchivo: modo === 'archivo', cuentaDePrueba: modo === 'prestada',
      preguntarCuenta: preguntar, cuentaOtraGuardada: preguntar && this.hayGuardada(),
      cuentaSinGuardar: mia && this.sinGuardar, cuentaNoAbre: cofre && this.noAbrio && !mia && !entera, cuentaNoCifra: cofre && this.abierta && !this.cifra,
      // ya está sellada y la config todavía tiene una contraseña escrita, que sale en el próximo arranque (los dos tiempos)…
      cuentaViejaEnArchivo: escrita && !this.noSalio,
      // …o que no va a salir sola: NAPIA no pudo escribir la config, o está escrita de una forma que NAPIA no toca
      cuentaViejaQueda: !cofre || !this.abierta ? undefined : k.rara && k.claveEscrita ? 'rara' : escrita && this.noSalio ? 'fija' : undefined,
    }
  }

  /**
   * Para el sockseek que entra a Soulseek (la corrida suelta, el servidor de la conexión única, «Ver qué hay en la red»): las dos
   * variables de ambiente y una marca que cambia si cambia la cuenta (el servidor se rearma). null: no se pasa nada (la cuenta
   * está en la config, o no hay). La marca no es la contraseña ni sirve para sacarla.
   */
  paraMotor(): { marca: string; ambiente: Record<string, string> } | null {
    const c = this.mia(this.donde().modo, this.conf().c)
    if (!c) return null
    return { marca: createHmac('sha256', this.sal).update(`${c.usuario}\0${c.clave}`).digest('hex'), ambiente: { [VAR_USUARIO]: c.usuario, [VAR_CLAVE]: c.clave } }
  }

  /** Abre el cofre (una vez), pasa lo viejo a lo nuevo si se puede hacer en silencio e inventa una cuenta si no hay ninguna. De a una. */
  alDia(): Promise<void> {
    return this.enFila(() => this.ponerAlDia()).catch(() => { /* sin permiso para escribir: queda la pantalla para ponerla a mano */ })
  }

  /** Lo que cambia la cuenta va de a uno: abrir, pasar, inventar, poner y responder no se pisan entre sí. */
  private enFila<T>(f: () => Promise<T>): Promise<T> {
    const r = this.cola.then(f)
    this.cola = r.then(() => {}, () => {})
    return r
  }

  private async ponerAlDia(): Promise<void> {
    const d = this.donde()
    if (d.modo === 'prestada') return
    if (d.modo === 'cofre') { await this.abrirCofre(); await this.pasar() }
    const k = this.conf()
    if (!d.inventar || k.ilegible) return
    // en el archivo, como siempre: solo si no hay ni usuario ni contraseña (y tampoco una cuenta guardada por NAPIA: pasa si
    // todavía no se sabe la versión de sockseek). En el cofre: con el cofre ya abierto, si no hay contraseña en ningún lado y la
    // cuenta era de NAPIA o no hay nada de nada. Una guardada que no abrió no se pisa nunca
    const falta = d.modo === 'cofre' ? this.abierta && !this.noAbrio && !this.mem && !k.c.hayClave && (this.d.auto.leer() || !k.c.hayUsuario)
      : !k.c.hayUsuario && !k.c.hayClave && !this.hayGuardada()
    if (falta) await this.ponerYa(cuentaAlAzar(this.d.azar), true, d)
  }

  private async abrirCofre(): Promise<void> {
    if (this.abierta) return
    this.cifra = await sePuedeCifrar(this.d.caja)
    const g = this.guardada()
    if (this.ilegible) this.noAbrio = true
    else if (g.usuario && g.clave) {
      const { usuario, clave } = g, r = await abrir(this.d.caja, clave)
      if (r.valor) {
        this.mem = { usuario, clave: r.valor }; this.sinGuardar = false
        // el sistema pidió volver a cifrar (cambió la llave): lo re-sellado se reabre antes de guardarlo y, como eso nuevo todavía
        // no se leyó del disco en un arranque propio, en este no se saca nada de la config (`deAntes` queda sin poner)
        if (r.guardarDeNuevo) await this.reSellar(r.guardarDeNuevo, r.valor)
        else if (!r.pidioCifrar) this.deAntes = this.mem
      } else this.noAbrio = true
    }
    this.abierta = true
  }

  private async reSellar(sellado: string, valor: string): Promise<void> {
    const g = this.guardada()
    try { if ((await abrir(this.d.caja, sellado)).valor === valor) this.guardar({ usuario: g.usuario, clave: sellado, ...(g.manda ? { manda: true } : {}) }) } catch { /* queda la de antes, que abre */ }
  }

  /**
   * Sella la contraseña, la vuelve a abrir y compara; la guarda y relee el archivo: recién ahí vale. false: no quedó guardada (y
   * lo que había sigue en su lugar). `apartar`: si había otra cuenta guardada, queda una copia aparte antes de reemplazarla.
   * `manda`: va escrito junto con lo sellado, en la misma escritura (la config tiene la contraseña de otra cuenta).
   */
  private async sellarComprobando(c: Cuenta, apartar: boolean, manda = false): Promise<boolean> {
    try {
      const s = await sellar(this.d.caja, c.clave)
      if (!s || (await abrir(this.d.caja, s)).valor !== c.clave) return false
      if (apartar && this.hayGuardada()) this.d.lugar.apartar()
      this.guardar({ usuario: c.usuario, clave: s, ...(manda ? { manda } : {}) })
      const leido = this.d.lugar.leer()
      if (leido?.usuario === c.usuario && leido.clave === s) return true
    } catch { /* no se pudo cifrar, apartar, escribir o releer */ }
    this.g = null // lo que valga es lo que diga el disco
    return false
  }

  /** false: la config no se dejó escribir. Queda anotado para este arranque (`noSalio`): la pantalla no promete que sale sola. */
  private sacarDeLaConfig(texto: string): boolean {
    try { this.d.conf.escribir(sacarClave(texto)); this.noSalio = false; return true } catch { this.noSalio = true; return false }
  }

  /** Primer tiempo: la cuenta de la config queda sellada y guardada. La config no se toca (mientras, manda ella). */
  private async sellarDeLaConfig(c: Cuenta): Promise<boolean> {
    if (!(await this.sellarComprobando(c, true))) return false
    this.mem = c; this.sinGuardar = false; this.noAbrio = false; this.forzada = false; this.autoMem = null
    return true
  }

  /** Pasar la cuenta de la config al cofre, en dos tiempos (arriba). Con una cuenta propia, el primero espera la respuesta. */
  private async pasar(): Promise<void> {
    const k = this.conf(), g = this.guardada()
    if (k.texto == null || k.c.rara || !k.c.clave) return
    // la de NAPIA se puso a mano en un arranque anterior: ahora que se leyó del disco y abrió, sale de la config la contraseña vieja
    if (g.manda) { if (this.deAntes && this.sacarDeLaConfig(k.texto)) this.guardar({ usuario: g.usuario, clave: g.clave }); return }
    if (!k.c.usuario) return
    const c = { usuario: k.c.usuario, clave: k.c.clave }
    // segundo tiempo: lo guardado se leyó del disco, abrió y es lo mismo que dice la config
    if (igual(this.deAntes, c)) { this.sacarDeLaConfig(k.texto); return }
    if (this.d.auto.leer() && !igual(this.mem, c)) await this.sellarDeLaConfig(c)
  }

  /**
   * Pone una cuenta: la que se escribió en las dos casillas o una al azar (`auto`). En modo «cofre» va sellada; si la config
   * tiene una contraseña (la vieja), **no se saca ahora**: queda marcado que manda la de NAPIA y sale en el arranque siguiente,
   * cuando lo sellado se leyó del disco y abrió. Si no se pudo cifrar o guardar, vale en memoria hasta cerrar NAPIA, no se toca
   * nada de lo que había (tampoco si la cuenta guardada era de NAPIA o propia) y la pantalla lo dice. En modo «archivo», a la
   * config, como siempre.
   */
  poner(c: Cuenta, auto: boolean): Promise<void> { return this.enFila(() => this.ponerYa(c, auto, this.donde())) }

  private async ponerYa(c: Cuenta, auto: boolean, d: Donde): Promise<void> {
    let quedo = false
    if (d.modo === 'prestada') {
      // una NAPIA de prueba: ni la config de sockseek (es la de verdad) ni el cofre. Vale hasta cerrarla, por el ambiente
      if (!aceptaCuenta(d.version)) throw new Error('prestada')
      this.mem = c; this.sinGuardar = true; this.forzada = true
    } else if (d.modo === 'cofre') {
      await this.abrirCofre()
      // la config tiene una contraseña (la vieja) o no se pudo leer: manda la de NAPIA, y queda escrito junto con lo sellado
      const k = this.conf(), manda = k.ilegible || k.c.hayClave
      const guardada = quedo = await this.sellarComprobando(c, this.noAbrio, manda)
      this.mem = c; this.sinGuardar = !guardada
      if (guardada) this.noAbrio = false
      this.forzada = !guardada || manda
    } else {
      const k = this.conf()
      if (k.ilegible) throw new Error('config')
      this.d.conf.escribir(k.texto != null ? ponerCuenta(k.texto, c.usuario, c.clave) : auto ? configConCuenta(c.usuario, c.clave) : ponerCuenta('', c.usuario, c.clave))
      quedo = true
    }
    // «la inventó NAPIA» se anota solo si la cuenta quedó guardada: si no, lo anotado sigue siendo de la que sí está guardada
    if (quedo) { this.d.auto.poner(auto); this.autoMem = null } else this.autoMem = auto
  }

  /**
   * «cifrar» / «dejar»: la respuesta a la pregunta de la cuenta propia que está escrita en la config. «cifrar» la sella y la
   * guarda (false: no se pudo, queda como estaba); la línea sale de la config en el arranque siguiente. «dejar»: no se toca ni
   * se vuelve a preguntar; desde ahí todo va por la config. Si había otra cuenta guardada, queda apartada.
   * «reintentar»: vuelve a leer y abrir la cuenta guardada que no abrió (true: ahora sí).
   */
  responder(que: 'cifrar' | 'dejar' | 'reintentar'): Promise<boolean> {
    return this.enFila(async () => {
      if (que === 'reintentar') {
        if (!this.mem) { this.g = null; this.abierta = false; this.noAbrio = false; try { await this.ponerAlDia() } catch { /* sigue sin abrir */ } }
        return !this.noAbrio
      }
      if (this.donde().modo !== 'cofre') return false
      await this.abrirCofre()
      // solo si la pregunta está en pie: sin la cuenta entera en la config no hay nada que cifrar ni que dejar
      const k = this.conf().c
      if (!this.porPasar(k)) return false
      if (que === 'cifrar') return this.sellarDeLaConfig({ usuario: k.usuario!, clave: k.clave! })
      if (this.hayGuardada()) this.d.lugar.apartar()
      this.guardar({ dejar: true })
      this.mem = null; this.noAbrio = false; this.forzada = false; this.autoMem = null
      return true
    })
  }
}
