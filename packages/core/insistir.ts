// Probar de nuevo, enseguida, lo que no se pudo porque en ese instante otro programa tenía el archivo (el antivirus, una copia de
// respaldo). Lo usan los datos que se guardan (datos/ajustes.ts), pasar un archivo a otro disco (safefs.ts) y el índice de una lista de NAPIA.
const RESPIRO = new Int32Array(new SharedArrayBuffer(4))

/** ¿Es de las fallas que se pasan solas? */
export const deUnInstante = (e: unknown) => ['EPERM', 'EACCES', 'EBUSY'].includes((e as NodeJS.ErrnoException | null)?.code ?? '')

/** Hace algo con un archivo; si está tomado, prueba dos veces más, 40 ms después. Otro error sale en el momento. */
export function insistir<T>(hacer: () => T): T {
  for (let i = 0; ; i++) {
    try { return hacer() } catch (e) {
      if (i === 2 || !deUnInstante(e)) throw e
      Atomics.wait(RESPIRO, 0, 0, 40)
    }
  }
}
