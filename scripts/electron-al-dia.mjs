// ¿El Electron instalado en node_modules es el que pide apps/paila/package.json? (revisión 1.1, M4: la carpeta principal siguió con
// Electron 43 después de pasar a 45, porque nadie corrió `npm install` + `npx install-electron` ahí, y `verificar` y `dist` igual
// andaban: probaban y armaban con otro Electron). `verificar` y `dist` cortan con esto antes de arrancar.
import fs from 'node:fs'
import path from 'node:path'
import { esElCorrido } from './corrido.mjs'

const leer = (f) => { try { return fs.readFileSync(f, 'utf8') } catch { return null } }

/** Qué Electron pide el proyecto, cuál tiene node_modules y cuál es el programa bajado (dist/version). */
export function electrones(raiz) {
  const pide = JSON.parse(leer(path.join(raiz, 'apps', 'paila', 'package.json')) ?? '{}').devDependencies?.electron ?? null
  const paquete = JSON.parse(leer(path.join(raiz, 'node_modules', 'electron', 'package.json')) ?? '{}').version ?? null
  const programa = leer(path.join(raiz, 'node_modules', 'electron', 'dist', 'version'))?.trim().replace(/^v/, '') || null
  return { pide: pide?.replace(/^[\^~]/, '') ?? null, paquete, programa }
}

/** Null si está al día; si no, una línea con qué pasa y qué correr. */
export function problemaElectron(e) {
  if (!e.pide) return null
  if (e.paquete !== e.pide) return `El proyecto pide Electron ${e.pide} y node_modules tiene ${e.paquete ?? 'ninguno'}: corré "npm install" y después "npx install-electron" en esta carpeta.`
  if (e.programa !== e.pide) return `node_modules tiene el paquete de Electron ${e.pide} pero el programa bajado es ${e.programa ?? 'ninguno'}: corré "npx install-electron" en esta carpeta.`
  return null
}

if (esElCorrido(import.meta.filename, 'electron-al-dia.mjs')) {
  const p = problemaElectron(electrones(path.resolve(import.meta.dirname, '..')))
  if (p) { console.error(p); process.exit(1) }
}
