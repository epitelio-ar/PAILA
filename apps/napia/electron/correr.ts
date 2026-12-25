// Correr sockseek desde NAPIA (lo usa ipc.ts): el proceso (o, solo para ver la pantalla sin Soulseek, el sockseek de mentira de
// los tests). Cada corrida se vigila: una fuente muy lenta no frena la lista
// (core/sockseek/lentitud.ts; con NAPIA_LENTO_ESCALA=0.05, los tiempos son más cortos, para la prueba con el sockseek de mentira),
// y lo que ya suena trucho en un pedazo mientras baja tampoco (core/sockseek/muestra.ts).
// Con el sockseek de NAPIA 3.1.0-napia.6 (con la clave de la sesión), cada corrida va por una sola conexión a Soulseek que queda prendida
// (core/sockseek/servidor.ts); si el servidor no arranca, lo echan o se cae, la corrida va como siempre (un sockseek propio).
// La cuenta de Soulseek que guarda NAPIA (cuenta.ts) va por el ambiente del sockseek que entra: el servidor o la corrida suelta;
// nunca en los argumentos (que se anotan y se ven en «Ver detalle») ni en el cliente `--remote`. Antes de lanzar cualquiera de
// los dos se espera a que la cuenta esté abierta (`cuentaAbierta`: si el cofre no contesta, no se lanza): el servidor se prende solo por `urlServidor`.
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { SockseekRun, type RunSpec } from '@paila/core/sockseek/run'
import { ServidorSockseek, sinComandos, type EstadoServidor, type Motor } from '@paila/core/sockseek/servidor'
import { aceptaConexion, aceptaVentana } from '@paila/core/sockseek/config'
import { RegistroFlujo } from '@paila/core/sockseek/registro-flujo'
import { problemOf } from '@paila/core/sockseek/progress'
import { LENTITUD, escalar, vigilar } from '@paila/core/sockseek/lentitud'
import { escalarAtasco } from '@paila/core/sockseek/relevo'
import { VigiaMuestras, sacarMuestra } from '@paila/core/sockseek/muestra'
import type { ControlCalidad } from '@paila/core/sockseek/control'
import type { Revisor } from './calidad'
import type { Pedido } from '@paila/shared/napia'
import type { Row } from '@paila/core/sockseek/progress'
import { T } from './ipc.textos'
import { alBajar, compartirArgs, huellaCompartir } from './compartir'
import { ambienteConCuenta, cuentaAbierta, cuentaDelMotor } from './cuenta'

/** Partir NAPIA_EXTRA_ARGS (solo para probar, por ejemplo con --mock-files-dir) respetando las comillas. */
export const extraArgs = () => [...(process.env.NAPIA_EXTRA_ARGS ?? '').matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2])

/** Cuándo una fuente es muy lenta (core/sockseek/lentitud.ts). */
export const lentitud = () => escalar(LENTITUD, Number(process.env.NAPIA_LENTO_ESCALA) || 1)

/** Cuánto se espera un atasco antes de relanzar (core/sockseek/relevo.ts): los minutos elegidos, con la misma escala. */
export const atasco = (min: number) => escalarAtasco({ espera: min * 60_000 }, Number(process.env.NAPIA_LENTO_ESCALA) || 1)

/** Un pedazo de cada tema mientras baja, con la revisión de siempre (`carpeta`: donde sockseek deja los pedazos de esa corrida). */
export const muestrasDe = (carpeta: string, ffmpeg: string | null, revisor: Revisor, pedido: Pedido) => (ffmpeg && revisor.revisar
  ? new VigiaMuestras({ carpeta, sacar: (f, ext) => sacarMuestra(ffmpeg, f, ext), revisar: (f) => revisor.revisar!(f, pedido).catch(() => null) }) : null)

/**
 * Vigila una corrida: si lo único que queda son fuentes muy lentas o temas que ya suenan truchos en el pedazo, los anota (como
 * lentos o como truchos por la muestra) y la corta. `deOtraFuente`: es una vuelta de otra fuente. Devuelve cómo dejar de vigilar.
 */
