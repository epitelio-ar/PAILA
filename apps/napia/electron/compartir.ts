// NAPIA: «Compartir en Soulseek» en la máquina (la regla y los argumentos son de core/sockseek/compartir.ts). Guarda la carpeta y
// los límites en napia.json, cuenta cuántos temas hay para la pantalla, arma lo que se le pasa al servidor de sockseek (correr.ts,
// motorDe: si cambia, el servidor se vuelve a prender con lo nuevo en el próximo trabajo) y, si se eligió, deja el archivo de pausa
// mientras NAPIA baja (las subidas esperan). Nunca una carpeta de trabajo de PAILA, la raíz de un disco ni una de datos. El historial
// de lo que se llevaron y la lista entera de lo compartido (D215) están en compartidos.ts: de ahí salen la cuenta y la leída del registro.
import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, dialog } from 'electron'
import { appDataDe } from '@paila/shared/appdata'
import { textos } from '@paila/shared/idioma'
import { pailaDbCandidates } from '@paila/core/sockseek/paila'
import { armarVista } from '@paila/core/sockseek/compartido-vista'
import { argsCompartir, compartirDe, faltaAplicar, noSePuedeCompartir, subidasDeLaSemana, type Compartir } from '@paila/core/sockseek/compartir'
import { aceptaCompartir, aceptaExcluir } from '@paila/core/sockseek/config'
import { indiceDeSockseek } from '@paila/core/sockseek/compartido-reglas'
import type { EstadoCompartir, VistaCompartido } from '@paila/shared/napia'
import type { Ajustes } from './ajustes'
import { pedido } from './pedidos'
import { servidorSockseek } from './correr'
import { crearLista, registerCompartidos, registroLeido, type Contexto } from './compartidos'
import { escribirFuera, fueraDelServidor, huellaFuera, pendienteAhora, privadas, privadoPendiente, vigilarPrivadas } from './privadas'

const T = textos({ elegir: { es: 'Elegí la carpeta para compartir', en: 'Choose the folder to share' } })

type Guardado = { compartir?: Partial<Compartir> }
let leer: () => Compartir = () => compartirDe(null)

/** Las carpetas de datos de NAPIA y de PAILA (la cuenta, la base): nunca se comparten ni lo que las contiene. */
const datos = () => [app.getPath('userData'), ...pailaDbCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, process.env.PAILA_USER_DATA).map((f) => path.dirname(f))]
const pausa = () => path.join(app.getPath('userData'), 'compartir-pausa')
/** Cada subida terminada (lo anota sockseek: fecha, tamaño y tema, nunca quién se lo bajó). */
const registro = () => path.join(app.getPath('userData'), 'compartir-subidas.log')
/** El registro del servidor de sockseek (core/sockseek/servidor.ts): ahí están los «Upload queued / finished». */
const registroServidor = () => path.join(app.getPath('userData'), 'sockseek-servidor.log')
/** El registro del servidor habla de ahora solo si el servidor está prendido: si no, es de la vez anterior (quedaba «subiendo» un día entero). */
const servidorPrendido = () => !['apagado', 'echado', 'roto'].includes(servidorSockseek().estado)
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

/** Cuántos temas se compartieron esta semana (los últimos 7 días). El registro no se achica nunca por antigüedad (D215: el historial es completo). */
const semana = (): number => subidasDeLaSemana(registroLeido(registro()).subidas, Date.now()).temas

/** Lo que se le pasa al servidor de sockseek (correr.ts, motorDe). */
export const compartirArgs = (version: string | null) => argsCompartir(leer(), pausa(), version, datos(), registro(), escribirFuera())

/** La huella de lo privado para el motor (correr.ts): solo si se comparte con un sockseek que entiende la lista (lo lee al prender). */
export const huellaCompartir = (version: string | null) => (leer().carpeta && aceptaExcluir(version) ? huellaFuera() : null)

/** NAPIA empezó o terminó de bajar: con «pausar al bajar», las subidas esperan mientras baja. También esperan si hay privados nuevos (privadas.ts). */
let bajandoAhora = false
export function alBajar(bajando: boolean) {
  bajandoAhora = bajando
  try {
    if ((bajando && leer().pausarAlBajar) || privadoPendiente()) fs.writeFileSync(pausa(), '')
    else fs.rmSync(pausa(), { force: true })
  } catch { /* sin permiso: sigue compartiendo */ }
}


