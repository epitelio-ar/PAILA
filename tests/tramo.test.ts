// El tramo de sonido que se trae para arrastrar la onda de cerca (core/tramo.ts, E98): que caiga en el lugar exacto del tema en cada
// formato (lo que se oye al arrastrar tiene que ser lo que está dibujado bajo la línea), que salga a la frecuencia pedida, que se pueda
// cortar por la mitad y que pase por el freno de formatos como todo lo que PAILA abre. Y que salga igual de fuerte que el tema, con uno,
// dos o más canales (el reproductor copia el mono entero a los dos lados). Audio inventado con ffmpeg.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { conFreno } from '@paila/core/freno'
import { lanzarFfmpeg } from '@paila/core/sinavance'
import { pedidoValido, tramoPcm, unoPorVez } from '@paila/core/tramo'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const DUR = 60
/** Cada formato con cómo se arma. La primera mitad es casi silencio y la segunda ruido fuerte: en los de tasa variable, el peor caso para saltar. */
const FORMATOS: Record<string, string[]> = {
  'tema.flac': ['-c:a', 'flac'],
  'tema.wav': ['-c:a', 'pcm_s16le'],
  'tema.aiff': ['-c:a', 'pcm_s16be'],
  'parejo.mp3': ['-c:a', 'libmp3lame', '-b:a', '320k'],
  'variable.mp3': ['-c:a', 'libmp3lame', '-q:a', '0'],
  'variable-sin-tabla.mp3': ['-c:a', 'libmp3lame', '-q:a', '0', '-write_xing', '0'],
  'tema.m4a': ['-c:a', 'aac', '-b:a', '192k'],
  'alac.m4a': ['-c:a', 'alac'],
  'tema.ogg': ['-c:a', 'libvorbis', '-q:a', '5'],
  'tema.wv': ['-c:a', 'wavpack'],
}
/** Los mismos, en estéreo con otra cosa de cada lado (los de arriba son mono). */
const ESTEREO: Record<string, string[]> = { 'dos.flac': ['-c:a', 'flac'], 'dos.mp3': ['-c:a', 'libmp3lame', '-q:a', '2'], 'dos.m4a': ['-c:a', 'alac'] }
const TODOS = [...Object.keys(FORMATOS), ...Object.keys(ESTEREO)]
let dir: string
const f = (n: string) => path.join(dir, n)

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-tramo-'))
  // un clic cada medio segundo, un tono que sube y, desde la mitad, ruido
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', `aevalsrc=exprs=0.05*sin(2*PI*(200*t+1.5*t*t))+0.9*lt(mod(t\\,0.5)\\,0.002)+(random(0)*2-1)*0.2*gte(t\\,${DUR / 2}):s=44100:d=${DUR}`, '-c:a', 'pcm_s16le', f('base.wav')])
  for (const [n, opc] of Object.entries(FORMATOS)) execFileSync(ffmpeg, ['-v', 'error', '-i', f('base.wav'), ...opc, f(n)])
  // a la izquierda lo mismo; a la derecha, otro tono más bajo, sin clics
  execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', `aevalsrc=exprs=0.05*sin(2*PI*(200*t+1.5*t*t))+0.9*lt(mod(t\\,0.5)\\,0.002)|0.3*sin(2*PI*330*t):s=44100:d=${DUR}`, '-c:a', 'pcm_s16le', f('dos.wav')])
  for (const [n, opc] of Object.entries(ESTEREO)) execFileSync(ffmpeg, ['-v', 'error', '-i', f('dos.wav'), ...opc, f(n)])
  // para el nivel: un tono de pico 0,5 en mono, y el mismo en estéreo con la derecha a la mitad; y uno de seis canales con un valor fijo en cada uno
  const tono = (canales: string, mas = '') => ['-v', 'error', '-f', 'lavfi', '-i', `aevalsrc=exprs=${canales}:s=44100:d=4${mas}`]
  execFileSync(ffmpeg, [...tono('0.5*sin(2*PI*220*t)'), '-c:a', 'flac', f('nivel-mono.flac')])
  execFileSync(ffmpeg, [...tono('0.5*sin(2*PI*220*t)'), '-c:a', 'libmp3lame', '-b:a', '192k', f('nivel-mono.mp3')])
  execFileSync(ffmpeg, [...tono('0.5*sin(2*PI*220*t)|0.25*sin(2*PI*220*t)'), '-c:a', 'flac', f('nivel-estereo.flac')])
  execFileSync(ffmpeg, [...tono(SEIS.join('|'), ':c=5.1'), '-c:a', 'flac', f('nivel-seis.flac')])
  // una lista de archivos llamada como un tema: sin el freno, ffmpeg la abre y saca el sonido del WAV al que apunta
  fs.writeFileSync(f('lista.mp3'), "ffconcat version 1.0\nfile 'tema.wav'\n")
})
afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }) })

