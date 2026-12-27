// Las claves de aplicación de PAILA en el armado de GitHub (.github/workflows/version.yml): arma claves.local.json con los
// secretos del repositorio (ACOUSTID), que electron.vite.config.ts mete adentro del programa. Sin ningún secreto no
// escribe nada y PAILA se arma sin claves (cada uno pega las suyas en Configuración).
// Discogs ya no (13/12/2026): sus condiciones piden mantener en secreto la clave y el secreto de la aplicación, y adentro de un
// instalador que se reparte no lo están. Cada uno carga su clave personal en Configuración (docs/pruebas/2026-12-13-condiciones-de-uso.md).
// Last.fm tampoco (14/12/2026, D213: salió de PAILA).
// Nunca muestra los valores. Uso: node scripts/claves-ci.mjs   (con los secretos como variables de entorno)
import fs from 'node:fs'
import path from 'node:path'
import { esElCorrido } from './corrido.mjs'

const raiz = path.resolve(import.meta.dirname, '..')
/** Cada clave de claves.local.json y el secreto de GitHub que la trae. */
export const SECRETOS = { acoustid: 'ACOUSTID' }

/** Las claves que hay en el entorno (solo las que tienen algo). */
export function claves(env = process.env) {
  return Object.fromEntries(Object.entries(SECRETOS).map(([k, s]) => [k, (env[s] ?? '').trim()]).filter(([, v]) => v))
}

function main() {
  const c = claves()
  const destino = path.join(raiz, 'claves.local.json')
  if (!Object.keys(c).length) { console.log('Sin secretos de claves: PAILA se arma sin claves propias.'); return }
  fs.writeFileSync(destino, JSON.stringify(c, null, 2) + '\n')
  console.log(`claves.local.json armado con: ${Object.keys(c).join(', ')}.`)
}

if (esElCorrido(import.meta.filename, 'claves-ci.mjs')) main()
