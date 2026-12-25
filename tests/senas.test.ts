// La búsqueda de señas de programas que arrancan solos al abrir la carpeta (scripts/senas.mjs), con archivos inventados: una seña
// plantada se encuentra (en git y suelta en una copia de trabajo), lo legítimo no da falsa alarma y un cambio en lo legítimo se avisa.
// Lo plantado son textos inofensivos en una carpeta temporal, y se controla que buscar no los haga correr. Al final, `verificar` y el
// paso de check.yml se corren de verdad en un proyecto de mentira.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error el script es .mjs
import { CONOCIDAS, buscarEnGit, buscarSueltas, cartel, clasificar, controlDeSenas, huella } from '../scripts/senas.mjs'
// @ts-expect-error el script es .mjs
import { buscarPrograma, fueraDelProyecto, git as gitQuieto, rutaGit } from '../scripts/programas.mjs'

interface Hallazgo { ruta: string; nivel: 'sena' | 'cambio'; porque: string }
const RAIZ = path.resolve(import.meta.dirname, '..')
const GIT = rutaGit(RAIZ) // el git de estos tests, por su ruta entera: con uno plantado en la carpeta, Windows correría ese
const GANCHO = JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node .github/setup.js' }] }] } })
const nivel = (ruta: string, texto: string | null = '', conocidas?: unknown) => clasificar(ruta, texto, conocidas)?.nivel ?? null

describe('señas: qué es cada archivo', () => {
  it('las marcas del gusano y lo que arranca un programa solo son señas, en cualquier carpeta', () => {
    const plantados: [string, string][] = [
      ['.github/setup.js', 'x'], ['.cursor/rules/setup.mdc', 'x'], ['.claude/settings.json', GANCHO], ['.gemini/settings.json', GANCHO], ['apps/paila/.claude/settings.local.json', GANCHO],
      ['.vscode/tasks.json', '{ // con comentario\n "tasks": [{ "runOptions": { "runOn": "folderOpen" } }] }'], ['.mcp.json', '{"mcpServers":{"a":{"command":"node"}}}'],
      ['.devcontainer/devcontainer.json', '{"initializeCommand":"node x"}'], ['.codex/config.toml', '[mcp_servers.a]'], ['.envrc', 'x'],
    ]
    expect(plantados.filter(([r, t]) => nivel(r, t) !== 'sena').map(([r]) => r)).toEqual([])
  })

  it('no la esconden las mayúsculas, las letras disfrazadas, un comentario en el medio ni un enlace', () => {
    expect(nivel('.Gemini\\Settings.json'.replace('\\', path.sep), GANCHO)).toBe('sena')
    expect(nivel('.claude/settings.json', GANCHO.replace('"hooks"', '"\\u0068ooks"'))).toBe('sena')
    expect(nivel('.vscode/tasks.json', '{"runOn":"folder\\u004fpen"}')).toBe('sena')
    expect(nivel('.claude', 'C:/otra/carpeta')).toBe('sena') // la carpeta entera cambiada por un enlace
    expect(nivel('.vscode/tasks.json', '{ "url": "http://x", /* // */ "runOn": /* a */ "folderOpen" }')).toBe('sena')
    expect(nivel('.claude/settings.json', '{ "a": "\\" // ", "hooks": { "x": [] } }')).toBe('sena') // un // adentro de un texto no es un comentario
  })

  it('una que no se pudo leer ni es seña ni se da por buena; las que son seña con solo existir, sí', () => {
    expect(nivel('.claude/settings.json', null)).toBe('sin leer')
    expect(nivel('.vscode/tasks.json', null)).toBe('sin leer')
    expect(nivel('.github/setup.js', null)).toBe('sena')
  })

  it('un ajuste de todos los días o un comentario que nombra la palabra no saca el cartel: es, como mucho, para mirar', () => {
    const legitimos: [string, string][] = [
      ['.claude/settings.json', '{"enabledPlugins":{"a@b":true}}'], ['.claude/settings.json', '{"statusLine":{"type":"command","command":"node x"}}'],
      ['.claude/settings.json', '{\n // acá irían los "hooks": {"x": 1}\n "model": "x" }'], ['.vscode/tasks.json', '{ // no usar "runOn": "folderOpen"\n "tasks": [] }'],
      ['.vscode/tasks.json', '{ "tasks": [{ "label": "folderOpen" }] }'], ['.codex/config.toml', '# sin hooks ni notify\nmodel = "x"\n'],
    ]
    expect(legitimos.map(([r, t]) => [r, nivel(r, t)])).toEqual(legitimos.map(([r]) => [r, 'cambio']))
    expect(clasificar('.claude/settings.json', legitimos[1][1]).porque).toMatch(/Puede correr un programa: mirá cuál/)
    for (const [r, t] of legitimos) expect(nivel(r, t, [{ ruta: r, huellas: [huella(t)], que: 'x' }])).toBeNull() // y anotada queda resuelta
  })

  it('lo que no arranca nada no es una seña: lo desconocido se avisa, y lo de todos los días ni se nombra', () => {
    expect(nivel('.claude/settings.local.json', '{"permissions":{"allow":["Bash(ls)"]},"hooks": {}}')).toBe('cambio')
    expect(nivel('.vscode/settings.json', '{"editor.tabSize":2}')).toBe('cambio')
    for (const r of ['.claude/scheduled_tasks.lock', 'AGENTS.es.md', '.github/workflows/check.yml', '.github/ISSUE_TEMPLATE/config.yml', 'scripts/setup.js', 'packages/core/settings.json', 'docs/vscode/tasks.json']) expect([r, nivel(r, GANCHO)]).toEqual([r, null])
  })

  it('una configuración anotada no da falsa alarma (tampoco con renglones de Windows); si cambia se avisa, y si pasa a arrancar algo es seña', () => {
    const texto = '{\n "permissions": {}\n}\n', conocidas = [{ ruta: '.claude/settings.json', huellas: [huella(texto)], que: 'la de siempre' }]
    expect(nivel('.claude/settings.json', texto, conocidas)).toBeNull()
    expect(nivel('.claude/settings.json', texto.replaceAll('\n', '\r\n'), conocidas)).toBeNull()
    const otro = clasificar('.claude/settings.json', '{"permissions":{"allow":["Bash(*)"]}}', conocidas)
    expect(otro).toMatchObject({ nivel: 'cambio', porque: expect.stringMatching(/dejó de ser la anotada \(la de siempre\).*[0-9a-f]{64}$/) })
    expect(nivel('.claude/settings.json', GANCHO, conocidas)).toBe('sena')
  })
})

