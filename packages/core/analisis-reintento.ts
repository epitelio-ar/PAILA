// Lo que el análisis no pudo escuchar por algo del momento (la PC se quedó sin memoria, los datos o el archivo estaban ocupados) se
// reintenta UNA vez cada vez que hay motivo: una versión nueva de PAILA. Antes quedaba con ese error para siempre, porque un tema solo
// vuelve a la cola si su archivo cambia (el autor, 1.2.0: 2 temas de duración normal con «se quedó sin memoria» desde octubre).
// No gira: si vuelve a fallar, queda anotado otra vez y con el mismo motivo no se insiste. Lo dañado o lo que no es música no vuelve.
// Volver a la cola es borrar esa fila de análisis, que no tiene más que el error: la cola (core/queue.ts) lo ve como nunca analizado.
import { enCadaIdioma } from '@paila/shared/idioma'
import { T } from './analysis/errores.textos'
import { leerAjuste, guardarAjuste } from './datos/ajustes'
import { transaction, type Db } from './db'

/** Los errores del momento, como quedaron guardados (en el idioma de ese día: van los dos). */
export function erroresDelMomento(): string[] {
  return [() => T.sinMemoria, () => T.baseOcupada, () => T.enUso].flatMap((f) => Object.values(enCadaIdioma(f)))
}

const CLAVE = 'analisis.reintento'

/**
 * Con un `motivo` nuevo (la versión de PAILA), devuelve a la cola los temas que fallaron por algo del momento; con el mismo de la
 * última vez, nada. Devuelve cuántos volvieron.
 */
export function reintentarLoDelMomento(db: Db, motivo: string): number {
  if (leerAjuste(db, CLAVE) === motivo) return 0
  const errores = erroresDelMomento()
  let n = 0
  transaction(db, () => {
    n = Number(db.prepare(`DELETE FROM analysis WHERE grade IS NULL AND error IN (${errores.map(() => '?').join(', ')})`).run(...errores).changes)
    guardarAjuste(db, CLAVE, motivo)
  })
  return n
}