export const vigilarCorrida = (r: SockseekRun, control: ControlCalidad, deOtraFuente: boolean, anotar: (l: string) => void, onCambio: () => void, muestras: VigiaMuestras | null) =>
  vigilar(() => r.progress.tracks, (ts) => {
    const lentas: string[] = [], truchas: string[] = []
    for (const t of ts) {
      const m = muestras?.trucha(t)
      if (m) { control.porMuestra(t, m, deOtraFuente); truchas.push(t.title) } else { control.lenta(t, deOtraFuente); lentas.push(t.title) }
    }
    if (lentas.length) anotar(T.lentas(lentas))
    if (truchas.length) anotar(T.truchasMuestra(truchas))
    onCambio()
  }, (ls) => r.cortar(ls), lentitud(), muestras ?? undefined)

let servidor: ServidorSockseek | null = null
/** ¿La conexión única se queda prendida aunque no haya trabajos? (compartir: segundo-plano.ts). */
let fijo: () => boolean = () => false
export const mantenerPrendida = (f: () => boolean) => { fijo = f }
/** Las corridas que van por el servidor: si lo echan (la misma cuenta en otro programa) o no lo dejan entrar, lo dicen igual que sin servidor. */
const remotas = new Set<{ r: SockseekRun; onChange: () => void }>()
const avisos = new Set<(e: EstadoServidor, renglon?: string) => void>([(e, renglon) => {
  // «roto»: Soulseek no aceptó la cuenta o no contesta; el cliente solo ve que el servidor se apagó («Connection refused»)
  const problema = e === 'echado' ? problemOf('kicked from server') : e === 'roto' && renglon ? problemOf(renglon) : null
  if (problema) for (const x of remotas) { x.r.progress.problem = problema; x.onChange() }
}])
/** La conexión única (se crea al primer uso; al cerrar NAPIA se cierra con ella). `alCambiar`: para avisarle a la pantalla. */
export function servidorSockseek(alCambiar?: (e: EstadoServidor) => void): ServidorSockseek {
  if (alCambiar) avisos.add(alCambiar)
  if (!servidor) {
    servidor = new ServidorSockseek({ carpeta: app.getPath('userData'), fijo: () => fijo(), avisar: (e, renglon) => { for (const f of avisos) f(e, renglon) } })
    app.on('will-quit', () => servidor?.cerrarYa())
  }
  return servidor
}

/** ¿Va por la conexión única? El sockseek de NAPIA 3.1.0-napia.6 o más nuevo (con la clave de la sesión), y el servidor no quedó afuera en esta sesión. */
export const conConexionUnica = (version: string | null) => aceptaConexion(version) && !process.env.NAPIA_SOCKSEEK_FALSO
  && process.env.NAPIA_SIN_SERVIDOR !== '1' && !['echado', 'roto'].includes(servidorSockseek().estado)

/**
 * Dónde anota sockseek cada búsqueda para contar las de los últimos 220 s, también de una corrida a la otra (--search-ledger,
 * 3.1.0-napia.11): null si ese sockseek no lo entiende (ahí NAPIA espera el cupo él mismo: presupuesto.ts).
 */
export const ventanaDe = (version: string | null): string | undefined =>
  aceptaVentana(version) ? path.join(app.getPath('userData'), 'busquedas-soulseek.txt') : undefined

/**
 * El registro del flujo de una lista (core/sockseek/registro-flujo.ts), en <datos de NAPIA>/registro-bajadas; anota también lo que
 * trajo la carpeta entera, si se intentó antes de la lista.
 */
export function registroDe(lista: string, carpeta?: { llegaron: number; truchos: number; de: number } | null): RegistroFlujo {
  const r = new RegistroFlujo(path.join(app.getPath('userData'), 'registro-bajadas'), lista)
  if (carpeta) r.napia('carpetaEntera', { llegaron: carpeta.llegaron, truchos: carpeta.truchos, de: carpeta.de })
  return r
}

/** Lo que fija el servidor al arrancar: el puerto, cuánto a la vez y cuándo cambió la config de sockseek. La cuenta la suma `urlServidor`. */
export function motorDe(exe: string, config: string | null, m: Omit<Motor, 'exe' | 'extra' | 'config' | 'cuenta'> & { version?: string | null } = {}): Motor {
  const { version, ...resto } = m
  // compartir (compartir.ts): lo fija el servidor al arrancar; si cambia, se vuelve a prender con lo nuevo
  const ventana = ventanaDe(version ?? null)
  const motor: Motor = { exe, ...resto, extra: [...extraArgs(), ...compartirArgs(version ?? null), ...(ventana ? ['--search-ledger', ventana] : [])], config: cambioDe(config), fuera: huellaCompartir(version ?? null) }
  configDe.set(motor, config)
  return motor
}
const cambioDe = (config: string | null): number | null => { try { return config ? fs.statSync(config).mtimeMs : null } catch { return null } }
/** La config de cada motor: su fecha se vuelve a mirar después de esperar la cuenta (al abrirla, NAPIA puede sacarle la contraseña). */
const configDe = new WeakMap<Motor, string | null>()

