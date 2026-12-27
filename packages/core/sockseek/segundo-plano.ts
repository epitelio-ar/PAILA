// NAPIA: seguir compartiendo con la ventana cerrada (pedido del autor, 14/12/2026: «compartir continuamente, no solo con NAPIA
// abierta y descargando»). Es el mismo proceso de NAPIA sin ventana, con un ícono en la bandeja de Windows, y la misma conexión
// única a Soulseek (servidor.ts): abrir la ventana de nuevo la reutiliza, nunca se prenden dos. Acá, lo que se decide sin tocar la
// máquina (qué hacer al cerrar la ventana, al arrancar oculta, al «Dejar de compartir» y al «Salir»); lo de Electron (la bandeja,
// el arranque con Windows) está en apps/napia/electron/segundo-plano.ts. Tests sin reloj: tests/napia-segundo-plano.test.ts.
import { aceptaCompartir, aceptaConexion } from './config'
import { noSePuedeCompartir, type Compartir } from './compartir'

/** ¿Hay algo para compartir en segundo plano? Carpeta elegida que se puede y existe, y un sockseek que sabe compartir por la conexión única. */
export function comparteAhora(c: Compartir, o: { existe: boolean; version: string | null; exe: string | null; datos: string[] }): boolean {
  return !!c.carpeta && o.existe && !!o.exe && aceptaCompartir(o.version) && aceptaConexion(o.version) && !noSePuedeCompartir(c.carpeta, o.datos)
}

/**
 * ¿Esta NAPIA pone su ícono al lado del reloj? Toda la que se ve, también con otra carpeta de datos (la prueba con personas): la
 * pantalla promete que sigue compartiendo ahí. Las ocultas o abiertas para una captura, no: cada una le dejaba un ícono al autor
 * (23/12). `NAPIA_CON_ICONO=1` lo pide igual, para probar el ícono.
 */
export const llevaIcono = (env: Record<string, string | undefined>): boolean =>
  env.NAPIA_CON_ICONO === '1' || !(env.NAPIA_OCULTA || env.NAPIA_SNAPSHOT)

/**
 * Qué se le pide al sistema sobre arrancar con la compu; null: nada. En Mac, Electron no le pasa argumentos al que arranca con la
 * sesión: se abriría PAILA con su ventana y no NAPIA escondida, así que ahí no se anota nunca, y solo se saca si estaba anotada (la
 * 1.2.0 la anotaba). Pedir que se saque lo que nunca se anotó dejaba «Operation not permitted» en la consola cada vez que se abría.
 */
export function arranqueConLaCompu(sistema: string, quiere: boolean, anotada: () => boolean): boolean | null {
  return sistema !== 'darwin' ? quiere : anotada() ? false : null
}

/**
 * En Mac, tocar el ícono con NAPIA abierta. La Mac no distingue PAILA de NAPIA (son la misma app), así que no se sabe cuál se quiso.
 * Con la ventana de NAPIA abierta, viene NAPIA y nada más: a quien usa solo NAPIA le molestaría que se abra PAILA (el autor, 26/12).
 * PAILA se abre desde el clic derecho del ícono (menu.ts, `menuDock`). Sin ventana, compartiendo: PAILA (se abre, o viene la que está).
 */
export const alTocarElDock = (conVentana: boolean): 'napia' | 'paila' => (conVentana ? 'napia' : 'paila')

export type Conexion = 'conectando' | 'ok' | 'sin'

export interface DepsSegundoPlano {
  /** ¿Hoy se está compartiendo algo (lo que dice comparteAhora)? */
  comparte: () => boolean
  /** Prende (o reutiliza) la conexión única con lo que se comparte; false: no quedó prendida. Idempotente: es `servidor.url()`. */
  prender: () => Promise<boolean>
  /** Cierra la conexión única. */
  apagar: () => Promise<void>
  /** Cierra el programa. */
  salir: () => void
  /** Muestra u oculta el ícono de la bandeja, con cómo está la conexión. */
  bandeja: (visible: boolean, conexion: Conexion) => void
  /** false: una NAPIA oculta, sin ícono (llevaIcono). Tampoco sigue sin ventana: quedaría corriendo sin que se vea ni se pueda cerrar. */
  conIcono?: boolean
}

