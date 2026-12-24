// Contrato de «Lo que compartís» (D215): la lista de NAPIA tiene que ser exactamente lo que comparte sockseek. Arma una carpeta de
// verdad con cada caso (oculto y de sistema por atributo de Windows, nombres con punto sin atributo, Ableton, 0 bytes, enlace,
// extensión que no es audio, privado de PAILA, notas de voz, «_PAILA», «PAILA-trabajo») y dice para cada uno si se comparte, con el
// sockseek nuevo (napia.12, con --share-exclude) y con uno anterior. Y una guarda: si compartir.patch o compartir-fuera.patch cambian
// las líneas que imita core/sockseek/compartido-reglas.ts, este test falla: ahí hay que revisar esas reglas y la lista.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { AUDIO_SOCKSEEK, NOTAS_DE_VOZ, largaDe, ocultoSegun, ocultosDeWindows, recorrerCompartido, indiceDeSockseek } from '@paila/core/sockseek/compartido-reglas'

vi.mock('../apps/napia/electron/pedidos', () => ({ pedido: () => {} }))
const { listarCarpeta } = await import('../apps/napia/electron/compartidos')

const WIN = process.platform === 'win32'
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-reglas-'))
afterAll(() => { if (WIN) try { execFileSync('attrib', ['-h', '-s', path.join(tmp, '*'), '/s', '/d']) } catch { /* nada */ } fs.rmSync(tmp, { recursive: true, force: true }) })
const raiz = path.join(tmp, 'Mi Música & Cía!') // con «&» y «!»: cmd no tiene que cortar el comando ni cambiar nada ahí
const poner = (rel: string, bytes = 10) => { const f = path.join(raiz, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.alloc(bytes, 1)) }
const atributo = (rel: string, a: '+h' | '+s') => execFileSync('attrib', [a, path.join(raiz, ...rel.split('/'))])

/** Cada caso: el archivo, si lo comparte el sockseek nuevo y si lo comparte uno anterior a la napia.12. */
const CASOS: [string, boolean, boolean, string][] = [
  ['Tango/Volver.mp3', true, true, 'un tema común'],
  ['Tango/MAYÚSCULAS.MP3', true, true, 'extensión en mayúsculas'],
  ['Tango/raro.aif', true, true, '.aif'],
  ['.punto/sin atributo.mp3', WIN, WIN, 'carpeta con punto sin atributo de oculta (fuera de Windows, oculta)'],
  ['Tango/._01 tema.mp3', WIN, WIN, 'archivo «._» sin atributo de oculto'],
  ['Oculta/x.mp3', !WIN, !WIN, 'carpeta oculta por atributo'],
  ['Tango/oculto.mp3', !WIN, !WIN, 'archivo oculto por atributo'],
  ['Tango/de sistema.mp3', !WIN, !WIN, 'archivo de sistema'],
  ['Mi Tema Project/Samples/grabado.wav', false, true, 'proyecto de Ableton (Ableton Project Info)'],
  ['Otro proyecto/sub/mezcla.wav', false, true, 'proyecto de Ableton (un .als en la carpeta)'],
  ['Tango/vacío.mp3', false, false, 'archivo de 0 bytes'],
  ['Tango/tapa.jpg', false, false, 'no es audio'],
  ['Privada/demo.wav', false, true, 'carpeta privada de PAILA (--share-exclude)'],
  ['Notas/WhatsApp Audio 2026-12-01.ogg', false, true, 'nota de voz'],
  ['_PAILA/papelera/borrado.mp3', false, true, 'papelera de PAILA'],
  ['PAILA-trabajo/copia.mp3', false, false, 'carpeta de trabajo de PAILA'],
  ['Enlace/por enlace.mp3', false, false, 'adentro de un enlace a otra carpeta'],
]

