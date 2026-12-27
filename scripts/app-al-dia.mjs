// ¿La app armada (apps/<programa>/out) es del código que hay ahora? `npm run recorrido`, `captura` y `capturas` abren lo que esté
// armado, y no se fijaban: un recorrido entero miró una app de diez horas antes y no avisó (26/12/2026). Los tres preguntan acá antes
// de abrir nada: si algo cambió después del armado, frenan y dicen qué correr. `--con-app-vieja` sigue igual, a propósito, y lo avisa.
//
// Se compara por fecha: lo más viejo de lo armado contra lo más nuevo del código que entra en ese programa (su `electron/` y su `ui/`,
// su configuración y `packages/`). Las carpetas también cuentan: borrar o mover un archivo no deja ninguno más nuevo, pero cambia la
// fecha de su carpeta. No cuentan `docs/`, `tests/`, `scripts/` ni ningún .md. Cambiar de rama y volver también pide armar de nuevo:
// git les pone fecha nueva a los archivos que toca, y es preferible armar de más (unos segundos) que mirar otra app.
import fs from 'node:fs'
import path from 'node:path'
import { rutaApp } from './app-ruta.mjs'

export const SEGUIR = '--con-app-vieja'
/** Lo que tiene que haber en `out` de cada programa. Son los que escribe el armado: los que copia tal cual guardan su fecha vieja. */
const ARMADO = [['main', 'main.js'], ['renderer', 'index.html']]
const NO_CUENTA = /^(node_modules|out|dist|\.DS_Store|Thumbs\.db)$|\.md$/i
const NOMBRE = { paila: 'PAILA', napia: 'NAPIA' }

/** Todo lo que cambió después de `desde`, de lo más nuevo a lo más viejo. */
function cambiado(lugares, desde) {
  const out = []
  const ver = (p) => {
    let s
    try { s = fs.statSync(p) } catch { return } // no está, o se borró recién
    if (s.mtimeMs > desde) out.push({ ruta: p, cuando: s.mtimeMs, carpeta: s.isDirectory() })
    if (s.isDirectory()) for (const n of fs.readdirSync(p)) if (!NO_CUENTA.test(n)) ver(path.join(p, n))
  }
  lugares.forEach(ver)
  return out.sort((a, b) => b.cuando - a.cuando)
}

/**
 * Qué programa está armado con código viejo, o null si están al día. `raiz` es la del repositorio. Sin armar también cuenta (`armada` null).
 * @param {string} raiz @param {('paila' | 'napia')[]} programas
 */
export function appVieja(raiz, programas = ['paila']) {
  for (const programa of programas) {
    const casa = path.join(raiz, 'apps', programa)
    const fechas = ARMADO.map((f) => { try { return fs.statSync(path.join(casa, 'out', ...f)).mtimeMs } catch { return null } })
    if (fechas.includes(null)) return { programa, armada: null, cambios: [] }
    const armada = Math.min(...fechas)
    const todo = cambiado([...['electron', 'ui', 'electron.vite.config.ts', 'package.json'].map((x) => path.join(casa, x)), path.join(raiz, 'packages')], armada)
    // una carpeta se nombra solo si no hay ningún archivo: es lo borrado o lo movido
    const archivos = todo.filter((x) => !x.carpeta), cambios = archivos.length ? archivos : todo
    if (cambios.length) return { programa, armada, cambios: cambios.map((x) => ({ ...x, ruta: path.relative(raiz, x.ruta).split(path.sep).join('/') })) }
  }
  return null
}

const cuando = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}` }

/** Lo que se le dice a quien corrió `npm run <comando>`. */
export function avisoAppVieja(v, comando) {
  const quien = NOMBRE[v.programa]
  if (v.armada === null) return `${quien} no está armada (o quedó a medio armar). Primero: npm run build`
  const [c] = v.cambios, mas = v.cambios.length - 1
  const que = c.carpeta ? `se borró o se movió algo en ${c.ruta}` : `${c.ruta}${mas ? ` y ${mas} más` : ''}`
  return `La ${quien} armada es más vieja que el código: se armó el ${cuando(v.armada)} y después cambió (${cuando(c.cuando)}: ${que}).\nPrimero: npm run build\nPara mirar la vieja a propósito: npm run ${comando} -- ${SEGUIR}`
}

/** Frena el comando (código 2) si lo armado no es del código de ahora; con `--con-app-vieja`, lo avisa y sigue. Lo que falta no se saltea. */
export function exigirAppAlDia(comando, programas = ['paila'], { desde = process.cwd(), argv = process.argv, salir = (n) => process.exit(n), decir = console.error } = {}) {
  if (!programas.length) return
  let raiz
  try { raiz = path.join(rutaApp(desde), '..', '..') } catch (e) { decir(e.message); return salir(2) }
  const v = appVieja(raiz, programas)
  if (!v) return
  if (v.armada !== null && argv.includes(SEGUIR)) return decir(`Ojo: ${avisoAppVieja(v, comando).split('\n')[0]} Sigo igual (${SEGUIR}).`)
  decir(avisoAppVieja(v, comando))
  return salir(2)
}
