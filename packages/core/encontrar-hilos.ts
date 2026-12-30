// Busca música en la compu para la primera pantalla: la carpeta Música y los discos enchufados, a la vez y cada uno en su hilo
// (encontrarworker.ts). Contesta siempre antes del límite: el disco que no terminó vale por lo que alcanzó a contar («más de…») y el que no
// contestó nada se dice cuál es (`sinMirar`). No escribe nada, ni en la base.
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import type { DiscoVisto, LugarConMusica, MusicaEncontrada } from '@paila/shared/musica-encontrada'
import type { Hallazgo } from './encontrar-musica'
import type { RespuestaEncontrar, TareaEncontrar } from './encontrarworker'
import { mountOf } from './volumes'

/** Cuánto se espera en total, cuánto mira cada hilo y cuántos temas cuenta: alcanza para decir «más de 20.000». */
export const LIMITES = { total: 9000, cada: 4500, tope: 20_000 }
/** Cuántos lugares se muestran: una lista larga no ayuda a elegir. */
const A_LA_VISTA = 4

/** Arranca un hilo; devuelve cómo cortarlo. */
export type Arrancar = (t: TareaEncontrar, alContestar: (r: RespuestaEncontrar) => void) => () => void

/** `script`: el hilo ya armado (out/main/encontrar-worker.js). */
export const enHilo = (script: string): Arrancar => (t, alContestar) => {
  const w = new Worker(script, { workerData: t })
  w.on('message', alContestar)
  w.on('error', (e) => alContestar({ fin: true, error: e.message }))
  w.unref()
  return () => { void w.terminate() }
}

export interface DondeBuscar {
  /** La carpeta Música del sistema; null: no se mira. */
  musica: string | null
  /** false: ningún disco (la prueba con personas usa solo su carpeta). Una lista: esos, sin preguntarle al sistema (capturas con música inventada). */
  discos: boolean | DiscoVisto[]
  /** Las carpetas que ya son de la biblioteca: no se vuelven a proponer. */
  yaEstan?: string[]
  /** El disco donde está el sistema. */
  sistema?: string
}

const llave = (p: string) => { const r = path.resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r }
const adentro = (de: string, p: string) => { const r = path.relative(llave(de), llave(p)); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)) }

export function encontrarMusica(d: DondeBuscar, arrancar: Arrancar, limites = LIMITES): Promise<MusicaEncontrada> {
  const empezo = Date.now(), yaEstan = d.yaEstan ?? []
  const musica = d.musica && !yaEstan.some((r) => adentro(r, d.musica!)) ? d.musica : null
  return new Promise((listo) => {
    const cortes: (() => void)[] = []
    /** Lo último que dijo cada lugar; `null`: todavía nada. */
    const dicho = new Map<string, { disco: DiscoVisto | null; hallazgos: Hallazgo[] | null }>()
    let andando = 0, discosVistos = !d.discos, cerrado = false

    const cerrar = () => {
      if (cerrado) return
      cerrado = true; clearTimeout(reloj)
      for (const c of cortes) c()
      const lugares: LugarConMusica[] = [], sinMirar: string[] = []
      for (const [ruta, { disco, hallazgos }] of dicho) {
        if (!hallazgos) { sinMirar.push(ruta); continue }
        for (const h of hallazgos) lugares.push({ ...h, disco, tipo: !disco ? 'musica' : llave(h.ruta) === llave(disco.ruta) ? 'disco' : 'carpeta' })
      }
      // la carpeta Música primero; después los discos, el que más tiene arriba y lo que copió Rekordbox al final
      const peso = (l: LugarConMusica) => (l.disco ? (l.rekordbox ? 2 : 1) : 0)
      lugares.sort((a, b) => peso(a) - peso(b) || b.temas - a.temas)
      listo({ lugares: lugares.slice(0, A_LA_VISTA), hayMas: lugares.length > A_LA_VISTA, sinMirar, discosVistos })
    }
    const lanzar = (t: TareaEncontrar, alContestar: (r: RespuestaEncontrar) => void) => {
      andando++
      let termino = false
      const fin = () => { if (!termino) { termino = true; if (!--andando) cerrar() } }
      cortes.push(arrancar(t, (r) => { if (cerrado || termino) return; alContestar(r); if (r.fin) fin() }))
    }
    const mirar = (ruta: string, disco: DiscoVisto | null) => {
      const lugar = { disco, hallazgos: null as Hallazgo[] | null }
      dicho.set(ruta, lugar)
      const queda = limites.total - (Date.now() - empezo) - 500
      lanzar({
        que: 'mirar', ruta, disco: !!disco, sistema: !!disco && !!d.sistema && llave(mountOf(d.sistema)) === llave(ruta),
        saltear: [...yaEstan, ...(disco && d.musica ? [d.musica] : [])], tiempo: Math.max(500, Math.min(limites.cada, queda)), tope: limites.tope,
      }, (r) => { if ('hallazgos' in r) lugar.hallazgos = r.hallazgos })
    }

    const reloj = setTimeout(cerrar, limites.total)
    andando++ // hasta que todo esté lanzado: un hilo que contesta en el acto no cierra la búsqueda antes de tiempo
    if (musica) mirar(musica, null)
    const mirarDiscos = (discos: DiscoVisto[]) => { discosVistos = true; for (const x of discos) if (!yaEstan.some((y) => adentro(y, x.ruta))) mirar(x.ruta, x) }
    if (Array.isArray(d.discos)) mirarDiscos(d.discos)
    else if (d.discos) lanzar({ que: 'discos', tiempo: limites.total }, (r) => { if ('discos' in r) mirarDiscos(r.discos) })
    if (!--andando) cerrar()
  })
}
