// Nadie llama a ffmpeg ni a ffprobe sin el freno (core/freno.ts, E193), y qué lleva cada lista. Lee el código de todo lo que va en el
// instalador (packages y apps): quien lanza un programa lo trae con `import { … } from 'node:child_process'` y, si es ffmpeg o ffprobe,
// cada llamada lleva `conFreno` o `conFrenoProbe` a la vista. Las formas de esquivarlo que encontró la revisión del 24/12 (el import
// partido en renglones, otro nombre para la variable, `promisify`, `require`) tienen su prueba. No usa ffmpeg: corre con los rápidos.
// Que cada formato abra o no de verdad: tests/freno-formatos.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { conFreno, conFrenoProbe } from '@paila/core/freno'

const RAIZ = path.join(__dirname, '..')

describe('nadie llama a ffmpeg ni a ffprobe por otro lado', () => {
  // Los que lanzan otros programas, y cuántas veces nombran una función que lanza (cada llamada, y también pasarla a otro lado:
  // `promisify(execFile)`). Si el número cambia, mirar qué se sumó: si es ffmpeg o ffprobe no va acá, se llama por core/sinavance.ts.
  const OTROS: Record<string, number> = {
    'packages/core/actualizar-sistema.ts': 1, 'packages/core/analysis/pool.ts': 1, 'packages/core/chequeo-sondas.ts': 1, 'packages/core/encontrar-discos.ts': 1, 'packages/core/inbox.ts': 1, 'packages/core/mpv.ts': 3,
    'packages/core/mtp.ts': 1, 'packages/core/pendrives.ts': 1, 'packages/core/sockseek/carpetas.ts': 2, 'packages/core/sockseek/cgnat.ts': 2, 'packages/core/sockseek/compartido-reglas.ts': 1,
    'packages/core/sockseek/firewall-sistema.ts': 2, 'packages/core/sockseek/router.ts': 1, 'packages/core/sockseek/run.ts': 4, 'packages/core/sockseek/servidor.ts': 4,
    'packages/core/volumes-mac.ts': 1, 'packages/core/volumes.ts': 1, 'apps/paila/electron/abrirnapia.ts': 2, 'apps/paila/electron/intensity.ts': 2,
    'apps/paila/electron/ipc/discos.ts': 1, 'apps/paila/electron/ipc/llevar.ts': 1, 'apps/paila/electron/updates.ts': 1, 'apps/napia/electron/actualizar.ts': 1,
    'apps/napia/electron/abrir-paila.ts': 1, 'apps/napia/electron/ajustes.ts': 2, 'apps/napia/electron/red.ts': 1,
  }
  const MODULO = /['"](?:node:)?child_process['"]/
  // la única forma admitida de traerlo: `import { a, b as c, type T } from 'node:child_process'`, en uno o en varios renglones
  const IMPORT = /\bimport\s*\{([^{}]*)\}\s*from\s*['"](?:node:)?child_process['"]/g
  const sinComentarios = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')
  /** Lo que un archivo hace con child_process: los nombres con los que lanza, cuántas veces los nombra y cada llamada con su programa y cómo empiezan sus argumentos. */
  const mirar = (texto: string) => {
    const t = sinComentarios(texto)
    const nombres = [...t.matchAll(IMPORT)].flatMap((m) => m[1].split(',').map((x) => x.trim()).filter((x) => x && !x.startsWith('type ')).map((x) => x.split(/\s+as\s+/).pop()!))
    const resto = t.replace(IMPORT, '')
    const nombra = nombres.length ? new RegExp(`(?<![.\\w$])(?:${nombres.join('|')})(?![\\w$])`, 'g') : null
    const llama = nombres.length ? new RegExp(`(?<![.\\w$])(?:${nombres.join('|')})\\(\\s*([\\w.]+|'[^']*')[^,]*,\\s*(\\w*)`, 'g') : null
    return {
      // lo trae de otra forma (require, import(), import * as, import cp from): no se puede seguir
      rara: MODULO.test(resto),
      menciones: nombra ? [...resto.matchAll(nombra)].length : 0,
      llamadas: llama ? [...resto.matchAll(llama)].map((m) => ({ programa: m[1], args: m[2] })) : [],
    }
  }
  const lanzan: string[] = []
  const recorrer = (d: string) => {
    for (const e of fs.readdirSync(path.join(RAIZ, d), { withFileTypes: true })) {
      if (e.isDirectory()) { if (!['node_modules', 'out', 'dist', 'recursos'].includes(e.name)) recorrer(`${d}/${e.name}`) }
      else if (/\.(?:[cm]?ts|tsx|[cm]?js|jsx)$/.test(e.name) && MODULO.test(sinComentarios(fs.readFileSync(path.join(RAIZ, d, e.name), 'utf8')))) lanzan.push(`${d}/${e.name}`)
    }
  }
  // todo lo que va en el instalador sale de estas dos carpetas
  for (const d of ['packages', 'apps']) recorrer(d)
  const de = (f: string) => mirar(fs.readFileSync(path.join(RAIZ, f), 'utf8'))
  const conFrenoPuesto = (l: { programa: string; args: string }) => l.args === (/probe/i.test(l.programa) ? 'conFrenoProbe' : 'conFreno')

  it('los que lanzan un programa y no están en la lista de otros programas, siempre con el freno', () => {
    const nuestros = lanzan.filter((f) => !(f in OTROS))
    expect(nuestros).toContain('packages/core/sinavance.ts')
    expect(nuestros).toContain('packages/core/sonda.ts')
    for (const f of nuestros) {
      const m = de(f)
      expect(m.rara, `${f}: child_process se trae con import { … } from 'node:child_process'`).toBe(false)
      expect(m.llamadas.length, f).toBeGreaterThan(0)
      expect(m.llamadas.filter((l) => !conFrenoPuesto(l)), `${f}: falta conFreno o conFrenoProbe (core/freno.ts). Si lanza otro programa, va en OTROS`).toEqual([])
      // nombrarla sin llamarla ahí mismo (guardarla, pasarla a promisify) es lanzar sin que se vea con qué
      expect(m.menciones, `${f}: cada vez que se nombra una función que lanza tiene que ser una llamada con el freno a la vista`).toBe(m.llamadas.length)
    }
    expect(Object.keys(OTROS).filter((f) => !lanzan.includes(f)), 'ya no lanzan nada: sacarlos de OTROS').toEqual([])
  })
  it('y los que lanzan otros programas no lanzan ffmpeg (el Chequeo solo les pregunta la versión)', () => {
    for (const f of Object.keys(OTROS)) {
      const m = de(f)
      expect(m.rara, `${f}: child_process se trae con import { … } from 'node:child_process'`).toBe(false)
      expect(m.llamadas.filter((l) => /ffmpeg|ffprobe/i.test(l.programa)), f).toEqual([])
      expect(m.menciones, `${f}: lanza algo más (o algo menos) que antes. Si es ffmpeg o ffprobe, va por core/sinavance.ts; si es otro programa, se actualiza el número de OTROS`).toBe(OTROS[f])
    }
    expect(fs.readFileSync(path.join(RAIZ, 'packages/core/chequeo-sondas.ts'), 'utf8')).toMatch(/execFile\(exe, \['-version'\]/)
  })
  it('el control ve las formas de esquivarlo: el import partido en renglones, otro nombre, promisify, require', () => {
    const partido = mirar("import {\n  execFile,\n  type ChildProcess,\n} from 'node:child_process'\nexecFile(ffmpeg, ['-i', f])\n")
    expect(partido.llamadas).toEqual([{ programa: 'ffmpeg', args: '' }])
    const otroNombre = mirar("import { spawn as lanzar } from 'child_process'\nlanzar(exe, conFreno(a))\nconst x = lanzar\n")
    expect([otroNombre.menciones, otroNombre.llamadas.length]).toEqual([2, 1])
    const promesa = mirar("import { execFile } from 'node:child_process'\nexecFile(ffprobe, conFrenoProbe(a, f))\nconst run = promisify(execFile)\n")
    expect([promesa.menciones, promesa.llamadas.length]).toEqual([2, 1])
    for (const t of ["const cp = require('child_process')", "const { spawn } = await import('node:child_process')", "import * as cp from 'node:child_process'", "import cp from 'child_process'"]) expect(mirar(t).rara, t).toBe(true)
    // y un comentario que lo nombra no cuenta
    expect(mirar("// como el execFile de node:child_process\n/* spawn */\nconst a = 1\n")).toEqual({ rara: false, menciones: 0, llamadas: [] })
  })
  const listaDe = (a: string[], cual: string) => a[a.indexOf(cual) + 1].split(',')
  it('cada entrada lleva el freno; las muestras que arma PAILA, no', () => {
    const a = conFreno(['-ss', '3', '-i', 'a.mp3', '-t', '2', '-i', 'b.mp3', '-f', 'null', '-'])
    expect(a.filter((x) => x === '-format_whitelist')).toHaveLength(2)
    for (const i of [a.indexOf('-i'), a.lastIndexOf('-i')]) expect(a.slice(i - 6, i)).toEqual(['-protocol_whitelist', 'file,pipe,fd', '-format_whitelist', expect.any(String), '-codec_whitelist', expect.any(String)])
    for (const a of [['-f', 'f32le', '-i', '-', 'x.flac'], ['-y', '-f', 'f32le', '-ac', '2', '-ar', '44100', '-i', 'pipe:0', 'x.flac']]) expect(conFreno(a)).toEqual(a)
    // solo esas: cualquier otro formato dicho a mano (la muestra de NAPIA dice el suyo: core/sockseek/muestra.ts) lleva el freno igual,
    for (const f of ['mp3', 'flac', 's16le', 'f32be', 'lavfi', 'concat', 'matroska']) expect(conFreno(['-f', f, '-i', '-', 'y.wav']), f).toContain('-format_whitelist')
    // y también un archivo, aunque se diga que son muestras
    expect(conFreno(['-f', 'f32le', '-i', 'bajado.mp3', 'y.wav'])).toContain('-format_whitelist')
    // el `-f` de una salida anterior no le saca el freno a la entrada que sigue
    for (const otra of ['b.mp3', '-']) expect(conFreno(['-i', 'a.mp3', '-f', 'f32le', 'a.raw', '-i', otra, 'b.wav']).filter((x) => x === '-format_whitelist'), otra).toHaveLength(2)
  })
  it('ffmpeg no abre ningún video; ffprobe, solo en los nombres que pueden traerlo, y los de cámaras solo en los videos de los sets', () => {
    const VIDEOS = ['h264', 'hevc', 'vp8', 'vp9', 'av1', 'mpeg4', 'theora', 'h263', 'mpeg1video', 'mpeg2video', 'msmpeg4', 'wmv3', 'vc1', 'prores', 'dvvideo', 'dnxhd']
    const tiene = (a: string[]) => VIDEOS.filter((v) => listaDe(a, '-codec_whitelist').includes(v))
    expect(tiene(conFreno(['-i', 'set.mkv', 'x.wav']))).toEqual([])
    for (const n of ['a.mp3', 'a.flac', 'a.wav', 'a.aiff', 'a.ogg', 'a.oga', 'a.opus', 'a.wma', 'a.aac', 'a.alac', 'a.ape', 'a.wv', 'a.tta', 'a.dsf', 'a.dff', 'a.aif', 'sin-extension', 'a.mp4.mp3', 'a.mkv.flac']) expect(tiene(conFrenoProbe([], n)), n).toEqual([])
    for (const n of ['a.webm', 'a.mka', 'a.m4a', 'A.M4A']) expect(tiene(conFrenoProbe([], n)), n).toEqual(VIDEOS.slice(0, 7))
    for (const n of ['a.mp4', 'a.m4v', 'a.mov', 'a.mkv', 'a.3gp', 'a.ogv', 'A.MKV']) expect(tiene(conFrenoProbe([], n)), n).toEqual(VIDEOS)
    // el segundo intento (core/sonda.ts) lee solo sonido, de su entrada y de un envase que arma PAILA: ni video, ni tapas, ni archivos
    const sonido = conFrenoProbe([], null)
    expect(tiene(sonido)).toEqual([])
    expect(listaDe(sonido, '-codec_whitelist').filter((d) => ['mjpeg', 'png', 'gif', 'webp', 'bmp', 'tiff', 'subrip', 'mov_text', 'dvdsub'].includes(d))).toEqual([])
    expect([listaDe(sonido, '-protocol_whitelist'), listaDe(sonido, '-format_whitelist'), sonido.slice(-2)]).toEqual([['pipe', 'fd'], ['matroska', 'mov'], ['-i', 'pipe:0']])
  })
  it('los decodificadores de sonido que no se pueden probar con un archivo armado acá (ffmpeg no los sabe escribir) siguen en la lista', () => {
    const lista = listaDe(conFreno(['-i', 'a.wma', 'x.wav']), '-codec_whitelist')
    for (const d of ['wmapro', 'wmalossless', 'wmavoice', 'ape', 'dsd_lsbf', 'dsd_msbf', 'dsd_lsbf_planar', 'dsd_msbf_planar', 'dst', 'amrwb', 'mp1float', 'aac_latm', 'speex', 'pcm_s64be', 'pcm_f64be']) expect(lista, d).toContain(d)
  })
})
