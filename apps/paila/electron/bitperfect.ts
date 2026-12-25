// IPC de la salida "bit perfect": PAILA maneja mpv por detrás (core/mpv.ts) y le pasa a la pantalla lo que va sonando.
// mpv toma el aparato en exclusiva solo mientras suena algo por ahí; al apagar la salida o cerrar PAILA, lo suelta.
// Dónde está mpv: PAILA_MPV, o al lado del instalador (resources/mpv), o en la copia de desarrollo (apps/paila/recursos/mpv).
// PAILA_MPV_AO=null: mpv toca con la salida nula (pruebas sin sonido).
//
// Dos clases de falla, que no se mezclan: la del tema (el archivo no está o mpv no lo pudo leer) se avisa como «error», y la pantalla
// hace lo mismo que con un <audio> (lo dice y pasa al que sigue); la de la salida (falta mpv, el aparato no está o no se pudo abrir, mpv
// se cerró, o cualquier otra cosa que impida cargar) se avisa como «lost» con un cartel que dice qué pasó y cómo sigue, y la pantalla
// sigue por la salida normal desde el mismo lugar, con la alta fidelidad apagada por ahora (ui/src/bitperfect.tsx). La pausa la dice la
// pantalla (al cargar y con play y pausa); mpv la sigue, y lo que él repite después no vuelve a la pantalla.
//
// mpv suena para la pantalla que le cargó el tema. Si esa pantalla se va (se recarga, como al cambiar el idioma; navega a otro lado; o
// se cae), la que viene arranca de cero, sin tema: mpv se para, igual que se calla un <audio> cuando se va su página.
import fs from 'node:fs'
import path from 'node:path'
import { app, type WebContents } from 'electron'
import { pedido } from './pedidos'
import { Mpv, Saltos, falloLaSalida, listDevicesLuego, sameOut, type AudioParams, type MpvEvent } from '@paila/core/mpv'
import type { BitPerfectEvent } from '@paila/shared/types'
import type { Ctx } from './context'
import { textos } from '@paila/shared/idioma'

