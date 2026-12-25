// NAPIA: una lista que no llega a arrancar no queda «bajando» para siempre (E211, 23/12). Si falla al crear sus carpetas, al abrir su
// registro o en la carpeta entera de un disco, queda frenada, con un motivo que se entiende, y se puede bajar otra vez o sacar; las que
// esperan siguen en la tanda. Y si los ajustes de NAPIA están tomados por otro programa, no baja con los de fábrica (irían a otra
// carpeta y con otra calidad): espera y sigue sola cuando se dejan leer. Y qué pasa con la que baja si se cierra la ventana y NAPIA
// sigue en la bandeja, compartiendo (`crearPausa`). Lo usa ipc.ts. Tests: tests/napia-cierre.test.ts.
import { guardarLoQueEspera } from '@paila/core/datos/archivo-cuidado'
import { anotarFalla } from '@paila/core/fallas'
import type { Tanda } from '@paila/core/sockseek/tanda'
import type { TandaItem } from '@paila/shared/napia'
import { causaDe, T } from './ipc.textos'

export interface Arranque {
  tanda: Tanda
  /** Ya hay una lista en marcha. */
  ocupada: () => boolean
  /** NAPIA se está cerrando. */
  cerrada: () => boolean
  /** ¿Se pudieron leer los ajustes? Si no, avisa cuando se pueda (ajustes.ts). */
  leidos: (cuando: () => void) => boolean
  /** La carpeta entera de un disco (disco.ts): si le toca a esta lista, y correrla. */
  disco: { pendiente: (it: TandaItem) => boolean; correr: (it: TandaItem, empezar: (folder: string) => void) => Promise<'sigue' | 'cortada' | 'salteada'> }
  bajar: (it: TandaItem) => void
  /** La lista no arrancó: que no quede nada suyo en marcha. */
  soltar: (it: TandaItem) => void
  /** Guarda la tanda y la muestra. */
  avisar: () => void
}

/** Una falla que ya viene dicha para la persona (falta sockseek, falta confirmar la carpeta): la lista sigue en espera, como estaba. */
export class FaltaAlgo extends Error {}

/** La próxima de la tanda, si hay y no está frenada. Si no puede arrancar, la tanda se frena con el motivo y lo tira para quien espera la respuesta. */
export function crearSeguir(d: Arranque) {
  const { tanda } = d
  const noArranco = (it: TandaItem, e: unknown): string => {
    anotarFalla('empezar una lista de NAPIA', e)
    const motivo = T.noArranco(causaDe(e))
    Object.assign(it, { estado: 'frenada', resumen: null, problema: motivo })
    tanda.frenada = { motivo } // lo que no deja arrancar una casi siempre tampoco deja arrancar la próxima
    d.soltar(it); d.avisar()
    return motivo
  }
  // espera los ajustes y queda anotada como la que sigue sola (tanda-guardada.ts): si NAPIA se cierra antes, la próxima vez arranca
  const esperaAjustes = (it: TandaItem) => { tanda.frenada = { motivo: T.sinAjustes }; tanda.sigueSola(it.id, T.sigueAlLeer); d.avisar() }
  const seguir = () => {
    if (d.ocupada()) return
    if (d.cerrada()) return // cerrándose no arranca nada: lo que llegue queda guardado (tanda-guardada.ts)
    const next = tanda.siguiente()
    if (!next) { tanda.quieta(); return }
    if (!d.leidos(() => { if (d.cerrada()) return; if (tanda.frenada?.motivo === `${T.sinAjustes} ${T.sigueAlLeer}`) tanda.seguir(); d.avisar(); seguirSolo() })) { esperaAjustes(next); return }
    if (d.disco.pendiente(next)) {
      void d.disco.correr(next, (folder) => { tanda.empezar(next.id, folder); d.avisar() })
        .then((r) => { if (r === 'salteada') tanda.alFinal(next.id); if (r !== 'cortada') seguirSolo() }) // salteada: espera al final y sigue la próxima
        .catch((e: unknown) => noArranco(next, e))
      return
    }
    try { d.bajar(next) } catch (e) {
      if (!(e instanceof FaltaAlgo)) throw new Error(noArranco(next, e))
      tanda.frenada = { motivo: e.message }; d.avisar()
      throw e
    }
  }
  /** Lo mismo, cuando nadie espera la respuesta (al terminar una lista): si no puede, la tanda queda frenada con el motivo. */
  const seguirSolo = () => { try { seguir() } catch { /* quedó frenada con el motivo */ } }
  return { seguir, seguirSolo }
}

/**
 * Se cierra la ventana con una lista bajando y NAPIA sigue en la bandeja: se para la bajada, pero nada más se apaga. La tanda se sigue
 * guardando y, al reabrir la ventana, la lista sigue sola (lo que promete el aviso al cerrar). `salir` es cerrar del todo: ahí sí la tanda queda como está y ya no se toca.
 */
export function crearPausa(d: {
  tanda: Tanda; listas: { congelar: () => void }; reanudar: { cancelar: () => void }; disco: { cortar: () => Promise<void> }
  revisor: { cerrar: () => Promise<void> }; fuentes: { cerrar: () => void }
  /** Corta el sockseek de la lista que baja; `cerrando`: hasta que esa lista cerró entera (revisión, historial, puerto). */
  cortar: () => Promise<unknown> | undefined; cerrando: () => Promise<void>
  avisar: () => void
  /** Saca el freno y sigue con la tanda. */
  arrancar: () => void
}) {
  const parar = async () => { d.reanudar.cancelar(); const lista = d.cortar(); await d.disco.cortar(); await lista; await d.cerrando(); await d.revisor.cerrar(); d.fuentes.cerrar(); guardarLoQueEspera() }
  let parando: Promise<void> | null = null
  const pausar = async () => { d.tanda.pausar(T.seCerro); d.avisar(); try { await parar() } catch (e) { anotarFalla('parar la bajada al cerrar la ventana de NAPIA', e) } finally { parando = null } }
  /** Hace algo cuando ya no se está parando nada (casi siempre, ahora mismo). */
  const quieta = (f: () => void) => { if (parando) void parando.then(f); else f() }
  return {
    pausar: () => (parando ??= pausar()),
    salir: async () => { d.listas.congelar(); d.tanda.frenada = { motivo: T.seCerro }; await parar() },
    arrancar: () => quieta(d.arrancar),
    alAbrirVentana: () => quieta(() => { if (d.tanda.pausada) d.arrancar() }),
  }
}
