// Un tramo del sonido de un tema, ya decodificado, para que suene al arrastrar la onda de cerca (E98; lo usa el plato de
// shared/plato.ts). Lo saca ffmpeg saltando al lugar, con el freno de formatos de siempre (core/freno.ts, por `lanzarFfmpeg`): unos
// segundos alrededor de la mano, nunca el tema entero (un set de dos horas decodificado entero son más de 3 GB). Sale en estéreo, a la
// frecuencia de la salida de sonido, como números de 32 bits intercalados (izquierda, derecha, …).
//
// Que caiga en el lugar exacto importa: lo que se oye al arrastrar tiene que ser lo que está dibujado bajo la línea. Saltar justo al lugar
// no alcanza: un MP3, un AAC o un OGG arrancan mal los primeros milisegundos después de un salto (les falta lo de antes), y un WMA arranca
// 30 ms tarde y corre todo. Por eso se salta medio segundo ANTES y se recorta a la salida, que es exacto: medido el 24/12 contra
// decodificar desde el principio, en 16 formatos y 9 lugares, da idéntico muestra por muestra en MP3 (parejo, variable, con y sin
// tabla), ALAC, Opus, FLAC, WAV, AIFF y WavPack; en AAC (M4A) también, salvo algún pedacito de 10 ms junto a un golpe que el decodificador
// arma distinto según desde dónde viene (el golpe cae en la misma muestra); a menos de una muestra en OGG y a menos de 0,3 ms en WMA y
// MKA. Tarda de 60 a 150 ms.
import { motivo } from './freno'
import { lanzarFfmpeg } from './sinavance'

export interface PedidoTramo { /** Desde qué segundo del tema. */ desde: number; /** Cuántos segundos. */ segundos: number; /** Muestras por segundo de la salida. */ hz: number }
/** `listo` se cumple (o falla) recién cuando ffmpeg terminó del todo: desde ahí el archivo ya no está tomado. */
export interface TramoEnCurso { /** Las muestras, o null si se cortó antes de terminar. */ listo: Promise<Float32Array | null>; /** Ya no hace falta: mata a ffmpeg. */ cortar(): void }

/** Cuánto antes del tramo se empieza a decodificar (segundos), para que cuando empiece el tramo el decodificador ya venga bien. */
const PREVIO = 0.5
/**
 * Cómo se llevan los canales del tema a los dos de la salida: como lo hace el reproductor (Chromium, media/base/channel_mixing_matrix.cc),
 * para que al apretar la onda no cambie el volumen. Con `-ac 2`, ffmpeg a un tema mono lo bajaba 3 dB por lado (medido el 25/12: un
 * pico de 0,500 salía en 0,354) y el reproductor lo copia entero. Acá: `aformat` deja como están el mono y el estéreo y lleva a estéreo
 * lo que trae más canales (centro y traseros a 0,707, igual que Chromium; `lfe_mix_level 1` suma el de graves también a 0,707, que
 * ffmpeg solo lo tira); después `pan` copia el único canal de un mono (`FC`) entero a los dos lados (un estéreo no trae `FC`: queda
 * igual). Medido canal por canal en mono, estéreo, 2.1, 3.0, cuadrafónico, 5.0, 5.1 y 7.1. No hace falta saber de antemano cuántos trae.
 */
const A_ESTEREO = ['-af', 'aformat=channel_layouts=mono|stereo,pan=stereo|FL=FL+FC|FR=FR+FC', '-lfe_mix_level', '1']
/** Lo más que se saca de una vez (segundos): más que esto no es un tramo. */
export const TRAMO_MAX = 60

/** Lo más lejos que puede empezar (segundos: once días) y lo menos que puede durar. */
const DESDE_MAX = 1e6, TRAMO_MIN = 0.001
/** Cuánto espera `frenar` a que cierren los ffmpeg que cortó (ms): como la gracia de core/sinavance.ts. Lo normal son milisegundos. */
export const TOPE_FRENO_MS = 5000

