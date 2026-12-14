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
}

export class SegundoPlano {
  /** Sin ventana, compartiendo (el ícono de la bandeja está puesto). */
  enBandeja = false
  private saliendo = false
  private prendiendo: Promise<boolean> | null = null

  constructor(private readonly d: DepsSegundoPlano) {}

  /** Una sola prueba de prender a la vez: dos avisos seguidos esperan la misma (nunca dos conexiones). */
  private asegurar(): Promise<boolean> {
    this.prendiendo ??= this.d.prender().catch(() => false).finally(() => { this.prendiendo = null })
    return this.prendiendo
  }

  private async conectar() {
    this.d.bandeja(true, 'conectando')
    const ok = await this.asegurar()
    if (this.enBandeja && !this.saliendo) this.d.bandeja(true, ok ? 'ok' : 'sin')
  }

  /** Se cerró la última ventana: 'bandeja' si hay algo que compartir (sigue en segundo plano), si no 'salir'. */
  alCerrarVentana(): 'bandeja' | 'salir' {
    if (this.saliendo || !this.d.comparte()) return 'salir'
    this.enBandeja = true
    void this.conectar()
    return 'bandeja'
  }

  /** Arrancó oculta (al prender la compu): a la bandeja si hay algo que compartir; si no, no queda nada que hacer. */
  alArrancarOculta(): 'bandeja' | 'salir' {
    return this.alCerrarVentana()
  }

  /** Se abrió la ventana (desde la bandeja o abriendo NAPIA de nuevo): usa la misma conexión; el ícono sobra. */
  alAbrirVentana() {
    if (!this.enBandeja) return
    this.enBandeja = false
    this.d.bandeja(false, 'ok')
  }

  /** Cambió lo que se comparte con la ventana abierta: si ya no hay nada, no se queda en segundo plano. */
  get quedaPrendida(): boolean { return this.d.comparte() }

  /** «Dejar de compartir» desde la bandeja: se cierra la conexión y el programa (no queda nada para hacer sin ventana). */
  async dejarDeCompartir() { await this.salir() }

  /** «Salir»: cierra limpio la conexión y el programa. */
  async salir() {
    if (this.saliendo) return
    this.saliendo = true
    this.enBandeja = false
    this.d.bandeja(false, 'ok')
    try { await this.d.apagar() } catch { /* el programa se cierra igual: will-quit mata lo que quede */ }
    this.d.salir()
  }
}