/** Lo que trae cada canal del de seis (izquierda, derecha, centro, graves, atrás izquierda, atrás derecha): un valor fijo. */
const SEIS = [0.1, 0.2, 0.04, 0.08, 0.02, 0.01]

/**
 * El mismo pedazo sacado sin saltar: ffmpeg decodifica desde el principio y tira lo de antes. Lento, pero es la verdad. Sale con los
 * canales que trae el archivo, sin que ffmpeg los reparta: un mono se copia acá, entero, a los dos lados.
 */
function exacto(archivo: string, desde: number, segundos: number, hz: number): Float32Array {
  const mono = !path.basename(archivo).startsWith('dos.')
  const b = execFileSync(ffmpeg, conFreno(['-v', 'error', '-i', archivo, '-ss', String(desde), '-t', String(segundos), '-map', '0:a:0', '-ar', String(hz), '-f', 'f32le', 'pipe:1']), { maxBuffer: 1 << 28 })
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~(mono ? 3 : 7))))
  if (!mono) return x
  const dos = new Float32Array(x.length * 2)
  for (let i = 0; i < x.length; i++) dos[2 * i] = dos[2 * i + 1] = x[i]
  return dos
}
/** Lo más fuerte de un lado (0 izquierda, 1 derecha), dejando afuera los bordes. */
function pico(t: Float32Array, lado: number) {
  let m = 0
  for (let i = 2000 + lado; i < t.length - 2000; i += 2) m = Math.max(m, Math.abs(t[i]))
  return m
}
/** Cuántas muestras de cada mil no son iguales entre dos tramos, sin dejar nada afuera (el arranque del tramo también cuenta). */
function distintas(a: Float32Array, b: Float32Array) {
  let n = 0
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (Math.abs(a[i] - b[i]) > 1e-4) n++
  return (n / Math.min(a.length, b.length)) * 1000
}
/**
 * ¿El mismo sonido en el mismo lugar? Idéntico muestra por muestra, salvo en AAC: ahí un pedacito de unos 10 ms junto a un golpe sale
 * distinto según desde dónde viene decodificando (medido: 3 de cada mil muestras); no es un corrimiento: el golpe tiene que caer igual, y
 * el arranque del tramo (lo primero que se rompe si se salta mal) tiene que ser idéntico.
 */
const igual = (n: string, t: Float32Array, verdad: Float32Array) =>
  (n === 'tema.m4a' ? distintas(t, verdad) < 10 && golpe(t) === golpe(verdad) && distintas(t.subarray(0, 8192), verdad.subarray(0, 8192)) === 0 : distintas(t, verdad) === 0)
/** En qué muestra empieza el primer golpe que no está cortado por el borde. */
function golpe(t: Float32Array) {
  for (let i = 200; i < t.length / 2; i++) if (Math.abs(t[2 * i]) > 0.5) return i
  return -1
}

/** Uno largo de sacar (un minuto a 192.000: 90 MB), para agarrarlo por la mitad. */
const LARGO = { desde: 0, segundos: 60, hz: 192000 }
/** Lanza ffmpeg como siempre y deja ver el proceso, con qué se lo pidió y cuándo empezó a sacar sonido (ya tiene abierto el archivo). */
function espiando() {
  const lanzados: { proc: ReturnType<typeof lanzarFfmpeg>; apuro?: boolean; sacando: Promise<void> }[] = []
  const lanzar: typeof lanzarFfmpeg = (ff, args, alCortar, o) => {
    const proc = lanzarFfmpeg(ff, args, alCortar, o)
    lanzados.push({ proc, apuro: o?.apuro, sacando: new Promise((ok) => { proc.stdout.once('data', () => ok()) }) })
    return proc
  }
  return { lanzados, lanzar }
}
/** ¿Se puede mover ese archivo ahora mismo? (Windows no deja si otro programa lo tiene abierto.) */
function seMueve(archivo: string) {
  try { fs.renameSync(archivo, archivo + '.movido'); fs.renameSync(archivo + '.movido', archivo); return true } catch { return false }
}

