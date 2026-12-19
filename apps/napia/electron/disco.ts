// "Un disco" en NAPIA (DECISIONES 07/11): buscar la lista oficial (MusicBrainz y Deezer, con el nombre de PAILA) y, cuando la lista de un
// disco llega a su turno en la tanda, el primer intento: la carpeta entera de una sola persona (core/sockseek/disco-correr.ts). Después la
// tanda la baja como cualquier lista, tema por tema, y sockseek saltea lo que ya llegó. Lo registra ipc.ts.
import { app } from 'electron'
import { pedido } from './pedidos'
import { buildArgs } from '@paila/core/sockseek/args'
import { ARGS_CARPETA, buscarDisco, temasDe, type Pedir } from '@paila/core/sockseek/disco'
import { pedirJson } from '@paila/core/online/pedir'
import { bajarCarpetaEntera, bajarCarpetasDeLista, discosDeLista, type CarpetaDeps } from '@paila/core/sockseek/disco-correr'
import { carpetaLista } from '@paila/core/sockseek/carpetas'
import { discografia, temasDeDisco } from '@paila/core/sockseek/discografia'
import type { DiscoDelArtista } from '@paila/shared/discografia'
import { arreglarArchivo } from '@paila/core/sockseek/nombres'
import { findFfmpeg } from '@paila/core/probe'
import type { SockseekRun } from '@paila/core/sockseek/run'
import type { Destino, EdicionDisco, IntentoCarpeta, NapiaList, NapiaOptions, RunStatus, SockseekInfo, TandaItem } from '@paila/shared/napia'
import type { Revisor } from './calidad'
import { correr, extraArgs, motorDe, ventanaDe } from './correr'
import path from 'node:path'
import { tropiezoNapia } from './notas'
import { enCarpeta } from './corriendo'
import { agente } from '@paila/core/online/agente'

/** MusicBrainz pide un nombre de programa y no más de un pedido por segundo: el ritmo y el tiempo límite, los de core/online/pedir.ts. */
const pedir: Pedir = pedirJson(() => agente('NAPIA', app.getVersion()))

export interface DiscoDeps {
  info: () => SockseekInfo; destino: () => Destino; opciones: () => NapiaOptions; revisor: Revisor; onCambio: () => void
  /** El archivo con lo que NAPIA aprendió de cada usuario (fuentes.ts), para el sockseek que lo entiende. */
  notas?: string
  /** Los temas de una lista que de verdad hay que bajar (sin lo que ya tenés, como van a sockseek): de ahí salen sus discos. */
  filas: (list: NapiaList) => NapiaList['tracks']
  /** Lo que NAPIA aprendió de los usuarios, en números (para mostrarlo mientras se prueba la carpeta). */
  fama: () => RunStatus['fama']
}

/** Desde cuántos temas del mismo disco conviene bajar la carpeta entera en una lista común. */
const MINIMO_DISCO = 3

export function registerDisco(d: DiscoDeps) {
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
      empezar(folder); cortado = false; salteada = false; vivo = { it, folder, temas }; d.onCambio()
      try {
        fallo = null
        const deps: CarpetaDeps = {
          datos: app.getPath('userData'), carpeta: folder,
          // `avance`: lo que va contando sockseek, para que la lista diga en qué está (disco-correr.ts, faseDeCorrida)
          correr: (csv, trabajo, indice, avance) => (run = correr(i.exe!, [...buildArgs({ csvPath: csv, outputDir: trabajo, options: o, freno: i.freno, comodin: i.comodin, repite: i.repite, datos: i.datos, notas: d.notas, indexPath: indice, sinAcciones: true, ventana: ventanaDe(i.version) }), ...ARGS_CARPETA, ...extraArgs()], [], () => { if (run) avance?.(run.progress) }, { version: i.version, motor: motorDe(i.exe!, i.config, { version: i.version }) })),
          revisar: d.revisor.revisar ? (f) => d.revisor.revisar!(f, o) : null,
          arreglar: o.arreglarNombres !== false ? (p, f) => arreglarArchivo(ffmpeg, p, f) : undefined,
          cortado: () => cortado,
          onCambio: (x: IntentoCarpeta) => { it.carpeta = { ...x }; d.onCambio() },
        }
        it.carpeta = it.list.disco ? await bajarCarpetaEntera(it.list, deps) : await bajarCarpetasDeLista(it.list, discos(it), deps)
      } catch (e) { fallo = String((e as Error)?.message ?? e).slice(0, 200); it.carpeta = { llegaron: 0, truchos: 0, de: it.list.tracks.length } } finally { run = null; vivo = null }
      if (cortado) it.carpeta = null // se retoma la próxima vez
      else if (it.carpeta && it.carpeta.llegaron === 0) tropiezoNapia('disco', { lista: it.list.name, carpetaEntera: 'no llegó nada', de: it.carpeta.de, ...(fallo ? { fallo } : {}) }) // E58: si fue un error y no la red, se ve
      it.estado = 'espera'
      d.onCambio(); listo()
      return !cortado ? 'sigue' : salteada ? 'salteada' : 'cortada'
    },
    cortar: async (saltear = false) => { if (!vivo) return; cortado = true; salteada = saltear; await run?.cancel(); await termino },
    /** En marcha, la lista de la carpeta entera: sus temas (los que llegaron con la carpeta, como bajados) y lo que dice sockseek. */
    vivo: () => {
      if (!vivo) return null
      return enCarpeta({ id: vivo.it.id, nombre: vivo.it.list.name, folder: vivo.folder, temas: vivo.temas, llegaron: vivo.it.carpeta?.temas, log: run?.progress.log ?? [], fama: d.fama() })
    },
  }
}
