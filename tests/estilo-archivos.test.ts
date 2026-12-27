// Regla "PAILA no rompe nada" (revisión del código del 11/12/2026, docs/pruebas/2026-12-11-revision-codigo.md): borrar o
// renombrar archivos con `fs` a mano (rm, unlink, rename, rmdir) solo se hace en los archivos de esta lista, que se leyeron uno
// por uno. Una función nueva no arma su propio camino: mueve con el motor (core/ops/) o con moveNoClobber (core/safefs.ts).
// Y mover a otro disco (copiar y sacar el original) lo hace un solo lugar, que compara la copia con el original byte a byte antes
// de sacarlo: moverSeguro y moverCarpetaSegura de core/safefs.ts (etapa 3 de la revisión; tests/mover-entre-discos.test.ts).
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.join(__dirname, '..')
// NAPIA (core/sockseek y apps/napia) maneja su carpeta de bajadas, no la música de PAILA: queda afuera de esta regla.
const DIRS = ['packages/core', 'apps/paila/electron']
const files = DIRS.flatMap((d) => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map(String)
  .filter((f) => /\.ts$/.test(f)).map((f) => path.join(d, f).split(path.sep).join('/')))
  .filter((f) => !f.startsWith('packages/core/sockseek/'))
const BORRA = /\bfs(?:p|\.promises)?\.(?:rename|renameSync|unlink|unlinkSync|rm|rmSync|rmdir|rmdirSync)\b|\bsacarTemporal\(/

/** El motor y lo que corre adentro de él: con diario, verificación y deshacer (o es el borrado a mano de "Vaciar papelera"). */
// carpetas-creadas.ts: solo saca carpetas vacías, nunca un enlace; se lo piden los demás (E208)
const MOTOR = ['ops/copy.ts', 'carpetas-creadas.ts', 'ops/backup.ts', 'safefs.ts', 'reemplazar.ts', 'recovery.ts', 'recovery-tags.ts', 'changes-write.ts', 'replace.ts', 'purge.ts', 'foldercover.ts', 'archive/extract.ts', 'stems/separar.ts']
/** Solo sacan sus propios temporales (la copia de trabajo de un archivo que después entra por el motor, o que se descarta). */
const TEMPORALES = ['asftags.ts', 'mp3fix.ts', 'tagio.ts', 'trim.ts', 'trimfile.ts', 'convert.ts', 'space.ts', 'inboxflow.ts', 'carrydevice.ts', 'archive/analyze.ts', 'archive/libarchive.ts', 'archive/zipread.ts', 'archives.ts', 'chequeo-sondas.ts', 'guardar-lista.ts', 'inbox.ts', 'respaldos-camino.ts']
/** Datos de PAILA, no la música: respaldos de la base, tapas guardadas, las imágenes de la caja de búsqueda, registros, modelos, actualizaciones (el instalador bajado y los avisos entre PAILA y NAPIA, 14/12), la mudanza. datos/: los archivos de datos de NAPIA (su temporal, lo que espera al lado y lo roto, que se renombra y no se borra; 23/12). */
const DATOS_PROPIOS = ['backup.ts', 'coverstore.ts', 'creador.ts', 'errorlog.ts', 'mudanza.ts', 'mudanza-traer.ts', 'online/imagenes.ts', 'stems/modelo.ts', 'updates.ts', 'actualizador.ts', 'actualizar-compartido.ts', 'datos/ajustes.ts', 'datos/archivo-cuidado.ts']
// ondafina.ts: solo poda su propio guardado de ondas de cerca (onda-fina/ en los datos de PAILA), nunca la música
// mpv.ts: solo el canal de control (un .sock en temporales) que `start` nombró para ese mismo mpv, que él no borra al cerrarse
const CANALES = ['mpv.ts']
const EN_LA_APP = ['ipc/energia.ts', 'ipc/mudanza.ts', 'media.ts', 'ondafina.ts']

const PERMITIDOS = [...[...MOTOR, ...TEMPORALES, ...DATOS_PROPIOS, ...CANALES].map((f) => `packages/core/${f}`), ...EN_LA_APP.map((f) => `apps/paila/electron/${f}`)].sort()

describe('borrar o renombrar archivos a mano', () => {
  it('solo lo hacen el motor, los temporales propios y los datos de PAILA; la lista no crece sin mirarlo', () => {
    expect(files.filter((f) => BORRA.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))).sort()).toEqual(PERMITIDOS)
  })
})

describe('sacar una carpeta vacía', () => {
  it('solo lo hace core/carpetas-creadas.ts, que nunca saca un enlace ni lo que no pudo leer; los demás llaman a sacarVacia', () => {
    // carrydevice.ts: la carpeta de trabajo de un celular, en los datos de PAILA, no en la música
    expect(files.filter((f) => /\brmdir(?:Sync)?\b\s*[(,}]/.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))).sort()).toEqual(['packages/core/carpetas-creadas.ts', 'packages/core/carrydevice.ts'])
  })
})

describe('mover a otro disco', () => {
  // El sistema contesta EXDEV cuando un renombre cruza de disco: quien lo atrapa está armando su propio "copiar y borrar".
  // Acá entra también NAPIA (core/sockseek y apps/napia), que pasa las bajadas a la carpeta de la lista.
  const todos = ['packages', 'apps'].flatMap((d) => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map(String)
    .filter((f) => /\.(ts|tsx|mjs)$/.test(f) && !/(^|[\\/])(node_modules|dist|out)[\\/]/.test(f)).map((f) => path.join(d, f).split(path.sep).join('/')))
  it('solo core/safefs.ts atrapa EXDEV: los demás mueven con moverSeguro o moverCarpetaSegura, que comparan el contenido', () => {
    expect(todos.filter((f) => /\bEXDEV\b/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')))).toEqual(['packages/core/safefs.ts'])
  })
  it('y ahí la comparación va antes de sacar el original', () => {
    const src = fs.readFileSync(path.join(ROOT, 'packages/core/safefs.ts'), 'utf8')
    for (const fn of ['moverSeguro', 'moverCarpetaSegura', 'copiarIgual']) expect(src).toContain(`function ${fn}(`)
    const cuerpo = (fn: string) => src.slice(src.indexOf(`function ${fn}(`)).split('\n}\n')[0]
    expect(cuerpo('copiarIgual')).toMatch(/mismoContenido\(from, to\)/)
    expect(cuerpo('moverSeguro')).toMatch(/copiarIgual\(from, to\)[\s\S]*fs\.rmSync\(from\)/)
    expect(cuerpo('moverCarpetaSegura')).toMatch(/mismoContenido\([\s\S]*fs\.rmSync\(from,/)
  })
})
