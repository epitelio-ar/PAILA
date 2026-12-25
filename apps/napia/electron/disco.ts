// "Un disco" en NAPIA (DECISIONES 07/11): buscar la lista oficial (MusicBrainz y Deezer, con el nombre de PAILA) y, cuando la lista de un
// disco llega a su turno en la tanda, el primer intento: la carpeta entera de una sola persona (core/sockseek/disco-correr.ts). Después la
// tanda la baja como cualquier lista, tema por tema, y sockseek saltea lo que ya llegó. Lo registra ipc.ts. Mientras baja la carpeta
// (E177, 22/12): cada tema se ve llegar (corriendo.ts, enCarpeta), el avance de cada archivo va solo a los temas de la pantalla (`onTemas`), la
// tanda se guarda y se avisa espaciada (`onTanda`) y la etapa queda en el registro de bajadas, en su propio archivo («Carpeta entera - <lista>»).
// Cada intento, bueno o malo, deja además un renglón en carpetas-enteras.jsonl (core/sockseek/apuntes-carpeta.ts, E203).
import { app } from 'electron'
import { pedido } from './pedidos'
import { buildArgs } from '@paila/core/sockseek/args'
import { ARGS_CARPETA, buscarDisco, temasDe, type Pedir } from '@paila/core/sockseek/disco'
import { pedirJson } from '@paila/core/online/pedir'
import { bajarCarpetaEntera, bajarCarpetasDeLista, discosDeLista, type CarpetaDeps } from '@paila/core/sockseek/disco-correr'
import type { TemaVivo } from '@paila/core/sockseek/disco-avance'
import { ESPACIO_TANDA_MS, espaciar } from '@paila/core/sockseek/aviso-espaciado'
import type { RegistroFlujo } from '@paila/core/sockseek/registro-flujo'
import { guardarApunte, origenDe, type ApunteCarpeta } from '@paila/core/sockseek/apuntes-carpeta'
import { Apuntes, codigoCon } from '@paila/core/sockseek/apuntes'
import { carpetaLista, rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { conLaCarpeta, resumir } from '@paila/core/sockseek/tanda'
import { discografia, temasDeDisco } from '@paila/core/sockseek/discografia'
import type { DiscoDelArtista } from '@paila/shared/discografia'
import { arreglarArchivo } from '@paila/core/sockseek/nombres'
import { findFfmpeg } from '@paila/core/probe'
import type { SockseekRun } from '@paila/core/sockseek/run'
import type { Destino, EdicionDisco, IntentoCarpeta, NapiaList, NapiaOptions, RunStatus, SockseekInfo, TandaItem, TrackProgress } from '@paila/shared/napia'
import type { Revisor } from './calidad'
import { correr, extraArgs, motorDe, registroDe, ventanaDe } from './correr'
import path from 'node:path'
import { tropiezoNapia } from './notas'
import { enCarpeta } from './corriendo'
import { agente } from '@paila/core/online/agente'

/** MusicBrainz pide un nombre de programa y no más de un pedido por segundo: el ritmo y el tiempo límite, los de core/online/pedir.ts. */
const pedir: Pedir = pedirJson(() => agente('NAPIA', app.getVersion()))

export interface DiscoDeps {
  info: () => SockseekInfo; destino: () => Destino; opciones: () => NapiaOptions; revisor: Revisor
  /**
   * Guardar la tanda y avisarle a la pantalla (ipc.ts, pushTanda). Mientras baja la carpeta cambia muchas veces por segundo: acá
   * se espacia (core/sockseek/aviso-espaciado.ts), y al terminar la etapa sale sin esperar.
   */
  onTanda: () => void
  /** Avisarle a la pantalla cómo van los temas (ipc.ts, push: ya junta los avisos seguidos). Con cada cosa que cuenta sockseek. */
  onTemas: () => void
  /** El archivo con lo que NAPIA aprendió de cada usuario (fuentes.ts), para el sockseek que lo entiende. */
  notas?: string
  /** Los temas de una lista que de verdad hay que bajar (sin lo que ya tenés, como van a sockseek): de ahí salen sus discos. */
  filas: (list: NapiaList) => NapiaList['tracks']
  /** Lo que NAPIA aprendió de los usuarios, en números (para mostrarlo mientras se prueba la carpeta). */
  fama: () => RunStatus['fama']
  /** Anota en el Historial la lista que cortaste (o salteaste) mientras bajaba la carpeta, con lo que ya había llegado (ipc.ts, anotar; E208). */
  anotar: (it: TandaItem, tracks: TrackProgress[], inicio: string, intento: boolean) => void
}

/** Desde cuántos temas del mismo disco conviene bajar la carpeta entera en una lista común. */
const MINIMO_DISCO = 3

export function registerDisco(deps: DiscoDeps) {
  // la tanda: como mucho un aviso cada ESPACIO_TANDA_MS, y siempre el último (antes, uno por cada punto de avance de cada archivo)
  const tandaCalma = espaciar(deps.onTanda, ESPACIO_TANDA_MS)
  const d = { ...deps, onCambio: (ya = false) => { if (ya) tandaCalma.ya(); else tandaCalma.pedir(); deps.onTemas() }, onAvance: deps.onTemas }
  pedido('napia:buscarDisco', async (_e, artista: string, titulo: string) => {
    const r = await buscarDisco(artista.trim(), titulo.trim(), pedir)
    // para la revisión de tropiezos: un disco que no apareció, o solo a nombre de otro
    if (!r.ediciones.length || r.ediciones.every((e) => e.otroArtista)) tropiezoNapia('disco', { artista, titulo, encontrado: r.ediciones.map((e) => `${e.artista} - ${e.titulo}`).slice(0, 5), sinMusicbrainz: r.sinMusicbrainz })
    return r
  })
  pedido('napia:temasDisco', (_e, e: EdicionDisco) => temasDe(e, pedir))
  // artista entero, por discos (etapa 2 de la caja): sus discos y la edición original de cada uno, con el mismo pedido calmo
  pedido('napia:discografia', (_e, artista: string) => discografia(String(artista), pedir))
  pedido('napia:temasDeDisco', (_e, d: DiscoDelArtista, artista: string) => temasDeDisco(d, String(artista), pedir))
  let run: SockseekRun | null = null, cortado = false, salteada = false, fallo: string | null = null
  /** La lista cuya carpeta entera se está probando ahora (para que Bajando la muestre en marcha: corriendo.ts, enCarpeta). */
  let vivo: { it: TandaItem; folder: string; temas: { artist: string; title: string }[] } | null = null
  /** Cómo va cada tema de la carpeta que baja ahora (disco-correr.ts, `enVivo`); null entre un intento y otro. */
  let ver: (() => TemaVivo[]) | null = null
  /** Se cumple cuando la carpeta entera terminó del todo (la lista ya volvió a esperar): `cortar` lo espera. */
  let termino: Promise<void> = Promise.resolve(), listo = () => {}
  // los discos de una lista común de los que hay que bajar varios temas (core/sockseek/disco-correr.ts, discosDeLista; sin los que
  // vienen a reemplazar una copia tuya)
  const discos = (it: TandaItem) => { if (it.list.disco) return []; try { return discosDeLista(d.filas(it.list), MINIMO_DISCO) } catch { return [] } }
  return {
    /** ¿Es un disco al que todavía no se le probó la carpeta entera? */
    pendiente: (it: TandaItem) => !it.carpeta && !it.reintento && (!!it.list.disco || discos(it).length > 0),
    /**
     * La carpeta entera de una persona; al terminar, la lista vuelve a esperar su turno para bajar tema por tema lo que falta.
     * 'cortada': la cortaste (la tanda para); 'salteada': «Saltear esta lista» (sigue la próxima).
     */
    async correr(it: TandaItem, empezar: (folder: string) => void): Promise<'sigue' | 'cortada' | 'salteada'> {
      const i = d.info(), o = d.opciones()
      const folder = path.join(d.destino().folder, carpetaLista(it.list.name, it.list.carpeta))
      // los temas, una vez (filas lee la biblioteca de PAILA: no en cada aviso)
      let temas: { artist: string; title: string }[]
      try { temas = d.filas(it.list) } catch { temas = it.list.tracks }
      const ffmpeg = findFfmpeg()
      termino = new Promise((r) => { listo = r })
      try { return await probar() } finally { run = null; vivo = null; ver = null; listo() } // aunque algo se rompa, no queda en marcha (arranque.ts)
      async function probar(): Promise<'sigue' | 'cortada' | 'salteada'> {
        empezar(folder); cortado = false; salteada = false; vivo = { it, folder, temas }; d.onCambio()
        // el registro de bajadas de esta etapa (si no se puede escribir, la bajada sigue igual)
        let reg: RegistroFlujo | null = null
        try { reg = registroDe(`Carpeta entera - ${it.list.name}`) } catch { /* sin registro */ }
        const apuntes: ApunteCarpeta[] = [], datos = app.getPath('userData')
        const inicio = new Date().toISOString()
        let sal: string | null = null, intento = false
        try {
          fallo = null
          const deps: CarpetaDeps = {
            datos, carpeta: folder,
            // `avance`: lo que va contando sockseek, para que la lista diga en qué está (disco-correr.ts, faseDeCorrida)
            correr: (csv, trabajo, indice, avance) => { intento = true; return conRegistro(run = correr(i.exe!, [...buildArgs({ csvPath: csv, outputDir: trabajo, options: o, freno: i.freno, comodin: i.comodin, repite: i.repite, datos: i.datos, notas: d.notas, indexPath: indice, sinAcciones: true, ventana: ventanaDe(i.version) }), ...ARGS_CARPETA, ...extraArgs()], [], () => { if (run) { avance?.(run.progress); d.onAvance() } }, { version: i.version, motor: motorDe(i.exe!, i.config, { version: i.version }) }), reg) },
            revisar: d.revisor.revisar ? (f) => d.revisor.revisar!(f, o) : null,
            arreglar: o.arreglarNombres !== false ? (p, f) => arreglarArchivo(ffmpeg, p, f) : undefined,
            cortado: () => cortado,
            onCambio: (x: IntentoCarpeta) => { it.carpeta = { ...x }; d.onCambio() },
            enVivo: (f) => { ver = f },
            registro: (que, datos) => { try { reg?.napia(que, datos) } catch { /* el registro no frena la bajada */ } },
            anotar: (a) => {
              apuntes.push(a)
              try { guardarApunte(datos, { at: new Date().toISOString(), version: app.getVersion(), origen: origenDe(it.list), lista: it.list.name, ...a }) } catch { /* sin permiso: se pierde el apunte, no la bajada */ }
            },
            codigo: (u) => { sal ??= Apuntes.sal(path.join(datos, 'apuntes')); return sal && codigoCon(sal, u) },
          }
          it.carpeta = it.list.disco ? await bajarCarpetaEntera(it.list, deps) : await bajarCarpetasDeLista(it.list, discos(it), deps)
        } catch (e) { fallo = String((e as Error)?.message ?? e).slice(0, 200); it.carpeta = { ...(it.carpeta ?? { llegaron: 0, truchos: 0, de: it.list.tracks.length }), fase: null, error: true } } finally { run = null; vivo = null; ver = null }
        if (cortado) {
          // al Historial, con lo que llegó: hasta el 23/12 una bajada cortada acá no quedaba en ningún lado (E208)
          const filas = temas.map((t): TrackProgress => ({ artist: t.artist, title: t.title, state: 'cancelado', percent: null, detail: null, path: null, format: null }))
          const tracks = conLaCarpeta(filas, it.carpeta, rutasTrabajo(datos, it.list.name).indice)
          d.anotar({ ...it, estado: 'cortada', folder, problema: null, resumen: { ...resumir(tracks), descartados: it.carpeta?.truchos ?? 0 } }, tracks, inicio, intento)
          it.carpeta = null // se retoma la próxima vez
        }
        else if (it.carpeta && (fallo || (it.carpeta.de > 0 && it.carpeta.llegaron === 0))) tropiezoNapia('disco', { lista: it.list.name, carpetaEntera: it.carpeta.llegaron ? 'se cortó por un error' : 'no llegó nada', de: it.carpeta.de, causas: apuntes.map((a) => a.causa), ...(fallo ? { fallo } : {}) }) // E58: si fue un error y no la red, se ve
        it.estado = 'espera'
        d.onCambio(true)
        return !cortado ? 'sigue' : salteada ? 'salteada' : 'cortada'
      }
    },
    cortar: async (saltear = false) => { if (!vivo) return; cortado = true; salteada = saltear; await run?.cancel(); await termino },
    /** En marcha, la lista de la carpeta entera: sus temas (los que llegaron con la carpeta, como bajados) y lo que dice sockseek. */
    vivo: () => {
      if (!vivo) return null
      let vivos: TemaVivo[] = []
      try { vivos = ver?.() ?? [] } catch { /* sin el detalle: los temas quedan en espera, como antes */ }
      return enCarpeta({ id: vivo.it.id, nombre: vivo.it.list.name, folder: vivo.folder, temas: vivo.temas, llegaron: vivo.it.carpeta?.temas, yaEstaban: vivo.it.carpeta?.yaEstaban, sinRevisar: vivo.it.carpeta?.sinRevisar, vivos, log: run?.progress.log ?? [], fama: d.fama() })
    },
  }
}

/** Cada aviso de sockseek de la carpeta va al registro de bajadas, como los de una lista (core/sockseek/registro-flujo.ts). */
function conRegistro(run: SockseekRun, reg: RegistroFlujo | null): SockseekRun {
  if (reg) run.progress.registro = reg.aviso
  return run
}