/** El ícono de la bandeja está mientras se comparte, con la ventana abierta o cerrada (como Discord o Spotify; el autor, 1.1.4:
 * «el ícono se desaparece cuando abrís NAPIA»). Saliendo, nunca. */
export const iconoVisible = (comparte: boolean, saliendo: boolean): boolean => comparte && !saliendo

export class SegundoPlano {
  /** Sin ventana, compartiendo (sigue en segundo plano). */
  enBandeja = false
  private saliendo = false
  /** Cómo está la conexión, para el ícono (con la ventana abierta también). */
  private conexion: Conexion = 'conectando'
  private prendiendo: Promise<boolean> | null = null

  constructor(private readonly d: DepsSegundoPlano) {}

  /** Una sola prueba de prender a la vez: dos avisos seguidos esperan la misma (nunca dos conexiones). */
  private asegurar(): Promise<boolean> {
    this.prendiendo ??= this.d.prender().catch(() => false).finally(() => { this.prendiendo = null })
    return this.prendiendo
  }

  private async conectar() {
    this.conexion = 'conectando'; this.icono()
    const ok = await this.asegurar()
    if (this.enBandeja && !this.saliendo) { this.conexion = ok ? 'ok' : 'sin'; this.icono() }
  }

  /** Pone o saca el ícono según la regla (iconoVisible): una sola llamada por cambio; quien dibuja no crea dos. */
  icono() { this.d.bandeja(this.d.conIcono !== false && iconoVisible(this.d.comparte(), this.saliendo), this.conexion) }

  /** Cambió la conexión (la ventana abierta usa la misma): el ícono lo dice. */
  alCambiarConexion(c: Conexion) { this.conexion = c; this.icono() }

  /** Cambió lo que se comparte (empezar o dejar de compartir con la ventana abierta): el ícono aparece o se va. */
  alCambiarCompartir() { this.icono() }

  /** Si se cierra la ventana, ¿NAPIA sigue en la bandeja? (Si no, se cierra del todo.) */
  get seQueda(): boolean { return !this.saliendo && this.d.conIcono !== false && this.d.comparte() }

  /** Se cerró la última ventana: 'bandeja' si hay algo que compartir (sigue en segundo plano), si no 'salir'. */
  alCerrarVentana(): 'bandeja' | 'salir' {
    if (!this.seQueda) return 'salir'
    this.enBandeja = true
    void this.conectar()
    return 'bandeja'
  }

  /** Arrancó oculta (al prender la compu): a la bandeja si hay algo que compartir; si no, no queda nada que hacer. */
  alArrancarOculta(): 'bandeja' | 'salir' {
    return this.alCerrarVentana()
  }

  /** Se abrió la ventana (al arrancar, desde la bandeja o abriendo NAPIA de nuevo): usa la misma conexión; el ícono queda si se comparte. */
  alAbrirVentana() {
    const estaba = this.enBandeja
    this.enBandeja = false
    // venía de la bandeja: el ícono ya estaba y se queda (sin preguntar de nuevo); al arrancar, lo pone el programa después de dibujar (icono())
    if (estaba) this.icono()
  }

  /** Cambió lo que se comparte con la ventana abierta: si ya no hay nada, no se queda en segundo plano. */
  get quedaPrendida(): boolean { return this.d.comparte() }

  /** «Dejar de compartir» desde la bandeja: sin ventana se cierra la conexión y el programa (no queda nada para hacer); con la
   * ventana abierta, NAPIA sigue y el ícono se va (alCambiarCompartir, cuando se guarda que ya no se comparte). */
  async dejarDeCompartir() { if (this.enBandeja) await this.salir(); else this.icono() }

  /** «Salir»: cierra limpio la conexión y el programa. */
  async salir() {
    if (this.saliendo) return
    this.saliendo = true
    this.enBandeja = false
    this.icono()
    try { await this.d.apagar() } catch { /* el programa se cierra igual: will-quit mata lo que quede */ }
    this.d.salir()
  }
}
