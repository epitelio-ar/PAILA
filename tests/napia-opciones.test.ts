// Cada opción que NAPIA le pasa a sockseek tiene que existir en el sockseek que va en el instalador. En 1.0.5, la otra vuelta
// a fondo le pasaba `--fallback-level 3`, que sockseek 3.0.6 no tiene: salía al toque con "Unknown argument" y la otra vuelta
// y "Buscar de otra forma" no buscaban nada (prueba real en la PC del autor, 08/12). Los tests de antes miraban la lista de
// argumentos, no si sockseek los entendía.
// Siempre: contra las listas guardadas, la del que va en el instalador (tests/fixtures/sockseek-opciones.txt, 3.1.0) y la de la
// 3.0.6 (el de antes, y el que alguien puede haber elegido a mano: NAPIA usa primero el que elegiste). Si en esta PC está el
// sockseek de verdad (Windows), también contra su ayuda y corriéndolo con `--print jobs --no-config`, que no entra a Soulseek ni baja nada.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { buildArgs, CALIDAD_ARGS, RAPIDO } from '@paila/core/sockseek/args'
import { A_FONDO } from '@paila/core/sockseek/otra-vuelta'
import { ARGS_CARPETA, COLUMNA_CANTIDAD } from '@paila/core/sockseek/disco'
import { aceptaComodin, aceptaCompartir, aceptaRegistro, aceptaConexion, aceptaDatos, aceptaRepetir, aceptaVentana } from '@paila/core/sockseek/config'
import type { Calidad } from '@paila/shared/napia'

const lista = (f: string) => new Set(fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8').split(/\r?\n/).filter((l) => l.startsWith('--')))
const guardadas = lista('sockseek-opciones.txt'), de306 = lista('sockseek-opciones-3.0.6.txt')

/** Todos los argumentos que NAPIA puede armar: cada calidad, con todo prendido, y encima la otra vuelta o la carpeta entera. */
const todos = (csv: string, extra: string[][] = [A_FONDO, ARGS_CARPETA], nuevo: { comodin?: boolean; repite?: boolean; datos?: boolean; notas?: string } = {}) => (Object.keys(CALIDAD_ARGS) as Calidad[]).flatMap((calidad) => extra.map((x) => [
  ...buildArgs({ csvPath: csv, outputDir: os.tmpdir(), options: { calidad, sacarRemaster: true, primeros: null, saltearTenes: false }, listenPort: 50000, freno: true, indexPath: path.join(os.tmpdir(), 'i.csv'), sinAcciones: true, vetados: ['alguien'], ...nuevo }),
  ...x,
]))
const opciones = (args: string[]) => args.filter((a) => /^--[a-z]/.test(a))

const EXE = process.platform !== 'win32' ? null : [
  process.env.NAPIA_SOCKSEEK,
  path.join(__dirname, '..', 'apps', 'napia', 'recursos', 'sockseek', 'sockseek.exe'),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'PAILA', 'resources', 'napia', 'recursos', 'sockseek', 'sockseek.exe'),
].find((f): f is string => !!f && fs.existsSync(f)) ?? null

describe('NAPIA: las opciones que se le pasan a sockseek existen', () => {
  it('ninguna opción que sockseek no conoce (contra la lista guardada)', () => {
    for (const args of todos('lista.csv')) {
      expect(opciones(args).filter((o) => !guardadas.has(o))).toEqual([])
      expect(opciones(args).filter((o) => !de306.has(o))).toEqual([]) // --fallback-level no: la 3.0.6 sale con "Unknown argument"
    }
    // lo que solo entiende el sockseek de NAPIA más nuevo (el comodín y los datos de cada resultado) está en su lista
    for (const args of todos('lista.csv', undefined, { comodin: true, repite: true, datos: true, notas: 'notas.txt' })) {
      expect(opciones(args)).toEqual(expect.arrayContaining(['--wildcard-retry', '--retry-starved', '--search-gap', '--announced-check', '--user-notes', '--length-tol']))
      expect(opciones(args).filter((o) => !guardadas.has(o))).toEqual([])
    }
    expect(opciones([...RAPIDO, ...A_FONDO]).length).toBeGreaterThan(0)
    expect(de306.has('--fallback-level')).toBe(false)
  })

  it.skipIf(!EXE)('el sockseek de verdad las acepta todas (sin entrar a Soulseek)', () => {
    const ayuda = spawnSync(EXE!, ['--help', 'all'], { encoding: 'utf8', timeout: 60_000 }).stdout
    const tiene = new Set(ayuda.match(/--[a-z][a-z0-9-]*/g) ?? [])
    // cada lista es de su versión: se compara con la que corresponde al sockseek de esta PC
    const version = spawnSync(EXE!, ['--version'], { encoding: 'utf8', timeout: 60_000 }).stdout.trim()
    // --wildcard-retry es de la 3.1.0-napia.2: una 3.1.0-napia.1 (la de PAILA instalada antes) no lo tiene, y NAPIA no se lo pasa
    // --announced-check y --user-notes son de la 3.1.0-napia.3 (los datos de cada resultado)
    const deDatos = ['--announced-check', '--user-notes']
    // --workflow-id es de la 3.1.0-napia.4 (la conexión única)
    const suya = version.startsWith('3.1.0') ? new Set([...guardadas].filter((o) => (o !== '--wildcard-retry' || aceptaComodin(version)) && (!deDatos.includes(o) || aceptaDatos(version))
      && (o !== '--workflow-id' || aceptaConexion(version))
      // las de compartir son de la 3.1.0-napia.5
      && (!['--share', '--upload-slots', '--upload-speed-limit-kib', '--share-pause-file'].includes(o) || aceptaCompartir(version))
      && (o !== '--share-log' || aceptaRegistro(version))
      // --retry-starved y --search-gap son de la 3.1.0-napia.9 (las búsquedas a la vez)
      && (!['--retry-starved', '--search-gap'].includes(o) || aceptaRepetir(version))
      // --search-ledger es de la 3.1.0-napia.11 (la ventana de búsquedas que se recuerda)
      && (o !== '--search-ledger' || aceptaVentana(version))))
      : version.startsWith('3.0.6') ? de306 : null
    for (const o of suya ?? []) expect(tiene.has(o), `${o} ya no está en la ayuda de sockseek ${version}: regenerar la lista`).toBe(true)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-opciones-'))
    try {
      const csv = path.join(dir, 'lista.csv'), disco = path.join(dir, 'disco.csv')
      fs.writeFileSync(csv, 'Artist,Title,Album,Length\r\nDaft Punk,One More Time,Discovery,320\r\n')
      fs.writeFileSync(disco, `Artist,Title,Album,Length,${COLUMNA_CANTIDAD}\r\nDaft Punk,,Discovery,,14\r\n`)
      const notas = path.join(dir, 'notas.txt')
      fs.writeFileSync(notas, '+ana\n-beto\n!caro\n')
      const nuevo = { comodin: aceptaComodin(version), repite: aceptaRepetir(version), datos: aceptaDatos(version), notas }
      for (const args of [...todos(csv, [A_FONDO]), ...todos(disco, [ARGS_CARPETA]), ...todos(csv, [A_FONDO], nuevo), ...todos(disco, [ARGS_CARPETA], nuevo)]) {
        const r = spawnSync(EXE!, [...args.filter((a) => a !== '--progress-json'), '--no-config', '--print', 'jobs'], { encoding: 'utf8', timeout: 60_000 })
        const salida = `${r.stdout}${r.stderr}`
        expect(salida).not.toMatch(/Unknown argument|Input error/i)
        expect(salida).toMatch(/One More Time|Discovery/)
      }
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })
})
