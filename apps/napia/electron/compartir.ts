// NAPIA: «Compartir en Soulseek» en la máquina (la regla y los argumentos son de core/sockseek/compartir.ts). Guarda la carpeta y
// los límites en napia.json, cuenta cuántos temas hay para la pantalla, arma lo que se le pasa al servidor de sockseek (correr.ts,
// motorDe: si cambia, el servidor se vuelve a prender con lo nuevo en el próximo trabajo) y, si se eligió, deja el archivo de pausa
// mientras NAPIA baja (las subidas esperan). Nunca una carpeta de trabajo de PAILA, la raíz de un disco ni una de datos.
import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, dialog } from 'electron'
import { appDataDe } from '@paila/shared/appdata'
import { textos } from '@paila/shared/idioma'
import { pailaDbCandidates } from '@paila/core/sockseek/paila'
import { armarVista } from '@paila/core/sockseek/compartido-vista'
import { argsCompartir, compartirDe, leerSubidas, noSePuedeCompartir, podarSubidas, subidasDeLaSemana, type Compartir } from '@paila/core/sockseek/compartir'
import { aceptaCompartir } from '@paila/core/sockseek/config'
import type { EstadoCompartir, VistaCompartido } from '@paila/shared/napia'
import { pedido } from './pedidos'

const T = textos({ elegir: { es: 'Elegí la carpeta para compartir', en: 'Choose the folder to share' } })
const AUDIO = /\.(mp3|flac|m4a|ogg|opus|wav|aiff?|wma|ape|wv|aac|alac)$/i

type Guardado = { compartir?: Partial<Compartir> } & Record<string, unknown>
let leer: () => Compartir = () => compartirDe(null)

/** Las carpetas de datos de NAPIA y de PAILA (la cuenta, la base): nunca se comparten ni lo que las contiene. */
const datos = () => [app.getPath('userData'), ...pailaDbCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, process.env.PAILA_USER_DATA).map((f) => path.dirname(f))]
const pausa = () => path.join(app.getPath('userData'), 'compartir-pausa')
/** Cada subida terminada (lo anota sockseek: fecha, tamaño y tema, nunca quién se lo bajó). */
const registro = () => path.join(app.getPath('userData'), 'compartir-subidas.log')
/** El registro del servidor de sockseek (core/sockseek/servidor.ts): ahí están los «Upload queued / finished». */
const registroServidor = () => path.join(app.getPath('userData'), 'sockseek-servidor.log')
const leerTexto = (f: string): string | null => { try { return fs.readFileSync(f, 'utf8') } catch { return null } }

/** Lo que se comparte hoy, para el segundo plano (segundo-plano.ts): lo guardado y si la carpeta está. */
export const compartidoAhora = () => ({ c: leer(), existe: !leer().carpeta || fs.existsSync(leer().carpeta!), datos: datos() })
/** Lo que hace el segundo plano cuando cambia lo que se comparte (carpeta, «al prender la compu»): segundo-plano.ts. */
let cambio: () => void = () => {}
export const siCambiaCompartir = (f: () => void) => { cambio = f }
/** «Dejar de compartir» sin pasar por la pantalla (el menú de la bandeja). */
export let dejarDeCompartirYa: () => void = () => {}
/** La vista de lo que se comparte (la pantalla y el menú de la bandeja). */
export let vistaCompartidoYa: () => Promise<VistaCompartido> = async () => armarVista({ carpeta: null, temas: null, existe: true, subidas: null, registro: null, ahora: Date.now() })

/** Cuántos temas se compartieron esta semana (los últimos 7 días); de paso, lo de hace más de 30 días se borra del registro. */
function semana(): number {
  let texto = ''
  try { texto = fs.readFileSync(registro(), 'utf8') } catch { return 0 }
  const ahora = Date.now()
  if (texto.length > 64_000) { const podado = podarSubidas(texto, ahora); if (podado != null) try { fs.writeFileSync(registro(), podado) } catch { /* sigue */ } }
  return subidasDeLaSemana(leerSubidas(texto), ahora).temas
}

