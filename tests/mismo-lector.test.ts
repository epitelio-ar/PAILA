// El laboratorio y los guiones (scripts/run-ts.mjs) tienen que leer la música con el mismo ffprobe que la app (core/probe.ts). Hasta el
// 27/12/2026, en Windows caían sin avisar en el de ffprobe-static (4.0.2, de 2018), que no lee el ID3 de un WAV.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { findFfprobe } from '@paila/core/probe'

const raiz = path.resolve(__dirname, '..')

it('un guion armado con run-ts usa el mismo ffprobe que el código', () => {
  const dice = execFileSync(process.execPath, ['scripts/run-ts.mjs', 'scripts/que-ffprobe.ts'], { cwd: raiz, encoding: 'utf8' }).trim()
  expect(fs.realpathSync(dice)).toBe(fs.realpathSync(findFfprobe()!))
})

it.runIf(process.platform === 'win32')('en Windows, el de la app aunque se corra desde una copia de trabajo de git', () => {
  let d = raiz
  while (!fs.existsSync(path.join(d, 'apps/paila/recursos/ffprobe/ffprobe.exe')) && path.dirname(d) !== d) d = path.dirname(d)
  const bajado = path.join(d, 'apps/paila/recursos/ffprobe/ffprobe.exe')
  if (fs.existsSync(bajado)) expect(path.resolve(findFfprobe()!)).toBe(path.resolve(bajado))
})
