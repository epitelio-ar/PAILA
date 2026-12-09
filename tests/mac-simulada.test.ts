// La Mac, probada desde Windows (pedido del autor, 08/12: "si puedo hacer pruebas con mi pc tenelo en cuenta"). PAILA se
// programa en Windows y la Mac solo corría las pruebas el día de armar una versión: lo que se escribía pensando en Windows aparecía
// tarde. Acá, lo que más se rompe entre sistemas: dónde está montado cada disco y las rutas.
// - En la Mac todo cuelga de "/", que existe siempre: mirar la raíz de una ruta (`path.parse(p).root`) para saber si un disco
//   está enchufado daba siempre que sí (core/volumes.ts, discoPresente). La regla de abajo frena que vuelva a escribirse.
// Otras pruebas con las dos plataformas: tests/faltan-vuelven.test.ts (disco desconectado), tests/appdata.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { discoPresente, mountOf } from '@paila/core/volumes'

describe('dónde está montado un disco, en los dos sistemas', () => {
  it('Windows: la letra del disco', () => {
    expect(mountOf('F:\\Música\\Rock\\tema.flac', 'win32')).toBe('F:\\')
    expect(mountOf('f:/Música', 'win32')).toBe('f:\\')
  })
  it('Mac: el disco externo es su carpeta en /Volumes; el de adentro, "/"', () => {
    expect(mountOf('/Volumes/SSD EXTERNO/Música/tema.flac', 'darwin')).toBe('/Volumes/SSD EXTERNO')
    expect(mountOf('/Volumes/PEN', 'darwin')).toBe('/Volumes/PEN')
    expect(mountOf('/Users/ana/Music/tema.mp3', 'darwin')).toBe('/')
  })
  it('un disco desenchufado en la Mac no parece enchufado', () => {
    const hay = new Set(['/', '/Users', 'C:\\'])
    const existe = (p: string) => hay.has(p)
    expect(discoPresente('/Volumes/PEN/NAPIA/tema.flac', existe, 'darwin')).toBe(false)
    expect(discoPresente('/Users/ana/Music/tema.mp3', existe, 'darwin')).toBe(true)
    expect(discoPresente('Q:\\NAPIA\\tema.flac', existe, 'win32')).toBe(false)
    expect(discoPresente('C:\\Users\\ana\\tema.mp3', existe, 'win32')).toBe(true)
  })
})

describe('regla: "¿está el disco?" se pregunta a core/volumes', () => {
  // Usos de la raíz de una ruta que no deciden si un disco está enchufado (con el porqué).
  const PERMITIDOS: Record<string, string> = {
    'packages/core/volumes.ts': 'es donde se resuelve, por sistema',
    'packages/core/listimport.ts': 'solo arma el nombre "Pendrive E:" para mostrar',
    'packages/core/readguard.ts': 'driveOf: el nombre del disco para el aviso, ya reconoce /Volumes',
    'packages/core/sockseek/carpetas.ts': 'la letra para preguntarle a Windows la etiqueta (solo en Windows)',
  }
  const raiz = path.resolve(import.meta.dirname, '..')
  const archivos = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (['node_modules', 'dist', 'out', 'build'].includes(e.name)) return []
    const p = path.join(dir, e.name)
    return e.isDirectory() ? archivos(p) : /\.tsx?$/.test(e.name) ? [p] : []
  })
  it('nadie mira path.parse(...).root fuera de los permitidos', () => {
    const malos: string[] = []
    for (const abs of [...archivos(path.join(raiz, 'packages')), ...archivos(path.join(raiz, 'apps'))]) {
      const rel = path.relative(raiz, abs).split(path.sep).join('/')
      if (PERMITIDOS[rel]) continue
      fs.readFileSync(abs, 'utf8').split('\n').forEach((l, i) => { if (/\.parse\([^\n]*\)\.root\b/.test(l)) malos.push(`${rel}:${i + 1}`) })
    }
    expect(malos, 'para saber si un disco está, usar discoPresente o mountOf de @paila/core/volumes (en la Mac la raíz es siempre "/")').toEqual([])
  })
})
