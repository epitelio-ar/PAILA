// Mostrar la ventana principal cuando la pantalla ya se dibujó (`ready-to-show`), o igual a los pocos segundos si ese aviso no
// llega (la pantalla no carga): antes PAILA o NAPIA quedaban abiertas sin ventana (revisión de código del 13/12, m6). Sin Electron
// adentro: recibe la ventana por lo que usa, así se puede probar.

/** Cuánto se espera a que la pantalla esté dibujada antes de mostrar la ventana igual (ms). */
export const ESPERA_VENTANA = 8000

export function mostrarCuandoEste(w: { once(evento: 'ready-to-show', f: () => void): unknown; isDestroyed(): boolean }, mostrar: () => void, ms = ESPERA_VENTANA) {
  let vista = false
  const una = () => { if (vista || w.isDestroyed()) return; vista = true; clearTimeout(reloj); mostrar() }
  const reloj = setTimeout(una, ms)
  w.once('ready-to-show', una)
}
