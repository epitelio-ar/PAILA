// NAPIA: encontrar sockseek (el programa que baja de Soulseek) y leer su configuración, sin mostrar nunca la cuenta.
// sockseek busca su sockseek.conf en ~/.config/sockseek, %APPDATA%\sockseek y al lado del .exe (en ese orden, como dice
// `sockseek --help config`). NAPIA no pide ni guarda la cuenta de Soulseek: solo mira si está puesta.
import fs from 'node:fs'
import path from 'node:path'

export interface FindEnv {
  /** %LOCALAPPDATA%, %APPDATA%, la carpeta del usuario y el PATH. */
  localAppData?: string
  appData?: string
  home?: string
  pathVar?: string
  /** El que eligió la persona (guardado en la config de NAPIA). */
  chosen?: string | null
  /** Carpetas donde puede estar el sockseek con freno de NAPIA (su carpeta de datos, la del programa instalado). */
  frenoDirs?: string[]
}

const isFile = (f: string) => { try { return fs.statSync(f).isFile() } catch { return false } }

/**
 * El sockseek con freno de NAPIA (apps/napia/sockseek-freno): su versión termina en "napia" (3.1.0-napia.2;
 * el instalador lleva esa justa: VERSION_SOCKSEEK en scripts/preparar-instalador.mjs). Frena las
 * miles de conexiones que abre cada búsqueda con el puerto cerrado, que traban muchos routers (ver router.ts).
 */
export const tieneFreno = (version: string | null) => !!version && /-napia\b/i.test(version)

/**
 * Entiende `--wildcard-retry` (desde 3.1.0-napia.2, 10/12/2026): una búsqueda que no trae ni un archivo se repite con un comodín
 * en cada palabra, porque el servidor de Soulseek descarta sin avisar las que tienen algunas palabras ("gorillaz", "prince" con
 * "purple rain"; docs/pruebas/2026-12-10-napia-ritmo-busquedas.md). Uno más viejo, o el oficial, no arranca con una opción que no
 * conoce: por eso se mira la versión. La 4.0 (freno-4.patch) todavía no lo tiene.
 */
export function aceptaComodin(version: string | null): boolean {
  const m = /^3\.1\.(\d+)-napia\.(\d+)/i.exec(version ?? '')
  return !!m && (Number(m[1]) > 0 || Number(m[2]) >= 2)
}

/** Cómo se llama el programa: sockseek.exe en Windows, sockseek en Mac. */
export const SOCKSEEK_EXE = process.platform === 'win32' ? 'sockseek.exe' : 'sockseek'

/**
 * Dónde puede estar sockseek.exe, en orden: el elegido a mano, el con freno de NAPIA, la carpeta de programas del usuario,
 * Program Files y el PATH.
 */
export function findSockseek(env: FindEnv): { exe: string; from: string } | null {
  const tries: [string | undefined, string][] = [[env.chosen ?? undefined, 'elegido a mano']]
  for (const dir of env.frenoDirs ?? []) tries.push([path.join(dir, SOCKSEEK_EXE), 'con freno de NAPIA'])
  if (env.localAppData) tries.push([path.join(env.localAppData, 'Programs', 'sockseek', 'sockseek.exe'), 'carpeta de programas'])
  for (const pf of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']]) if (pf) tries.push([path.join(pf, 'sockseek', 'sockseek.exe'), 'Program Files'])
  for (const dir of (env.pathVar ?? '').split(path.delimiter).filter(Boolean)) tries.push([path.join(dir, 'sockseek.exe'), 'PATH'], [path.join(dir, 'sockseek'), 'PATH'])
  for (const [f, from] of tries) if (f && isFile(f)) return { exe: f, from }
  return null
}

/** Los lugares donde sockseek busca su config, en su orden. El primero que existe es el que usa. */
export function configCandidates(env: FindEnv, exe: string | null): string[] {
  return [
    env.home && path.join(env.home, '.config', 'sockseek', 'sockseek.conf'),
    env.appData && path.join(env.appData, 'sockseek', 'sockseek.conf'),
    exe && path.join(path.dirname(exe), 'sockseek.conf'),
  ].filter((x): x is string => !!x)
}

export interface ConfigSummary {
  hasUser: boolean
  hasPass: boolean
  outputDir: string | null
  onComplete: boolean
  /** Carpetas que aparecen en las acciones al terminar (sin el {outputdir}), por si mueven lo bajado. */
  moveTo: string[]
  /** El puerto por el que entran los demás usuarios (listen-port), si la config lo dice. */
  listenPort: number | null
}

/** El puerto de escucha de sockseek si la config no dice otro (`sockseek --help`). */
export const DEFAULT_LISTEN_PORT = 49998

const KEYS: Record<string, string> = { user: 'username', username: 'username', pass: 'password', password: 'password', 'output-dir': 'output-dir', o: 'output-dir', 'on-complete': 'on-complete', 'listen-port': 'listen-port' }

/**
 * Lee el texto de un sockseek.conf: `clave = valor` por línea, # comentarios y [perfiles]. Las claves de la parte de arriba
 * valen siempre; las de un perfil, solo si se activa (por eso la cuenta y la carpeta se miran arriba, y las acciones en todos).
 * Devuelve si la cuenta está puesta, pero nunca su valor.
 */
export function readConfig(text: string, home = ''): ConfigSummary {
  let section = '', user = '', pass = '', outputDir: string | null = null, onComplete = false, listenPort: number | null = null
  const actions: string[] = []
  for (const raw of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const sec = line.match(/^\[(.+)\]$/)
    if (sec) { section = sec[1].trim(); continue }
    const m = line.match(/^([\w-]+)\s*=\s*(.*)$/)
    if (!m) continue
    const key = KEYS[m[1].toLowerCase()]
    const value = m[2].trim().replace(/^"(.*)"$/, '$1')
    if (key === 'on-complete') { onComplete = true; actions.push(value); continue }
    if (section) continue
    if (key === 'username') user = value
    else if (key === 'password') pass = value
    else if (key === 'output-dir' && value) outputDir = value.replace(/^~(?=[\\/]|$)/, home)
    else if (key === 'listen-port' && /^\d+$/.test(value) && Number(value) > 0 && Number(value) < 65536) listenPort = Number(value)
  }
  const moveTo = new Set<string>()
  for (const a of actions) {
    for (const q of a.matchAll(/"([^"]+)"/g)) {
      const p = q[1].trim()
      if (/^(?:[a-z]:[\\/]|\\\\|\/)/i.test(p) && !/\{[^}]+\}/.test(p) && !/\.(?:ps1|exe|bat|cmd|py|sh|js)$/i.test(p)) moveTo.add(p)
    }
  }
  return { hasUser: !!user, hasPass: !!pass, outputDir, onComplete, moveTo: [...moveTo], listenPort }
}

