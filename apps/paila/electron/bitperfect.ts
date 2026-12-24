// IPC de la salida "bit perfect": PAILA maneja mpv por detrás (core/mpv.ts) y le pasa a la pantalla lo que va sonando.
// mpv toma el aparato en exclusiva solo mientras suena algo por ahí; al apagar la salida o cerrar PAILA, lo suelta.
// Dónde está mpv: PAILA_MPV, o al lado del instalador (resources/mpv), o en la copia de desarrollo (apps/paila/recursos/mpv).
// PAILA_MPV_AO=null: mpv toca con la salida nula (pruebas sin sonido).
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { pedido } from './pedidos'
import { Mpv, Saltos, listDevicesLuego, sameOut, type AudioParams, type MpvEvent } from '@paila/core/mpv'
import type { BitPerfectEvent } from '@paila/shared/types'
import type { Ctx } from './context'
import { textos } from '@paila/shared/idioma'

// Los avisos de la salida bit perfect (se ven en el reproductor).
const T = textos({
  noReproduce: { es: 'no se pudo reproducir', en: "couldn't play it" },
  seCorto: {
    es: 'La alta fidelidad se cortó (¿se desconectó el aparato?): sigue sonando por la salida normal.',
    en: 'High fidelity cut out (was the device disconnected?): it keeps playing through the normal output.',
  },
  sinMpv: { es: 'Falta mpv (esta copia de PAILA no lo trae): sigue sonando por la salida normal.', en: "mpv is missing (this copy of PAILA doesn't include it): it keeps playing through the normal output." },
  sinAparato: {
    es: 'El aparato elegido para la alta fidelidad no está conectado: sigue sonando por la salida normal.',
    en: 'The device chosen for high fidelity isn\'t connected: it keeps playing through the normal output.',
  },
  sinArchivo: { es: 'El archivo no está (¿el disco está conectado?)', en: "The file isn't there (is the drive connected?)" },
})

/** En Mac, mpv viaja como mpv.app (con sus bibliotecas adentro); en la copia de desarrollo, la de cada procesador. */
const MAC_MPV = ['mpv.app', 'Contents', 'MacOS', 'mpv']

export function mpvExe(): string {
  if (process.env.PAILA_MPV) return process.env.PAILA_MPV
  if (process.platform === 'darwin') return app.isPackaged ? path.join(process.resourcesPath, 'mpv', ...MAC_MPV) : path.join(__dirname, '../../recursos/mpv-mac', process.arch, ...MAC_MPV)
  return app.isPackaged ? path.join(process.resourcesPath, 'mpv', 'mpv.exe') : path.join(__dirname, '../../recursos/mpv/mpv.exe')
}

const OBSERVE = ['time-pos', 'duration', 'pause', 'core-idle', 'audio-params', 'audio-out-params'] as const

