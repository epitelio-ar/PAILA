// NAPIA: sus ajustes y lo que se lee sin bajar nada: dónde está sockseek y su config (sin la cuenta), las listas (archivo o
// texto pegado), la carpeta donde guarda (MúsicaNAPIA o la que elijas; la primera vez se confirma), las opciones, el estilo
// de PAILA, lo que ya se bajó de una lista y abrir PAILA (o su Bandeja). Lo guarda en napia.json (su carpeta de datos), nunca la cuenta de Soulseek
// (va aparte, con la contraseña cifrada: cuenta.ts; la clave personal de AcoustID sí, cifrada: huellas.ts).
// La corrida, el puerto y la tanda están en ipc.ts.
import { execFile, spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { pedido } from './pedidos'
import { registerCompartir } from './compartir'
import { registerClaveAcoustid } from './huellas'
import { cuentaLista, registerCuenta } from './cuenta'
import { appDataDe, carpetaDe } from '@paila/shared/appdata'
import { parseList } from '@paila/core/listparse'
import { variantes } from '@paila/core/sockseek/reintento'
import { formasDeBuscar } from '@paila/core/sockseek/formas-de-buscar'
import { configCandidates, findSockseek, readConfig, tieneFreno, aceptaComodin, aceptaDatos, aceptaRepetir, type FindEnv } from '@paila/core/sockseek/config'
import { resumenIndice } from '@paila/core/sockseek/indexcsv'
import { discoPreguntando, infoDisco, infoDiscoLuego, rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { isWindowOpen, programaAbierto } from '@paila/core/sockseek/run'
import { bandejaFolder, pailaDbCandidates } from '@paila/core/sockseek/paila'
import { ArchivoCuidado, avisosDeDatos, type Definicion } from '@paila/core/datos/archivo-cuidado'
import { readPailaLibrary } from '@paila/core/sockseek/yatenes'
import type { AvisoDatos, Busqueda, Destino, Falta, NapiaList, NapiaOptions, SockseekInfo } from '@paila/shared/napia'
import type { Compartir } from '@paila/core/sockseek/compartir'
import { esIdioma, idiomaDelSistema, ponerIdioma, textos, type Idioma } from '@paila/shared/idioma'

// Los títulos de las ventanas de elegir archivo o carpeta. El sockseek.conf que arma NAPIA (configConCuenta) no se traduce.
const T = textos({
  elegiLista: { es: 'Elegí la lista', en: 'Choose the list' },
  listas: { es: 'Listas (CSV, texto, m3u)', en: 'Lists (CSV, text, m3u)' },
  dondeGuardar: { es: 'Dónde guardar lo que baje', en: 'Where to save what you download' },
})

const SOCKSEEK_PAGE = 'https://github.com/fiso64/sockseek/releases'
interface Saved { exe?: string | null; destino?: string | null; options?: NapiaOptions
  /** La cuenta de Soulseek la inventó NAPIA (true) o la pusiste vos (false). La cuenta en sí no está acá: la guarda cuenta.ts. */
  cuentaAuto?: boolean
  /** «Compartir en Soulseek» (compartir.ts): la carpeta y los límites. */
  compartir?: Partial<Compartir>
  /** La clave personal de AcoustID, cifrada con la cuenta del sistema (huellas.ts, core/datos/cofre.ts). null: sacarla. */
  acoustidUsuario?: string | null
  /** Guardado después de apagar «Buscar la de estudio en vez de la pedida» (sinEstudioDeFabrica): vale lo que marcó la persona. */
  estudioApagado?: boolean }
/**
 * Hasta el 23/12 «Preferir la versión de estudio» venía prendida y quedaba guardada así sin que nadie la eligiera: lo guardado sin la
 * marca se lee apagado, sin tocar lo demás. Al primer guardado queda la marca y desde ahí vale lo que marque la persona (D233).
 */
const sinEstudioDeFabrica = (s: Saved): Saved => (s.options && !s.estudioApagado ? { ...s, options: { ...s.options, preferirEstudio: false } } : s)

/**
 * Los ajustes se cambian de a poco: cada cambio dice solo lo suyo y se pone sobre lo que hay en napia.json. Hasta el 23/12 se guardaba
 * todo encima, y si el archivo no se había podido leer se perdía la carpeta, lo compartido y la clave (E211; core/datos/archivo-cuidado.ts).
 */
const AJUSTES: Definicion<Saved, Saved> = {
  que: 'ajustes', vacio: () => ({}), valido: (v) => !!v && typeof v === 'object' && !Array.isArray(v),
  aplicar: (antes, c) => {
    const a = sinEstudioDeFabrica(antes), { acoustidUsuario, ...todo }: Saved = { ...a, ...c, estudioApagado: true } // la marca de sinEstudioDeFabrica
    if (c.options) todo.options = { ...a.options, ...c.options }
    if (c.compartir) todo.compartir = { ...a.compartir, ...c.compartir }
    return acoustidUsuario ? { ...todo, acoustidUsuario } : todo
  },
}
/** Lo que un ajuste le pide a los demás: leer y cambiar solo lo suyo. */
export interface Ajustes { load: () => Record<string, unknown>; cambiar: (c: Record<string, unknown>) => void }

const DEFAULTS: NapiaOptions = { calidad: 'buena', sacarRemaster: true, primeros: null, saltearTenes: true, arreglarNombres: true, preferirEstudio: false }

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
  /** Cuántas veces los ajustes se pudieron leer recién después de abrir: la pantalla los vuelve a pedir. */
  let tarde = 0
  const alLeer = new Set<() => void>()
  const disco = new ArchivoCuidado(path.join(app.getPath('userData'), 'napia.json'), AJUSTES, () => { tarde++; for (const f of [...alLeer]) f() })
  const load = (): Saved => sinEstudioDeFabrica(disco.leer())
  const cambiar = (c: Saved) => { disco.cambiar(c) }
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
  // nada (banco de velocidad del 14/12: 10,5 s hasta verse). Ahora se mira en segundo plano y `info()` usa lo mirado (la versión, si
  // todavía no está, la pregunta parado con tope; SoulseekQt, nunca).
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
  let mirandoQt: Promise<void> | null = null
  // una mirada a la vez. Si no contestó (null), vale lo último que se supo: no se da por cerrado
  const qtEnFondo = () => (mirandoQt ??= programaAbierto('SoulseekQt.exe').then((abierto) => { if (abierto !== null) qt = { abierto, at: Date.now() } }).finally(() => { mirandoQt = null }))
  // lo último que se supo, ya, y se mira de nuevo por detrás si es viejo. Mirarlo parado (tasklist sin tope) podía congelar la ventana
  // al apretar «Bajar». `napia:info` (al abrir y al volver a la ventana) espera la mirada antes de contestar; lo que devuelve la cuenta
  // al cambiarla (cuenta.ts) no la espera: trae lo último que se supo, y se corrige en el próximo `napia:info`
  const qtAbierto = (): boolean | null => { if (!qt || Date.now() - qt.at >= 3000) void qtEnFondo(); return qt?.abierto ?? null }
  const sockseekEnFondo = () => { const f = findSockseek(env()); return f ? versionEnFondo(f.exe) : Promise.resolve() }
  void sockseekEnFondo() // apenas arranca: cuando la pantalla pida la info, ya está

  // La cuenta de Soulseek (cuenta.ts): dónde queda guardada, pasar la que estaba escrita en la config y, si no hay ninguna, inventar
  // una, en silencio, una sola vez (cuentaAlAzar). Eso último lo hacía `info()` parado; ahora va con `cuentaLista()`, que
  // espera «ready» porque abre el cofre del sistema: lo llama `napia:info` antes de contestar (con tope: si el cofre no contesta
  // en 5 s, la pantalla sigue), una vez al arrancar, y todo lo que lanza sockseek (correr.ts).
  const cuenta = registerCuenta({
    // la config que usa sockseek (la primera que existe) o, si no hay, dónde se crearía
    config: () => { const e = env(), c = configCandidates(e, findSockseek(e)?.exe ?? null); return c.find((f) => fs.existsSync(f)) ?? c[1] ?? c[0] ?? null },
    // la versión ya mirada, sin preguntarla de nuevo: si sockseek no contestó, no se lo vuelve a esperar parado por la cuenta
    version: () => { const f = findSockseek(env()); return f ? versions.get(f.exe) ?? null : null },
    antes: () => sockseekEnFondo(),
    auto: { leer: () => !!load().cuentaAuto, poner: (v) => cambiar({ cuentaAuto: v }) },
    info: () => info(),
  })

  function info(): SockseekInfo {
    const e = env()
    const found = findSockseek(e)
    const exe = found?.exe ?? null
    const cands = configCandidates(e, exe)
    const config = cands.find((f) => fs.existsSync(f)) ?? null
    let conf = { hasUser: false, hasPass: false, outputDir: null as string | null, onComplete: false, moveTo: [] as string[], listenPort: null as number | null }
    if (config) { try { conf = readConfig(fs.readFileSync(config, 'utf8'), os.homedir()) } catch { /* sin permiso: se ve como vacía */ } }
    const v = exe ? version(exe) : null
    // la cuenta: guardada por NAPIA (cifrada) o escrita en la config; a la pantalla va solo si está, nunca cuál es
    return { exe, exeFrom: found?.from ?? null, version: v, freno: tieneFreno(v), comodin: aceptaComodin(v), repite: aceptaRepetir(v), datos: aceptaDatos(v), config, configDefault: cands[1] ?? cands[0], ...conf, ...cuenta.estado(conf),
      soulseekQtOpen: qtAbierto() }
  }
  void cuentaLista()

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

  pedido('napia:info', async () => { await Promise.all([sockseekEnFondo(), qtEnFondo()]); await cuentaLista(5_000); return info() })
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
  pedido('napia:confirmDestino', () => { cambiar({ destino: destino().folder }); return destino() })
  pedido('napia:chooseDestino', async (_e, reset?: boolean) => {
    if (reset) { cambiar({ destino: porDefecto() }); return destino() }
    const w = win(), d = destino()
    const r = w ? await dialog.showOpenDialog(w, { title: T.dondeGuardar, defaultPath: fs.existsSync(d.folder) ? d.folder : path.dirname(d.folder), properties: ['openDirectory', 'createDirectory'] }) : null
    if (r && !r.canceled && r.filePaths[0]) cambiar({ destino: r.filePaths[0] })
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

  const ajustes: Ajustes = { load: () => load() as Record<string, unknown>, cambiar }
  registerCompartir({ win, ...ajustes, version: () => info().version })
  alLeer.add(registerClaveAcoustid(ajustes).releer)
  const opciones = (): NapiaOptions => ({ ...DEFAULTS, ...load().options })
  return {
    load, cambiar, info, destino, pailaLib, opciones,
    /** Lo que mandó la pantalla: se guarda solo lo que cambió (el resto puede ser lo de fábrica, si los ajustes todavía no se pudieron leer). */
    guardarOpciones: (o: NapiaOptions) => {
      const antes = opciones() as unknown as Record<string, unknown>, nuevo = o as unknown as Record<string, unknown>
      const cambio = Object.fromEntries([...new Set([...Object.keys(antes), ...Object.keys(nuevo)])].filter((k) => JSON.stringify(antes[k]) !== JSON.stringify(nuevo[k])).map((k) => [k, nuevo[k] ?? null]))
      if (Object.keys(cambio).length) cambiar({ options: cambio as unknown as NapiaOptions })
    },
    /** ¿Ya se pudieron leer? Si no, `cuando` corre (una vez) apenas se pueda. */
    leidos: (cuando: () => void) => { load(); if (disco.sabido) return true; const una = () => { alLeer.delete(una); cuando() }; alLeer.add(una); return false },
    /** Lo que la pantalla tiene que saber de los datos de NAPIA: va con la tanda. */
    datos: (): { datos: AvisoDatos[]; ajustes: number } => ({ datos: avisosDeDatos(), ajustes: tarde }),
  }
}
