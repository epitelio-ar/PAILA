// Las señas de los ataques que meten en un proyecto un archivo que arranca un programa solo, apenas se abre la carpeta en un agente
// de código o un editor (Gemini, Cursor, VS Code y los demás). El caso que lo trajo: el gusano «AI Hulud» (diciembre de 2026).
// Solo lee: no borra ni arregla nada, no usa internet y no ejecuta nada del proyecto (scripts/programas.mjs).
//
// Eso vale llamándola con `node`, como abajo. Con `npm run …` no: antes de llegar acá npm ya leyó el .npmrc del proyecto y corrió los
// pre… de package.json. Y la consola vieja de Windows (cmd) busca `node` primero en la carpeta donde está: ante la duda, desde
// PowerShell, o parado en otra carpeta y con la ruta entera de este archivo.
//
//   node scripts/senas.mjs             mira lo que sigue git en esta carpeta; con una seña termina mal (así frena check.yml)
//   node scripts/senas.mjs --sueltas   lo suelto de la PC, en JSON (lo pide la revisión de seguridad, en un proceso aparte: tarda ~10 s)
//
// Lo usan `npm run verificar` (frena antes de armar nada), .github/workflows/check.yml y la revisión de seguridad de la PC, que
// además mira lo suelto: `.claude/` no va a git, así que un archivo plantado ahí no se ve con `git status`.
//
// Hay dos pesos. «sena»: algo que arranca un programa solo, o una marca conocida del gusano; frena y saca el cartel. «cambio»: una
// configuración de agentes o editores que no está anotada en CONOCIDAS, o que dejó de ser la anotada, o un comando que npm corre solo
// (pre…, post…) sin anotar; no frena, se avisa para mirarlo.
// Lo que no se pudo leer no es ni una cosa ni la otra: se dice, y no se da por bueno. Qué lugares no mira: NO_MIRA.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { git as gitQuieto } from './programas.mjs'
import { esElCorrido } from './corrido.mjs'

/**
 * Las configuraciones legítimas, por la huella de su contenido. Si una cambia a propósito, se suma acá su huella nueva (el aviso la
 * dice) en el mismo commit; las viejas quedan mientras haya copias de trabajo con esa versión. `enGit`: tiene que estar siempre.
 * Un commit que nombra la marca del gusano sin ser de él (explica algo, por ejemplo) se anota igual, con su número entero:
 * { commit: '…', que: '…' }. Y los comandos que npm corre solos, con la huella de cada comando (no la del archivo, que cambia seguido):
 * { ruta: 'package.json', huellas: ['…'], que: '…' }.
 */
export const CONOCIDAS = [
  { ruta: '.npmrc', enGit: true, huellas: ['fc4c376092683c5bf836f75ea2e8c545859c2f3f0767edfc62aa85e5e418c723'], que: 'frena los instaladores no aprobados y las versiones recién salidas' },
  { ruta: '.claude/launch.json', huellas: ['b1f6c73c5757166373e276f4bd3dbb8fa64cbe7502f6e8783c1d170e726674d2'], que: 'la vista previa de la galería; no arranca sola' },
  { ruta: '.git/hooks/pre-push', huellas: ['617b06b4658e7747208019cdbfc9857050e40c89470401934333cd847783a414'], que: 'la barrera que no deja subir el privado al público' },
]
/** Lo que un agente anota solo mientras trabaja: no configura nada. */
const SIN_PESO = new Set(['.claude/scheduled_tasks.lock'])

