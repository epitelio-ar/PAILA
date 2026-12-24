// NAPIA, «Qué se llevan de tu carpeta» en la máquina (D215, 20/12/2026). El registro de subidas: se lee una vez y después solo lo
// que se agregó al final (sockseek escribe de a un renglón); se vuelve a leer entero solo si se achicó o cambió el principio, y el
// historial armado se guarda con la leída. La carpeta compartida: se recorre con las mismas reglas que sockseek
// (core/sockseek/compartido-reglas.ts), una vez y de nuevo al apretar Actualizar, cuando sockseek la volvió a leer (su registro
// dice cuándo) o cuando cambia lo privado; un recorrido que no terminó bien (el disco se fue a la mitad) no queda guardado.
// De ahí sale también cuántos temas hay (compartir.ts). La pantalla: apps/napia/ui/src/Compartidos.tsx. Solo lectura.
import fs from 'node:fs'
import { historialDe, leerRegistroSubidas } from '@paila/core/sockseek/compartidos'
import { RUTA_LARGA, ocultoSegun, ocultosDeWindows, quitarOcultos, recorrerCompartido, type Reglas } from '@paila/core/sockseek/compartido-reglas'
import type { Subida } from '@paila/core/sockseek/compartir'
import type { HistorialCompartido, ListaCompartida } from '@paila/shared/napia-compartidos'
import { pedido } from './pedidos'

/** Para no tardar ni llenar la memoria con un disco enorme. */
export const TOPE_TEMAS = 200_000

interface Leido { archivo: string; tam: number; hasta: number; cuando: number; cabeza: string; subidas: Subida[]; rotos: number; historial: HistorialCompartido | null; vale: number }
let leido: Leido | null = null
const cabezaDe = (fd: number) => { const b = Buffer.alloc(64); const n = fs.readSync(fd, b, 0, 64, 0); return b.subarray(0, n).toString('latin1') }

/** El registro de subidas al día, leyendo solo lo nuevo. `hay: false`: no existe todavía. */
export function registroLeido(archivo: string): { hay: boolean; subidas: Subida[]; rotos: number } {
  let fd: number
  try { fd = fs.openSync(archivo, 'r') } catch { leido = null; return { hay: false, subidas: [], rotos: 0 } }
  try {
    const st = fs.fstatSync(fd)
    const cabeza = cabezaDe(fd)
    const igual = leido?.archivo === archivo && leido.cabeza === cabeza.slice(0, leido.cabeza.length)
    // otro archivo, uno que empieza distinto o que se achicó: de nuevo desde el principio
    if (!igual || st.size < leido!.hasta) leido = { archivo, tam: 0, hasta: 0, cuando: 0, cabeza, subidas: [], rotos: 0, historial: null, vale: 0 }
    const l = leido!
    if (st.size > l.hasta) {
      const b = Buffer.alloc(st.size - l.hasta)
      const n = fs.readSync(fd, b, 0, b.length, l.hasta)
      // solo hasta el último renglón entero: el que se está escribiendo queda para la próxima
      const fin = b.subarray(0, n).lastIndexOf(0x0a) + 1
      if (fin > 0) {
        const nuevo = leerRegistroSubidas(b.subarray(0, fin).toString('utf8'))
        for (const s of nuevo.subidas) l.subidas.push(s)
        l.rotos += nuevo.rotos
        l.hasta += fin
        l.historial = null
      }
    }
    l.tam = st.size; l.cuando = st.mtimeMs; l.cabeza = cabeza
    return { hay: true, subidas: l.subidas, rotos: l.rotos }
  } catch { return { hay: false, subidas: [], rotos: 0 } } finally { fs.closeSync(fd) }
}

/** El historial armado, guardado con la leída (se rearma si llegó algo o si ya pasó la hora de una fecha que estaba más adelante). */
export function historialAlDia(archivo: string, ahora = Date.now()): HistorialCompartido {
  const r = registroLeido(archivo)
  if (!r.hay || !leido) return historialDe([], 0, false, ahora)
  if (!leido.historial || ahora > leido.vale) {
    leido.historial = historialDe(r.subidas, r.rotos, true, ahora)
    leido.vale = leido.historial.proxima ?? Infinity
  }
  return leido.historial
}