/** ¿Un pedido razonable? Viene de la pantalla: no se le cree. */
export const pedidoValido = (p: PedidoTramo): boolean =>
  Number.isFinite(p.desde) && p.desde >= 0 && p.desde <= DESDE_MAX && Number.isFinite(p.segundos) && p.segundos >= TRAMO_MIN && p.segundos <= TRAMO_MAX
  && Number.isInteger(p.hz) && p.hz >= 8000 && p.hz <= 192_000
/** Un tiempo como lo entiende ffmpeg: al milisegundo y sin exponente (un «1e-7» no lo sabe leer). */
const tiempo = (s: number) => String(Math.round(s * 1000) / 1000)

/**
 * Decodifica el tramo. Las muestras se van copiando a un solo bloque del tamaño justo a medida que llegan (sin juntar pedazos al final).
 * Si el tema termina antes, el tramo sale más corto. Si ffmpeg falla (el archivo no está, no es música que PAILA abra), `listo` falla.
 * (`lanzar`: para los tests.)
 */
export function tramoPcm(ffmpeg: string, archivo: string, p: PedidoTramo, lanzar = lanzarFfmpeg): TramoEnCurso {
  let cortado = false, proc: ReturnType<typeof lanzarFfmpeg> | null = null
  const listo = new Promise<Float32Array | null>((resolve, reject) => {
    // cerca del principio no se salta (un «saltar a 0» le corre el arranque a un M4A): se decodifica desde el principio, que ahí es nada
    const desde = Number(tiempo(p.desde)), salta = desde > PREVIO, recorte = salta ? PREVIO : desde
    const args = ['-v', 'error', '-nostdin', ...(salta ? ['-ss', tiempo(desde - PREVIO)] : []), '-i', archivo, ...(recorte > 0 ? ['-ss', tiempo(recorte)] : []), '-t', tiempo(p.segundos),
      '-map', '0:a:0', '-vn', ...A_ESTEREO, '-ar', String(p.hz), '-f', 'f32le', 'pipe:1']
    proc = lanzar(ffmpeg, args, reject, { apuro: true })
    const tope = Math.ceil(p.segundos * p.hz) * 8, bytes = new Uint8Array(new ArrayBuffer(tope))
    let n = 0, err = ''
    proc.stdout.on('data', (b: Buffer) => { const cabe = Math.min(b.length, tope - n); if (cabe > 0) { bytes.set(cabe === b.length ? b : b.subarray(0, cabe), n); n += cabe } })
    proc.stderr.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-4000) })
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (cortado) resolve(null)
      else if (code !== 0) reject(new Error(motivo(err, `ffmpeg ${code}`)))
      else resolve(n === tope ? new Float32Array(bytes.buffer) : new Float32Array(bytes.buffer.slice(0, n & ~7))) // más corto: el tema terminó antes
    })
  })
  return { listo, cortar: () => { cortado = true; proc?.kill() } }
}

/** Un tramo ya decodificado que espera a que lo vengan a buscar: su llave y cuántos números tiene (dos por muestra: izquierda y derecha). */
export interface TramoListo { llave: number; numeros: number }
/** Lo más que se entrega de una vez (números). */
export const PARTE_MAX = 1 << 20

/**
 * De a un tramo por vez: el pedido que llega corta al anterior, que ya no sirve (la mano ya está en otro lado). Lo que no se puede
 * (pedido disparatado, el tema no está, no es música que PAILA abra) da null: la onda se arrastra muda, como antes.
 *
 * El tramo se entrega de a partes (`parte`). Entero son 15 MB que la pantalla recibiría de un saque, y mientras los recibe no dibuja:
 * medido el 24/12, la onda se quedaba clavada 65 ms cada vez que llegaba uno. Cuando se entregó la última parte, se suelta.
 *
 * Mientras ffmpeg saca un tramo tiene tomado el archivo, y Windows no deja renombrarlo ni moverlo (medido el 25/12: «lo tiene abierto
 * otro programa» durante todo el pedido). Por eso, antes de escribir o mover archivos, PAILA llama a `frenar` (electron/sueltos.ts, el
 * `withPaused` de main.ts): corta lo que haya, espera a que ffmpeg termine de verdad y, hasta que se le avise, no saca más (los pedidos
 * dan null: la onda se arrastra muda ese rato).
 * (`decodificar` y `topeMs`: para los tests.)
 */
