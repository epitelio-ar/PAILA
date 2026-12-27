// Varias fotos de PAILA o NAPIA abriendo la app UNA sola vez, con pasos entre una y otra: `npm run captura -- --guion pasos.mjs
// --salida <carpeta>` (scripts/captura.mjs le pasa la posta a este archivo). Abre la app compilada oculta (antes: `npm run build`)
// con scripts/conducir.ts, como `npm run capturas` y el recorrido: la maneja desde afuera, así que la app que usa la gente no lleva
// nada para esto. El guion es un archivo que exporta la lista de pasos; cada paso sigue donde quedó el anterior:
//
//   export default [
//     { foto: 'inicio', pantalla: 'Inicio' },
//     { foto: 'ordenar', pantalla: 'Ordenar todo', espera: 3000 },
//     { foto: 'ordenar-borrar', js: "await tildar('Borrar definitivo')" },
//   ]
//
//   foto      nombre del archivo (<carpeta>/<foto>.png). Sin `foto`, el paso se hace y no se fotografía.
//   pantalla  a dónde ir antes (el renglón de la barra, o lo que se escribe en Ctrl+K).
//   js        qué hacer en la pantalla, con los mismos helpers que `--js` (cabecera de captura.mjs).
//   espera    cuánto esperar antes de la foto, además de que la pantalla se quede quieta (1500 ms de fábrica, o `--espera`).
//   cabina    con alto contraste, desde ese paso.
//
// Opciones, las de una sola foto: --napia, --datos, --tamano, --cabina, --escala, --arg, --escribir y --limite (acá, segundos por
// paso: 120 de fábrica). La seguridad también: copia de la base, solo mirar (PAILA_SOLO_LECTURA) salvo --escribir, carpeta de datos
// aparte (nunca la de verdad; --escribir exige --datos), sin escanear al abrir y sin salir a buscar en internet al abrir Ordenar (lo
// anota en los datos que se le pasen). NAPIA, también la que abra PAILA, sale oculta y con un sockseek de mentira: un guion que aprieta
// Bajar no llega a Soulseek (para otro, poner NAPIA_SOCKSEEK_FALSO). Si un paso falla o se cuelga, dice cuál y termina con error; las
// fotos de antes quedan. Al terminar, la app no se cierra: se mata, con lo que haya abierto. Cerrándola, con una bajada o un trabajo en
// marcha preguntaría en la pantalla de quien está usando la PC. Con --escribir, que el último paso espere a que lo suyo termine.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { abrirApp, puertoLibre } from './conducir'
import { ambienteCaptura, copiaDeLaBase, guion, leerArgs, revisarFrenos, slug, type OpcionesCaptura } from './captura.mjs'
import { quieta } from './capturas'
import { frenarInternet } from './recorrido-controles'
import { esElCorrido } from './corrido.mjs'

export interface Paso { foto?: string; pantalla?: string; js?: string; espera?: number; cabina?: boolean }
export interface OpcionesVarias extends Omit<OpcionesCaptura, 'pantalla' | 'js' | 'salida'> { pasos: unknown; /** La carpeta de las fotos. */ salida: string; /** Solo para los tests. */ abrir?: typeof abrirApp }

const CLAVES = ['foto', 'pantalla', 'js', 'espera', 'cabina']
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const nombrePaso = (p: Paso, i: number) => `paso ${i + 1}${p.foto ? ` («${p.foto}»)` : p.pantalla ? ` (${p.pantalla})` : ''}`

