// Captura una pantalla de PAILA (o NAPIA) sin tocar nada: abre la app compilada oculta, con una carpeta de datos aparte,
// va a la pantalla pedida por Ctrl+K, corre lo que se le pida y guarda la foto. Es la base de las capturas antes/después
// y del video. Antes: `npm run build`.
//
//   npm run captura -- "Análisis"                               → captura-analisis.png
//   npm run captura -- "Inicio" --salida x.png --cabina --tamano 1920x1080
//   npm run captura -- "Música" --js "await esperar(500); document.querySelector('.tbody .tr').click()" --espera 6000
//   npm run captura -- --napia --salida napia.png
//   npm run captura -- --guion pasos.mjs --salida <carpeta>      → varias fotos abriendo una sola vez (scripts/captura-varias.ts)
//   --con-app-vieja: sigue aunque lo armado sea más viejo que el código (sin eso, frena: scripts/app-al-dia.mjs)
//   --limite <segundos>: cuánto se espera en total antes de darla por colgada (120 de fábrica)
//   --arg <x>: se le pasa a la app al abrirla (por ejemplo --arg "--bandeja=C:\carpeta", el "Ver en PAILA" de NAPIA)
//
// Varias fotos: el guion exporta la lista de pasos, `export default [{ foto: 'inicio', pantalla: 'Inicio' }, { foto: 'tildado', js: "…" }]`;
// cada paso sigue donde quedó el anterior. Con el detalle y la función (`capturarVarias`), en scripts/captura-varias.ts.
//
// Datos: --datos <carpeta> (o PAILA_USER_DATA). Sin eso, usa una COPIA de la base de esta PC en una carpeta temporal
// (nunca la base real). La copia apunta a la Música de verdad: por eso la app se abre SOLO PARA MIRAR (PAILA_SOLO_LECTURA,
// no toca ningún archivo aunque el guion apriete Aplicar o Deshacer). --escribir lo saca: solo con datos de prueba. Helpers dentro de --js: esperar(ms), ir(textoDeLaBarraLateral), irA(pantallaPorCtrlK),
// buscar(texto), tocarFila(n) (doble clic: suena), elegirFila(n), boton(texto, ms) (aprieta el botón que empieza así),
// tildar(texto, si, dentroDe) (la casilla a la vista cuyo rótulo dice eso; `false` la destilda; `dentroDe`, un selector para elegir si
// hay más de una). Frenos: no abre con los datos de verdad de PAILA o NAPIA, ni con --escribir sin --datos (la copia de la base apunta
// a la Música de verdad: --escribir va con una base de prueba que no apunte ahí). Una NAPIA que abra el guion sale oculta y con el
// sockseek de mentira, y se cierra al terminar.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rutaApp, rutaElectron } from './app-ruta.mjs'
import { matarHijos } from './matar.mjs'
import { esElCorrido } from './corrido.mjs'
import { exigirAppAlDia } from './app-al-dia.mjs'

const FALSO = ['tests', 'fixtures', 'sockseek-falso.mjs']
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export function leerArgs(argv) {
  const o = { pantalla: null, salida: null, cabina: false, tamano: '1600x1000', js: '', espera: 3500, datos: process.env.PAILA_USER_DATA ?? null, napia: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--salida') o.salida = argv[++i]
    else if (a === '--cabina') o.cabina = true
    else if (a === '--escribir') o.escribir = true
    else if (a === '--tamano') o.tamano = argv[++i]
    else if (a === '--js') o.js = argv[++i]
    else if (a === '--espera') o.espera = Number(argv[++i])
    else if (a === '--datos') o.datos = argv[++i]
    else if (a === '--napia') o.napia = true
    else if (a === '--guion') o.guion = argv[++i]
    else if (a === '--limite') o.limite = Number(argv[++i]) * 1000
    else if (a === '--arg') (o.args ??= []).push(argv[++i])
    else if (a === '--escala') o.escala = Number(argv[++i])
    else if (!a.startsWith('--')) o.pantalla = a
  }
  return o
}

export const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pantalla'

/**
 * Con enlaces y nombres cortos de Windows (RUNNER~1) resueltos y, en Windows, sin distinguir mayúsculas. De lo que todavía no existe se resuelve
 * la carpeta de más arriba que sí: si no, algo adentro de los datos de verdad pasaba por otro lugar.
 */
const resuelta = (p) => { try { return fs.realpathSync.native(p) } catch { const d = path.dirname(p); return d === p ? p : path.join(resuelta(d), path.basename(p)) } }
const canonica = (p) => { const r = resuelta(path.resolve(p)); return process.platform === 'win32' ? r.toLowerCase() : r }