export function unoPorVez(ffmpeg: string | null, decodificar = tramoPcm, topeMs = TOPE_FRENO_MS) {
  let enCurso: TramoEnCurso | null = null, listo: { llave: number; datos: Float32Array } | null = null, llaves = 0, frenos = 0
  /** Los ffmpeg que todavía no terminaron (el de ahora y los cortados que se están yendo), cada uno con el archivo que tiene tomado. */
  const vivos = new Map<Promise<void>, string>()
  /** Los que no cerraron dentro del tope de un `frenar`: nadie los espera más, y de su archivo no se saca otro tramo hasta que cierren. */
  const colgados = new Set<Promise<void>>()
  // matar puede fallar (el proceso ya no está, o el sistema no deja): se sigue igual, y si quedó vivo lo espera `frenar`
  const cortar = () => { try { enCurso?.cortar() } catch { /* seguir */ } enCurso = null }
  const tomado = (archivo: string) => { for (const v of colgados) if (vivos.get(v) === archivo) return true; return false }
  return {
    async pedir(archivo: string | null | undefined, p: PedidoTramo): Promise<TramoListo | null> {
      cortar()
      listo = null
      if (frenos || !archivo || !ffmpeg || !pedidoValido(p) || tomado(archivo)) return null
      const t = enCurso = decodificar(ffmpeg, archivo, p)
      const fin = t.listo.then(() => {}, () => {}).then(() => { vivos.delete(fin); colgados.delete(fin) })
      vivos.set(fin, archivo)
      let datos: Float32Array | null = null
      try { datos = await t.listo } catch { /* null: no se pudo */ }
      if (enCurso !== t) return null // llegó otro pedido mientras tanto
      enCurso = null
      if (!datos) return null
      listo = { llave: ++llaves, datos }
      return { llave: listo.llave, numeros: datos.length }
    },
    /** `cuantos` números del tramo `llave` a partir de `desde`; null si ese tramo ya no está (lo pisó otro pedido) o el pedido no tiene sentido. */
    parte(llave: number, desde: number, cuantos: number): Float32Array | null {
      if (!listo || listo.llave !== llave || !Number.isInteger(desde) || !Number.isInteger(cuantos) || desde < 0 || cuantos <= 0 || cuantos > PARTE_MAX || desde >= listo.datos.length) return null
      const parte = listo.datos.slice(desde, desde + cuantos)
      if (desde + cuantos >= listo.datos.length) listo = null
      return parte
    },
    /** Ese tramo ya no se va a venir a buscar (la onda de cerca se cerró a mitad de traerlo): no queda guardado. */
    soltar(llave: number) { if (listo?.llave === llave) listo = null },
    /**
     * PAILA va a escribir o mover archivos. Desde ya no se lanza ningún ffmpeg, hasta llamar a lo que devuelve. Se cumple cuando los
     * que había cerraron de verdad (ninguno tiene nada abierto; es lo de siempre, unos milisegundos) o, si alguno no cierra (un disco
     * que dejó de responder), a los `topeMs`: la operación sigue igual, que lo que escribe ya sabe esperar un archivo
     * tomado, y esa operación puede ser en otro disco. El que no cerró queda anotado: no se lo espera de nuevo, y de su
     * archivo no se saca otro tramo hasta que cierre.
     */
    async frenar(): Promise<() => void> {
      frenos++
      cortar()
      const esperados = [...vivos.keys()].filter((v) => !colgados.has(v))
      if (esperados.length) {
        let reloj!: ReturnType<typeof setTimeout>
        const tope = new Promise<boolean>((r) => { reloj = setTimeout(() => r(false), topeMs) })
        const cerraron = await Promise.race([Promise.all(esperados).then(() => true), tope])
        clearTimeout(reloj) // no queda ningún temporizador vivo
        if (!cerraron) for (const v of esperados) if (vivos.has(v)) colgados.add(v)
      }
      let hecho = false
      return () => { if (!hecho) { hecho = true; frenos-- } }
    },
  }
}