export function registerCompartir({ win, load, cambiar, version }: Ajustes & { win: () => BrowserWindow | null; version: () => string | null }) {
  leer = () => compartirDe((load() as Guardado).compartir)
  const guardar = (c: Partial<Compartir>) => cambiar({ compartir: c })
  dejarDeCompartirYa = () => { guardar({ carpeta: null, alPrender: false }); alBajar(bajandoAhora) }
  // lo que comparte sockseek ahora, con sus mismas reglas (compartido-reglas.ts): la cuenta de temas y la lista entera salen de ahí
  const contexto = (conSoulseek = false): Contexto => {
    const c = leer(), v = version(), completas = aceptaExcluir(v), ahora = completas ? privadas() : []
    const prendido = servidorPrendido()
    // con el servidor prendido, lo privado que recibió él (lo lee solo al prender); si no, lo de ahora (lo que va a recibir)
    const delServidor = completas && prendido ? fueraDelServidor() : undefined
    const fueraYa = delServidor !== undefined ? delServidor : ahora
    const nada = !c.carpeta ? null : !aceptaCompartir(v) ? 'no-sabe' : noSePuedeCompartir(c.carpeta, datos()) ? 'no-se-puede' : !fueraYa ? 'sin-base' : null
    const reg = conSoulseek && prendido ? leerTexto(registroServidor()) : null
    return { carpeta: c.carpeta, existe: !c.carpeta || fs.existsSync(c.carpeta), nada, reglas: { completas, fuera: fueraYa }, prendido, soulseek: reg ? indiceDeSockseek(reg) : null, pendiente: c.carpeta && completas ? pendienteAhora(ahora) : null }
  }
  const lista = crearLista(() => contexto(true))
  // lo privado nuevo deja de compartirse solo, con o sin ventana (privadas.ts)
  vigilarPrivadas(() => alBajar(bajandoAhora))
  /** Lo que cambia solo, sin leer nada: la conexión, y si ya vale lo guardado. */
  const ahora = (c: Compartir) => ({ conectada: servidorSockseek().estado === 'listo', porAplicar: faltaAplicar(servidorSockseek().prendido?.motor.extra, c) })
  /** Lo último que se contestó entero, para contestar un cambio de límites sin volver a mirar todo. */
  let ultimo: EstadoCompartir | null = null
  const estado = async (): Promise<EstadoCompartir> => {
    const c = leer(), x = contexto()
    return ultimo = { ...c, temas: await lista.temas(x), nada: x.nada, ...ahora(c), existe: !c.carpeta || fs.existsSync(c.carpeta), puede: aceptaCompartir(version()), problema: null, semana: semana(), privadas: c.carpeta ? (privadas() ?? []).length : 0 }
  }
  pedido('napia:compartir', estado)
  // solo lectura: la carpeta, lo que ya sockseek anotó y los renglones del servidor (compartido-vista.ts)
  vistaCompartidoYa = async () => {
    const e = await estado()
    return armarVista({ carpeta: e.carpeta, temas: e.temas, existe: e.existe, subidas: registroLeido(registro()).subidas, registro: servidorPrendido() ? leerTexto(registroServidor()) : null, ahora: Date.now() })
  }
  pedido('napia:vistaCompartido', () => vistaCompartidoYa())
  registerCompartidos({ registro, lista })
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
  pedido('napia:dejarDeCompartir', () => { guardar({ carpeta: null, alPrender: false }); alBajar(bajandoAhora); cambio(); return estado() })
  // los límites (E208, 23/12: la ventana se trababa «cada vez»): cada cambio volvía a leer la base de PAILA, el disco compartido y el
  // registro, y a escribir el arranque con Windows. Ahora guarda (si algo cambió) y contesta con lo que ya sabe; lo del segundo plano,
  // solo si cambió «al prender la compu».
  pedido('napia:ajustarCompartir', (_e, c: Partial<Pick<Compartir, 'subidas' | 'velocidadKib' | 'pausarAlBajar' | 'alPrender'>>) => {
    const antes = leer(), nuevo = compartirDe({ ...antes, ...c })
    if (JSON.stringify(nuevo) !== JSON.stringify(antes)) guardar(Object.fromEntries(Object.entries(nuevo).filter(([k]) => k in c)))
    if (nuevo.pausarAlBajar !== antes.pausarAlBajar) alBajar(bajandoAhora)
    if (nuevo.alPrender !== antes.alPrender) cambio()
    return ultimo?.carpeta === nuevo.carpeta ? ultimo = { ...ultimo, ...nuevo, ...ahora(nuevo), problema: null } : estado()
  })
}