/** Lo que nunca se abre para una captura: los datos de verdad (o algo adentro), y permiso para escribir sin decir sobre qué datos. */
export function revisarFrenos({ datos, escribir }) {
  if (escribir && !datos) throw new Error('--escribir necesita --datos <carpeta de prueba>: la copia de la base de esta PC apunta a la Música de verdad.')
  if (!datos) return
  const casas = [process.env.APPDATA, path.join(os.homedir(), 'AppData', 'Roaming'), path.join(os.homedir(), 'Library', 'Application Support')].filter(Boolean)
  const pedida = canonica(datos)
  for (const real of casas.flatMap((c) => [path.join(c, 'PAILA'), path.join(c, 'NAPIA')]).map(canonica)) {
    if (pedida === real || pedida.startsWith(real + path.sep)) throw new Error(`${datos} son los datos de verdad: pasá una copia (o no pases --datos y se copia sola).`)
  }
}

/**
 * Lo que hereda la otra app si el guion la abre (una foto o varias, el mismo camino). La NAPIA que abra PAILA: oculta y con el sockseek
 * de mentira. La PAILA que abra NAPIA («Abrir PAILA»): oculta y con los datos de prueba; sin eso abría, a la vista, la base de verdad.
 */
export const ambienteCaptura = ({ raiz, datos, napia }) => ({
  NAPIA_OCULTA: '1', NAPIA_SOCKSEEK_FALSO: process.env.NAPIA_SOCKSEEK_FALSO || path.join(raiz, ...FALSO),
  ...(napia ? { PAILA_USER_DATA: path.resolve(datos), PAILA_OCULTA: '1' } : {}),
})

/** El ambiente entero con el que `capturar` abre la app para una sola foto. */
export function ambienteDeUnaFoto(o, { raiz, datos, salida }) {
  const pre = o.napia ? 'NAPIA' : 'PAILA'
  return { ...process.env, ...ambienteCaptura({ raiz, datos, napia: o.napia }), [`${pre}_USER_DATA`]: datos, [`${pre}_SNAPSHOT`]: salida, PAILA_SNAPSHOT_SIZE: o.tamano, [`${pre}_SNAPSHOT_JS`]: guion(o) + `.then(() => new Promise((r) => setTimeout(r, ${o.espera})))`, NAPIA_SNAPSHOT_WAIT: String(o.espera), ...(o.escribir ? {} : { PAILA_SOLO_LECTURA: '1' }) }
}

/** Una copia de la base de esta PC en una carpeta temporal (se rehace en cada corrida: nunca se toca la real). */
export function copiaDeLaBase(carpeta = 'paila-captura') {
  const real = path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'PAILA')
  if (!fs.existsSync(path.join(real, 'paila.db'))) throw new Error('No hay base de PAILA en esta PC: pasá --datos <carpeta>.')
  // una carpeta por corrida (con el número de proceso): dos sesiones capturando a la vez se pisaban la copia (EPERM, 23/10)
  const dst = path.join(os.tmpdir(), `${carpeta}-${process.pid}`)
  fs.rmSync(dst, { recursive: true, force: true })
  fs.mkdirSync(dst, { recursive: true })
  process.on('exit', () => { try { fs.rmSync(dst, { recursive: true, force: true }) } catch { /* la app todavía la tiene abierta: queda en temporales */ } })
  for (const f of ['paila.db', 'paila.db-wal', 'paila.db-shm']) if (fs.existsSync(path.join(real, f))) fs.copyFileSync(path.join(real, f), path.join(dst, f))
  return dst
}

/**
 * Lo que corre adentro de la ventana antes de capturar: sin animaciones, helpers y la navegación. `estricto` (varias fotos): si no
 * encuentra la pantalla, el botón o la casilla, falla y lo dice; sin eso sigue de largo, como siempre.
 */
