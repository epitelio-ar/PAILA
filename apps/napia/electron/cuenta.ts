// NAPIA: la cuenta de Soulseek en el proceso principal (E153, 22/12/2026). Arma el guardián de la cuenta
// (core/sockseek/cuenta.ts, que dice las reglas) con lo de esta máquina:
// - el cofre del sistema (`safeStorage`), siempre después de «ready»: antes no cifra ni abre nada;
// - su archivo en los datos de NAPIA, `cuenta-soulseek.json`: el usuario y la contraseña sellada (en Mac, sin cifrar y con permisos 600). Va aparte de napia.json a
//   propósito: napia.json lo lee PAILA, se reescribe entero con cada ajuste y, si viene roto, NAPIA arranca de cero; la cuenta no
//   tiene que irse con él. Se escribe a un archivo temporal, se baja al disco (fsync) y se renombra. Si existe y no se puede
//   leer, no cuenta como vacío. Lo que se reemplaza sin haber abierto queda aparte (`cuenta-soulseek.viejo.json`), no se borra;
// - la config de sockseek, que en Mac no se escribe nunca (con un sockseek viejo sí, y queda con permisos 600);
// - si es una NAPIA de prueba (`prestada`: NAPIA_USER_DATA, PAILA_PRUEBA, otra carpeta de datos, o una que no es la instalada:
//   en desarrollo, `electron apps/napia`): ahí la config de sockseek que se ve es la de verdad de la persona, y no se escribe
//   nunca. El cofre es solo de la NAPIA instalada (`app.isPackaged`); para probarlo sin instalar, NAPIA_COFRE_DE_PRUEBA.
// A sockseek la cuenta le llega por el ambiente (`ambienteConCuenta`, `cuentaDelMotor`: los usan correr.ts y red.ts), nunca por
// argumentos ni a un registro. El cliente `--remote` de la conexión única no la lleva: la tiene el servidor.
// Todo lo que lanza un sockseek que entra a Soulseek espera antes `cuentaAbierta()`: recién con el cofre abierto se sabe la cuenta
// (arrancando con Windows en la bandeja, sockseek se lanzaba antes y salía sin cuenta). Si el cofre no contesta, no se lanza.
// Compartir sin ventana (la bandeja) espera sin tope y no prende nada si la cuenta guardada no abrió (`cuentaNoAbrio`).
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { app, safeStorage } from 'electron'
import { pedido } from './pedidos'
import { appDataDe } from '@paila/shared/appdata'
import { CuentaNapia, type CuentaGuardada } from '@paila/core/sockseek/cuenta'
import { cuentaAlAzar, cuentaValida } from '@paila/core/sockseek/config'
import type { SockseekInfo } from '@paila/shared/napia'
import { CUENTA_NO_VALE } from '@paila/shared/napia-cuenta'
import { textos } from '@paila/shared/idioma'
import { sacarTemporal } from '@paila/core/safefs'

const T = textos({
  sinAbrir: {
    es: 'NAPIA todavía no pudo abrir tu cuenta de Soulseek. Esperá un momento y probá de nuevo; si sigue igual, cerrá NAPIA del todo y volvé a abrirla.',
    en: "NAPIA couldn't open your Soulseek account yet. Wait a moment and try again; if it stays the same, quit NAPIA completely and open it again.",
  },
  llavero: {
    es: 'La Mac no dejó abrir tu cuenta de Soulseek, que está en el Llavero. Probá de nuevo y, si sale el cartel, elegí «Permitir». Si no, poné tu cuenta otra vez en «Cuenta de Soulseek».',
    en: "The Mac didn't let NAPIA open your Soulseek account, which is in the Keychain. Try again and, if the prompt appears, choose “Allow”. Otherwise, enter your account again in “Soulseek account”.",
  },
})

let cuenta: CuentaNapia | null = null
let alDia: (usar?: boolean) => Promise<void> = () => Promise.resolve()

/** La cuenta para el servidor de la conexión única: el ambiente y la marca que lo rearma si cambia. null: va por la config. */
export const cuentaDelMotor = () => cuenta?.paraMotor() ?? null