/** Registra los pedidos. Devuelve con qué cerrar mpv al salir. */
export function registerBitPerfect(c: Ctx): () => Promise<void> {
  const exe = mpvExe()
  let device: string | null = null
  let lugar = 0 // por dónde va, según mpv
  let avisado: number | null = null // lo último que se le pasó a la pantalla (null: lo próximo va sí o sí)
  let porAvisar = false
  let params: { in: AudioParams | null; out: AudioParams | null } = { in: null, out: null }
  let stopping = false
  let sonando: number | null = null // el tema cargado en mpv (para soltarlo y retomarlo al aplicar cambios)
  let pausado = false
  const send = (e: BitPerfectEvent) => c.win()?.webContents.send('bp:evento', e)
  const sendFormat = () => send({ type: 'format', in: params.in, out: params.out, same: sameOut(params.in, params.out) })

  const avisarLugar = () => { porAvisar = false; if (lugar !== avisado) { avisado = lugar; send({ type: 'time', time: lugar, at: Date.now() }) } }

  const onEvent = (e: MpvEvent) => {
    if (e.event === 'property-change') {
      const d = e.data as never
      if (e.name === 'time-pos' && typeof d === 'number') {
        // unas 5 veces por segundo alcanza: en el medio la pantalla lo calcula con el reloj (shared/reloj-mpv.ts). Si se juntaron
        // varios (PAILA estuvo ocupada), va solo el último: los otros ya son viejos.
        lugar = d
        if (!porAvisar && (avisado == null || Math.abs(lugar - avisado) >= 0.2 || lugar < avisado)) { porAvisar = true; queueMicrotask(avisarLugar) }
      } else if (e.name === 'duration' && typeof d === 'number') send({ type: 'duration', duration: d })
      else if (e.name === 'pause' && typeof d === 'boolean') { pausado = d; if (!d) avisado = null; send({ type: 'pause', paused: d }) }
      else if (e.name === 'core-idle' && typeof d === 'boolean') send({ type: 'running', running: !d, at: Date.now() })
      else if (e.name === 'audio-params') { params = { ...params, in: d ?? null }; sendFormat() }
      else if (e.name === 'audio-out-params') { params = { ...params, out: d ?? null }; sendFormat() }
    } else if (e.event === 'file-loaded') saltos.cargado()
    else if (e.event === 'playback-restart') { saltos.cargado(); send({ type: 'playing', paused: pausado }); avisado = null; avisarLugar(); avisado = null } // de dónde arranca; y lo que sigue, apenas llegue
    else if (e.event === 'start-file') saltos.esperar()
    else if (e.event === 'end-file') {
      saltos.esperar()
      if (e.reason === 'eof') send({ type: 'ended' })
      else if (e.reason === 'error') send({ type: 'error', message: e.file_error ?? T.noReproduce })
    }
  }
  const mpv = new Mpv(exe, onEvent, () => {
    if (stopping) return // lo cerramos nosotros: los saltos ya los ordenó quien lo cerró
    saltos.cargando()
    device = null
    send({ type: 'lost', message: T.seCorto })
  })

  // los saltos de la barra: esperan a que cargue el tema, se juntan al arrastrar y un rechazo de mpv no es un error
  const saltos = new Saltos((s) => (mpv.running ? mpv.command('seek', s, 'absolute') : Promise.resolve()))

  const ensure = async (dev: string) => {
    if (mpv.running && device === dev) return
    if (!fs.existsSync(exe)) throw new Error(T.sinMpv)
    // el aparato tiene que estar enchufado; si no, se vuelve a la salida normal
    if (!(await listDevicesLuego(exe)).some((d) => d.id === dev)) throw new Error(T.sinAparato)
    stopping = true
    // PAILA_MPV_AO=null: para probar todo sin que suene nada
    await mpv.start(dev, { ao: process.env.PAILA_MPV_AO }).finally(() => { stopping = false })
    device = dev
    for (const [i, p] of OBSERVE.entries()) await mpv.command('observe_property', i + 1, p)
  }

  // mpv tarda ~0,5 s en mirar los aparatos: va aparte y, para quien pide seguido, vale 10 s (lo enchufado se ve en el pedido siguiente)
  let aparatos: { at: number; p: Promise<Awaited<ReturnType<typeof listDevicesLuego>>> } | null = null
  pedido('bp:info', async () => {
    if (!aparatos || Date.now() - aparatos.at > 10_000) aparatos = { at: Date.now(), p: listDevicesLuego(exe) }
    return { available: fs.existsSync(exe), devices: await aparatos.p }
  })
  pedido('bp:load', async (_e, fileId: number, dev: string, at?: number) => {
    const file = c.lib.trackPath(fileId)
    if (!file || !fs.existsSync(file)) throw new Error(T.sinArchivo)
    saltos.cargando() // antes de esperar a mpv: un salto pedido mientras arranca es de este tema, y va cuando cargue
    await ensure(dev)
    lugar = at ?? 0
    avisado = null
    params = { in: null, out: null }
    sonando = fileId
    await (at ? mpv.command('loadfile', file, 'replace', -1, `start=${at}`) : mpv.command('loadfile', file, 'replace'))
    await mpv.command('set_property', 'pause', false)
  })
  pedido('bp:pause', (_e, paused: boolean) => {
    if (!mpv.running) return null
    if (!paused) saltos.ya() // si saltó en pausa, primero el salto: si no, se oye un instante del lugar viejo
    return mpv.command('set_property', 'pause', paused)
  })
  // la pausa y cambiar de tema mpv los acepta siempre (con tema o sin él); el volumen no se le manda (queda al 100 %)
  pedido('bp:seek', (_e, s: number) => saltos.pedir(s))
  const stop = async () => { stopping = true; device = null; sonando = null; saltos.cargando(); await mpv.stop(); stopping = false }
  // soltar el archivo que suena para que se pueda renombrar o escribir, y volver a ponerlo (con su nombre nuevo) donde iba. La pausa no
  // se toca: mpv la conserva, y así vale lo que se pida en el medio (soltar la onda que lo frenaba, o la barra espaciadora)
  c.soltarReproductor = async () => {
    if (!mpv.running || sonando == null) return null
    const id = sonando, at = lugar
    saltos.cargando()
    await mpv.command('stop')
    return async () => {
      const file = c.lib.trackPath(id)
      if (!mpv.running || sonando !== id || !file || !fs.existsSync(file)) return
      saltos.cargando()
      await mpv.command('loadfile', file, 'replace', -1, `start=${at}`)
    }
  }
  pedido('bp:stop', stop)
  return stop
}
