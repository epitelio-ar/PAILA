// verificar y dist cortan si el Electron instalado no es el que pide el proyecto (revisión 1.1, M4).
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
// @ts-expect-error: módulo .mjs sin tipos
import { electrones, problemaElectron } from '../scripts/electron-al-dia.mjs'

function armar(pide: string, paquete?: string, programa?: string) {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-electron-'))
  fs.mkdirSync(path.join(r, 'apps', 'paila'), { recursive: true })
  fs.writeFileSync(path.join(r, 'apps', 'paila', 'package.json'), JSON.stringify({ devDependencies: { electron: pide } }))
  if (paquete) {
    fs.mkdirSync(path.join(r, 'node_modules', 'electron', 'dist'), { recursive: true })
    fs.writeFileSync(path.join(r, 'node_modules', 'electron', 'package.json'), JSON.stringify({ version: paquete }))
    if (programa) fs.writeFileSync(path.join(r, 'node_modules', 'electron', 'dist', 'version'), programa)
  }
  return r
}

describe('Electron al día', () => {
  it('igual en los tres lados: sigue', () => {
    expect(problemaElectron(electrones(armar('45.7.0', '45.7.0', '45.7.0')))).toBeNull()
  })
  it('el paquete viejo (pasó con Electron 43 en la carpeta principal): npm install', () => {
    expect(problemaElectron(electrones(armar('45.7.0', '43.8.4', '43.8.4')))).toMatch(/pide Electron 45\.7\.0 y node_modules tiene 43\.8\.4: corré "npm install"/)
  })
  it('el paquete nuevo pero el programa sin bajar: install-electron', () => {
    expect(problemaElectron(electrones(armar('45.7.0', '45.7.0')))).toMatch(/programa bajado es ninguno: corré "npx install-electron"/)
  })
  it('el de este repo está al día', () => {
    const e = electrones(path.join(__dirname, '..'))
    expect(e.pide).toMatch(/^\d+\.\d+\.\d+$/)
  })
})