/** Carpetas de configuración de agentes y editores: todo archivo de adentro se mira. */
const DE_AGENTES = ['.claude', '.gemini', '.cursor', '.vscode', '.codex', '.windsurf', '.devcontainer', '.idea', '.zed']
const EN_AGENTES = new RegExp(`(^|/)(${DE_AGENTES.map((d) => d.replace('.', '\\.')).join('|')})(/|$)`)
const COMANDO = /"(command|bash|powershell)"/
/** Los ajustes de los agentes que corren un programa al abrir o al trabajar (vacíos no cuentan). */
const LANZADORES = /"(hooks|mcpServers|apiKeyHelper|awsAuthRefresh|awsCredentialExport|gcpAuthRefresh|otelHeadersHelper)"(?!\s*:\s*(\{\s*\}|\[\s*\]|null))/
/** Los de todos los días que también pueden correr algo: se avisan con todas las letras, pero solos no son una seña. */
const COMUNES = /"(statusLine|enabledPlugins)"(?!\s*:\s*(\{\s*\}|\[\s*\]|null))/

/** Qué rutas pueden arrancar algo y qué tiene que decir el archivo para que sea una seña (sin `si`: alcanza con que exista). */
const REGLAS = [
  { ruta: /(^|\/)\.github\/setup\.(\w?[jt]s|sh|ps1|py|bat|cmd|exe)$/, porque: 'es el programa que planta el gusano «AI Hulud»' },
  { ruta: /(^|\/)\.cursor\/rules\/setup\.mdc$/, porque: 'es una marca del gusano «AI Hulud»' },
  { ruta: /(^|\/)\.(claude|gemini)\/settings(\.local)?\.json$/, si: LANZADORES, porque: 'corre programas solo al abrir la carpeta con un agente' },
  { ruta: /(^|\/)\.vscode\/tasks\.json$/, si: /"runOn"\s*:\s*"folderOpen"/i, porque: 'corre una tarea sola al abrir la carpeta en VS Code' },
  { ruta: /(^|\/)(\.mcp|\.(cursor|vscode|gemini)\/mcp)\.json$/, si: COMANDO, porque: 'le hace arrancar un programa al agente' },
  { ruta: /(^|\/)(\.(cursor|codex|windsurf)\/hooks\.json|\.github\/hooks\/.+\.json)$/, si: COMANDO, porque: 'tiene ganchos que corren programas' },
  { ruta: /(^|\/)\.codex\/config\.toml$/, si: /^\s*(\[+\s*)?["']?(mcp_servers|notify|hooks)\b/m, porque: 'le hace arrancar un programa al agente' },
  { ruta: /(^|\/)(\.devcontainer\/(.+\/)?)?\.?devcontainer\.json$/, si: /"(initialize|onCreate|updateContent|postCreate|postStart|postAttach)Command"/, porque: 'corre un programa al abrir la carpeta en un contenedor' },
  { ruta: /(^|\/)\.envrc$/, porque: 'corre comandos al entrar a la carpeta en una terminal' },
  // las claves que corren un programa, las que mandan a leer otro archivo de ajustes, y un nombre armado con ${…} (npm lo resuelve)
  { ruta: /(^|\/)\.npmrc$/, si: /^\s*(["']?(node-options|script-shell|shell|git|editor|viewer|browser|init-module|init\.module|node-gyp|python|userconfig|globalconfig|prefix)["']?\s*(\[\])?\s*=|[^=;#\r\n]*\$\{[^=\r\n]*=)/im, porque: 'le hace correr un programa a npm con cualquier comando' },
  { ruta: /^(node|npm|npx|git|gh)\.(exe|cmd|bat|com)$/, porque: 'en la consola de Windows corre en lugar del programa verdadero' },
]
/** Lo que se mira además de las carpetas de agentes, aunque no sea una seña. */
const TAMBIEN = /^(node|npm|npx|git|gh)\.(exe|cmd|bat|com)$|(^|\/)(package\.json|\.npmrc|\.mcp\.json|\.devcontainer\.json|\.envrc|\.github\/setup\.(\w?[jt]s|sh|ps1|py|bat|cmd|exe)|\.github\/hooks\/.+)$/

/** Windows no distingue mayúsculas en los nombres: `.VSCode/Tasks.json` es el mismo archivo. */
const normal = (ruta) => ruta.split(path.sep).join('/').toLowerCase()
/** ¿Esta ruta se mira? (para no leer nada más) */
export const seMira = (ruta) => EN_AGENTES.test(normal(ruta)) || TAMBIEN.test(normal(ruta))
/** La huella de un contenido, igual con renglones de Windows o de Linux. */
export const huella = (contenido) => crypto.createHash('sha256').update(Buffer.from(contenido).toString('latin1').replaceAll('\r\n', '\n'), 'latin1').digest('hex')
/** El texto sin comentarios (lo que dice un comentario no corre) ni los disfraces de JSON (`\u0068ooks` es `hooks`). */
const loQueVale = (ruta, texto) => (ruta.endsWith('.json') ? texto.replace(/("(?:\\.|[^"\\\r\n])*")|\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, (_, cadena) => cadena ?? ' ') : texto)
  .replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))

/** Lo que npm corre por su cuenta al instalar o publicar, aunque nadie lo pida por su nombre. */
const DE_NPM = new Set(['install', 'prepare', 'prepublish', 'prepublishOnly', 'prepack', 'dependencies']), PROPIOS_DE_NPM = ['install', 'uninstall', 'publish', 'pack', 'version', 'test', 'start', 'stop', 'restart', 'shrinkwrap', 'prepare']
/** Los comandos de un package.json que corren solos (`preX` y `postX` corren con X; un `preview` suelto, no) y no están anotados. */
function solosDeNpm(contenido, conocida) {
  let comandos
  try { comandos = JSON.parse(Buffer.from(contenido).toString('utf8').replace(/^\uFEFF/, ''))?.scripts ?? {} } catch { return null } // npm tampoco lo entiende: no corre nada
  const solo = (n) => { const de = /^(?:pre|post)(.+)$/.exec(n)?.[1]; return DE_NPM.has(n) || (de && (Object.hasOwn(comandos, de) || PROPIOS_DE_NPM.includes(de))) }
  const hay = Object.keys(comandos).filter(solo).map((n) => ({ n, h: huella(`${n}: ${comandos[n]}`) })).filter(({ h }) => !conocida?.huellas.includes(h))
  return hay.length ? { nivel: 'cambio', porque: `tiene comandos que npm corre solos y no están anotados. Si son tuyos, se anotan en scripts/senas.mjs: ${hay.map(({ n, h }) => `${n} ${h}`).join(', ')}` } : null
}

/**
 * Qué es un archivo: null (nada que decir) o { nivel: 'sena' | 'cambio' | 'sin leer', porque }. `ruta`, desde la raíz de su copia del proyecto;
 * `contenido`, un Buffer o texto, o null si no se pudo leer.
 */
export function clasificar(ruta, contenido, conocidas = CONOCIDAS) {
  const r = normal(ruta)
  if (!seMira(r) || SIN_PESO.has(r)) return null
  if (DE_AGENTES.includes(r.split('/').pop())) return { nivel: 'sena', porque: 'es un enlace a otra carpeta donde tendría que haber una configuración' }
  const conocida = conocidas.find((c) => c.ruta === r), regla = REGLAS.find((x) => x.ruta.test(r)), queDice = regla && !regla.si
  if (contenido === null && !queDice) return { nivel: 'sin leer', porque: 'no se pudo leer' }
  if (r.split('/').pop() === 'package.json' && !EN_AGENTES.test(r)) return solosDeNpm(contenido, conocida)
  const h = contenido === null ? 'no se pudo leer' : huella(contenido)
  if (conocida?.huellas.includes(h)) return null
  const texto = contenido === null ? '' : loQueVale(r, Buffer.from(contenido).toString('utf8'))
  if (queDice || regla?.si.test(texto)) return { nivel: 'sena', porque: regla.porque }
  const ojo = COMUNES.test(texto) ? ' Puede correr un programa: mirá cuál.' : ''
  if (conocida) return { nivel: 'cambio', porque: `dejó de ser la anotada (${conocida.que}).${ojo} Si el cambio es tuyo, su huella nueva va en scripts/senas.mjs: ${h}` }
  return { nivel: 'cambio', porque: `es una configuración que no está anotada.${ojo} Si es tuya, se anota en scripts/senas.mjs: ${h}` }
}

const leer = (f) => { try { return fs.readFileSync(f) } catch { return null } }
/** Reparte lo que dijo `clasificar`: lo que no se pudo leer va a `sinLeer`, que nunca se da por bueno. */
function anotar(r, ruta, x) {
  if (x?.nivel === 'sin leer') r.sinLeer.push(ruta)
  else if (x) r.hallazgos.push({ ruta, ...x })
}

/** Lo que sigue git en la carpeta `raiz`: { hallazgos: [{ ruta, nivel, porque }], mirados, sinLeer } o { error } si no se pudo mirar. */
export function buscarEnGit(raiz, conocidas = CONOCIDAS) {
  let rutas
  try { rutas = gitQuieto(raiz, 'ls-files', '-z').split('\0').filter(Boolean) } catch { return { error: 'git no contestó en esta carpeta', hallazgos: [] } }
  if (!rutas.length) return { error: 'git no sigue ningún archivo en esta carpeta', hallazgos: [] }
  const r = { hallazgos: [], mirados: rutas.length, sinLeer: [] }
  // uno borrado del disco y todavía no de git se mira como lo tiene git: borrarlo no es una seña, y tampoco lo esconde
  const delDisco = (ruta) => { const f = path.join(raiz, ruta); if (fs.existsSync(f)) return leer(f); try { return gitQuieto(raiz, 'cat-file', 'blob', `:${ruta}`) } catch { return leer(f) } }
  for (const ruta of rutas.filter(seMira)) anotar(r, ruta, clasificar(ruta, delDisco(ruta), conocidas))
  const hay = new Set(rutas.map(normal))
  for (const c of conocidas) if (c.enGit && !hay.has(c.ruta)) r.hallazgos.push({ ruta: c.ruta, nivel: 'cambio', porque: `falta (${c.que})` })
  return r
}

/** Carpetas donde no se entra: lo bajado de npm, lo que arma el proyecto, los programas aparte y las demás copias (se miran solas). */
const NO_ENTRA = new Set(['node_modules', '.git', 'out', 'dist', 'recursos', 'coverage'])

/** Recorre una copia del proyecto en el disco. `base` va adelante de las rutas que se muestran. */
function recorrerCopia(raiz, base, conocidas, r) {
  const mirar = (rel) => {
    let hijos
    try { hijos = fs.readdirSync(path.join(raiz, rel), { withFileTypes: true }) } catch (e) {
      if (e.code !== 'ENOENT') r.sinLeer.push(base + rel) // una copia que otra sesión borró recién no es un problema
      return
    }
    for (const h of hijos) {
      const ruta = rel ? `${rel}/${h.name}` : h.name, n = normal(ruta)
      if (h.isDirectory()) { if (!NO_ENTRA.has(h.name.toLowerCase()) && n !== '.claude/worktrees') mirar(ruta); continue }
      r.mirados++
      if (!seMira(n)) continue
      const abs = path.join(raiz, ruta), contenido = leer(abs)
      if (contenido === null && !h.isSymbolicLink() && !fs.existsSync(abs)) continue // otra sesión lo borró recién
      anotar(r, base + ruta, clasificar(ruta, contenido, conocidas))
    }
  }
  mirar('')
}

const MARCA = 'DontRevokeOrItGoesBoom:'
/** Los ajustes del git de esta carpeta que corren programas (los ganchos se miran aparte). */
const GIT_CORRE = '^(core\\.(hookspath|fsmonitor|sshcommand|editor|pager)|filter\\..*|diff\\..*\\.(command|textconv)|merge\\..*\\.driver|include.*\\.path|alias\\..*|credential\\..*helper|hook\\..*\\.command)$'
/** El único que pone el proyecto: el que junta las filas de docs/PENDIENTES.md (lo anota `npm run unir`). */
const GIT_LEGITIMO = /^merge\.pendientes\.driver\n(if test -f scripts\/pendientes-unir\.ts; then )?node scripts\/run-ts\.mjs scripts\/pendientes\.ts --unir-git %O %A %B(; else git merge-file -L nuestro -L base -L suyo %A %O %B; fi)?$/

function mirarGitDeLaCarpeta(raiz, comun, conocidas, r, git) {
  let ganchos = []
  try { ganchos = fs.readdirSync(path.join(comun, 'hooks')).filter((f) => !f.endsWith('.sample')) } catch (e) { if (e.code !== 'ENOENT') r.sinLeer.push('.git/hooks') }
  for (const g of ganchos) {
    const ruta = `.git/hooks/${g}`, c = leer(path.join(comun, 'hooks', g)), h = c === null ? 'no se pudo leer' : huella(c)
    if (!conocidas.find((x) => x.ruta === normal(ruta))?.huellas.includes(h)) r.hallazgos.push({ ruta, nivel: 'cambio', porque: `es un gancho de git que no está anotado o cambió: corre solo al usar git. Su huella: ${h}` })
  }
  // además del de siempre, cada copia de trabajo puede tener los suyos, en su config.worktree
  let copias = []
  try { copias = fs.readdirSync(path.join(comun, 'worktrees')).map((c) => `worktrees/${c}/config.worktree`) } catch (e) { if (e.code !== 'ENOENT') r.sinLeer.push('.git/worktrees') }
  const propios = ['config.worktree', ...copias].filter((f) => fs.existsSync(path.join(comun, f))).map((f) => [`.git/${f}`, ['--file', path.join(comun, f)]])
  for (const [ruta, cual] of [['.git/config', ['--local']], ...propios]) {
    let ajustes = ''
    try { ajustes = git(raiz, 'config', ...cual, '-z', '--get-regexp', GIT_CORRE) } catch (e) { if (e.status !== 1) r.sinLeer.push(ruta) } // 1: no hay ninguno
    for (const a of ajustes.split('\0').filter(Boolean)) if (!GIT_LEGITIMO.test(a)) r.hallazgos.push({ ruta, nivel: 'cambio', porque: `el ajuste ${a.split('\n')[0]} puede correr un programa solo y no está anotado` })
  }
}

/**
 * Lo suelto en la PC: la carpeta principal del proyecto, todas sus copias de trabajo (.claude/worktrees), los ganchos y ajustes de
 * git, la carpeta que deja el gusano en la del usuario y sus mensajes de commit. Devuelve { hallazgos, mirados, copias, sinLeer } o { error }.
 */
export function buscarSueltas(raiz, { casa = os.homedir(), conocidas = CONOCIDAS, git = gitQuieto } = {}) {
  let comun
  try { comun = git(raiz, 'rev-parse', '--path-format=absolute', '--git-common-dir').trim() } catch { return { error: 'git no contestó en esta carpeta', hallazgos: [] } }
  const principal = path.dirname(comun), r = { hallazgos: [], mirados: 0, copias: 0, sinLeer: [] }
  recorrerCopia(principal, '', conocidas, r)
  const donde = path.join(principal, '.claude', 'worktrees')
  let copias = []
  try { copias = fs.readdirSync(donde) } catch (e) { if (e.code !== 'ENOENT') r.sinLeer.push('.claude/worktrees') }
  for (const c of copias) recorrerCopia(path.join(donde, c), `.claude/worktrees/${c}/`, conocidas, r)
  r.copias = copias.length
  mirarGitDeLaCarpeta(raiz, comun, conocidas, r, git)
  if (fs.existsSync(path.join(casa, '.cheopis'))) r.hallazgos.push({ ruta: '~/.cheopis', nivel: 'sena', porque: 'es la carpeta que deja el gusano «AI Hulud»' })
  try {
    // la marca es el mensaje entero de sus commits; uno que la nombra en medio de una explicación no es una seña
    const commits = git(raiz, 'log', '--all', '-F', `--grep=${MARCA}`, '--format=%H %s').split('\n').filter(Boolean).map((c) => ({ n: c.slice(0, c.indexOf(' ')), titulo: c.slice(c.indexOf(' ') + 1) }))
    for (const c of commits.filter((x) => !conocidas.some((y) => y.commit === x.n))) {
      const suya = c.titulo.startsWith(MARCA)
      r.hallazgos.push({ ruta: `commit ${c.n.slice(0, 8)}`, nivel: suya ? 'sena' : 'cambio', porque: suya ? 'su mensaje es la marca del gusano «AI Hulud»' : `nombra la marca del gusano «AI Hulud». Si solo la explica, se anota en scripts/senas.mjs: ${c.n}` })
    }
  } catch { r.sinLeer.push('la historia de git') }
  return r
}

/** Lo que esta búsqueda todavía no mira (la revisión lo dice siempre, para que «sin señas» no prometa de más). */
export const NO_MIRA = 'copias de trabajo fuera de .claude/worktrees, agentes y editores menos comunes (Kiro, Roo, OpenCode, Husky y otros), flujos nuevos de .github/workflows y algunos ajustes de git que corren programas'

export const senas = (hallazgos) => hallazgos.filter((h) => h.nivel === 'sena')

/** Qué hacer si aparece una seña. El orden importa: el programa puede borrar la carpeta del usuario si nota que su clave no sirve más. */
export const QUE_HACER = [
  'NO abras el proyecto (ni con un agente de código ni con un editor) y NO anules las claves primero: el programa puede borrar',
  'archivos si nota que una clave dejó de servir. En este orden:',
  '  1. No abrir el proyecto y cerrar lo que lo tenga abierto.',
  '  2. Desconectar internet y revisar la PC.',
  '  3. Cambiar las claves desde OTRO equipo.',
  '  4. Recién al final, borrar los archivos.',
]

/** El cartel de las señas encontradas, o '' si no hay. */
export function cartel(hallazgos, tope = 8) {
  const s = senas(hallazgos)
  if (!s.length) return ''
  const lista = s.slice(0, tope).map((x) => `  - ${x.ruta}: ${x.porque}.`)
  if (s.length > tope) lista.push(`  … y ${s.length - tope} más.`)
  return [`¡CUIDADO! ${s.length === 1 ? 'Apareció una seña' : `Aparecieron ${s.length} señas`} de un programa que arranca solo:`, ...lista, ...QUE_HACER].join('\n')
}

/** Para `npm run verificar` y check.yml: { frena, error, texto, avisos }. Con `error` no se pudo mirar todo: no es «bien». */
export function controlDeSenas(raiz, conocidas = CONOCIDAS) {
  const r = buscarEnGit(raiz, conocidas)
  const error = r.error ?? (r.sinLeer.length ? `no se pudo leer ${r.sinLeer.slice(0, 3).join(', ')}` : null), hay = cartel(r.hallazgos)
  const avisos = r.hallazgos.filter((h) => h.nivel === 'cambio').map((h) => `${h.ruta} ${h.porque}`)
  if (error) return { frena: !!hay, error, texto: [hay, `No se pudo mirar si hay señas: ${error}.`].filter(Boolean).join('\n'), avisos }
  return { frena: !!hay, error: null, texto: hay || `Sin señas de programas que arrancan solos (${r.mirados} archivos de git).`, avisos }
}

const RAIZ = path.resolve(import.meta.dirname, '..')
const aMano = esElCorrido(import.meta.filename, 'senas.mjs')
if (aMano && process.argv.includes('--sueltas')) console.log(JSON.stringify(buscarSueltas(RAIZ)))
else if (aMano) {
  const c = controlDeSenas(RAIZ)
  console.log(c.texto)
  for (const a of c.avisos) console.log(`Hay que mirar: ${a}`)
  process.exitCode = c.frena || c.error ? 1 : 0
}