/** Una config nueva para completar a mano (si no hay ninguna). La cuenta queda vacía: la escribe cada uno. */
export const CONFIG_TEMPLATE = [
  '# Configuración de sockseek (la armó NAPIA para que completes tu cuenta de Soulseek).',
  '# Escribí tu usuario y tu contraseña después del "=", guardá el archivo y volvé a NAPIA.',
  '# NAPIA no lee ni guarda tu contraseña: queda solo acá, en tu compu.',
  'username = ',
  'password = ',
  '',
].join('\r\n')

// ---------- la cuenta automática (el autor, 05/12) ----------
// Antes había que abrir sockseek.conf en el Bloc de notas y escribir usuario y contraseña. Ahora, si no hay cuenta, NAPIA inventa
// una sola, en silencio, la primera vez (Soulseek crea la cuenta la primera vez que alguien entra con un usuario nuevo): nadie la
// usa fuera de NAPIA, así que no hace falta un botón. Si ya tenés cuenta, se pone en dos casillas. La contraseña queda solo en la
// config de sockseek, en tu compu; NAPIA nunca la muestra ni la manda a ningún lado.

const LETRAS = 'abcdefghijkmnpqrstuvwxyz23456789'
const LETRAS_CLAVE = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
const elegir = (abc: string, bytes: Uint8Array) => [...bytes].map((b) => abc[b % abc.length]).join('')

/** Una cuenta al azar: usuario de 12 caracteres ("napia" y 7 al azar) y contraseña de 24. `azar(n)`: n bytes al azar (crypto). */
export function cuentaAlAzar(azar: (n: number) => Uint8Array): { usuario: string; clave: string } {
  return { usuario: `napia${elegir(LETRAS, azar(7))}`, clave: elegir(LETRAS_CLAVE, azar(24)) }
}

/** Un usuario o una contraseña que se pueden escribir en sockseek.conf (una línea, sin comillas ni espacios en las puntas). */
export const cuentaValida = (s: string) => !!s && s === s.trim() && s.length <= 64 && !/[\r\n"]/.test(s)

/**
 * El texto de la config con esa cuenta: cambia las líneas `username =` y `password =` de arriba (las de antes del primer
 * [perfil]) o, si no están, las pone al principio. Lo demás queda igual.
 */
export function ponerCuenta(text: string, usuario: string, clave: string): string {
  const lineas = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const fin = lineas.findIndex((l) => /^\s*\[.+\]\s*$/.test(l))
  const arriba = fin < 0 ? lineas.length : fin
  const puestas = { username: false, password: false }
  for (let i = 0; i < arriba; i++) {
    const m = lineas[i].match(/^\s*(user|username|pass|password)\s*=/i)
    if (!m) continue
    const k = /^user/i.test(m[1]) ? 'username' : 'password'
    lineas[i] = puestas[k] ? '' : `${k} = ${k === 'username' ? usuario : clave}`
    puestas[k] = true
  }
  const faltan = [...(puestas.username ? [] : [`username = ${usuario}`]), ...(puestas.password ? [] : [`password = ${clave}`])]
  const out = [...faltan, ...lineas].join('\r\n')
  return out.endsWith('\r\n') ? out : `${out}\r\n`
}

/** La config que arma NAPIA con la cuenta al azar (si no había ninguna). */
export const configConCuenta = (usuario: string, clave: string) => ponerCuenta([
  '# Configuración de sockseek. La armó NAPIA con una cuenta de Soulseek propia, creada al azar.',
  '# Si querés usar tu cuenta, ponela en NAPIA ("¿Ya tenés cuenta de Soulseek?").',
  '',
].join('\r\n'), usuario, clave)
