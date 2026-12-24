// Abrir NAPIA desde PAILA ("Bajar con NAPIA" y, en Mac, el menú de la app): instalada o portable es el mismo programa con
// --napia; en desarrollo, apps/paila (su arranque abre apps/napia/out). Si ya estaba abierta, recibe la lista y la carga.
// Una PAILA de prueba (PAILA_USER_DATA o PAILA_PRUEBA: otra carpeta de datos) nunca abre la NAPIA con los datos de verdad: le pasa
// NAPIA_USER_DATA, dentro de la carpeta de la prueba (`ambienteDeNapia`; la misma cuenta que usa la Bandeja para leerle el
// napia.json: `datosDeNapia`, core/sockseek/paila.ts). La instalada, sin esas variables, queda igual.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { datosDeNapia } from '@paila/core/sockseek/paila'
import { motivo } from '@paila/core/changes.textos'
import { textoNoAbrio } from '@paila/shared/napia-no-abrio'

/**
 * El ambiente de la NAPIA que abre PAILA: el mismo, y si esta PAILA usa otra carpeta de datos (de prueba), NAPIA también: la suya
 * queda adentro de esa (`napia-datos`, como en la prueba con personas: prueba.ts). Si ya viene elegida, se respeta.
 */
export function ambienteDeNapia(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const datos = datosDeNapia(env)
  return datos && datos !== env.NAPIA_USER_DATA ? { ...env, NAPIA_USER_DATA: datos } : env
}

/** La lista de la última vez, si NAPIA no se abrió: la próxima (el «Abrir de nuevo» del aviso, o «Ver NAPIA») va con ella. */
let sinAbrir: string[] | null = null

/** `extra`: lo que se le pasa a NAPIA (por ejemplo, el archivo de la lista). Termina cuando Windows la lanzó; si no pudo, falla y dice por qué. */
export async function abrirNapia(extra: string[] = []): Promise<void> {
  const args = extra.length ? extra : sinAbrir ?? []
  try {
    await lanzar(args)
    if (args[0] === sinAbrir?.[0]) sinAbrir = null // si se abrió con otra lista, la que quedó sin mandar sigue esperando
  } catch (e) {
    sinAbrir = args.length ? args : null
    throw new Error(textoNoAbrio(motivo(e), args.length > 0), { cause: e })
  }
}

function lanzar(args: string[]): Promise<void> {
  const como = { detached: true, stdio: 'ignore' as const, env: ambienteDeNapia() }
  const inicio = app.isPackaged ? [] : [path.join(__dirname, '../..')]
  if (!app.isPackaged && !fs.existsSync(path.join(__dirname, '../../../napia/out/main/main.js'))) throw new Error('NAPIA no está armada (npm run build)')
  return new Promise((listo, falla) => {
    const p = spawn(app.isPackaged ? process.env.PORTABLE_EXECUTABLE_FILE ?? process.execPath : process.execPath, [...inicio, '--napia', ...args], como)
    p.once('spawn', () => listo()); p.once('error', falla) // sin escuchar `error`, una NAPIA que no abría no se lo decía a nadie
    p.unref()
  })
}