export function guion({ pantalla, cabina, js, estricto }) {
  const comillas = (s) => JSON.stringify(s)
  return `(async () => {
    document.head.insertAdjacentHTML('beforeend', '<style>*{animation:none!important;transition:none!important}</style>')
    const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
    const falta = (que) => { if (${!!estricto}) throw new Error('No encontré ' + que) }
    const ir = (t) => { const b = [...document.querySelectorAll('.solapa, .parte, .side-item')].find((x) => ${estricto ? "(x.querySelector('.side-label, .parte-nombre') ?? [...x.childNodes].find((y) => y.nodeType === 3) ?? x).textContent.trim() === t" : 'x.textContent.trim().startsWith(t)'}); if (b) b.click(); return !!b }
    const irA = async (t) => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })); await esperar(400)
      const inp = document.querySelector('.palette input'); if (!inp) { falta('la pantalla «' + t + '»'); return false }
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(inp, t); inp.dispatchEvent(new Event('input', { bubbles: true })); await esperar(300)
      const b = [...document.querySelectorAll('.palette .cmd')].find((x) => x.querySelector('.cmd-label')?.textContent.trim() === t)${estricto ? '' : " || document.querySelector('.palette .cmd')"}
      if (!b) falta('la pantalla «' + t + '»')
      if (b) b.click(); await esperar(600); return !!b
    }
    const buscar = async (t) => { const i = document.querySelector('.searchbox input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, t); i.dispatchEvent(new Event('input', { bubbles: true })); await esperar(1500) }
    const filas = () => document.querySelectorAll('.tbody .tr')
    const tocarFila = async (n = 0) => { filas()[n]?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await esperar(2500) }
    const elegirFila = async (n = 0) => { filas()[n]?.click(); await esperar(1500) }
    // espera hasta 8 s a que aparezca el botón (las pantallas cargan sus datos al abrir) y lo aprieta
    const boton = async (t, ms = 1500) => { let b = null; for (let i = 0; i < 40 && !b; i++) { b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith(t) && !x.disabled); if (!b) await esperar(200) } if (!b) falta('el botón «' + t + '»'); b?.click(); await esperar(ms); return !!b }
    const casillas = (t, dentro) => [...document.querySelectorAll((dentro ? dentro + ' ' : '') + 'label')].filter((x) => x.textContent.includes(t) && x.getClientRects().length).map((x) => x.querySelector('input[type=checkbox]:not(:disabled)')).filter(Boolean)
    const tildar = async (t, si = true, dentro = '') => {
      let cs = []
      for (let i = 0; i < 40 && !cs.length; i++) { cs = casillas(t, dentro); if (!cs.length) await esperar(200) }
      if (!cs.length) falta('la casilla «' + t + '»')
      if (cs.length > 1 && ${!!estricto}) throw new Error('Hay ' + cs.length + ' casillas que dicen «' + t + '»: elegí una con tildar(texto, true, selector)')
      const c = cs[0]
      if (c && c.checked !== si) c.click()
      c?.scrollIntoView({ block: 'center' }); await esperar(500); return !!c
    }
    ${cabina ? "document.documentElement.dataset.cabina = '1'; window.dispatchEvent(new CustomEvent('paila-cabina'))" : ''}
    await esperar(500)
    ${pantalla ? `if (!ir(${comillas(pantalla)})) await irA(${comillas(pantalla)})` : ''}
    ${js}
    if (document.querySelector('.palette')) document.querySelector('.palette input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })()`
}

export function capturar(opciones) {
  const o = { ...leerArgs([]), ...opciones }
  revisarFrenos(o)
  const salida = path.resolve(o.salida ?? `captura-${slug(o.pantalla ?? (o.napia ? 'napia' : 'inicio'))}.png`)
  fs.mkdirSync(path.dirname(salida), { recursive: true }) // la app guarda la foto sin crear la carpeta
  const datos = o.datos ?? copiaDeLaBase()
  // se comprueba antes de abrir nada: con una ruta mala Electron muestra una ventana de error
  const exe = rutaElectron(RAIZ), app = rutaApp(RAIZ)
  const env = ambienteDeUnaFoto(o, { raiz: path.join(app, '..', '..'), datos, salida })
  // `argumentos` es el nombre que usa scripts/capturas.ts (la lista de NAPIA); `args`, el de la línea de comandos
  const extra = [...(o.escala ? [`--force-device-scale-factor=${o.escala}`] : []), ...(o.args ?? []), ...(o.argumentos ?? [])]
  // lo que escribe va a un archivo y no a un caño: una NAPIA que abra el --js hereda el caño, y se la esperaba hasta el límite
  const registro = path.join(os.tmpdir(), `paila-captura-${process.pid}-${Date.now()}.log`), fd = fs.openSync(registro, 'w')
  const desde = Date.now()
  const r = spawnSync(exe, [app, ...(o.napia ? ['--napia'] : []), ...extra], { env, stdio: ['ignore', fd, fd], timeout: o.limite ?? 120000 })
  fs.closeSync(fd)
  matarHijos(r.pid, desde) // esa NAPIA: oculta y sola, quedaría corriendo
  const dijo = fs.readFileSync(registro, 'utf8').split('\n')
  try { fs.rmSync(registro, { force: true }) } catch { /* queda en temporales */ }
  // CAPTURA_LOG=1: muestra lo que la interfaz escribió en la consola (para depurar el --js)
  if (process.env.CAPTURA_LOG) console.log(dijo.filter((l) => l.includes('[interfaz]')).join('\n'))
  if (!fs.existsSync(salida)) throw new Error(`No salió la captura (${r.status}). ${dijo.slice(-5).join('\n')}`)
  return salida
}

if (esElCorrido(import.meta.filename, 'captura.mjs')) {
  const o = leerArgs(process.argv.slice(2))
  exigirAppAlDia('captura', o.napia ? ['napia'] : o.guion && process.env.PAILA_ARMADA ? [] : ['paila'], { desde: RAIZ })
  if (o.guion) process.exitCode = spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'run-ts.mjs'), path.join(RAIZ, 'scripts', 'captura-varias.ts'), ...process.argv.slice(2)], { stdio: 'inherit', cwd: RAIZ, env: { ...process.env, CAPTURA_DESDE: process.cwd() } }).status ?? 1
  else console.log('Listo:', capturar(o))
}