// Los avisos de la salida bit perfect (se ven en el reproductor). Los de la salida que falla dicen qué pasó y, después, cómo sigue
// (`porAhora`): la pantalla la deja apagada hasta que la prendan o se abra PAILA de nuevo, sin tocar lo que la persona eligió.
const T = textos({
  noReproduce: { es: 'no se pudo reproducir', en: "couldn't play it" },
  seCorto: { es: 'La alta fidelidad se cortó (¿se desconectó el aparato?).', en: 'High fidelity cut out (was the device disconnected?).' },
  sinSalida: {
    es: 'La alta fidelidad no pudo usar el aparato (¿se desconectó o lo usa otro programa?).',
    en: "High fidelity couldn't use the device (was it disconnected, or is another program using it?).",
  },
  sinAparato: { es: 'El aparato elegido para la alta fidelidad no está conectado.', en: "The device chosen for high fidelity isn't connected." },
  noAnduvo: { es: (m: string) => `La alta fidelidad no anduvo (${m}).`, en: (m: string) => `High fidelity didn't work (${m}).` },
  porAhora: {
    es: 'Quedó apagada por ahora y PAILA sigue por la salida normal. Se prende de nuevo en «Salida de audio», y al abrir PAILA otra vez vuelve sola.',
    en: "It's off for now and PAILA keeps playing through the normal output. Turn it back on in “Audio output”; it comes back on its own the next time you open PAILA.",
  },
  // sin mpv no hay casilla que prender: el cartel no la promete
  sinMpv: {
    es: 'Falta mpv (esta copia de PAILA no lo trae): la alta fidelidad no puede andar y PAILA sigue por la salida normal.',
    en: "mpv is missing (this copy of PAILA doesn't include it): high fidelity can't work, and PAILA keeps playing through the normal output.",
  },
  sinArchivo: { es: 'El archivo no está (¿el disco está conectado?)', en: "The file isn't there (is the drive connected?)" },
})
/** El cartel de una salida que falló: qué pasó y cómo sigue. */
const falla = (motivo: string) => `${motivo} ${T.porAhora}`
/** Una falla de la salida que ya trae su cartel entero (las demás, las de mpv, se envuelven al salir de la carga). */
class SinSalida extends Error {}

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
  let sonando: number | null = null // el tema que mpv tiene cargado (para soltarlo y retomarlo al aplicar cambios); null si ya lo soltó (terminó o no pudo)
  let pausa = false // cómo lo quiere la pantalla: lo último que pidió, al cargar o con play y pausa
  let pedidas = 0 // cada carga pedida, y cada vez que se apaga: una carga que ya no es la última no llega a sonar ni avisa nada
  let puesto: { entrada: unknown; pedida: number } | null = null // lo último que se le puso a mpv: qué entrada es para él y de qué pedido salió
  // Una sola fila para lo que cambia qué tiene puesto mpv (cargar, soltar un archivo y volver a ponerlo) y para leer sus finales: abrir
  // mpv tarda y dos cargas a la vez se pisaban, y un final se entiende recién cuando la carga de antes anotó qué puso
  let turno: Promise<unknown> = Promise.resolve()
  const enFila = <R>(f: () => R | Promise<R>): Promise<R> => { const r = turno.then(f); turno = r.catch(() => {}); return r }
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
      else if (e.name === 'pause' && typeof d === 'boolean') { if (!d) avisado = null } // al seguir, el lugar va apenas llegue
      else if (e.name === 'core-idle' && typeof d === 'boolean') send({ type: 'running', running: !d, at: Date.now() })
      else if (e.name === 'audio-params') { params = { ...params, in: d ?? null }; sendFormat() }
      else if (e.name === 'audio-out-params') { params = { ...params, out: d ?? null }; sendFormat() }
    } else if (e.event === 'file-loaded') saltos.cargado()
    else if (e.event === 'playback-restart') { saltos.cargado(); send({ type: 'playing' }); avisado = null; avisarLugar(); avisado = null } // de dónde arranca; y lo que sigue, apenas llegue
    else if (e.event === 'start-file') saltos.esperar()
    else if (e.event === 'end-file') { saltos.esperar(); void enFila(() => termino(e)) }
  }
  /**
   * mpv dejó un archivo. Cuenta solo si es lo último que se le puso y después no se pidió otra cosa: si no, es el tema anterior (su
   * final, avisado tarde, hacía pasar de largo el que se acababa de pedir). Se lee en la fila: mpv puede avisar que el archivo nuevo
   * falló en el mismo paquete en que contesta la carga, antes de que acá se anote qué entrada es.
   */
  const termino = (e: MpvEvent) => {
    if (!puesto || e.playlist_entry_id !== puesto.entrada || puesto.pedida !== pedidas) return
    if (e.reason === 'eof') { sonando = null; send({ type: 'ended' }) }
    else if (falloLaSalida(e)) seCorta(falla(T.sinSalida))
    else if (e.reason === 'error') { sonando = null; send({ type: 'error', message: e.file_error ?? T.noReproduce }) }
  }
  const mpv = new Mpv(exe, onEvent, () => {
    if (!stopping) seCorta(falla(T.seCorto)) // si lo cerramos nosotros, los saltos ya los ordenó quien lo cerró
  })

  // los saltos de la barra: esperan a que cargue el tema, se juntan al arrastrar y un rechazo de mpv no es un error. El que mpv
  // aceptó ya es el lugar del tema, aunque él todavía no lo haya avisado (si justo se lo suelta, vuelve ahí)
  const saltos = new Saltos(async (s) => { if (mpv.running) { await mpv.command('seek', s, 'absolute'); lugar = s } })

  const ensure = async (dev: string) => {
    if (mpv.running && device === dev) return
    if (!fs.existsSync(exe)) throw new SinSalida(T.sinMpv)
    // el aparato tiene que estar enchufado; si no, se vuelve a la salida normal. Si mpv no pudo mirar, falla con su motivo y el cartel
    // dice que no anduvo, no que el aparato está desconectado
    if (!(await listDevicesLuego(exe)).some((d) => d.id === dev)) throw new SinSalida(falla(T.sinAparato))
    stopping = true
    // PAILA_MPV_AO=null: para probar todo sin que suene nada
    await mpv.start(dev, { ao: process.env.PAILA_MPV_AO }).finally(() => { stopping = false })
    device = dev
    for (const [i, p] of OBSERVE.entries()) await mpv.command('observe_property', i + 1, p)
  }
  const stop = async () => { pedidas++; stopping = true; device = null; sonando = null; saltos.cargando(); await mpv.stop(); stopping = false }
  /**
   * Le pone un archivo a mpv, desde `at` segundos si se dice, y anota qué entrada es para él (así se sabe de cuál habla al avisar que
   * terminó) y de qué pedido salió: `pedida` lo dice quien llama, que lo sabía antes de esperar a mpv (si mientras mpv contesta se pide
   * otra cosa, lo puesto es de un pedido viejo y su final no cuenta).
   */
  const poner = async (file: string, pedida: number, at?: number) => {
    const r = await (at == null ? mpv.command('loadfile', file, 'replace') : mpv.command('loadfile', file, 'replace', -1, `start=${at}`))
    puesto = { entrada: (r as { playlist_entry_id?: number } | null)?.playlist_entry_id, pedida }
  }
  /** La salida no anda (mpv se cerró solo, o no pudo abrir el aparato): se avisa y se cierra mpv, que así no tiene nada que tocar. */
  const seCorta = (message: string) => { send({ type: 'lost', message }); void stop() }
  /**
   * La pantalla que carga temas, vigilada desde su primera carga: si se va, lo que sonaba no queda sonando sin nadie que lo maneje
   * (seguía, y la pantalla nueva no tenía ni tema ni pausa para él). `did-navigate` es la página principal ya cambiada por otra: no
   * salta por moverse dentro de la misma página ni por lo que cargue un marco de adentro. Abrir PAILA no pasa por acá: nadie cargó nada.
   */
  const vigiladas = new WeakSet<WebContents>()
  const vigilar = (pantalla: WebContents) => {
    if (vigiladas.has(pantalla)) return
    vigiladas.add(pantalla)
    pantalla.on('did-navigate', () => { void stop() })
    pantalla.on('render-process-gone', () => { void stop() })
  }

  // mpv tarda ~0,5 s en mirar los aparatos: va aparte y, para quien pide seguido, vale 10 s (lo enchufado se ve en el pedido siguiente)
  // Mientras mira, los demás esperan esa misma respuesta (en Mac la primera vez puede tardar). Si no pudo, no se guarda: quien pidió se
  // entera de que no se pudo averiguar, que no es lo mismo que no tener aparatos, y el pedido siguiente prueba de nuevo
  let aparatos: { at: number; mirando: boolean; p: ReturnType<typeof listDevicesLuego> } | null = null
  const mirar = () => {
    const a = { at: Date.now(), mirando: true, p: listDevicesLuego(exe) }
    aparatos = a
    a.p.then(() => { a.mirando = false }, () => { if (aparatos === a) aparatos = null })
    return a
  }
  pedido('bp:info', async () => {
    const a = aparatos && (aparatos.mirando || Date.now() - aparatos.at <= 10_000) ? aparatos : mirar()
    return { available: fs.existsSync(exe), devices: await a.p }
  })
  // Cargar un tema en `at` segundos, sonando o en pausa. Las cargas van de a una y solo vale la última pedida: la que quedó vieja no
  // llega a sonar, y si falla no avisa nada.
  pedido('bp:load', (e, fileId: number, dev: string, at = 0, paused = false) => {
    vigilar(e.sender)
    const n = ++pedidas
    pausa = paused
    saltos.cargando() // antes de esperar a mpv: un salto pedido mientras arranca es de este tema, y va cuando cargue
    return enFila(async () => {
      try {
        if (n !== pedidas) return
        const file = c.lib.trackPath(fileId)
        if (!file || !fs.existsSync(file)) {
          // falla el tema, no la salida: lo que sonaba se corta (como al ponerle otro tema a un <audio>) y la pantalla lo avisa
          sonando = null
          if (mpv.running) await mpv.command('stop')
          send({ type: 'error', message: T.sinArchivo })
          return
        }
        await ensure(dev)
        if (n !== pedidas) return
        lugar = at; avisado = null
        params = { in: null, out: null }
        sonando = fileId
        if (pausa) await mpv.command('set_property', 'pause', true) // antes de cargarlo: que no se oiga el arranque
        await poner(file, n, at || undefined)
        await mpv.command('set_property', 'pause', pausa) // lo último que se pidió: pudo cambiar mientras cargaba
      } catch (err) { if (n === pedidas) throw err instanceof SinSalida ? err : new Error(falla(T.noAnduvo((err as Error).message))) }
    })
  })
  pedido('bp:pause', (_e, paused: boolean) => {
    pausa = paused
    if (!mpv.running) return null // todavía no abrió: la carga que viene lo deja como se pidió
    if (!paused) saltos.ya() // si saltó en pausa, primero el salto: si no, se oye un instante del lugar viejo
    return mpv.command('set_property', 'pause', paused)
  })
  // la pausa y cambiar de tema mpv los acepta siempre (con tema o sin él); el volumen no se le manda (queda al 100 %)
  pedido('bp:seek', (_e, s: number) => saltos.pedir(s))
  // soltar el archivo que suena para que se pueda renombrar o escribir, y volver a ponerlo (con su nombre nuevo) donde iba, o donde se
  // pidió saltar mientras estaba suelto. La pausa no se toca: mpv la conserva, y así vale lo que se pida en el medio (soltar la onda
  // que lo frenaba, o la barra espaciadora)
  c.soltarReproductor = () => enFila(async () => {
    if (!mpv.running || sonando == null) return null
    const id = sonando
    saltos.esperar()
    await mpv.command('stop')
    return () => enFila(async () => {
      const file = c.lib.trackPath(id)
      if (!mpv.running || sonando !== id || !file || !fs.existsSync(file)) return
      lugar = saltos.tomar() ?? lugar
      await poner(file, pedidas, lugar)
    })
  })
  pedido('bp:stop', stop)
  return stop
}
