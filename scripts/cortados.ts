// Lista los archivos de una carpeta que prometen más sonido del que tienen (core/analysis/cortado.ts). Solo lee encabezados, no toca nada.
//   node scripts/run-ts.mjs scripts/cortados.ts "<carpeta>"
import fs from 'node:fs'
import path from 'node:path'
import { cortado } from '@paila/core/analysis/cortado'

const raiz = process.argv[2]
if (!raiz) throw new Error('Falta la carpeta')
let mirados = 0, hay = 0
const t0 = Date.now()
for (const e of fs.readdirSync(raiz, { recursive: true, withFileTypes: true })) {
  if (!e.isFile() || !/\.(wav|aiff?|flac|mp3)$/i.test(e.name)) continue
  const f = path.join(e.parentPath, e.name), c = cortado(f)
  mirados++
  if (c) { hay++; console.log(`promete ${c.promete.toFixed(1)} s, tiene ${c.tiene.toFixed(1)} s · ${path.relative(raiz, f)}`) }
}
console.log(`${mirados} mirados, ${hay} cortados, ${((Date.now() - t0) / 1000).toFixed(1)} s`)
