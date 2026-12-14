// Cómo se presenta PAILA (y NAPIA) ante cada servicio de internet: el User-Agent, en un solo lugar para todo el programa.
// MusicBrainz y los demás piden nombre, versión y una forma de contacto; sin eso nos tratan como anónimos (revisión de
// condiciones de uso del 13/12/2026, docs/pruebas/2026-12-13-condiciones-de-uso.md). El contacto es el repositorio público.

/** El repositorio público del proyecto: la dirección de contacto que va en cada pedido. */
export const REPO_PUBLICO = 'https://github.com/epitelio-ar/PAILA'

/** El User-Agent de un programa de la familia, en el formato que pide MusicBrainz: `PAILA/1.1.0 ( https://… )`. */
export function agente(programa: string, version: string): string {
  return `${programa}/${version || 'sin-version'} ( ${REPO_PUBLICO} )`
}

let actual = agente('PAILA', 'sin-version')
/** Lo pone cada programa al arrancar (con su nombre y su versión): de ahí lo toman los pedidos que no reciben uno. */
export function fijarAgente(programa: string, version: string): void { actual = agente(programa, version) }
/** El User-Agent del programa que está corriendo (sin `fijarAgente`, PAILA sin versión, con el contacto igual). */
export const agenteActual = (): string => actual
