// Que cada copia del proyecto use SUS paquetes (@paila/core, shared, diseno). Las copias de trabajo de las sesiones
// (.claude/worktrees/…) no traen node_modules: Node busca hacia arriba y encuentra los de la carpeta principal, así que los
// tests, tsc y el armado probaban el código de la principal y daban bien sin mirar los cambios (pasó el 11/12: un arreglo de
// géneros "pasaba" sin estar puesto). Esto crea en la copia node_modules/@paila/<paquete> apuntando a su propio packages/.
// Lo llaman `npm run verificar`, `npm run build` y los tests (vitest.config.ts). Solo toca node_modules de la copia.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { esElCorrido } from './corrido.mjs'

const PAQUETES = ['core', 'shared', 'diseno']
const real = (p) => { try { return fs.realpathSync(p) } catch { return null } }

/** Pone los enlaces que falten o que apunten a otra copia; devuelve los que tocó. */
export function asegurarEnlaces(raiz) {
  const tocados = []
  for (const p of PAQUETES) {
    const destino = path.join(raiz, 'packages', p), enlace = path.join(raiz, 'node_modules', '@paila', p)
    if (!fs.existsSync(destino)) continue
    if (real(enlace) === real(destino)) continue
    let st = null
    try { st = fs.lstatSync(enlace) } catch { /* no está */ }
    if (st && !st.isSymbolicLink()) continue // una carpeta de verdad: no se toca
    if (st) { try { fs.unlinkSync(enlace) } catch { fs.rmdirSync(enlace) } } // un enlace de carpeta en Windows se saca como carpeta
    fs.mkdirSync(path.dirname(enlace), { recursive: true })
    fs.symlinkSync(destino, enlace, 'junction')
    tocados.push(p)
  }
  return tocados
}

if (esElCorrido(import.meta.filename, 'enlaces-paquetes.mjs')) {
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const t = asegurarEnlaces(raiz)
  if (t.length) console.log(`[enlaces] Esta copia ahora usa sus propios paquetes: @paila/${t.join(', @paila/')}`)
}
