// NAPIA, «Hecho con» (Ajustes): NAPIA busca y baja con una versión modificada de sockseek (de fiso64) y de Soulseek.NET (de
// jpdillingham). El autor, 15/12: «si ya es nuestra versión, ¿por qué no le ponemos nombres? para dar crédito». La pantalla solo
// puede abrir estas dos páginas, fijas acá (nunca una dirección que venga de afuera).
import { shell } from 'electron'
import { pedido } from './pedidos'

export const CREDITOS = {
  sockseek: 'https://github.com/fiso64/sockseek',
  soulseekNet: 'https://github.com/jpdillingham/Soulseek.NET',
} as const

export function registrarCreditos() {
  pedido('napia:abrirCredito', (_e, que: keyof typeof CREDITOS) => { if (Object.hasOwn(CREDITOS, que)) void shell.openExternal(CREDITOS[que]) })
}
