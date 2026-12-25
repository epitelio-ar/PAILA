// Escribir la cuenta de Soulseek cuando algo falla (25/12/2026; apps/napia/electron/cuenta.ts, `escribirPrivado`): si no se puede escribir,
// bajar al disco o poner en su lugar, la cuenta que había queda entera y no queda un temporal con la contraseña. Con las piezas de
// verdad y un disco de verdad al que se le rompe un paso. Corre en los dos sistemas: en Windows va cifrada, en Mac no.
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import { escenario, type Datos } from './napia-cuenta-electron'

const datos = vi.hoisted(() => ({ carpeta: '', userData: null, empaquetada: true, listo: Promise.resolve(), canales: new Map(), lanzados: [], hijos: new Map() }) as unknown as Datos)
vi.mock('electron', async () => (await import('./napia-cuenta-electron')).electron(datos))
const e = escenario(datos)
beforeEach(e.empezar)
afterEach(() => { vi.restoreAllMocks(); e.terminar() })
afterAll(e.limpiar)

const lleno = () => Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })
/** Lo que se puede romper; `escribir` deja además la mitad escrita, como un disco que se llena en el medio. */
const PASOS = {
  escribir: () => { const real = fs.writeFileSync; vi.spyOn(fs, 'writeFileSync').mockImplementation((f, d) => { real(f, String(d).slice(0, 60)); throw lleno() }) },
  fsync: () => { vi.spyOn(fs, 'fsyncSync').mockImplementation(() => { throw lleno() }) },
  renombrar: () => { vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw lleno() }) },
}
const hay = () => fs.readdirSync(path.dirname(e.archivo())).filter((f) => f.startsWith('cuenta-soulseek'))

it.each(Object.keys(PASOS) as (keyof typeof PASOS)[])('falla al %s: la cuenta que había queda igual, sin temporal, y se dice que la nueva no quedó guardada', async (paso) => {
  const s = await e.sesion()
  await s.cuentaLista()
  await e.poner('pepita', 'Secreta1')
  const antes = fs.readFileSync(e.archivo(), 'utf8')
  PASOS[paso]()
  await e.poner('otra', 'Nueva2')
  vi.restoreAllMocks()
  expect(s.estado()).toMatchObject({ cuentaSinGuardar: true })
  expect(fs.readFileSync(e.archivo(), 'utf8')).toBe(antes)
  expect(hay()).toEqual(['cuenta-soulseek.json'])
  // y al abrir de nuevo sigue la de antes
  const otra = await e.sesion()
  await otra.cuentaLista()
  expect(otra.cuentaDelMotor()?.ambiente).toEqual({ SOCKSEEK_USERNAME: 'pepita', SOCKSEEK_PASSWORD: 'Secreta1' })
})

it('la config de sockseek se escribe en su lugar: si falla, no se borra', async () => {
  process.env.PORTABLE_EXECUTABLE_DIR = datos.carpeta
  e.escribirConf()
  await e.sesion()
  PASOS.fsync()
  await expect(e.poner('otra', 'Nueva2')).rejects.toThrow('ENOSPC')
  vi.restoreAllMocks()
  expect(fs.existsSync(e.config())).toBe(true)
})

it('el archivo nace solo para el usuario: los permisos se piden al crearlo, no después', async () => {
  const s = await e.sesion()
  await s.cuentaLista()
  const abre = vi.spyOn(fs, 'openSync')
  await e.poner('pepita', 'Secreta1')
  expect(abre.mock.calls.filter(([f]) => String(f).startsWith(e.archivo()))).toEqual([[e.archivo('cuenta-soulseek.json.tmp'), 'w', 0o600]])
})
