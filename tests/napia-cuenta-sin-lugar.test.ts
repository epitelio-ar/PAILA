// La cuenta de Soulseek que no se puede guardar (25/12/2026): donde va en un archivo (Mac, la portable de Windows), si ese archivo o su
// carpeta no se dejan usar, NAPIA lo dice y no le echa la culpa al usuario y la contraseña. Con las piezas de verdad del proceso
// principal (apps/napia/electron/cuenta.ts), como portable para que valga igual en los dos sistemas; la cuenta es inventada.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { esCuentaMalEscrita } from '@paila/shared/napia-cuenta'
import { V, type Datos } from './napia-cuenta-electron'

const datos = vi.hoisted(() => ({ carpeta: '', userData: null, empaquetada: true, listo: Promise.resolve(), canales: new Map(), lanzados: [], hijos: new Map() }) as unknown as Datos)
vi.mock('electron', async () => (await import('./napia-cuenta-electron')).electron(datos))
const VARS = ['NAPIA_USER_DATA', 'PAILA_PRUEBA', 'NAPIA_SIN_CUENTA_AUTO', 'PORTABLE_EXECUTABLE_DIR'] as const
let antes: (string | undefined)[]

beforeEach(() => {
  antes = VARS.map((v) => process.env[v]); for (const v of VARS) delete process.env[v]
  datos.carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-sin-lugar-')); datos.canales.clear()
  process.env.PORTABLE_EXECUTABLE_DIR = datos.carpeta
})
afterEach(() => {
  VARS.forEach((v, i) => { if (antes[i] === undefined) delete process.env[v]; else process.env[v] = antes[i] })
  fs.rmSync(datos.carpeta, { recursive: true, force: true })
})

/** Pone una cuenta como desde la pantalla, con el error envuelto como lo entrega Electron. null: quedó guardada. */
async function poner(conf: string, usuario: string, clave: string): Promise<Error | null> {
  const { registerCuenta } = await import('../apps/napia/electron/cuenta')
  registerCuenta({ config: () => conf, version: () => V, auto: { leer: () => false, poner: () => {} }, info: () => ({}) as never })
  return Promise.resolve(datos.canales.get('napia:ponerCuenta')!(null, usuario, clave)).then(() => null, (e) => new Error(`Error invoking remote method 'napia:ponerCuenta': ${String(e)}`))
}

it('la carpeta no se deja usar: no es culpa de la cuenta; con la carpeta bien, se guarda', async () => {
  // un archivo donde tendría que ir la carpeta: falla igual en Windows y en Mac, sin tocar permisos
  fs.writeFileSync(path.join(datos.carpeta, 'tapada'), '')
  const e = await poner(path.join(datos.carpeta, 'tapada', 'sockseek.conf'), 'inventada', 'inventada1')
  expect(e).toBeInstanceOf(Error)
  expect(esCuentaMalEscrita(e)).toBe(false)
  expect(e!.message).not.toContain('inventada1')
  const bien = path.join(datos.carpeta, 'sockseek', 'sockseek.conf')
  expect(await poner(bien, 'inventada', 'inventada1')).toBeNull()
  expect(fs.readFileSync(bien, 'utf8')).toContain('username = inventada')
})

it('con espacios en las puntas o comillas sí es la cuenta, aunque además la carpeta no se deje usar', async () => {
  fs.writeFileSync(path.join(datos.carpeta, 'tapada'), '')
  expect(esCuentaMalEscrita(await poner(path.join(datos.carpeta, 'tapada', 'sockseek.conf'), 'inventada', ' con espacio'))).toBe(true)
})
