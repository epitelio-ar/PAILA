// Control del armado (electron-builder, "afterPack" en apps/paila/package.json): antes de hacer el instalador y la portable,
// revisa que dentro de app.asar esté cada paquete que piden los que van adentro (sus "dependencies", buscadas como las busca
// Node: en su propio node_modules y hacia arriba). Si falta alguno, corta el armado y dice cuál y quién lo pide.
// Por qué (14/12/2026): un armado con node_modules hecho de enlaces (junctions) metió solo los paquetes directos y dejó afuera
// iconv-lite (lo pide node-taglib-sharp): la PAILA instalada no arrancaba («Cannot find module 'iconv-lite'»). Test:
// tests/control-empaquetado.test.ts.
const fs = require('node:fs')
const path = require('node:path')

/** Las carpetas de paquete (con "/" y sin barra al principio) que hay en la lista de archivos del asar. */
function paquetesDe(archivos) {
  const out = []
  for (const a of archivos) {
    const p = a.replace(/\\/g, '/').replace(/^\/+/, '')
    // solo el package.json de la raíz de cada paquete (no los de sus subcarpetas, como dist/esm/package.json)
    const m = p.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/@][^/]*)\/package\.json$/)
    if (m) out.push(m[1])
  }
  return out
}

/** Dónde lo encontraría Node, pedido desde `desde` (una carpeta de paquete o '' para la app): null si no está. */
function resolver(dep, desde, hay) {
  let d = desde
  for (;;) {
    const c = (d ? `${d}/` : '') + `node_modules/${dep}`
    if (hay.has(c)) return c
    if (!d) return null
    const i = d.lastIndexOf('/node_modules/')
    d = i < 0 ? '' : d.slice(0, i)
  }
}

/**
 * Lo que falta: [{ falta, pide }]. `archivos`: la lista del asar; `leer(rutaPackageJson)`: el package.json ya leído (o null).
 * Revisa las "dependencies" de la app y de cada paquete de adentro (no las opcionales ni las de desarrollo).
 */
function faltantes(archivos, leer) {
  const paquetes = paquetesDe(archivos)
  const hay = new Set(paquetes)
  const out = []
  const revisar = (desde, pj, quien) => {
    for (const dep of Object.keys(pj?.dependencies ?? {})) {
      if (pj.optionalDependencies && dep in pj.optionalDependencies) continue
      if (!resolver(dep, desde, hay)) out.push({ falta: dep, pide: quien })
    }
  }
  revisar('', leer('package.json'), 'la app')
  for (const p of paquetes) revisar(p, leer(`${p}/package.json`), p.slice(p.lastIndexOf('node_modules/') + 'node_modules/'.length))
  return out
}

/** Los recursos de la app armada: en Windows, «resources»; en Mac, adentro del .app («PAILA.app/Contents/Resources»). Ahí no se miraba (25/12/2026). */
function recursosDe(salida) {
  const app = fs.readdirSync(salida).find((x) => x.endsWith('.app'))
  return app ? path.join(salida, app, 'Contents', 'Resources') : path.join(salida, 'resources')
}

/** El gancho de electron-builder: corta el armado si falta algo. */
async function despuesDeEmpaquetar(context) {
  const recursos = recursosDe(context.appOutDir)
  const asar = path.join(recursos, 'app.asar')
  if (!fs.existsSync(asar)) return // un armado sin asar: no se revisa acá
  const { listPackage, extractFile } = require('@electron/asar')
  const archivos = listPackage(asar, { isPack: false })
  const leer = (rel) => {
    try { return JSON.parse(extractFile(asar, rel.split('/').join(path.sep)).toString('utf8')) } catch { /* puede estar afuera */ }
    try { return JSON.parse(fs.readFileSync(path.join(recursos, 'app.asar.unpacked', ...rel.split('/')), 'utf8')) } catch { return null }
  }
  const f = faltantes(archivos, leer)
  if (f.length) {
    throw new Error(`Al armado le faltan paquetes (la app no arrancaría): ${f.map((x) => `${x.falta} (lo pide ${x.pide})`).join(', ')}. ` +
      '¿node_modules está completo y sin enlaces? Probá "npm install" en esta carpeta.')
  }
  console.log(`  • control del armado: están los ${new Set(paquetesDe(archivos)).size} paquetes que hacen falta`)
}

module.exports = despuesDeEmpaquetar
module.exports.default = despuesDeEmpaquetar
module.exports.recursosDe = recursosDe
module.exports.faltantes = faltantes
module.exports.paquetesDe = paquetesDe