/** Lo que hace falta saber de ahora para la lista (lo arma compartir.ts). */
export interface Contexto {
  carpeta: string | null
  existe: boolean
  nada: ListaCompartida['nada']
  reglas: Reglas
  prendido: boolean
  /** La última vez que sockseek leyó la carpeta (null: su registro no lo dice o está apagado). */
  soulseek: ListaCompartida['soulseek']
  /** Privados nuevos que el servidor prendido todavía no tomó (privadas.ts). */
  pendiente: ListaCompartida['pendiente']
}
type Listado = Pick<ListaCompartida, 'carpetas' | 'total' | 'tope' | 'ms' | 'leida' | 'ocultosSinMirar' | 'sinLeer'>
const VACIO: Listado = { carpetas: [], total: 0, tope: null, ms: 0, leida: 0, ocultosSinMirar: false, sinLeer: 0 }

/** Recorre la carpeta con las reglas de sockseek, ordenada por nombre. */
export async function listarCarpeta(dir: string, reglas: Reglas, tope = TOPE_TEMAS): Promise<Listado> {
  const t0 = performance.now(), leida = Date.now()
  const windows = process.platform === 'win32'
  // en Windows, preguntarle qué está oculto y recorrer van a la vez; lo oculto se saca al final
  let [ocultos, todo] = await Promise.all([windows ? ocultosDeWindows(dir) : null, recorrerCompartido(dir, reglas, ocultoSegun(windows, null), tope)])
  // con alguna ruta larga, dir no ve lo oculto ahí: se le pregunta a PowerShell (más lento, solo cuando hace falta)
  if (windows && todo.largo >= RUTA_LARGA) ocultos = await ocultosDeWindows(dir, true)
  const r = ocultos ? quitarOcultos(todo, dir, ocultos) : todo
  const comparar = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare
  r.carpetas.sort((a, b) => comparar(a.rel, b.rel))
  for (const c of r.carpetas) c.archivos.sort(comparar)
  return {
    carpetas: r.carpetas.map((c) => ({ donde: c.rel.split(/[\\/]+/).filter(Boolean).join(' › '), archivos: c.archivos })),
    total: r.total, tope: r.cortada ? tope : null, ms: Math.round(performance.now() - t0), leida, ocultosSinMirar: windows && !ocultos, sinLeer: r.sinLeer,
  }
}

/** La lista de lo compartido, guardada mientras siga valiendo. */
export function crearLista(contexto: () => Contexto, listar = listarCarpeta) {
  let guardada: { clave: string; leida: number; p: Promise<Listado> } | null = null
  const listado = (x: Contexto, deNuevo = false): Promise<Listado> | null => {
    if (!x.carpeta) return null
    if (!x.existe || x.nada) return Promise.resolve(VACIO)
    const clave = JSON.stringify([x.carpeta, x.reglas])
    const vieja = !guardada || guardada.clave !== clave || deNuevo || (x.soulseek?.cuando != null && x.soulseek.cuando > guardada.leida)
    if (vieja) {
      const leida = Date.now(), carpeta = x.carpeta
      const p = listar(carpeta, x.reglas).then((l) => {
        // si la carpeta se fue a la mitad, no queda como buena
        if (!fs.existsSync(carpeta) && guardada?.p === p) guardada = null
        return l
      })
      guardada = { clave, leida, p }
    }
    return guardada!.p
  }
  return {
    /** Cuántos temas se comparten (null: no hay carpeta); 0 si por algo no se comparte nada. */
    temas: async (x: Contexto = contexto()) => { const l = listado(x); return l ? (await l).total : null },
    lista: async (deNuevo = false): Promise<ListaCompartida> => {
      const x = contexto()
      const l = listado(x, deNuevo)
      return { carpeta: x.carpeta, existe: x.existe, nada: x.nada, prendido: x.prendido, soulseek: x.soulseek, pendiente: x.pendiente, viejo: !x.reglas.completas, ...(l ? await l : VACIO) }
    },
  }
}

/** Los pedidos de la pantalla (los registra compartir.ts: ipc.ts está en su tope de renglones). */
export function registerCompartidos(o: { registro: () => string; lista: ReturnType<typeof crearLista> }) {
  pedido('napia:historialCompartido', (): HistorialCompartido => historialAlDia(o.registro()))
  pedido('napia:listaCompartida', (_e, deNuevo?: boolean) => o.lista.lista(deNuevo === true))
}