describe('señas: buscando en una carpeta de verdad', () => {
  let tmp = '', repo = '', casa = ''
  const git = (...a: string[]) => execFileSync(GIT, ['-c', 'user.name=x', '-c', 'user.email=x@x', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  const poner = (rel: string, texto: string, base = repo) => { const f = path.join(base, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, texto) }
  const sueltas = (conocidas: unknown[] = []) => buscarSueltas(repo, { casa, conocidas })
  const rutas = (r: { hallazgos: Hallazgo[] }, n: string) => r.hallazgos.filter((h) => h.nivel === n).map((h) => h.ruta)

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-senas-'))
    repo = path.join(tmp, 'repo'); casa = path.join(tmp, 'casa')
    fs.mkdirSync(repo); fs.mkdirSync(casa)
    git('init', '-q', '--template=')
    poner('.gitignore', '.claude/\nnode_modules/\n'); poner('leeme.md', 'hola')
    git('add', '-A'); git('commit', '-qm', 'uno')
  })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }))

  it('sin nada plantado, no hay nada que decir', () => {
    expect(buscarEnGit(repo, [])).toEqual({ hallazgos: [], mirados: 2, sinLeer: [] })
    expect(sueltas()).toMatchObject({ hallazgos: [], copias: 0, sinLeer: [] })
    expect(controlDeSenas(repo, [])).toMatchObject({ frena: false, avisos: [] })
  })

  it('una seña que entró a git frena, y el cartel dice qué no hacer y el orden', () => {
    poner('.github/setup.js', 'no se ejecuta'); git('add', '-A')
    const c = controlDeSenas(repo, [])
    expect(c.frena).toBe(true)
    expect(c.texto).toMatch(/\.github\/setup\.js/)
    expect(c.texto).toMatch(/NO abras el proyecto.*NO anules las claves primero/)
    const orden = ['No abrir el proyecto', 'Desconectar internet', 'desde OTRO equipo', 'borrar los archivos.'].map((t) => c.texto.lastIndexOf(t))
    expect(orden).toEqual([...orden].sort((a, b) => a - b))
    expect(orden[0]).toBeGreaterThan(0)
  })

  it('una seña suelta en .claude (que git no muestra) aparece, en la carpeta principal y en una copia de trabajo', () => {
    poner('.claude/settings.json', GANCHO)
    poner('.claude/worktrees/una/.vscode/tasks.json', '{"runOn":"folderOpen"}')
    poner('node_modules/algo/.vscode/tasks.json', '{"runOn":"folderOpen"}') // lo bajado de npm no se mira: nadie lo abre como proyecto
    expect(git('status', '--porcelain')).toBe('')
    expect(controlDeSenas(repo, []).frena).toBe(false) // git no lo sigue: esto lo ve solo la revisión de la PC
    expect(rutas(sueltas(), 'sena')).toEqual(['.claude/settings.json', '.claude/worktrees/una/.vscode/tasks.json'])
    expect(sueltas().copias).toBe(1)
  })

  it('buscar no hace correr nada plantado: ni un git.exe en la raíz, ni uno en node_modules/.bin, ni el vigía de archivos de git', () => {
    // vacíos: si alguno se llamara, la búsqueda diría que git no contesta
    const exe = process.platform === 'win32' ? 'git.exe' : 'git', bin = path.join(repo, 'node_modules', '.bin')
    poner(exe, ''); fs.chmodSync(path.join(repo, exe), 0o755); poner(`node_modules/.bin/${exe}`, ''); fs.chmodSync(path.join(bin, exe), 0o755)
    const marca = path.join(tmp, 'corrio').split(path.sep).join('/')
    git('config', 'core.fsmonitor', `touch '${marca}' #`)
    git('status'); expect(fs.existsSync(marca)).toBe(true) // el git de siempre sí lo hace correr
    fs.rmSync(marca)
    const PATH = Object.keys(process.env).find((k) => k.toLowerCase() === 'path')!, antes = process.env[PATH]
    vi.stubEnv(PATH, [bin, '.', antes].join(path.delimiter))
    try {
      expect(buscarEnGit(repo, [])).toMatchObject({ mirados: 2, sinLeer: [] })
      expect([sueltas().sinLeer, rutas(sueltas(), 'cambio')]).toEqual([[], ['.git/config']])
      expect(fueraDelProyecto(buscarPrograma('git', repo), repo)).toBe(true)
      expect(buscarPrograma('git', repo, { PATH: [bin, repo].join(path.delimiter) })).toBeNull()
      // desde una copia de trabajo, la carpeta principal tampoco es «afuera»
      poner('.claude/worktrees/una/leeme.md', 'x')
      expect(buscarPrograma('git', path.join(repo, '.claude/worktrees/una'), { PATH: bin })).toBeNull()
    } finally { vi.unstubAllEnvs() }
    expect(fs.existsSync(marca)).toBe(false)
  })

  it('una configuración legítima borrada del disco sin commitear no es una seña; una plantada en git, tampoco se esconde así', () => {
    const tareas = '{"tasks":[]}', conocidas = [{ ruta: '.vscode/tasks.json', huellas: [huella(tareas)], que: 'las tareas' }]
    poner('.vscode/tasks.json', tareas); git('add', '-A'); fs.rmSync(path.join(repo, '.vscode'), { recursive: true })
    expect(controlDeSenas(repo, conocidas)).toMatchObject({ frena: false, error: null, avisos: [] })
    poner('.mcp.json', '{"a":{"command":"x"}}'); git('add', '-A'); fs.rmSync(path.join(repo, '.mcp.json'))
    expect(controlDeSenas(repo, conocidas).frena).toBe(true)
  })

  it('lo que no se pudo leer se dice: un archivo, una carpeta, los ganchos, las copias o la historia', () => {
    poner('.claude/settings.json', '{}'); git('add', '-Af')
    const leer = fs.readFileSync, listar = fs.readdirSync, no = () => { throw Object.assign(new Error('x'), { code: 'EACCES' }) }
    try {
      vi.spyOn(fs, 'readFileSync').mockImplementation(((f: string, ...a: []) => (String(f).endsWith('settings.json') ? no() : leer(f, ...a))) as typeof fs.readFileSync)
      expect(buscarEnGit(repo, [])).toMatchObject({ hallazgos: [], sinLeer: ['.claude/settings.json'] })
      expect(controlDeSenas(repo, [])).toMatchObject({ frena: false, error: expect.stringMatching(/settings\.json/), texto: expect.stringMatching(/No se pudo mirar/) })
      expect(sueltas().sinLeer).toEqual(['.claude/settings.json'])
      vi.spyOn(fs, 'readdirSync').mockImplementation(((f: string, ...a: []) => (/\.claude$/.test(String(f)) ? no() : listar(f, ...a))) as typeof fs.readdirSync)
      expect(sueltas().sinLeer).toEqual(['.claude'])
    } finally { vi.restoreAllMocks() }
    const sinAjustes = (r: string, ...a: string[]) => { if (a[0] === 'config') throw Object.assign(new Error('x'), { status: 3 }); return gitQuieto(r, ...a) }
    expect(buscarSueltas(repo, { casa, conocidas: [], git: sinAjustes }).sinLeer).toEqual(['.git/config'])
    fs.rmSync(path.join(repo, '.claude'), { recursive: true })
    poner('.claude/worktrees', 'un archivo'); fs.rmSync(path.join(repo, '.git/hooks'), { recursive: true, force: true }); poner('.git/hooks', 'un archivo'); poner('.git/refs/heads/rota', `${'a'.repeat(40)}\n`)
    expect(sueltas().sinLeer).toEqual(['.claude/worktrees', '.git/hooks', 'la historia de git'])
  })

  it('un commit que nombra la marca para explicarla es para mirar, y anotado queda resuelto', () => {
    git('commit', '-q', '--allow-empty', '-m', 'Las señas del gusano: busca DontRevokeOrItGoesBoom: en los mensajes')
    const r = sueltas()
    expect(rutas(r, 'sena')).toEqual([])
    expect(rutas(r, 'cambio')).toHaveLength(1)
    expect(cartel(r.hallazgos)).toBe('')
    const commit = git('rev-parse', 'HEAD').trim()
    expect(r.hallazgos[0].porque).toContain(commit) // el aviso dice qué anotar
    expect(sueltas([{ commit, que: 'explica las señas' }]).hallazgos).toEqual([])
  })

  it('la carpeta que deja el gusano y su marca en un commit de otra rama también son señas', () => {
    fs.mkdirSync(path.join(casa, '.cheopis'))
    git('checkout', '-qb', 'otra'); git('commit', '-q', '--allow-empty', '-m', 'DontRevokeOrItGoesBoom:abc'); git('checkout', '-q', '-')
    const s = rutas(sueltas(), 'sena')
    expect(s).toHaveLength(2)
    expect(s[0]).toBe('~/.cheopis')
    expect(s[1]).toMatch(/^commit [0-9a-f]+$/)
  })

  it('un gancho de git o un ajuste que corre programas se avisa si no es el conocido', () => {
    const pre = '#!/bin/sh\nexit 0\n', conocidas = [{ ruta: '.git/hooks/pre-push', huellas: [huella(pre)], que: 'la barrera' }]
    poner('.git/hooks/pre-push', pre); poner('.git/hooks/pre-commit.sample', 'x')
    git('config', 'merge.pendientes.driver', 'node scripts/run-ts.mjs scripts/pendientes.ts --unir-git %O %A %B')
    expect(sueltas(conocidas).hallazgos).toEqual([])
    poner('.git/hooks/pre-push', pre + 'node otra-cosa.js\n'); git('config', 'core.fsmonitor', 'node otra-cosa.js')
    expect(rutas(sueltas(conocidas), 'cambio')).toEqual(['.git/hooks/pre-push', '.git/config'])
  })

  it('también el gancho puesto como ajuste (hook.x.command) y los ajustes propios de cada copia de trabajo (config.worktree)', () => {
    git('config', 'hook.uno.command', 'node otra-cosa.js'); git('config', 'hook.uno.event', 'post-index-change')
    git('config', 'extensions.worktreeConfig', 'true'); git('config', '--worktree', 'core.longpaths', 'true')
    expect(sueltas().hallazgos).toMatchObject([{ ruta: '.git/config', nivel: 'cambio', porque: expect.stringMatching(/hook\.uno\.command/) }])
    git('config', '--worktree', 'core.fsmonitor', 'node otra-cosa.js')
    const otra = path.join(tmp, 'otra'); git('worktree', 'add', '-q', '--detach', otra); git('-C', otra, 'config', '--worktree', 'core.sshCommand', 'x')
    // (al crear la copia, git le pasa los ajustes de la principal: por eso en la suya hay dos)
    const [propio, suyo] = ['.git/config.worktree', '.git/worktrees/otra/config.worktree']
    expect(rutas(sueltas(), 'cambio')).toEqual(['.git/config', propio, suyo, suyo])
    poner(suyo, '[roto')
    expect(sueltas().sinLeer).toEqual([suyo])
  })

  it('si falta una configuración que protege, se avisa; sin git no se puede mirar, y no dice que está bien', () => {
    expect(rutas(buscarEnGit(repo, [{ ruta: '.npmrc', enGit: true, huellas: ['x'], que: 'frena instaladores' }]), 'cambio')).toEqual(['.npmrc'])
    const suelta = path.join(tmp, 'sin-git'); fs.mkdirSync(suelta)
    expect(buscarEnGit(suelta, []).error).toBeTruthy()
    expect(buscarSueltas(suelta, { casa }).error).toBeTruthy()
    expect(controlDeSenas(suelta, [])).toMatchObject({ frena: false, texto: expect.stringMatching(/No se pudo mirar/) })
  })

  it('el cartel no se hace eterno con muchas', () => {
    expect(cartel([])).toBe('')
    const muchas = cartel(Array.from({ length: 50 }, (_, i) => ({ ruta: `c${i}/.envrc`, nivel: 'sena', porque: 'x' })))
    expect(muchas).toMatch(/y 42 más/)
    expect(muchas.split('\n').length).toBeLessThan(20)
  })
})