/** Lo que se le pasa al servidor de sockseek (correr.ts, motorDe). */
export const compartirArgs = (version: string | null) => argsCompartir(leer(), pausa(), version, datos(), registro())

/** NAPIA empezó o terminó de bajar: con «pausar al bajar», las subidas esperan mientras baja. */
export function alBajar(bajando: boolean) {
  try {
    if (bajando && leer().pausarAlBajar) fs.writeFileSync(pausa(), '')
    else fs.rmSync(pausa(), { force: true })
  } catch { /* sin permiso: sigue compartiendo */ }
}

/** Cuántos temas hay (como sockseek: sin carpetas ocultas ni «PAILA-trabajo»), con tope para no tardar con un disco enorme. */
async function contar(dir: string, tope = 200_000): Promise<number> {
  let n = 0
  const pendientes = [dir]
  while (pendientes.length && n < tope) {
    const d = pendientes.pop()!
    let hijos: fs.Dirent[] = []
    try { hijos = await fs.promises.readdir(d, { withFileTypes: true }) } catch { continue }
    for (const h of hijos) {
      if (h.name.startsWith('.') || h.isSymbolicLink()) continue
      if (h.isDirectory()) { if (h.name.toLowerCase() !== 'paila-trabajo') pendientes.push(path.join(d, h.name)) }
      else if (AUDIO.test(h.name)) n++
    }
  }
  return n
}

export function registerCompartir({ win, load, save, version }: { win: () => BrowserWindow | null; load: () => Guardado; save: (s: Guardado) => void; version: () => string | null }) {
  leer = () => compartirDe(load().compartir)
  const guardar = (c: Partial<Compartir>) => save({ ...load(), compartir: { ...leer(), ...c } })
  dejarDeCompartirYa = () => { guardar({ carpeta: null, alPrender: false }); alBajar(false) }
  let cuenta: { carpeta: string; temas: Promise<number> } | null = null
  const estado = async (): Promise<EstadoCompartir> => {
    const c = leer()
    if (c.carpeta && cuenta?.carpeta !== c.carpeta) cuenta = { carpeta: c.carpeta, temas: contar(c.carpeta) }
    return { ...c, temas: c.carpeta ? await cuenta!.temas : null, existe: !c.carpeta || fs.existsSync(c.carpeta), puede: aceptaCompartir(version()), problema: null, semana: semana() }
  }
  pedido('napia:compartir', estado)
  // solo lectura: la carpeta, lo que ya sockseek anotó y los renglones del servidor (compartido-vista.ts)
  vistaCompartidoYa = async () => {
    const e = await estado()
    return armarVista({ carpeta: e.carpeta, temas: e.temas, existe: e.existe, subidas: leerTexto(registro()), registro: leerTexto(registroServidor()), ahora: Date.now() })
  }
  pedido('napia:vistaCompartido', () => vistaCompartidoYa())
  pedido('napia:elegirCompartir', async (): Promise<EstadoCompartir> => {
    const w = win()
    const o = { title: T.elegir, properties: ['openDirectory' as const] }
    const r = w ? await dialog.showOpenDialog(w, o) : await dialog.showOpenDialog(o)
    if (r.canceled || !r.filePaths[0]) return estado()
    const no = noSePuedeCompartir(r.filePaths[0], datos())
    if (no) return { ...(await estado()), problema: no }
    guardar({ carpeta: r.filePaths[0] })
    cambio()
    return estado()
  })
  pedido('napia:dejarDeCompartir', () => { guardar({ carpeta: null, alPrender: false }); alBajar(false); cambio(); return estado() })
  pedido('napia:ajustarCompartir', (_e, c: Partial<Pick<Compartir, 'subidas' | 'velocidadKib' | 'pausarAlBajar' | 'alPrender'>>) => { guardar(compartirDe({ ...leer(), ...c })); cambio(); return estado() })
}
