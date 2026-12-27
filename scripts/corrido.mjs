// «¿Se corrió este archivo?»: lo que pregunta cada guion para saber si lo llamaron a él o si otro usa sus funciones. Un solo lugar y por
// la ruta de verdad: comparando a mano el texto de la ruta, un guion corrido a través de un enlace (en Mac la carpeta temporal lo es:
// /var → /private/var) o con la letra del disco en otra mayúscula (c: y C:) no se reconocía, no hacía nada y salía con código 0,
// como si hubiera andado (la verificación, 26/12/2026). El nombre va aparte porque scripts/run-ts.mjs arma un solo archivo con todo
// lo que el guion importa: ahí adentro, el archivo propio de cada uno es el mismo que se corrió.
// Uso: `if (esElCorrido(import.meta.filename, 'verificar.mjs')) await main()`. tests/corrido.test.ts no deja comparar a mano.
import fs from 'node:fs'
import path from 'node:path'

const real = (p) => { const r = path.resolve(p); try { return fs.realpathSync.native(r) } catch { return r } }
const clave = (p, windows) => (windows ? p.toLowerCase() : p)

/** ¿Ese archivo se llama así? Un `.ts` también vale armado por run-ts: `unir.ts` → `unir-1234.mjs`. */
export function seLlama(archivo, nombre) {
  const base = archivo.split(/[\\/]/).pop().toLowerCase(), pide = nombre.toLowerCase()
  if (base === pide) return true
  const tronco = pide.endsWith('.ts') ? `${pide.slice(0, -3)}-` : null
  return !!tronco && base.startsWith(tronco) && /^[0-9a-f]+\.m?js$/.test(base.slice(tronco.length))
}

/** ¿Es `propio` (import.meta.filename), que se llama `nombre`, el archivo que se pidió correr? */
export function esElCorrido(propio, nombre, pedido = process.argv[1], { ruta = real, windows = process.platform === 'win32' } = {}) {
  if (!propio || !pedido) return false
  const a = ruta(propio)
  return clave(a, windows) === clave(ruta(pedido), windows) && seLlama(a, nombre)
}
