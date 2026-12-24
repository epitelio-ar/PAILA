// Lo que hace PAILA después de cada escaneo, que también corre cuando entran temas por la Bandeja (main.ts `scanThenAnalyze`):
// - lo que llegó por la Bandeja y ya está en la Música entra a la playlist de su pedido (core/requests.ts `syncLuego`);
// - el ISRC (el código de cada grabación) siempre leído (D227): se lee en segundo plano el de los temas nuevos o cambiados de
//   Música y Para revisar (core/isrc.ts `alDia`). No se ve en la pantalla. Frena antes del próximo tema si PAILA va a mover o
//   escribir archivos, y cada lectura cuenta como "leyendo archivos": lo que mueve espera a que suelte el tema, como con el
//   análisis. Al cerrar PAILA (la base se cierra) se corta solo. Lo que quede, en el próximo escaneo o al traer una lista.
import type { Library } from '@paila/core/library'
import type { IsrcIndex } from '@paila/core/isrc'
import type { Requests } from '@paila/core/requests'
import { soloLectura } from '@paila/core/journal'
import { anotarFalla } from '@paila/core/fallas'

/** Arranca (o se suma a) la pasada de fondo del ISRC; la promesa termina con ella y nunca tira. */
export function isrcEnFondo(lib: Library, isrc: IsrcIndex): Promise<void> {
  // abierta solo para mirar (PAILA_SOLO_LECTURA: capturas, pruebas con una copia de la base) no se pone a leer la Música de nadie
  const parar = () => !!lib.ops.busy || lib.held || soloLectura()
  const leyendo = async <T>(fn: () => Promise<T>): Promise<T> => { lib.reading++; try { return await fn() } finally { lib.reading-- } }
  return isrc.alDia({ parar, leyendo }).then(() => {}, (e) => anotarFalla('leer los ISRC después del escaneo', e))
}

export function trasEscanear(lib: Library, s: { requests: Requests; isrc: IsrcIndex }, sendUi: (canal: string, dato: unknown) => void): () => void {
  return () => {
    void isrcEnFondo(lib, s.isrc)
    void s.requests.syncLuego().then((n) => { if (n) sendUi('requests:changed', null) }, () => { /* se revisa en la próxima */ })
  }
}
