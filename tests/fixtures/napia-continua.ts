// Para los tests de la lista continua de NAPIA (napia-continua.test.ts): bajar una lista con el sockseek de mentira
// (sockseek-falso.mjs, con FALSO_FUENTES) como lo hace NAPIA (apps/napia/electron/ipc.ts): un solo sockseek, vueltas al final con lo
// pendiente, la revisión de cada tema, el corte de las fuentes lentas y el pedazo que ya suena trucho.
import fs from 'node:fs'
import path from 'node:path'
import { revisarArchivo } from '@paila/core/sockseek/calidad'
import { ControlCalidad } from '@paila/core/sockseek/control'
import { ListaContinua, VUELTAS, type ContinuaOpciones, type Rebuscar } from '@paila/core/sockseek/continua'
import { A_FONDO } from '@paila/core/sockseek/otra-vuelta'
import { escribirEntrada } from '@paila/core/sockseek/entrada'
import { VigiaMuestras, sacarMuestra } from '@paila/core/sockseek/muestra'
import { anotarBajados, carpetaLista, rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { Presupuesto, type Limite } from '@paila/core/sockseek/presupuesto'
import type { Lentitud } from '@paila/core/sockseek/lentitud'
import { esSinConexion, type Fama } from '@paila/core/sockseek/fama'
import type { EventoIntento } from '@paila/core/sockseek/progress'
import type { Atasco } from '@paila/core/sockseek/relevo'
import { OTRO_FORMATO, buildArgs } from '@paila/core/sockseek/args'
import { SockseekRun } from '@paila/core/sockseek/run'
import type { Calidad, CopiaTuya, Pedido } from '@paila/shared/napia'
import { OPCIONES, deps, ffmpeg } from './napia-lista'

const FALSO = path.join(__dirname, 'sockseek-falso.mjs')

type Fuente = [string, string] | [string, string, 'lenta' | 'tortuga' | 'muda' | 'titulo' | 'noConecta' | `como:${string}`]

/**
 * Baja una lista entera. `fuentes`: por título, los usuarios que lo comparten y su archivo (como en bajarLista). `pausa`: lo que
 * tarda cada búsqueda (ms). `jobs`: cuántos a la vez. `lentitud`, `atasco`: los tiempos (cortos, para el test). `muestra`: revisar
 * un pedazo mientras baja. `limite`: el presupuesto de búsquedas. `demora`: cuánto tarda en revisarse un archivo (ms, por ruta).
 * `fama`: lo que NAPIA sabe de cada usuario (fama.ts): se le anota lo que pasa y sockseek lee sus notas, como en NAPIA
 * (apps/napia/electron/fuentes.ts); `anuncio`: lo que anuncia cada usuario de su archivo (FALSO_ANUNCIO).
 * `rebuscar`: la espera y las veces de lo que no se pudo buscar; `sinConexion`: lo que ve quien corre la lista (el router trabado);
 * `tuyas`: por título, la copia que ya tenés (viene a reemplazarse).
 * `env`: más variables para el sockseek de mentira (FALSO_INCOMPLETA).
 * Devuelve cuándo llegó cada tema, cuándo arrancó cada corrida y los relevos.
 */
export async function bajarContinua(base: string, calidad: Calidad, fuentes: Record<string, Fuente[]>, o: { jobs?: number; pausa?: number; lentitud: Lentitud; atasco: Atasco; muestra?: boolean; limite?: Limite; frenar?: ContinuaOpciones<{ artist: string; title: string; album: null; duration: null }>['frenar']; dirigir?: ContinuaOpciones<{ artist: string; title: string; album: null; duration: null }>['dirigir']; demora?: (f: string) => number; fama?: Fama; anuncio?: Record<string, Record<string, unknown>>; alEvento?: (e: EventoIntento) => void; rebuscar?: Rebuscar; sinConexion?: () => boolean; env?: Record<string, string>; presupuesto?: Presupuesto; ventanaPropia?: boolean; tuyas?: Record<string, CopiaTuya>; /** Lo elegido a mano, como lo baja NAPIA (versiones.ts): sin vueltas ni otra fuente. */ eleccion?: boolean }) {
  const datos = path.join(base, 'datos'), destino = path.join(base, 'NAPIA')
  const trabajo = rutasTrabajo(datos, 'Lista')
  const carpeta = path.join(destino, carpetaLista('Lista'))
  const argsLog = path.join(base, 'args.jsonl')
  fs.mkdirSync(base, { recursive: true }); fs.rmSync(argsLog, { force: true })
  const rows = Object.keys(fuentes).map((title) => ({ artist: 'A', title, album: null, duration: null }))
  const env = { ...process.env, FALSO_FUENTES: JSON.stringify(fuentes), FALSO_JOBS: String(o.jobs ?? 3), FALSO_PAUSA: String(o.pausa ?? 0), FALSO_ARGS: argsLog, ...(o.anuncio ? { FALSO_ANUNCIO: JSON.stringify(o.anuncio) } : {}), ...o.env }
  const notas = path.join(base, 'notas.txt')
  const escribirNotas = () => { if (o.fama) fs.writeFileSync(notas, o.fama.notas()) }
  escribirNotas()
  const revisar = async (f: string, c: Pedido) => { const ms = o.demora?.(f) ?? 0; if (ms) await new Promise((r) => setTimeout(r, ms)); return revisarArchivo(f, c, deps) }
  const control = new ControlCalidad({ maxFuentes: o.eleccion ? 0 : VUELTAS.length, trabajo: trabajo.trabajo, carpeta, calidad, revisar, tuya: (f) => o.tuyas?.[f.title] ?? null, fama: o.fama && ((u, h) => { if (o.fama!.anotar(u, h) !== undefined) escribirNotas() }) })
  const llego = new Map<string, number>()
  /** Lo que se le dio a cada corrida: la lista (con los vetados de cada reintento) y los temas de cada CSV. */
  const entradas: string[] = [], inicios: number[] = []
  const t0 = Date.now()
  const lista: ListaContinua<(typeof rows)[number]> = new ListaContinua({
    rows, indice: trabajo.indice, control, dirigir: o.dirigir, frenar: o.frenar ?? (() => false), lentitud: o.lentitud, atasco: o.atasco, lugares: o.jobs ?? 3, otroFormato: OTRO_FORMATO[calidad],
    presupuesto: o.presupuesto ?? new Presupuesto(o.limite), ventanaPropia: o.ventanaPropia, rebuscar: o.eleccion ? { espera: 0, veces: 0 } : o.rebuscar, ...(o.eleccion ? { formas: [] } : {}), sinConexion: o.sinConexion,
    muestreo: () => (o.muestra ? new VigiaMuestras({ carpeta: trabajo.carpeta, sacar: (f, ext) => sacarMuestra(ffmpeg, f, ext, path.join(base, 'muestras')), revisar: (f) => revisar(f, calidad), umbral: { fraccion: 0.3, minimo: 0 } }) : null),
    correr: (c) => {
      inicios.push(Date.now() - t0)
      const entrada = escribirEntrada(path.join(datos, 'listas'), 'Lista', c.filas, c.reintentos, c.dirigidos)
      const lineas = fs.readFileSync(entrada, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)
      entradas.push(lineas.map((l) => (l.startsWith('"slsk://') ? l : [l, fs.readFileSync(/^"([^"]+)"/.exec(l)![1], 'utf8')].join(' | '))).join(' || '))
      const args = buildArgs({ csvPath: entrada, outputDir: trabajo.trabajo, options: OPCIONES(calidad), indexPath: trabajo.indice, sinAcciones: true, lista: true, jobs: o.jobs ?? 3, busquedas: c.busquedas, ...(o.fama ? { datos: true, notas } : {}) }).concat(c.aFondo ? A_FONDO : [])
      const r: SockseekRun = new SockseekRun({ command: process.execPath, args: [FALSO, ...args], env }, c.tracks, () => {
        for (const t of lista.tracks) if (t.state === 'bajado' && !llego.has(t.title)) llego.set(t.title, Date.now() - t0)
        control.ver(lista.tracks)
      })
      // como NAPIA (apps/napia/electron/ipc.ts): cada intento a quien escuche, y quien no conecta a la memoria de servicio
      r.progress.alEvento = (e) => {
        o.alEvento?.(e)
        if (o.fama && e.tipo === 'fallo' && esSinConexion(e, !!r.progress.problem) && o.fama.anotar(e.usuario, { tipo: 'sinConexion' }) !== undefined) escribirNotas()
      }
      return r
    },
  })
  await lista.bajar()
  control.cerrar(lista.tracks, trabajo.indice)
  anotarBajados(trabajo.indice, control.rescatados.map((f) => ({ artist: f.artist, title: f.title, path: f.path! })))
  const corridas = (fs.existsSync(argsLog) ? fs.readFileSync(argsLog, 'utf8') : '').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as string[])
  const porTitulo = (t: string) => lista.tracks.find((x) => x.title === t)!
  // los relevos, con la hora desde que arrancó la lista (como `llego`)
  const relevos = lista.relevos.map((x) => ({ ...x, at: x.at - t0 }))
  return { control, lista, tracks: lista.tracks, porTitulo, carpeta, trabajo, llego, corridas, entradas, inicios, relevos, fin: Date.now() - t0 }
}