describe('qué comparte sockseek', () => {
  for (const [rel] of CASOS) if (!rel.startsWith('Enlace/')) poner(rel, rel.includes('vacío') ? 0 : 10)
  poner('Mi Tema Project/Ableton Project Info/info.cfg'); poner('Otro proyecto/x.als')
  const afuera = path.join(tmp, 'afuera'); fs.mkdirSync(afuera); fs.writeFileSync(path.join(afuera, 'por enlace.mp3'), 'x')
  fs.symlinkSync(afuera, path.join(raiz, 'Enlace'), 'junction')
  if (WIN) { atributo('Oculta', '+h'); atributo('Tango/oculto.mp3', '+h'); atributo('Tango/de sistema.mp3', '+s') }
  const reglasNuevas = { completas: true, fuera: [path.join(raiz, 'Privada')] }

  it('caso por caso, con el sockseek nuevo y con uno anterior', async () => {
    const nuevo = await listarCarpeta(raiz, reglasNuevas)
    const viejo = await listarCarpeta(raiz, { completas: false, fuera: [] })
    const esta = (l: typeof nuevo, rel: string) => { const p = rel.split('/'), a = p.pop()!; return l.carpetas.some((c) => c.donde === p.join(' › ') && c.archivos.includes(a)) }
    const tabla = CASOS.map(([rel, , , que]) => `${que.padEnd(64)} ${esta(nuevo, rel) ? 'sí' : 'no'}   ${esta(viejo, rel) ? 'sí' : 'no'}`)
    console.log(`caso${' '.repeat(61)}nuevo viejo\n${tabla.join('\n')}`)
    for (const [rel, n, v, que] of CASOS) {
      expect(esta(nuevo, rel), `${que} (nuevo)`).toBe(n)
      expect(esta(viejo, rel), `${que} (anterior)`).toBe(v)
    }
    expect(nuevo.total).toBe(CASOS.filter((c) => c[1]).length)
    expect(nuevo.ocultosSinMirar).toBe(false)
  })

  it('si la lista de lo privado no se pudo leer, el sockseek nuevo no comparte nada', async () => {
    expect((await recorrerCompartido(raiz, { completas: true, fuera: null }, () => false)).total).toBe(0)
  })

  it('lo oculto de Windows, de una vez y con nombres con tildes', async () => {
    if (!WIN) return
    const o = await ocultosDeWindows(raiz)
    expect(o).not.toBeNull()
    expect(o!.has(path.join(raiz, 'Tango', 'oculto.mp3').toLowerCase())).toBe(true)
    expect(ocultoSegun(true, o)(path.join(raiz, 'Tango', 'de sistema.mp3'), 'de sistema.mp3')).toBe(true)
  })

  it('una ruta de más de 260 caracteres con un oculto adentro: se le pregunta a PowerShell y no aparece', async () => {
    if (!WIN) return
    const otra = path.join(tmp, 'Larga')
    let hondo = otra
    while (hondo.length < 300) hondo = path.join(hondo, 'una carpeta con un nombre bastante largo')
    const largo = (f: string) => '\\\\?\\' + f
    fs.mkdirSync(largo(hondo), { recursive: true })
    for (const f of ['visible.mp3', 'oculto.mp3']) fs.writeFileSync(largo(path.join(hondo, f)), 'x')
    // attrib no lee rutas largas: el atributo se pone con PowerShell, la ruta por el ambiente
    const ps = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$f = Get-Item -LiteralPath $env:NAPIA_F -Force; $f.Attributes = $f.Attributes -bor [IO.FileAttributes]::Hidden'],
      { env: { ...process.env, NAPIA_F: largo(path.join(hondo, 'oculto.mp3')) } })
    expect(ps.status).toBe(0)
    const l = await listarCarpeta(otra, { completas: true, fuera: [] })
    expect(l.carpetas.flatMap((c) => c.archivos)).toEqual(['visible.mp3'])
    expect(l.ocultosSinMirar).toBe(false)
    fs.rmSync(largo(otra), { recursive: true, force: true })
  }, 120_000)

  it('cómo termina dir y PowerShell: solo «ninguno» de verdad vale; un error, «no se pudo mirar»', async () => {
    const termina = (codigo: number | null, texto: string, enc: BufferEncoding = 'utf16le') => async () => ({ codigo, out: Buffer.from(texto, enc) })
    const nunca = async () => null
    expect(await ocultosDeWindows(raiz, false, termina(0, 'C:\\x\\Oculta\r\n'))).toEqual(new Set(['c:\\x\\oculta']))
    expect(await ocultosDeWindows(raiz, false, termina(1, ''))).toEqual(new Set()) // dir sin ninguno: código 1, sin salida
    expect(await ocultosDeWindows(raiz, false, termina(1, 'C:\\x\r\n'))).toBeNull() // código 1 con algo escrito: raro
    expect(await ocultosDeWindows(raiz, false, termina(2, ''))).toBeNull()
    expect(await ocultosDeWindows(raiz, false, termina(null, ''))).toBeNull() // cortado
    expect(await ocultosDeWindows(raiz, false, nunca)).toBeNull() // no arrancó o se pasó del tiempo
    expect(await ocultosDeWindows(raiz, false, termina(0, 'C:\\fin con espacio \r\n'))).toEqual(new Set(['c:\\fin con espacio '])) // sin trim
    expect(await ocultosDeWindows(raiz, true, termina(0, '\\\\?\\C:\\x\nFIN\n', 'utf8'))).toEqual(new Set(['c:\\x']))
    expect(await ocultosDeWindows(raiz, true, termina(0, '\\\\?\\UNC\\srv\\m\\x\nFIN\n', 'utf8'))).toEqual(new Set(['\\\\srv\\m\\x']))
    expect(await ocultosDeWindows(raiz, true, termina(0, 'C:\\x\nERROR\n', 'utf8'))).toBeNull()
    expect(await ocultosDeWindows(raiz, true, termina(0, 'C:\\x\n', 'utf8'))).toBeNull() // sin «FIN»: se cortó
    expect(await ocultosDeWindows(raiz, true, termina(1, 'FIN\n', 'utf8'))).toBeNull()
    expect(largaDe('\\\\srv\\m')).toBe('\\\\?\\UNC\\srv\\m')
    expect(largaDe('C:\\m')).toBe('\\\\?\\C:\\m')
  })

  it('si no se puede preguntar, se dice (nunca callado): una carpeta que no está', async () => {
    if (!WIN) return
    expect(await ocultosDeWindows(path.join(tmp, 'no-está'))).toBeNull()
    expect(await ocultosDeWindows(path.join(tmp, 'no-está'), true)).toBeNull()
  })

  it('cuándo leyó sockseek la carpeta, de su registro', () => {
    expect(indiceDeSockseek('2026-12-22 10:00:00 [info] [soulseek] Sharing 10 files in 2 folders from \'A\'.\n2026-12-22 11:30:05 [info] [soulseek] Sharing 12 files in 3 folders from \'A\'.\n'))
      .toEqual({ temas: 12, cuando: new Date(2026, 11, 22, 11, 30, 5).getTime() })
    expect(indiceDeSockseek('nada')).toBeNull()
  })
})