describe('señas: este proyecto', () => {
  it('lo que sigue git está limpio, y cada configuración es la anotada en CONOCIDAS (si la cambiaste a propósito, sumá su huella nueva)', () => {
    expect(buscarEnGit(RAIZ).hallazgos).toEqual([])
    expect(CONOCIDAS.some((c: { ruta: string; enGit?: boolean }) => c.ruta === '.npmrc' && c.enGit)).toBe(true)
  })

  it('npm frena los instaladores sin decidir y espera 7 días; toda pieza con instalador está decidida en allowScripts', () => {
    const npmrc = fs.readFileSync(path.join(RAIZ, '.npmrc'), 'utf8').split(/\r?\n/)
    for (const r of ['strict-allow-scripts=true', 'min-release-age=7', 'min-release-age-exclude[]=electron']) expect(npmrc).toContain(r)
    const permitidos = JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8')).allowScripts as Record<string, boolean>
    const piezas = Object.entries(JSON.parse(fs.readFileSync(path.join(RAIZ, 'package-lock.json'), 'utf8')).packages as Record<string, { version: string; hasInstallScript?: boolean }>)
    const sinDecidir = piezas.filter(([, p]) => p.hasInstallScript).map(([ruta, p]) => ({ n: ruta.split('node_modules/').pop()!, v: p.version }))
      .filter(({ n, v }) => !(n in permitidos) && !(`${n}@${v}` in permitidos)).map(({ n, v }) => `${n}@${v}`)
    expect(sinDecidir).toEqual([])
  })
})

