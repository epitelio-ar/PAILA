// Un pedido que llega de afuera (soltar una lista en la ventana, «Ver en PAILA» desde NAPIA, abrir un XML de Rekordbox) se atiende
// una sola vez. Antes quedaba guardado: cada vez que volvías a esa pantalla se reabría la misma vista previa o saltaba al mismo
// lugar, aunque ya la hubieras cerrado (auditoría del 09/12).
const atendidos = new Set<string>()

/** ¿Es la primera vez que se ve este pedido? (`at`: cuándo llegó; cada pedido trae el suyo). Lo deja anotado como atendido. */
export function pedidoNuevo(tipo: string, at: number | null | undefined): boolean {
  if (at == null) return false
  const k = `${tipo}|${at}`
  if (atendidos.has(k)) return false
  atendidos.add(k)
  return true
}