describe('la guarda: las reglas imitadas siguen en el parche de sockseek', () => {
  const dir = path.join(__dirname, '..', 'apps', 'napia', 'sockseek-freno')
  const parche = fs.readFileSync(path.join(dir, 'compartir.patch'), 'utf8') + fs.readFileSync(path.join(dir, 'compartir-fuera.patch'), 'utf8')
  it('si falla: cambió cómo elige sockseek qué compartir; revisar core/sockseek/compartido-reglas.ts y la lista de Compartidos', () => {
    for (const l of [
      'AttributesToSkip = FileAttributes.ReparsePoint | FileAttributes.Hidden | FileAttributes.System,',
      'RecurseSubdirectories = false,',
      'if (!IsForbidden(sub)) pending.Push(sub);',
      'if (Excluded(dir) || IsAbletonProject(dir)) continue;',
      'if (!Audio.Contains(Path.GetExtension(file)) || IsVoiceNote(Path.GetFileName(file)) || Excluded(file)) continue;',
      'if (size <= 0) continue;',
      'p.Equals("PAILA-trabajo", StringComparison.OrdinalIgnoreCase) || p.Equals("_PAILA", StringComparison.OrdinalIgnoreCase)',
      'System.IO.Directory.Exists(Path.Combine(dir, "Ableton Project Info")) || System.IO.Directory.EnumerateFiles(dir, "*.als").Any()',
      'catch { list.Add("*"); }',
      'p.StartsWith(x + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)',
    ]) expect(parche, l).toContain(l)
    const audio = /\{ (".mp3"[^}]*) \};/.exec(parche)![1].split(',').map((x) => x.trim().replace(/"/g, ''))
    expect(new Set(audio)).toEqual(AUDIO_SOCKSEEK)
    const voz = /new\[\] \{ ("WhatsApp "[^}]*) \}/.exec(parche)![1].split(',').map((x) => x.trim().replace(/^"|"$/g, ''))
    expect(voz).toEqual(NOTAS_DE_VOZ)
    // ningún otro parche toca lo que se comparte
    const otros = fs.readdirSync(dir).filter((f) => f.endsWith('.patch') && !f.startsWith('compartir') && fs.readFileSync(path.join(dir, f), 'utf8').includes('NapiaShare'))
    expect(otros).toEqual([])
  })
})
