// NAPIA: la cuenta de Soulseek y el menú de arriba, en el contrato entre la pantalla y el proceso principal (aparte de napia.ts,
// que ya está en el largo máximo). La cuenta nunca vuelve a la pantalla: solo si está puesta, si la hizo NAPIA y dónde queda
// guardada la contraseña (EstadoCuenta, que va dentro de SockseekInfo). Quién la guarda: core/sockseek/cuenta.ts.
import type { SockseekInfo } from './napia'

/** Lo que la pantalla sabe de la cuenta de Soulseek. Nunca el usuario ni la contraseña. */
export interface EstadoCuenta {
  /** Hay usuario y hay contraseña: guardados por NAPIA (cifrada) o escritos en la config de sockseek. */
  hasUser: boolean
  hasPass: boolean
  /** La cuenta de Soulseek la inventó NAPIA (nadie más la usa: SoulseekQt abierto no molesta). */
  cuentaAuto: boolean
  /**
   * En esta compu la contraseña queda escrita sin cifrar en la config de sockseek: la portable, un sockseek viejo, o la
   * persona eligió dejarla ahí. Si no, NAPIA la guarda cifrada con la cuenta de Windows.
   */
  cuentaEnArchivo?: boolean
  /** En Mac: la contraseña queda sin cifrar en un archivo de los datos de NAPIA, que solo lee el usuario. */
  cuentaEnMac?: boolean
  /** En Mac, con una cuenta propia guardada por NAPIA: si está en el Llavero (cifrada) o en el archivo. Sin esto, no hay qué pasar. */
  cuentaLlavero?: boolean
  /** Hay una cuenta propia escrita en la config y falta preguntar (una sola vez) si se cifra o se deja (`elegirCuenta`). */
  preguntarCuenta?: boolean
  /** Con la pregunta en pie: NAPIA ya tiene guardada otra cuenta cifrada (si se contesta, esa queda apartada, no se borra). */
  cuentaOtraGuardada?: boolean
  /** La cuenta vale hasta cerrar NAPIA y no quedó guardada (no se pudo cifrar o escribir, o es una NAPIA de prueba). */
  cuentaSinGuardar?: boolean
  /**
   * Hay una cuenta guardada en esta compu y NAPIA no la pudo abrir (se reinstaló Windows, o los datos vienen de otra compu). No
   * se inventa otra sola: la pantalla ofrece reintentar, poner la cuenta o crear una nueva (ahí lo viejo queda apartado).
   */
  cuentaNoAbre?: boolean
  /**
   * La cuenta ya está guardada cifrada y la config de sockseek todavía tiene una contraseña escrita (la misma, o la de la cuenta
   * de antes): NAPIA la saca la próxima vez que arranque, nunca en el mismo arranque en que selló.
   */
  cuentaViejaEnArchivo?: boolean
  /**
   * La config de sockseek tiene una contraseña escrita que NAPIA **no** va a sacar sola: «fija», quiso sacarla en este arranque y
   * el archivo no se dejó modificar; «rara», está escrita de una forma que NAPIA no toca (`login = …`, un `[default]` más abajo);
   * «queda», en Mac: la cuenta en uso se puso en NAPIA y la config, que ahí no se escribe nunca, todavía tiene la de antes.
   */
  cuentaViejaQueda?: 'fija' | 'rara' | 'queda'
  /** Esta compu no puede cifrar ahora: la cuenta que se ponga vale hasta cerrar NAPIA. */
  cuentaNoCifra?: boolean
  /** Es una NAPIA de prueba (otra carpeta de datos): no guarda la cuenta ni escribe la config de sockseek. */
  cuentaDePrueba?: boolean
}

/** Lo que pide el menú de arriba de NAPIA (apps/napia/electron/menu.ts) y hace la pantalla. */
export type AccionMenu = 'abrirLista' | 'carpeta' | 'cuenta' | 'abrirPaila' | 'buscar' | 'bajando' | 'historial' | 'compartir' | 'ajustes' | 'sockseek'

/** Lo que tira `ponerCuenta` cuando el usuario o la contraseña no se pueden usar (espacios en las puntas, comillas). */
export const CUENTA_NO_VALE = 'cuenta'

/** ¿Falló por lo que se escribió? Si no, es que no se pudo guardar. Electron le pone adelante «Error invoking remote method…: Error: ». */
export const esCuentaMalEscrita = (e: unknown): boolean => (e instanceof Error ? e.message : String(e)).replace(/^.*Error: /s, '') === CUENTA_NO_VALE

export interface CuentaNapiaApi {
  /** "Usar otra cuenta": guarda ese usuario y esa contraseña de Soulseek (cifrada; o en la config de sockseek: `cuentaEnArchivo`). `llavero`: en Mac, cifrada con el Llavero. */
  ponerCuenta: (usuario: string, clave: string, llavero?: boolean) => Promise<SockseekInfo>
  /** "Usar una cuenta aparte, hecha por NAPIA": inventa una nueva (core/sockseek/config.ts, cuentaAlAzar) y la guarda igual. */
  cuentaAparte: () => Promise<SockseekInfo>
  /**
   * La respuesta a `preguntarCuenta`: «cifrar» la guarda cifrada (la contraseña sale de la config la próxima vez que se abre
   * NAPIA); «dejar» la deja escrita ahí (para quien usa sockseek por fuera de NAPIA) y no se vuelve a preguntar. `hecho` false: no
   * se pudo cifrar, quedó como estaba. «reintentar» (con `cuentaNoAbre`): vuelve a abrir la cuenta guardada; `hecho`: abrió. En Mac, «llavero» y
   * «archivo» pasan la contraseña guardada de un lado al otro; `hecho` false: quedó donde estaba.
   */
  elegirCuenta: (que: 'cifrar' | 'dejar' | 'reintentar' | 'llavero' | 'archivo') => Promise<{ info: SockseekInfo; hecho: boolean }>
  /** Un renglón del menú de arriba (Abrir una lista, Historial, Cuenta de Soulseek…). */
  onMenu: (cb: (a: AccionMenu) => void) => () => void
}