/**
 * Prende (o reutiliza) la conexión única y da su dirección. El único camino para prenderla: espera a que la cuenta esté abierta
 * y recién ahí le suma al motor la que guarda NAPIA (antes, arrancando en la bandeja, el servidor salía sin cuenta). `m` puede ser
 * una función: el motor se arma después de esa espera, con el servidor como esté entonces (null: no se prende nada). `esperado`:
 * no espera a que el servidor se libere; con trabajos andando lo deja como está (servidor.ts).
 */
export async function urlServidor(m: Motor | (() => Motor | null), esperado = false): Promise<string | null> {
  await cuentaAbierta()
  const motor = typeof m === 'function' ? m() : m
  return motor && servidorSockseek().url({ ...motor, ...(configDe.has(motor) ? { config: cambioDe(configDe.get(motor) ?? null) } : {}), cuenta: cuentaDelMotor() }, esperado)
}

/**
 * Rearma la conexión prendida con otra lista de lo privado (privadas.ts), sin esperar a que se libere: con trabajos andando la deja
 * como está. Va por `urlServidor`, como todo lo que la prende: espera la cuenta y la lleva; si después de esa espera ya no hay
 * servidor prendido, no prende ninguno.
 */
export const rearmarServidor = (fuera: string) => urlServidor(() => { const p = servidorSockseek().prendido; return p && { ...p.motor, fuera } }, true)

/** Un sockseek suelto (entra a Soulseek él mismo): con la cuenta ya abierta, en su ambiente. */
async function suelto(command: string, args: string[], base?: NodeJS.ProcessEnv): Promise<RunSpec> {
  await cuentaAbierta()
  return { command, args, cwd: app.getPath('userData'), env: ambienteConCuenta(base) }
}

/** Con la conexión única: esperar el servidor y mandarle el trabajo; si no hay servidor, la forma de siempre. */
async function porServidor(exe: string, args: string[], motor: Motor, alTerminar: (f: () => void) => void): Promise<RunSpec> {
  const base = await urlServidor(motor)
  if (!base) return suelto(exe, args)
  const t = servidorSockseek().trabajo(base)
  alTerminar(t.terminado)
  // con la clave de esta sesión y sin opciones que corran comandos (revisión del 13/12, M1)
  return { command: exe, args: [...t.args, ...sinComandos(args)], cwd: app.getPath('userData'), env: t.env, cancelarAntes: t.cancelar, tema: t.tema }
}

/** Corre sockseek (o, solo para ver la pantalla sin Soulseek, NAPIA_SOCKSEEK_FALSO=tests/fixtures/sockseek-falso.mjs con sus FALSO_…). */
let andando = 0
/** Hay un sockseek de NAPIA corriendo (bajando): otro con la misma cuenta lo sacaría de Soulseek (red.ts). */
export const sockseekAndando = () => andando > 0

/** `servidor`: la versión de sockseek y lo que fija el servidor, para ir por la conexión única cuando se puede. */
export const correr = (exe: string, args: string[], rows: Row[], onChange: () => void, srv?: { version: string | null; motor: Motor }) => {
  const falso = process.env.NAPIA_SOCKSEEK_FALSO
  let terminado = () => {}
  const r: SockseekRun = new SockseekRun(falso
    ? suelto(process.execPath, [falso, ...args], { ...process.env, ELECTRON_RUN_AS_NODE: '1' })
    : srv && conConexionUnica(srv.version) ? porServidor(exe, args, srv.motor, (f) => { terminado = f; remotas.add(yo) }) : suelto(exe, args), rows, onChange)
  const yo = { r, onChange }
  andando++
  alBajar(true)
  void r.done.finally(() => { andando--; remotas.delete(yo); terminado(); if (!andando) alBajar(false) })
  return r
}
