// NAPIA, «Ver qué hay en la red» (DECISIONES 12/12 L y 13/12): corre sockseek solo para buscar (no baja nada) y le devuelve a la
// pantalla el resumen. El orden de las consultas (de a una, nunca mientras NAPIA baja, la pausa entre una y otra, las 34 búsquedas
// de Soulseek, lo que ya se miró) es de core/sockseek/enlared.ts (ColaRed); acá va lo que toca la máquina: el sockseek de la
// configuración, si hay cuenta, matar el proceso al cancelar y avisarle a la pantalla en qué anda.
// Devuelve el presupuesto de búsquedas, que es el mismo de las bajadas (ipc.ts): una consulta le descuenta una a la bajada que sigue.
// Con la conexión única (correr.ts, core/sockseek/servidor.ts) la consulta va por el mismo servidor que baja: se puede mirar
// mientras NAPIA baja, y el servidor cuenta las 34 búsquedas de todo junto. Sin ella, como antes: nunca mientras baja.
// Solo para probar y sacar capturas: NAPIA_RED_GRABADA apunta a una carpeta de respuestas de sockseek (`<lo buscado>.json`; la
// primera vez pregunta de verdad y la guarda, después usa la guardada y no entra a Soulseek), y NAPIA_RED_PRUEBA hace de cuenta
// que NAPIA está bajando (`bajando`), que la red tarda (`lento`) o deja la pausa entre consultas (`pausa`).
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { app, BrowserWindow } from 'electron'
import { argsRed, ColaRed } from '@paila/core/sockseek/enlared'
import { Presupuesto } from '@paila/core/sockseek/presupuesto'
import { killTree } from '@paila/core/sockseek/run'
import { sinComandos } from '@paila/core/sockseek/servidor'
import { elegirMirado, enlaceDe, nombreDe } from '@paila/core/sockseek/mirado'
import type { Pedido, SockseekInfo } from '@paila/shared/napia'
import { conConexionUnica, extraArgs, motorDe, servidorSockseek, sockseekAndando, urlServidor, ventanaDe } from './correr'
import { pedido } from './pedidos'
import { ambienteConCuenta, cuentaAbierta } from './cuenta'

const TOPE = 45_000
const archivo = (texto: string) => `${texto.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}.json`

const dormir = (ms: number, corte: AbortSignal) => new Promise<void>((listo, falla) => {
  const fin = () => { clearTimeout(reloj); falla(new Error('cortada')) }
  const reloj = setTimeout(() => { corte.removeEventListener('abort', fin); listo() }, ms)
  corte.addEventListener('abort', fin, { once: true })
})

/** La búsqueda también se anota en el registro de sockseek (--search-ledger), así la cuenta la bajada que sigue. */
const ledger = (v: string | null) => { const f = ventanaDe(v); return f ? ['--search-ledger', f] : [] }

async function correr(i: SockseekInfo, exe: string, texto: string, corte: AbortSignal): Promise<string> {
  let base: string | null = null
  // sin servidor entra solo: con la cuenta ya abierta. Si el cofre no contestó, no se lanza nada: como si no hubiera respuesta
  try { base = conConexionUnica(i.version) ? await urlServidor(motorDe(exe, i.config, { version: i.version })) : null; if (!base) await cuentaAbierta() } catch { return '' }
  const t = base ? servidorSockseek().trabajo(base) : null
  if (corte.aborted) { t?.terminado(); return '' }
  return new Promise((listo) => {
    // por el servidor: con la clave de esta sesión (en el ambiente) y sin opciones que corran comandos (revisión del 13/12, M1);
    // sin servidor, este sockseek entra solo: lleva la cuenta que guarda NAPIA, también por el ambiente (cuenta.ts)
    const p = spawn(exe, [...(t?.args ?? []), ...(t ? sinComandos(argsRed(texto, !!i.repite)) : argsRed(texto, !!i.repite)), ...extraArgs(), ...ledger(i.version)], { cwd: app.getPath('userData'), env: t?.env ?? ambienteConCuenta(), windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    let salida = ''
    const matar = () => { void (t ? Promise.race([t.cancelar(), new Promise((r) => setTimeout(r, 5_000))]) : Promise.resolve()).then(() => { if (p.pid) killTree(p.pid) }) }
    const reloj = setTimeout(matar, TOPE)
    const fin = (s: string) => { clearTimeout(reloj); corte.removeEventListener('abort', matar); t?.terminado(); listo(s) }
    corte.addEventListener('abort', matar, { once: true })
    p.stdout.setEncoding('utf8').on('data', (d: string) => { salida += d })
    p.on('error', () => fin(''))
    p.on('close', () => fin(salida))
  })
}

let colaRed: ColaRed | null = null
/** La fila de consultas, para «Elegir cuál» (elegir.ts). */
export const colaDeLaRed = () => colaRed

/** «Bajar lo ya mirado» (core/sockseek/mirado.ts): el archivo de lo que se miró hace menos de 10 minutos, con la calidad pedida. */
export function miradoPara(t: { artist: string; title: string }, p: Pedido) {
  const { calidad, notaMinima } = typeof p === 'string' ? { calidad: p, notaMinima: null } : p
  const c = colaRed && elegirMirado(colaRed.candidatos(t.artist ? `${t.artist} - ${t.title}` : t.title), calidad, notaMinima)
  return c ? { enlace: enlaceDe(c), nombre: nombreDe(c) } : null
}

export function registerRed(info: () => SockseekInfo): Presupuesto {
  const presupuesto = new Presupuesto(), prueba = process.env.NAPIA_RED_PRUEBA
  const cola = colaRed = new ColaRed({
    ahora: () => Date.now(), dormir, presupuesto,
    estado: () => {
      const i = info()
      return !i.exe ? 'sinSockseek' : !(i.hasUser && i.hasPass) ? 'sinCuenta' : (sockseekAndando() && !conConexionUnica(i.version)) || prueba === 'bajando' ? 'bajando' : 'listo'
    },
    avisar: (texto, fase) => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('napia:red', texto, fase) },
    correr: async (texto, corte) => {
      const grabada = process.env.NAPIA_RED_GRABADA ? path.join(process.env.NAPIA_RED_GRABADA, archivo(texto)) : null
      if (prueba === 'lento') await dormir(120_000, corte)
      if (grabada && fs.existsSync(grabada)) return fs.readFileSync(grabada, 'utf8')
      const i = info()
      const salida = i.exe ? await correr(i, i.exe, texto, corte) : ''
      if (grabada && salida.includes('[')) fs.writeFileSync(grabada, salida)
      return salida
    },
    // con respuestas guardadas no se entra a Soulseek: no hace falta la pausa
    entre: process.env.NAPIA_RED_GRABADA && prueba !== 'pausa' ? 0 : undefined,
  })
  pedido('napia:enLaRed', (_e, texto: string, o?: { deNuevo?: boolean; esperarBajada?: boolean }) => cola.ver(String(texto).trim().slice(0, 200), { deNuevo: !!o?.deNuevo, esperarBajada: !!o?.esperarBajada }))
  pedido('napia:cancelarRed', (_e, texto: string) => { cola.cancelar(String(texto).trim().slice(0, 200)) })
  app.on('before-quit', () => cola.cancelarTodo())
  return presupuesto
}