/** Los pasos del guion, controlados antes de abrir nada: un error de tipeo no tiene que costar una apertura. */
export function revisarPasos(v: unknown): Paso[] {
  if (!Array.isArray(v) || !v.length) throw new Error('El guion tiene que exportar una lista de pasos: export default [{ foto: \'inicio\', pantalla: \'Inicio\' }]')
  const vistos = new Set<string>()
  v.forEach((p: Record<string, unknown>, i) => {
    const mal = (que: string) => { throw new Error(`Guion, paso ${i + 1}: ${que}`) }
    if (!p || typeof p !== 'object') mal('no es un paso ({ foto, pantalla, js, espera, cabina })')
    for (const k of Object.keys(p)) if (!CLAVES.includes(k)) mal(`no conozco «${k}» (son: ${CLAVES.join(', ')})`)
    for (const k of ['foto', 'pantalla', 'js']) if (p[k] !== undefined && (typeof p[k] !== 'string' || !p[k])) mal(`«${k}» tiene que ser un texto`)
    if (p.espera !== undefined && !(typeof p.espera === 'number' && p.espera >= 0)) mal('«espera» va en milisegundos')
    if (!p.foto && !p.pantalla && !p.js) mal('no hace nada: le falta foto, pantalla o js')
    if (typeof p.foto !== 'string') return
    if (/[\\/:*?"<>|]|^\.+$/.test(p.foto)) mal(`«${p.foto}» no sirve de nombre de archivo`)
    const clave = p.foto.toLowerCase()
    if (vistos.has(clave)) mal(`la foto «${p.foto}» está repetida: pisaría a la otra`)
    vistos.add(clave)
  })
  return v as Paso[]
}

/** Abre la app una vez, hace los pasos en orden y devuelve los archivos de las fotos. */
export async function capturarVarias(o: OpcionesVarias): Promise<string[]> {
  revisarFrenos(o)
  const pasos = revisarPasos(o.pasos), carpeta = path.resolve(o.salida), limite = o.limite ?? 120_000
  const archivo = (p: Paso) => path.join(carpeta, `${p.foto}.png`)
  fs.mkdirSync(carpeta, { recursive: true })
  // las de una corrida anterior con el mismo nombre se sacan: si esta falla, no tienen que parecer de ahora
  for (const p of pasos) if (p.foto) fs.rmSync(archivo(p), { force: true })
  const datos = o.datos ?? copiaDeLaBase('paila-captura-varias')
  // al abrir Ordenar, PAILA saldría a buscar en internet sola
  if (fs.existsSync(path.join(datos, 'paila.db'))) { try { frenarInternet(datos) } catch { /* una base sin estrenar: no hay qué buscar */ } }
  const env = { PAILA_SIN_ESCANEO_AL_ABRIR: '1', ...ambienteCaptura({ raiz: process.cwd(), datos, napia: o.napia }) }
  let matar: (() => void) | null = null, consola: string[] = []
  const alSalir = () => matar?.(), cortar = () => process.exit(130)
  process.once('exit', alSalir)
  process.once('SIGINT', cortar)
  const hechas: string[] = []
  let donde = 'al abrir la app'
  try {
    const abierta = await (o.abrir ?? abrirApp)(datos, {
      puerto: await puertoLibre(), napia: o.napia, soloLectura: !o.escribir, tamano: o.tamano ?? '1600x1000', env, alNacer: (m) => { matar = m },
      argumentos: [...(o.escala ? [`--force-device-scale-factor=${o.escala}`] : []), ...(o.argumentos ?? [])],
    })
    matar = abierta.matar
    consola = abierta.consola
    const seCerro = abierta.terminado.then(() => { throw new Error('la app se cerró sola') })
    seCerro.catch(() => { /* lo mira cada paso; al terminar bien también pasa por acá */ })
    for (const [i, p] of pasos.entries()) {
      donde = `en el ${nombrePaso(p, i)}`
      const t = Date.now()
      const hacer = async () => {
        await abierta.js(guion({ pantalla: p.pantalla, js: p.js, cabina: p.cabina ?? (i === 0 && o.cabina), estricto: true }), limite)
        await quieta(abierta)
        await espera(p.espera ?? o.espera ?? 1500)
        if (p.foto) { await abierta.captura(archivo(p)); hechas.push(archivo(p)) }
      }
      let reloj: NodeJS.Timeout | undefined
      const tarde = new Promise<never>((_r, no) => { reloj = setTimeout(() => no(new Error(`no terminó en ${limite / 1000} s (--limite)`)), limite) })
      try { await Promise.race([hacer(), tarde, seCerro]) } finally { clearTimeout(reloj) }
      console.log(`  ${p.foto ? `${p.foto}.png` : nombrePaso(p, i)} (${((Date.now() - t) / 1000).toFixed(1)} s)`)
    }
    return hechas
  } catch (e) {
    throw new Error([`Falló ${donde}: ${(e as Error).message}`, `Fotos que salieron antes: ${hechas.length ? hechas.map((f) => path.basename(f)).join(', ') : 'ninguna'}.`, ...consola.filter((l) => /^(ERROR|error:)/.test(l)).slice(-3)].join('\n'), { cause: e })
  } finally {
    if (process.env.CAPTURA_LOG) console.log(consola.join('\n')) // lo que escribió la interfaz, para depurar el guion
    alSalir()
    matar = null
    process.off('exit', alSalir)
    process.off('SIGINT', cortar)
  }
}

/** Corrido por captura.mjs con `--guion`. Las rutas son relativas a donde se escribió el comando. */
async function main() {
  const o = leerArgs(process.argv.slice(2)), desde = process.env.CAPTURA_DESDE ?? process.cwd()
  if (o.pantalla || o.js) throw new Error('Con --guion, la pantalla y el --js van adentro del guion, en cada paso.')
  const archivo = path.resolve(desde, o.guion!), t0 = Date.now()
  const modulo = await import(pathToFileURL(archivo).href) as { default?: unknown }
  const fotos = await capturarVarias({
    ...o, pasos: modulo.default, datos: o.datos && path.resolve(desde, o.datos), argumentos: o.args,
    espera: process.argv.includes('--espera') ? o.espera : undefined,
    salida: path.resolve(desde, o.salida ?? path.join('capturas', slug(path.basename(archivo, path.extname(archivo))))),
  })
  console.log(`Listo: ${fotos.length} fotos en ${((Date.now() - t0) / 1000).toFixed(0)} s, abriendo una sola vez\n${fotos.join('\n')}`)
}

if (esElCorrido(import.meta.filename, 'captura-varias.ts')) await main().catch((e: Error) => { console.error(e.message); process.exit(1) }) // ya: puede quedar una espera del paso que falló
