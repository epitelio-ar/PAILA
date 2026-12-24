// Reemplazar un archivo por su temporal de una vez (en Windows y en la Mac un renombre no queda a medias). Un antivirus o el
// indexador de Windows que justo está leyendo uno de los dos lo puede trabar un instante: se reintenta unas veces. Lo usan la
// escritura de tags (core/changes-write.ts), el cover.jpg de la carpeta (core/foldercover.ts) y las listas (core/guardar-lista.ts).
import fs from 'node:fs'
import path from 'node:path'
import { textos } from '@paila/shared/idioma'

export function reemplazar(tmp: string, file: string) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file); return } catch (e) {
      if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (i + 1))
    }
  }
}

// Con archivos de la persona se usa `reemplazarEsperando`: no traba la ventana ni pisa lo que otro programa haya guardado en el medio.
// `reemplazar` queda para los archivos propios de PAILA y NAPIA (las listas).
const T = textos({
  cambio: { es: 'Otro programa guardó este archivo mientras PAILA lo preparaba: no se tocó. Probá de nuevo', en: 'Another program saved this file while PAILA was preparing it: it was left alone. Try again' },
  yaNoEsta: { es: 'El archivo dejó de estar en su lugar mientras PAILA lo preparaba (se movió o se borró): no se hizo nada', en: 'The file left its place while PAILA was preparing it (it was moved or deleted): nothing was done' },
  soloLectura: { es: 'El archivo está marcado como «Solo lectura»: sacale esa marca en Propiedades y probá de nuevo', en: 'The file is marked "Read-only": clear that mark in Properties and try again' },
  sinPermiso: { es: 'Windows no te da permiso para cambiar este archivo', en: "Windows doesn't give you permission to change this file" },
})
const TOMADO = ['EPERM', 'EBUSY', 'EACCES']
const codigo = (e: unknown) => (e as NodeJS.ErrnoException).code ?? ''

/** Qué versión del archivo es (tamaño y fecha), o null si no está. Se toma ANTES de copiarlo y se compara al reemplazar. */
export function versionArchivo(file: string): string | null {
  const st = fs.statSync(file, { throwIfNoEntry: false })
  return st ? `${st.size}|${st.mtimeMs}` : null
}

/**
 * Falla enseguida si el archivo no se va a dejar cambiar nunca: «solo lectura» o sin permiso. Ahí esperar no sirve (con el error del
 * reemplazo no se distingue de «abierto en otro programa», y cada uno costaba copiar, verificar y 6 s de espera). Abierto en otro
 * programa no falla acá: eso se espera.
 */
export function exigirEscribible(file: string) {
  // en la Mac lo que manda para reemplazar es el permiso de la carpeta, no el del archivo
  if (process.platform !== 'win32') { try { fs.accessSync(path.dirname(file), fs.constants.W_OK) } catch (e) { if (TOMADO.includes(codigo(e))) throw new Error(T.sinPermiso) } return }
  try { fs.accessSync(file, fs.constants.W_OK) } catch (e) { if (TOMADO.includes(codigo(e))) throw new Error(T.soloLectura) }
  // un permiso negado da EPERM o EACCES; tomado por otro programa, EBUSY
  try { fs.closeSync(fs.openSync(file, 'r+')) } catch (e) { if (['EPERM', 'EACCES'].includes(codigo(e))) throw new Error(T.sinPermiso) }
}

/**
 * Pone el temporal en el lugar del archivo. `visto`: la versión que se copió (`versionArchivo`); si ya no es esa, otro programa lo
 * guardó en el medio y no se lo pisa. Un antivirus, el indexador de Windows o un editor que lo tiene abierto lo pueden trabar: se
 * espera hasta unos 6 s (`intentos`) con el programa andando.
 */
export async function reemplazarEsperando(tmp: string, file: string, visto: string | null, intentos = 15) {
  for (let i = 0; ; i++) {
    const ahora = versionArchivo(file)
    if (ahora !== visto) throw new Error(ahora ? T.cambio : T.yaNoEsta)
    try { fs.renameSync(tmp, file); return } catch (e) {
      if (i >= intentos || !TOMADO.includes(codigo(e))) throw e
      await new Promise((r) => setTimeout(r, 50 * (i + 1)))
    }
  }
}