describe('señas: verificar y check.yml frenan', () => {
  let tmp = '', repo = ''
  const git = (...a: string[]) => execFileSync(GIT, ['-c', 'user.name=x', '-c', 'user.email=x@x', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  const poner = (rel: string, texto: string) => { const f = path.join(repo, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, texto) }
  const correr = (...a: string[]) => { const r = spawnSync(process.execPath, a, { cwd: repo, encoding: 'utf8', timeout: 60_000, env: { ...process.env, PAILA_FOTO: '' } }); return { code: r.status, salida: r.stdout + r.stderr } }
  const verificar = () => { fs.rmSync(path.join(repo, 'corrio'), { force: true }); return { ...correr('scripts/verificar.mjs', '--aca', '--sin-esperar'), siguio: fs.existsSync(path.join(repo, 'corrio')) } }

  /** Un proyecto de mentira con los scripts de verdad, donde los tipos, el armado y los tests dan siempre bien. */
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-senas-frenan-')); repo = path.join(tmp, 'repo')
    fs.cpSync(path.join(RAIZ, 'scripts'), path.join(repo, 'scripts'), { recursive: true })
    fs.copyFileSync(path.join(RAIZ, '.npmrc'), path.join(repo, '.npmrc'))
    poner('.gitignore', 'node_modules/\ncorrio\n')
    poner('package.json', '{"type":"module","scripts":{"build":"node -e 0","corpus":"node -e 0"}}')
    poner('node_modules/typescript/bin/tsc', "require('fs').writeFileSync('corrio', '')")
    poner('node_modules/typescript/package.json', '{}'); poner('node_modules/vitest/package.json', '{"type":"module"}')
    poner('node_modules/vitest/vitest.mjs', "import fs from 'node:fs'\nconst f = process.argv.find((a) => a.startsWith('--outputFile.json=')).split('=')[1]\nfs.writeFileSync(f, JSON.stringify({ testResults: [], numTotalTests: 1, numPassedTests: 1 }))")
    fs.mkdirSync(path.join(repo, '.git')); git('init', '-q', '--template='); git('add', '-A'); git('commit', '-qm', 'uno')
  })
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }))

  it('verificar: sin señas da «Todo bien»; con una frena antes de correr nada; sin git no da «Todo bien»', () => {
    expect(verificar()).toMatchObject({ code: 0, siguio: true, salida: expect.stringMatching(/Todo bien: se puede unir/) })
    poner('.github/setup.js', 'x'); git('add', '-A'); git('commit', '-qm', 'dos')
    const con = verificar()
    expect(con).toMatchObject({ code: 1, siguio: false, salida: expect.stringMatching(/CUIDADO[\s\S]*\.github\/setup\.js/) })
    fs.rmSync(path.join(repo, '.git'), { recursive: true, maxRetries: 5 })
    const sin = verificar()
    expect(sin).toMatchObject({ code: 1, siguio: true, salida: expect.stringMatching(/No alcanza para unir: no se pudo mirar señas/) })
    expect(sin.salida).not.toMatch(/Todo bien/)
  })

  it('check.yml: el paso va antes de instalar, nada lo saltea, y su comando termina mal con una seña o sin git', () => {
    const yml = fs.readFileSync(path.join(RAIZ, '.github/workflows/check.yml'), 'utf8').replaceAll('\r\n', '\n')
    const pasos = yml.slice(yml.indexOf('\n  revisar:')).split(/\n {6}- /).map((x) => x.split('\n').filter((l) => !/^\s*#/.test(l)).map((l) => l.trim()).filter(Boolean))
    const i = pasos.findIndex((x) => x.some((l) => l.includes('senas.mjs')))
    expect(pasos[i]).toEqual(['name: Señas de programas que arrancan solos', 'run: node scripts/senas.mjs']) // ni `if:` ni `continue-on-error:`
    expect(i).toBeLessThan(pasos.findIndex((x) => x.some((l) => /npm ci|npm install/.test(l))))
    expect(correr('scripts/senas.mjs')).toMatchObject({ code: 0, salida: expect.stringMatching(/Sin señas/) })
    poner('.github/setup.js', 'x'); git('add', '-A')
    expect(correr('scripts/senas.mjs')).toMatchObject({ code: 1, salida: expect.stringMatching(/CUIDADO/) })
    fs.rmSync(path.join(repo, '.git'), { recursive: true, maxRetries: 5 })
    expect(correr('scripts/senas.mjs')).toMatchObject({ code: 1, salida: expect.stringMatching(/No se pudo mirar/) })
  })
})
