// NAPIA: lo que recibe y lo que guarda el guardián de la cuenta de Soulseek (cuenta.ts, que dice las reglas), y la espera con tope
// para el cartel del Llavero de la Mac.
import type { CajaDelSistema } from '../datos/cofre'
import { aceptaCuenta } from './config'

export interface Cuenta { usuario: string; clave: string }
export const igual = (a: Cuenta | null, b: { usuario: string | null; clave: string | null }) => !!a && a.usuario === b.usuario && a.clave === b.clave

/** Cómo queda la contraseña en el archivo: sellada por Windows, en claro (Mac) o sellada con el Llavero (Mac, si se eligió). */
export type Como = 'cofre' | 'claro' | 'llavero'
export interface Donde { modo: 'cofre' | 'propio' | 'archivo' | 'prestada'; version: string | null; inventar: boolean }

/** Dónde va la cuenta según dónde corre. `dejar`: la persona eligió dejarla en la config (se mira solo en Windows). */
export function modoDe(d: ReturnType<DepsCuenta['donde']>, dejar: () => boolean): Donde['modo'] {
  if (d.prestada) return 'prestada'
  if (d.plataforma === 'darwin' && !d.portable && (d.version === null || aceptaCuenta(d.version))) return 'propio'
  return d.portable || !aceptaCuenta(d.version) || d.plataforma !== 'win32' || dejar() ? 'archivo' : 'cofre'
}

/**
 * Lo que queda en el archivo de la cuenta: el usuario en claro, la contraseña sellada (`dpapi:…`; en Mac, `texto:…`), si eligió dejarla en la config,
 * y `manda`: la cuenta se puso desde NAPIA y la config todavía tiene la contraseña vieja (sale en el arranque siguiente), así que
 * vale la de NAPIA. Lo demás que traiga el archivo no se mira ni se vuelve a escribir.
 */
export interface CuentaGuardada { usuario?: string; clave?: string; dejar?: boolean; manda?: boolean; /** En Mac: la persona eligió el Llavero. */ llavero?: boolean }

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
  /** Cuánto se espera a que alguien conteste el cartel del Llavero (ms). */
  tope?: number
}

/** Espera como mucho `ms`. null: nadie contestó a tiempo, y lo que llegue después no se usa. */
export function conTope<R>(p: Promise<R>, ms = 60_000): Promise<R | null> {
  let reloj: ReturnType<typeof setTimeout>
  return Promise.race([p, new Promise<null>((r) => { reloj = setTimeout(() => r(null), ms) })]).finally(() => clearTimeout(reloj))
}
