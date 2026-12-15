// NAPIA: la cuenta de Soulseek y el menú de arriba, en el contrato entre la pantalla y el proceso principal (aparte de napia.ts,
// que ya está en el largo máximo). La cuenta nunca vuelve a la pantalla: solo si está puesta y si la hizo NAPIA (SockseekInfo).
import type { SockseekInfo } from './napia'

/** Lo que pide el menú de arriba de NAPIA (apps/napia/electron/menu.ts) y hace la pantalla. */
export type AccionMenu = 'abrirLista' | 'carpeta' | 'cuenta' | 'abrirPaila' | 'buscar' | 'bajando' | 'historial' | 'compartir' | 'ajustes' | 'sockseek'

export interface CuentaNapiaApi {
  /** "Usar otra cuenta": pone ese usuario y esa contraseña de Soulseek en la config de sockseek. */
  ponerCuenta: (usuario: string, clave: string) => Promise<SockseekInfo>
  /** "Usar una cuenta aparte, hecha por NAPIA": inventa una nueva (core/sockseek/config.ts, cuentaAlAzar) y la pone en la config. */
  cuentaAparte: () => Promise<SockseekInfo>
  /** Un renglón del menú de arriba (Abrir una lista, Historial, Cuenta de Soulseek…). */
  onMenu: (cb: (a: AccionMenu) => void) => () => void
}
