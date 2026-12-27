// La ruta de verdad de una carpeta o un archivo, siguiendo los enlaces (la Música en otro disco con un enlace en su lugar; en
// Mac, la carpeta temporal). Es el único lugar que la calcula: dos rutas se comparan después de pasar por acá, nunca como están
// escritas (la prueba en la Mac del 26/12: la Bandeja guardada con la ruta de verdad y la de NAPIA con la escrita parecían
// distintas, y PAILA volvía a elegir la misma carpeta cada 3 s). Lo usan core/mismo-archivo.ts, core/llegada.ts (de qué lado
// está cada archivo) y core/sockseek/paila.ts (`bandejaCubre`). Tests: tests/bandeja-por-enlace.test.ts.
import fs from 'node:fs'
import path from 'node:path'

/**
 * La ruta de verdad. Si `p` no existe (una carpeta que todavía no se creó, un archivo que ya se movió), la de la carpeta más
 * cercana que sí existe, más lo que falta: así algo adentro de un enlace se compara bien aunque no esté.
 */
export function rutaReal(p: string): string {
  const entera = path.resolve(p)
  let base = entera
  const resto: string[] = []
  for (;;) {
    try { return path.join(fs.realpathSync.native(base), ...resto) } catch { /* no está: se prueba con la de arriba */ }
    const arriba = path.dirname(base)
    if (arriba === base) return entera
    resto.unshift(path.basename(base)); base = arriba
  }
}