/** El ambiente de un sockseek que entra a Soulseek por su cuenta (no el cliente `--remote`): el de NAPIA más la cuenta, si la guarda NAPIA. */
export const ambienteConCuenta = (base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => ({ ...base, ...cuentaDelMotor()?.ambiente })

/**
 * Espera a que la cuenta esté al día (el cofre abierto, lo viejo pasado, la cuenta inventada si faltaba). Con tope: `false` si el
 * cofre no contestó a tiempo (no se inventa nada). La pantalla sigue igual (`napia:info`); lo que lanza sockseek, no: `cuentaAbierta`.
 * `null`: sin tope (lo que nadie está esperando en pantalla). `usar`: es para entrar a Soulseek; en Mac, si la cuenta está en el
 * Llavero, se abre recién ahí (la Mac puede mostrar su cartel).
 */
export const cuentaLista = (tope: number | null = 30_000, usar = false): Promise<boolean> => new Promise((listo) => {
  const reloj = tope == null ? undefined : setTimeout(() => listo(false), tope)
  void alDia(usar).then(() => { clearTimeout(reloj); listo(true) })
})

/**
 * Va antes de lanzar cualquier sockseek que entra a Soulseek. Si el cofre no contestó, **no se lanza** (saldría sin cuenta, o con
 * la vieja de la config): tira con un texto para la persona, y la próxima vez se espera de nuevo.
 */
export async function cuentaAbierta(): Promise<void> {
  // en Mac el Llavero puede preguntar, y hay que darle tiempo a la persona (el guardián corta antes: `tope`)
  if (!(await cuentaLista(process.platform === 'darwin' ? 90_000 : 30_000, true))) throw new Error(T.sinAbrir)
  if (cuenta?.llaveroCerrado) throw new Error(T.llavero)
}

/**
 * Para compartir sin ventana (la bandeja, al arrancar con Windows): ¿hay una cuenta guardada que no abrió? Ahí compartir no puede
 * entrar a Soulseek. Espera **sin tope** a que el cofre conteste (nadie mira la pantalla: no se abre una ventana ni se prende nada
 * por un disco lento). `info()` va primero: deja mirada la versión de sockseek (parada, si hace falta); sin ella no se sabe que la
 * cuenta va por el cofre, el cofre no se abre y «no abrió» daría falso antes de tiempo.
 */
export async function cuentaNoAbrio(info: () => SockseekInfo): Promise<boolean> {
  info()
  await cuentaLista(null, true)
  return !!info().cuentaNoAbre
}

/** La persona pidió bajar: si la Mac no había dejado abrir el Llavero, se le pregunta de nuevo, una vez por pedido (cuenta.ts del core). */
export const volverAPreguntar = (): void => cuenta?.volverAPreguntar()

/**
 * Escribe un archivo que solo lee el usuario (en Windows ya es así en su carpeta; en Mac, permisos 600) y lo baja al disco. Falle lo que
 * falle (el disco lleno, `fsync`, el renombrado), lo que había queda entero y no queda una copia de la cuenta a medio camino.
 * `enSuLugar`: sin temporal, y ahí nunca se borra nada.
 */
function escribirPrivado(archivo: string, texto: string, enSuLugar = false): void {
  fs.mkdirSync(path.dirname(archivo), { recursive: true })
  const destino = enSuLugar ? archivo : `${archivo}.tmp`
  try {
    const fd = fs.openSync(destino, 'w', 0o600)
    try {
      // antes de escribir: el modo de openSync no vale si el archivo ya estaba con otros permisos
      if (process.platform !== 'win32') fs.fchmodSync(fd, 0o600)
      // writeFileSync y no writeSync: con el disco casi lleno, writeSync escribe una parte y no avisa
      fs.writeFileSync(fd, texto); fs.fsyncSync(fd)
    } finally { fs.closeSync(fd) }
    if (!enSuLugar) fs.renameSync(destino, archivo)
  } catch (e) { if (!enSuLugar) sacarTemporal(destino, 'cuenta de Soulseek'); throw e }
}

const noEsta = (e: unknown) => (e as NodeJS.ErrnoException)?.code === 'ENOENT'
const misma = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()

/**
 * Para probar el cofre sin instalar NAPIA: la carpeta de datos de esa NAPIA, escrita entera. Vale solo si es exactamente la carpeta
 * de datos en uso: puesta por accidente (o heredada por otra NAPIA, con otros datos) no hace nada.
 */
export const VAR_COFRE_DE_PRUEBA = 'NAPIA_COFRE_DE_PRUEBA'

/** ¿Es la NAPIA instalada (o la portable)? Solo ella guarda la cuenta: una de desarrollo comparte la carpeta de datos de verdad. */
const instalada = (): boolean => app.isPackaged || (!!process.env[VAR_COFRE_DE_PRUEBA] && misma(process.env[VAR_COFRE_DE_PRUEBA]!, app.getPath('userData')))

/**
 * ¿Es una NAPIA de prueba? La que no es la instalada, o la que usa otra carpeta de datos que la normal (la portable tiene la
 * suya: no cuenta). Esa no escribe nunca la config de sockseek ni toca el cofre.
 */
export const datosPrestados = (portable: boolean): boolean => !!process.env.NAPIA_USER_DATA || !!process.env.PAILA_PRUEBA || !instalada()
  || (!portable && !misma(app.getPath('userData'), path.join(appDataDe(app), 'NAPIA')))

export interface DepsCuentaNapia {
  /** El sockseek.conf que usa sockseek, exista o no (ajustes.ts). */
  config: () => string | null
  /** La versión del sockseek en uso, **sin preguntarla** (null: no hay sockseek o todavía no se sabe). */
  version: () => string | null
  /** Lo que hay que esperar antes de mirar la cuenta: que se sepa la versión de sockseek. */
  antes?: () => Promise<unknown>
  auto: { leer(): boolean; poner(v: boolean): void }
  info: () => SockseekInfo
}

/** Arma la cuenta y registra sus pedidos. Después, `cuentaLista()`: abrir el cofre, pasar lo viejo a lo nuevo e inventar una si falta. */
export function registerCuenta(d: DepsCuentaNapia): CuentaNapia {
  const archivo = () => path.join(app.getPath('userData'), 'cuenta-soulseek.json')
  const c = cuenta = new CuentaNapia({
    // recién cuando se usa (después de «ready»), no al registrar
    caja: { isAsyncEncryptionAvailable: () => safeStorage.isAsyncEncryptionAvailable(), encryptStringAsync: (texto) => safeStorage.encryptStringAsync(texto), decryptStringAsync: (cifrado) => safeStorage.decryptStringAsync(cifrado) },
    lugar: {
      // «no existe» es null; cualquier otra cosa (sin permiso, a medio escribir, no es lo que se guardó) tira: no cuenta como vacío
      leer: () => {
        let texto: string
        try { texto = fs.readFileSync(archivo(), 'utf8') } catch (e) { if (noEsta(e)) return null; throw e }
        const v: unknown = JSON.parse(texto)
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('la cuenta guardada no se entiende')
        return v as CuentaGuardada
      },
      guardar: (g) => escribirPrivado(archivo(), JSON.stringify(g, null, 2)),
      apartar: () => {
        const de = archivo(), base = de.replace(/\.json$/, '.viejo')
        if (!fs.existsSync(de)) return
        for (let n = 1; n < 100; n++) {
          const libre = `${base}${n > 1 ? `-${n}` : ''}.json`
          if (!fs.existsSync(libre)) { fs.copyFileSync(de, libre, fs.constants.COPYFILE_EXCL); return }
        }
        throw new Error('no se pudo apartar la cuenta guardada')
      },
    },
    conf: {
      leer: () => { const f = d.config(); if (!f) return null; try { return fs.readFileSync(f, 'utf8') } catch (e) { if (noEsta(e)) return null; throw e } },
      // en su lugar (no por renombrado): puede ser un enlace a otro archivo, y es el que lee sockseek
      escribir: (texto) => { const f = d.config(); if (!f) throw new Error('no hay dónde'); escribirPrivado(f, texto, true) },
    },
    auto: d.auto,
    donde: () => {
      const version = d.version(), portable = !!process.env.PORTABLE_EXECUTABLE_DIR
      return { plataforma: process.platform, portable, version, inventar: version !== null && !process.env.NAPIA_SIN_CUENTA_AUTO, prestada: datosPrestados(portable) }
    },
    azar: (n) => randomBytes(n),
  })
  // el cofre solo anda después de «ready» (cofre.ts): todo lo que lo toca espera eso
  alDia = async (usar) => { await d.antes?.().catch(() => {}); await app.whenReady(); await c.alDia(usar) }

  // "Usar otra cuenta": la tuya (o una que inventás), escrita en dos casillas. No vuelve nunca a la pantalla ni se anota en ningún lado.
  pedido('napia:ponerCuenta', async (_e, usuario: string, clave: string, llavero?: boolean) => {
    if (!cuentaValida(usuario) || !cuentaValida(clave)) throw new Error(CUENTA_NO_VALE)
    await app.whenReady()
    await c.poner({ usuario, clave }, false, llavero === true)
    return d.info()
  })
  // "Usar una cuenta aparte, hecha por NAPIA": una nueva al azar, para tener SoulseekQt abierto con la tuya al mismo tiempo
  // (el autor, 08/12). Esa cuenta no comparte música: la pantalla lo avisa.
  pedido('napia:cuentaAparte', async () => {
    await app.whenReady()
    await c.poner(cuentaAlAzar((n) => randomBytes(n)), true)
    return d.info()
  })
  // la pregunta de una sola vez (la cuenta propia que estaba escrita en la config, ¿cifrada o se deja?) y «Reintentar» abrir la guardada;
  // en Mac, pasarla al Llavero o de vuelta al archivo
  pedido('napia:elegirCuenta', async (_e, que: 'cifrar' | 'dejar' | 'reintentar' | 'llavero' | 'archivo') => {
    await app.whenReady()
    const hecho = que === 'llavero' || que === 'archivo' ? await c.mover(que === 'llavero') : await c.responder(que === 'dejar' || que === 'reintentar' ? que : 'cifrar')
    return { info: d.info(), hecho }
  })
  return c
}