describe('el tramo de sonido para arrastrar la onda', () => {
  // a la frecuencia del archivo, para mirar solo el salto: tiene que dar lo mismo que decodificar desde el principio, muestra por muestra
  it.each(TODOS)('%s: cae en el lugar exacto desde la primera muestra, en la parte callada y en la de ruido', async (n) => {
    for (const desde of [0, 0.3, 7, 22.25, 41]) {
      const t = (await tramoPcm(ffmpeg, f(n), { desde, segundos: 4, hz: 44100 }).listo)!, verdad = exacto(f(n), desde, 4, 44100)
      // (un OGG no da la cuenta justa de muestras ni decodificando entero: a veces sobran 16, y al principio faltan 300; de más no se trae nunca)
      expect([n, desde, t.length, igual(n, t, verdad)]).toEqual([n, desde, Math.min(verdad.length, 4 * 44100 * 2), true])
      expect([n, desde, Math.abs(t.length / 2 - 4 * 44100) <= (n.endsWith('.ogg') ? 441 : 0)]).toEqual([n, desde, true])
    }
  })

  it.each(TODOS)('%s: y a la frecuencia de la salida (48.000) también', async (n) => {
    for (const desde of [0, 7, 41]) {
      const t = (await tramoPcm(ffmpeg, f(n), { desde, segundos: 4, hz: 48000 }).listo)!, verdad = exacto(f(n), desde, 4, 48000)
      // el OGG, al cambiarle la frecuencia, queda corrido una fracción de muestra (0,02 ms): se mira dónde cae el golpe
      if (n.endsWith('.ogg')) expect([n, desde, Math.abs(golpe(t) - golpe(verdad)) <= 1]).toEqual([n, desde, true])
      else expect([n, desde, t.length, igual(n, t, verdad)]).toEqual([n, desde, 4 * 48000 * 2, true])
    }
  })

  it('el clic está donde tiene que estar: a los 7,5 s del tema, es decir a medio segundo de un tramo que arranca en 7', async () => {
    const t = (await tramoPcm(ffmpeg, f('tema.flac'), { desde: 7, segundos: 2, hz: 48000 }).listo)!
    let clic = -1
    for (let i = 100; i < t.length / 2 && clic < 0; i++) if (Math.abs(t[2 * i]) > 0.5) clic = i
    expect(Math.abs(clic - 24000)).toBeLessThanOrEqual(2)
    expect(t[2 * clic]).toBe(t[2 * clic + 1]) // estéreo intercalado: un tema mono suena igual por los dos lados
  })

  it('sale igual de fuerte que el tema: un mono entero a los dos lados (no 3 dB menos), y un estéreo con cada lado en el suyo', async () => {
    const p = { desde: 1, segundos: 2, hz: 48000 }
    const de = async (n: string) => { const t = (await tramoPcm(ffmpeg, f(n), p).listo)!; return [pico(t, 0), pico(t, 1)] }
    const mono = await de('nivel-mono.flac'), mp3 = await de('nivel-mono.mp3'), dos = await de('nivel-estereo.flac')
    expect(mono[0]).toBeCloseTo(0.5, 3); expect(mono[1]).toBeCloseTo(0.5, 3)
    expect(Math.abs(mp3[0] - 0.5)).toBeLessThan(0.03); expect(mp3[1]).toBe(mp3[0]) // el MP3 no guarda el pico justo
    expect(dos[0]).toBeCloseTo(0.5, 3); expect(dos[1]).toBeCloseTo(0.25, 3)
  })

  it('con más de dos canales los reparte como el reproductor: centro, traseros y graves a 0,707 de cada lado, sin achicar el resto', async () => {
    const t = (await tramoPcm(ffmpeg, f('nivel-seis.flac'), { desde: 1, segundos: 2, hz: 48000 }).listo)!
    const [izq, der, centro, graves, atrasIzq, atrasDer] = SEIS, m = Math.SQRT1_2
    expect(pico(t, 0)).toBeCloseTo(izq + m * (centro + graves + atrasIzq), 3)
    expect(pico(t, 1)).toBeCloseTo(der + m * (centro + graves + atrasDer), 3)
  })

  it('sale a la frecuencia que se pide', async () => {
    const t = (await tramoPcm(ffmpeg, f('tema.flac'), { desde: 10, segundos: 3, hz: 44100 }).listo)!
    expect(t.length).toBe(3 * 44100 * 2)
  })

  it('cerca del final sale más corto, y más allá del final, vacío', async () => {
    const t = (await tramoPcm(ffmpeg, f('tema.flac'), { desde: DUR - 3, segundos: 10, hz: 48000 }).listo)!
    expect(Math.abs(t.length / 2 / 48000 - 3)).toBeLessThan(0.01)
    expect(t.buffer.byteLength).toBe(t.length * 4) // sin relleno: no viaja a la pantalla lo que no trae sonido
    const nada = (await tramoPcm(ffmpeg, f('tema.flac'), { desde: DUR + 5, segundos: 10, hz: 48000 }).listo)!
    expect(nada.length).toBe(0)
  })

  it('se puede cortar: el que ya no hace falta termina enseguida y da null', async () => {
    const t = tramoPcm(ffmpeg, f('variable.mp3'), { desde: 50, segundos: 40, hz: 48000 })
    t.cortar()
    expect(await t.listo).toBeNull()
    const u = tramoPcm(ffmpeg, f('tema.flac'), { desde: 0, segundos: 40, hz: 48000 })
    setTimeout(() => u.cortar(), 5)
    const r = await u.listo
    expect(r === null || r.length > 0).toBe(true)
  })

  it('cortar mata a ffmpeg de verdad (no lo deja terminar solo), y se lo lanza con apuro: hay alguien esperando para oírlo', async () => {
    const { lanzados, lanzar } = espiando()
    const t = tramoPcm(ffmpeg, f('tema.flac'), LARGO, lanzar)
    await lanzados[0].sacando
    t.cortar()
    expect(await t.listo).toBeNull()
    const { proc, apuro } = lanzados[0]
    expect([proc.killed, proc.exitCode === 0, proc.exitCode !== null || proc.signalCode !== null, apuro]).toEqual([true, false, true, true])
  })

  it('antes de escribir o mover archivos: frenar corta, espera a que ffmpeg suelte el archivo de verdad y no deja sacar otro hasta que se avise', async () => {
    const { lanzados, lanzar } = espiando(), t = unoPorVez(ffmpeg, (ff, a, p) => tramoPcm(ff, a, p, lanzar)), dos = { desde: 7, segundos: 2, hz: 48000 }
    fs.copyFileSync(f('tema.flac'), f('tomado.flac'))
    for (let vez = 0; vez < 4; vez++) {
      const pedido = t.pedir(f('tomado.flac'), LARGO)
      await lanzados.at(-1)!.sacando
      if (vez % 2) await new Promise((r) => setTimeout(r, 40)) // también más adentro
      if (process.platform === 'win32') expect([vez, seMueve(f('tomado.flac'))]).toEqual([vez, false]) // mientras lo saca, está tomado
      const seguir = await t.frenar()
      expect([vez, seMueve(f('tomado.flac')), await pedido, lanzados.at(-1)!.proc.killed]).toEqual([vez, true, null, true]) // ya en el momento en que frenar se cumple; y lo cortó, no esperó a que terminara
      const antes = lanzados.length
      expect([await t.pedir(f('tomado.flac'), dos), lanzados.length]).toEqual([null, antes]) // frenado: ni lo intenta
      seguir(); seguir() // avisar dos veces no cuenta doble
    }
    // un pedido pisado por otro también se espera: el cortado puede tardar un instante en irse
    const pisado = t.pedir(f('tomado.flac'), LARGO)
    await lanzados.at(-1)!.sacando
    const nuevo = t.pedir(f('tema.wav'), LARGO), otroFreno = await t.frenar(), seguir = await t.frenar()
    expect([seMueve(f('tomado.flac')), seMueve(f('tema.wav')), await pisado, await nuevo]).toEqual([true, true, null, null])
    seguir()
    expect(await t.pedir(f('tomado.flac'), dos)).toBeNull() // dos que frenaron: hasta que no avisen los dos, nada
    otroFreno()
    expect((await t.pedir(f('tomado.flac'), dos))!.numeros).toBe(2 * 48000 * 2) // y después, como siempre
  })

  it('un tiempo que ffmpeg no sabe leer (con exponente) se redondea al milisegundo: da lo mismo que el de al lado', async () => {
    const de = async (desde: number) => (await tramoPcm(ffmpeg, f('tema.flac'), { desde, segundos: 1, hz: 44100 }).listo)!
    const cero = await de(0), medio = await de(0.5)
    expect(cero.length).toBe(44100 * 2)
    expect(await de(1e-7)).toEqual(cero)
    expect(await de(0.5000001)).toEqual(medio)
  })

  it('pasa por el freno de formatos: lo que no es música no se abre', async () => {
    await expect(tramoPcm(ffmpeg, f('lista.mp3'), { desde: 0, segundos: 4, hz: 48000 }).listo).rejects.toThrow(/no es un formato de música/)
    await expect(tramoPcm(ffmpeg, f('no-esta.flac'), { desde: 0, segundos: 4, hz: 48000 }).listo).rejects.toThrow()
  })

  it('de a uno por vez: el pedido que llega corta al anterior, y lo que no se puede da null sin romper', async () => {
    const t = unoPorVez(ffmpeg), dos = { desde: 7, segundos: 2, hz: 48000 }
    const viejo = t.pedir(f('variable.mp3'), { desde: 50, segundos: 8, hz: 48000 }), nuevo = t.pedir(f('tema.flac'), dos)
    expect(await viejo).toBeNull()
    expect((await nuevo)!.numeros).toBe(2 * 48000 * 2)
    expect((await t.pedir(f('tema.flac'), dos))!.numeros).toBe(2 * 48000 * 2) // el que terminó no deja nada colgado
    for (const mal of [f('no-esta.flac'), f('lista.mp3'), undefined]) expect([mal, await t.pedir(mal, dos)]).toEqual([mal, null])
    expect(await t.pedir(f('tema.flac'), { ...dos, segundos: 7200 })).toBeNull()
    expect(await unoPorVez(null).pedir(f('tema.flac'), dos)).toBeNull()
  })

  it('al anterior lo corta de verdad (no lo deja decodificando para nada), y al que terminó no lo toca', async () => {
    const cortados: string[] = []
    const t = unoPorVez(ffmpeg, (ff, archivo, p) => { const real = tramoPcm(ff, archivo, p); return { listo: real.listo, cortar: () => { cortados.push(path.basename(archivo)); real.cortar() } } })
    const dos = { desde: 7, segundos: 2, hz: 48000 }
    const viejo = t.pedir(f('variable.mp3'), dos), nuevo = t.pedir(f('tema.flac'), dos)
    expect([await viejo, (await nuevo)!.numeros, cortados]).toEqual([null, 2 * 48000 * 2, ['variable.mp3']])
    await t.pedir(f('tema.wav'), dos)
    expect(cortados).toEqual(['variable.mp3'])
  })

  it('el tramo se entrega de a partes que, juntas, son el tramo entero; entregada la última se suelta, y el de un pedido pisado ya no está', async () => {
    const t = unoPorVez(ffmpeg), p = { desde: 7, segundos: 2, hz: 48000 }
    const entero = (await tramoPcm(ffmpeg, f('tema.flac'), p).listo)!, listo = (await t.pedir(f('tema.flac'), p))!
    const junto = new Float32Array(listo.numeros)
    for (let i = 0; i < listo.numeros; i += 50_000) junto.set(t.parte(listo.llave, i, 50_000)!, i)
    expect(junto).toEqual(entero)
    expect(t.parte(listo.llave, 0, 100)).toBeNull() // ya se entregó entero: no queda guardado
    const otro = (await t.pedir(f('tema.flac'), p))!
    expect(otro.llave).not.toBe(listo.llave)
    for (const [desde, cuantos] of [[-1, 10], [0.5, 10], [0, 0], [0, 1e9], [otro.numeros, 10], [0, NaN]]) expect([desde, cuantos, t.parte(otro.llave, desde, cuantos)]).toEqual([desde, cuantos, null])
    expect(t.parte(otro.llave, 0, 100)!.length).toBe(100)
    const tercero = t.pedir(f('tema.flac'), p) // llega otro pedido: el anterior ya no se entrega
    expect(t.parte(otro.llave, 100, 100)).toBeNull()
    const llave = (await tercero)!.llave
    expect(t.parte(llave, 0, 4)).toEqual(entero.slice(0, 4))
    t.soltar(llave + 1) // soltar otro no lo toca
    expect(t.parte(llave, 0, 4)).toEqual(entero.slice(0, 4))
    t.soltar(llave) // ya no lo van a venir a buscar: no queda guardado
    expect(t.parte(llave, 0, 4)).toBeNull()
  })

  it('un pedido disparatado no se corre', () => {
    const bien = { desde: 10, segundos: 40, hz: 48000 }
    expect(pedidoValido(bien)).toBe(true)
    for (const mal of [{ desde: -1 }, { desde: NaN }, { desde: 1e15 }, { segundos: 0 }, { segundos: 1e-9 }, { segundos: 7200 }, { hz: 100 }, { hz: 48000.5 }, { hz: 1e9 }, { desde: '3; rm' as unknown as number }]) expect([mal, pedidoValido({ ...bien, ...mal })]).toEqual([mal, false])
  })
})
