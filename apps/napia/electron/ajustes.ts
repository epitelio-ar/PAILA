// NAPIA: sus ajustes y lo que se lee sin bajar nada: dónde está sockseek y su config (sin la cuenta), las listas (archivo o
// texto pegado), la carpeta donde guarda (MúsicaNAPIA o la que elijas; la primera vez se confirma), las opciones, el estilo
// de PAILA, lo que ya se bajó de una lista y abrir PAILA (o su Bandeja). Lo guarda en napia.json (su carpeta de datos), nunca la cuenta de Soulseek
// (la clave personal de AcoustID sí, cifrada: huellas.ts).
// La corrida, el puerto y la tanda están en ipc.ts.
import { execFile, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { pedido } from './pedidos'
import { registerCompartir } from './compartir'
import { registerClaveAcoustid } from './huellas'
import { appDataDe, carpetaDe } from '@paila/shared/appdata'
import { parseList } from '@paila/core/listparse'
import { variantes } from '@paila/core/sockseek/reintento'
import { formasDeBuscar } from '@paila/core/sockseek/formas-de-buscar'
import { CONFIG_TEMPLATE, configCandidates, configConCuenta, cuentaAlAzar, cuentaValida, findSockseek, ponerCuenta, readConfig, tieneFreno, aceptaComodin, aceptaDatos, aceptaRepetir, type FindEnv } from '@paila/core/sockseek/config'
import { randomBytes } from 'node:crypto'
import { resumenIndice } from '@paila/core/sockseek/indexcsv'
import { discoPreguntando, infoDisco, infoDiscoLuego, rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { isProgramOpen, isWindowOpen, programaAbierto } from '@paila/core/sockseek/run'
import { bandejaFolder, pailaDbCandidates } from '@paila/core/sockseek/paila'
import { guardarArchivoJson, leerArchivoJson } from '@paila/core/datos/ajustes'
import { readPailaLibrary } from '@paila/core/sockseek/yatenes'
import type { Busqueda, Destino, Falta, NapiaList, NapiaOptions, SockseekInfo } from '@paila/shared/napia'
import type { Compartir } from '@paila/core/sockseek/compartir'
import { esIdioma, idiomaDelSistema, ponerIdioma, textos, type Idioma } from '@paila/shared/idioma'

// Los títulos de las ventanas de elegir archivo o carpeta. El sockseek.conf que arma NAPIA (CONFIG_TEMPLATE) no se traduce.
const T = textos({
  elegiLista: { es: 'Elegí la lista', en: 'Choose the list' },
  listas: { es: 'Listas (CSV, texto, m3u)', en: 'Lists (CSV, text, m3u)' },
  dondeGuardar: { es: 'Dónde guardar lo que baje', en: 'Where to save what you download' },
})

const SOCKSEEK_PAGE = 'https://github.com/fiso64/sockseek/releases'
interface Saved { exe?: string | null; destino?: string | null; options?: NapiaOptions
  /** La cuenta de Soulseek la inventó NAPIA (true) o la pusiste vos (false). La cuenta en sí está solo en la config de sockseek. */
  cuentaAuto?: boolean
  /** «Compartir en Soulseek» (compartir.ts): la carpeta y los límites. */
  compartir?: Partial<Compartir>
  /** La clave personal de AcoustID, cifrada con la cuenta del sistema (huellas.ts, core/datos/cofre.ts). */
  acoustidUsuario?: string }
const DEFAULTS: NapiaOptions = { calidad: 'buena', sacarRemaster: true, primeros: null, saltearTenes: true, arreglarNombres: true, preferirEstudio: true }

const same = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()

/** Lee una lista de archivo: UTF-8 (con o sin BOM) o UTF-16 (algunos Excel). */
export function readListFile(f: string): NapiaList {
  const buf = fs.readFileSync(f)
  const text = buf[0] === 0xff && buf[1] === 0xfe ? buf.toString('utf16le') : buf.toString('utf8')
  return toList(parseList(text, f), path.basename(f, path.extname(f)))
}
const toList = (p: ReturnType<typeof parseList>, name: string): NapiaList => ({
  name, source: p.source, skipped: p.skipped,
  // `tengo`: la copia que ya tenés, si la lista viene de la lista «Faltan o suenan mal» de PAILA (se busca una mejor)
  tracks: p.entries.map((e) => ({ artist: e.artist, title: e.title, album: e.album, duration: e.duration, ...(e.tengo ? { reemplaza: e.tengo } : {}), ...(e.otraVersion ? { otraVersion: true } : {}) })),
})


/** El idioma que eligió PAILA (userData/idioma.json, al lado de su base); sin PAILA, el del sistema. También para el menú de Mac. */
export function idiomaNapia(): Idioma {
  if (esIdioma(process.env.PAILA_IDIOMA)) return process.env.PAILA_IDIOMA
  for (const db of pailaDbCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, process.env.PAILA_USER_DATA)) {
    try { const i = (JSON.parse(fs.readFileSync(path.join(path.dirname(db), 'idioma.json'), 'utf8')) as { idioma?: unknown }).idioma; if (esIdioma(i)) return i } catch { /* sin PAILA o sin elegir */ }
  }
  return idiomaDelSistema(app.getPreferredSystemLanguages())
}

export function registerAjustes({ win, initialList }: { win: () => BrowserWindow | null; initialList: string | null }) {
  const savedFile = () => path.join(app.getPath('userData'), 'napia.json')
  // si napia.json vino roto no se pisa sin copia: queda aparte en napia.roto.json (core/datos/ajustes.ts)
  const load = (): Saved => { const r = leerArchivoJson<Saved>(savedFile(), 'leer los ajustes de NAPIA (napia.json)', (v) => !!v && typeof v === 'object' && !Array.isArray(v)); return r.estado === 'ok' ? r.valor : {} }
  const save = (s: Saved) => guardarArchivoJson(savedFile(), s)
  // el sockseek con freno: el que viene con NAPIA (apps/napia/recursos/sockseek; instalado, resources/napia/recursos/sockseek,
  // si el instalador lo lleva) y, si no, uno copiado en su carpeta de datos. Lo deja ahí `npm run sockseek:freno`.
  const frenoDirs = () => [path.join(__dirname, '../../recursos/sockseek'), path.join(app.getPath('userData'), 'sockseek')]
  // en Mac, sockseek (.NET) toma ~/.config como su carpeta de datos: ahí va su configuración
  const env = (): FindEnv => ({ appData: process.platform === 'darwin' ? path.join(os.homedir(), '.config') : process.env.APPDATA, home: os.homedir(), prueba: process.env.NAPIA_SOCKSEEK, frenoDirs: frenoDirs() })

  const versions = new Map<string, string | null>()
  const version = (exe: string) => {
    if (!versions.has(exe)) {
      const r = spawnSync(exe, ['--version'], { encoding: 'utf8', timeout: 15_000, windowsHide: true })
      const v = (r.stdout ?? '').trim().match(/^\d+(?:\.\d+)+\S*/m)?.[0] ?? null
      // si no contestó a tiempo (la compu muy ocupada), no se recuerda: si no, avisaría toda la sesión que no tiene freno
      if (v || !r.error) versions.set(exe, v)
      return v
    }
    return versions.get(exe) ?? null
  }
  // Al abrir, NAPIA preguntaba parada `sockseek --version` y si SoulseekQt estaba abierto (tasklist): mientras, la ventana no recibía
  // nada (banco de velocidad del 14/12: 10,5 s hasta verse). Ahora se mira en segundo plano y `info()` usa lo mirado (o lo mira parado,
  // como antes, si todavía no está).
  const enCamino = new Map<string, Promise<void>>()
  const versionEnFondo = (exe: string) => {
    if (versions.has(exe)) return Promise.resolve()
    let p = enCamino.get(exe)
    if (!p) {
      p = new Promise<void>((ok) => execFile(exe, ['--version'], { encoding: 'utf8', timeout: 15_000, windowsHide: true }, (e, out) => {
        const v = (out ?? '').trim().match(/^\d+(?:\.\d+)+\S*/m)?.[0] ?? null
        // como arriba: si no contestó (no arrancó o se pasó del tiempo) no se recuerda; si contestó con otro código, sí
        if (v || !e || (typeof e.code === 'number' && !e.killed)) versions.set(exe, v)
        ok()
      })).finally(() => enCamino.delete(exe))
      enCamino.set(exe, p)
    }
    return p
  }
  let qt: { abierto: boolean; at: number } | null = null
  const qtEnFondo = () => programaAbierto('SoulseekQt.exe').then((abierto) => { qt = { abierto, at: Date.now() } })
  const sockseekEnFondo = () => { const f = findSockseek(env()); return f ? versionEnFondo(f.exe) : Promise.resolve() }
  void sockseekEnFondo() // apenas arranca: cuando la pantalla pida la info, ya está

  function info(): SockseekInfo {
    const e = env()
    const found = findSockseek(e)
    const exe = found?.exe ?? null
    const cands = configCandidates(e, exe)
    const config = cands.find((f) => fs.existsSync(f)) ?? null
    let conf = { hasUser: false, hasPass: false, outputDir: null as string | null, onComplete: false, moveTo: [] as string[], listenPort: null as number | null }
    if (config) { try { conf = readConfig(fs.readFileSync(config, 'utf8'), os.homedir()) } catch { /* sin permiso: se ve como vacía */ } }
    // sin cuenta (ni usuario ni contraseña): NAPIA inventa una, en silencio, una sola vez (core/sockseek/config.ts, cuentaAlAzar)
    const f = config ?? cands[1] ?? cands[0]
    if (exe && f && !conf.hasUser && !conf.hasPass && !process.env.NAPIA_SIN_CUENTA_AUTO) {
      try {
        const c = cuentaAlAzar((n) => randomBytes(n))
        fs.mkdirSync(path.dirname(f), { recursive: true })
        fs.writeFileSync(f, config ? ponerCuenta(fs.readFileSync(f, 'utf8'), c.usuario, c.clave) : configConCuenta(c.usuario, c.clave))
        save({ ...load(), cuentaAuto: true })
        return info()
      } catch { /* sin permiso para escribir: queda la pantalla para ponerla a mano */ }
    }
    const v = exe ? version(exe) : null
    return { exe, exeFrom: found?.from ?? null, version: v, freno: tieneFreno(v), comodin: aceptaComodin(v), repite: aceptaRepetir(v), datos: aceptaDatos(v), config, configDefault: cands[1] ?? cands[0], ...conf, cuentaAuto: !!load().cuentaAuto,
      soulseekQtOpen: qt && Date.now() - qt.at < 3000 ? qt.abierto : isProgramOpen('SoulseekQt.exe') }
  }

  // en la prueba con personas (PAILA_PRUEBA), lo bajado queda dentro de la carpeta de la prueba
  const porDefecto = () => process.env.PAILA_PRUEBA ? path.join(process.env.PAILA_PRUEBA, 'Descargas NAPIA') : path.join(carpetaDe(app, 'music'), 'NAPIA')
  /** Música\NAPIA o la que elegiste; "confirmado" cuando quedó guardada en napia.json (la primera vez se pregunta). */
  function destino(): Destino {
    const bandeja = bandejaFolder(pailaDbCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, process.env.PAILA_USER_DATA))
    const saved = load().destino ?? null
    const folder = saved ?? porDefecto()
    let disco = null
    // mientras se pregunta por detrás, sin el disco: el que lo muestra (`napia:destino`) espera la respuesta; los demás solo miran la carpeta
    try { disco = discoPreguntando(folder) ? null : infoDisco(folder) } catch { /* sin datos del disco */ }
    return { folder, porDefecto: same(folder, porDefecto()), confirmado: !!saved, bandeja, disco }
  }
  // la etiqueta del disco y si es externo los contesta PowerShell (~1 s la primera vez): al abrir, `napia:destino` lo esperaba parado y
  // la ventana no contestaba (banco del 14/12). Ahora se pregunta por detrás y después va de la memoria (core/sockseek/carpetas.ts).
  const discoEnFondo = () => infoDiscoLuego(load().destino ?? porDefecto()).then(() => {}, () => {})
  void discoEnFondo()

  pedido('napia:info', async () => { await Promise.all([sockseekEnFondo(), qtEnFondo()]); return info() })
  pedido('napia:openConfig', () => {
    const i = info()
    const f = i.config ?? i.configDefault
    if (!f) return null
    if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, CONFIG_TEMPLATE) }
    // el Bloc de notas: los .conf no tienen programa asociado en Windows
    if (process.platform === 'win32') spawn('notepad.exe', [f], { detached: true, stdio: 'ignore' }).unref()
    // en Mac, con TextEdit (open -t): un .conf tampoco tiene programa asociado
    else if (process.platform === 'darwin') spawn('open', ['-t', f], { detached: true, stdio: 'ignore' }).unref()
    else void shell.openPath(f)
    return f
  })
  /** Pone la cuenta en la config de sockseek (la contraseña no vuelve nunca a la pantalla ni se anota en ningún lado). */
  const escribirCuenta = (usuario: string, clave: string, auto: boolean) => {
    const i = info()
    const f = i.config ?? i.configDefault
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, ponerCuenta(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '', usuario, clave))
    save({ ...load(), cuentaAuto: auto })
    return info()
  }
  // "Usar otra cuenta": la tuya (o una que inventás), escrita en dos casillas
  pedido('napia:ponerCuenta', (_e, usuario: string, clave: string) => {
    if (!cuentaValida(usuario) || !cuentaValida(clave)) throw new Error('cuenta')
    return escribirCuenta(usuario, clave, false)
  })
  // "Usar una cuenta aparte, hecha por NAPIA": una nueva al azar, para tener SoulseekQt abierto con la tuya al mismo tiempo
  // (el autor, 08/12). Esa cuenta no comparte música: la pantalla lo avisa.
  pedido('napia:cuentaAparte', () => {
    const c = cuentaAlAzar((n) => randomBytes(n))
    return escribirCuenta(c.usuario, c.clave, true)
  })
  pedido('napia:openSockseekPage', () => shell.openExternal(SOCKSEEK_PAGE))
  pedido('napia:openList', async (_e, given?: string) => {
    let f = given
    if (!f) {
      const w = win()
      const r = w ? await dialog.showOpenDialog(w, { title: T.elegiLista, properties: ['openFile'], filters: [{ name: T.listas, extensions: ['csv', 'tsv', 'txt', 'm3u', 'm3u8'] }] }) : null
      if (!r || r.canceled || !r.filePaths[0]) return null
      f = r.filePaths[0]
    }
    return readListFile(f)
  })
  pedido('napia:parseText', (_e, text: string, name: string) => toList(parseList(text), name))
  // «Buscar de otra forma»: las búsquedas nuevas de cada tema (sin red)
  pedido('napia:variantes', (_e, temas: Busqueda[]) => temas.map((t) => variantes(t)))
  pedido('napia:formasDeBuscar', (_e, temas: Falta[]) => temas.map((t) => formasDeBuscar(t)))
  pedido('napia:initialList', () => (initialList && fs.existsSync(initialList) ? readListFile(initialList) : null))
  pedido('napia:destino', async () => { await discoEnFondo(); return destino() })
  pedido('napia:confirmDestino', () => { save({ ...load(), destino: destino().folder }); return destino() })
  pedido('napia:chooseDestino', async (_e, reset?: boolean) => {
    if (reset) { save({ ...load(), destino: porDefecto() }); return destino() }
    const w = win(), d = destino()
    const r = w ? await dialog.showOpenDialog(w, { title: T.dondeGuardar, defaultPath: fs.existsSync(d.folder) ? d.folder : path.dirname(d.folder), properties: ['openDirectory', 'createDirectory'] }) : null
    if (r && !r.canceled && r.filePaths[0]) save({ ...load(), destino: r.filePaths[0] })
    return destino()
  })
  pedido('napia:options', () => ({ ...DEFAULTS, ...load().options }))
  /** La biblioteca de PAILA (su base, en solo lectura), para no bajar lo que ya tenés. */
  const pailaLib = () => readPailaLibrary(pailaDbCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, process.env.PAILA_USER_DATA))
  // el estilo que eligió PAILA (userData/estilo.json, al lado de su base): NAPIA se ve igual
  const estiloPaila = () => {
    for (const db of pailaDbCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, process.env.PAILA_USER_DATA)) {
      try { const e = (JSON.parse(fs.readFileSync(path.join(path.dirname(db), 'estilo.json'), 'utf8')) as { estilo?: string }).estilo; if (e === 'actual' || e === 'historieta') return e } catch { /* sin PAILA o sin elegir */ }
    }
    return null
  }
  pedido('napia:estilo', estiloPaila)
  // y si se cambia en PAILA con NAPIA abierta, NAPIA lo sigue (antes había que cerrarla y abrirla: prueba de la persona 1, 31/10).
  // Se mira cada 2 s: es leer un archivo chiquito, y fs.watch en Windows avisa de más o se pierde cambios.
  let ultimo = estiloPaila()
  const mirar = setInterval(() => {
    const e = estiloPaila()
    if (e && e !== ultimo) { ultimo = e; win()?.webContents.send('napia:estilo', e) }
  }, 2000)
  app.once('will-quit', () => clearInterval(mirar))
  // el idioma que eligió PAILA: lo pide el preload al abrir, sin esperar. También vale para lo que dice el proceso
  // principal (ventanas de elegir carpeta, errores, el menú de Mac).
  ponerIdioma(idiomaNapia())
  ipcMain.on('napia:idioma', (e) => { const i = idiomaNapia(); ponerIdioma(i); e.returnValue = i })
  pedido('napia:previous', (_e, name: string) => {
    const r = rutasTrabajo(app.getPath('userData'), name)
    return resumenIndice(r.indice, r.carpeta)
  })
  // abrir PAILA (o su Bandeja, con lo que llegó a una carpeta)
  // `tema`: en vez de la Bandeja, tu copia de ese tema en la Biblioteca (cada fila de lo que se baja: el autor, 1/11)
  // `rastro`: el id de una lista del historial: Sonido → «¿Dónde quedó cada tema?» con esa lista (08/12)
  pedido('napia:verEnPaila', (_e, folder: string, tema?: string, rastro?: string) => {
    // instalada o portable: el mismo programa sin --napia es PAILA (si ya está abierta, recibe el pedido y va a la Bandeja)
    const arg = rastro ? `--rastro=${rastro}` : tema ? `--buscar=${tema}` : `--bandeja=${folder}`
    if (app.isPackaged) { spawn(process.env.PORTABLE_EXECUTABLE_FILE ?? process.execPath, [arg], { detached: true, stdio: 'ignore' }).unref(); return 'abierto' }
    const dir = path.join(__dirname, '../../../paila')
    if (!fs.existsSync(path.join(dir, 'package.json'))) return 'noEsta'
    spawn(process.execPath, [dir, arg], { detached: true, stdio: 'ignore' }).unref()
    return 'abierto'
  })
  pedido('napia:openPaila', () => {
    if (isWindowOpen('PAILA')) return 'yaAbierto'
    // instalada o portable: el mismo programa sin --napia es PAILA; en desarrollo, la carpeta apps/paila
    if (app.isPackaged) { spawn(process.env.PORTABLE_EXECUTABLE_FILE ?? process.execPath, [], { detached: true, stdio: 'ignore' }).unref(); return 'abierto' }
    const dir = path.join(__dirname, '../../../paila')
    if (!fs.existsSync(path.join(dir, 'package.json'))) return 'noEsta'
    spawn(process.execPath, [dir], { detached: true, stdio: 'ignore' }).unref()
    return 'abierto'
  })

  registerCompartir({ win, load: () => load() as Record<string, unknown>, save: (s) => save(s as Saved), version: () => info().version })
  registerClaveAcoustid({ load: () => load() as Record<string, unknown>, save: (s) => save(s as Saved) })
  return { load, save, info, destino, pailaLib, opciones: (): NapiaOptions => ({ ...DEFAULTS, ...load().options }) }
}
