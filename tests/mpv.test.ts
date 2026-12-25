// Tests de la salida "bit perfect" (core/mpv.ts): opciones de mpv, lectura de sus salidas y de su canal de control, y mpv
// de verdad tocando un archivo con la salida nula (sin hacer sonido) si está (apps/paila/recursos/mpv o PAILA_MPV).
import { execFileSync, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listDevices, Mpv, Saltos, mpvArgs, parseDevices, parseLine, sameOut, type MpvEvent } from '@paila/core/mpv'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const exe = process.env.PAILA_MPV ?? path.join(__dirname, '..', 'apps', 'paila', 'recursos', 'mpv', 'mpv.exe')
/** Un aparato que no existe, en el formato de la salida exclusiva de cada sistema. */
const NO_DEVICE = process.platform === 'darwin' ? 'coreaudio_exclusive/NoExiste:0' : 'wasapi/{00000000-0000-0000-0000-000000000000}'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-mpv-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('mpv: opciones y lecturas', () => {
  it('abre en exclusiva, sin tocar el volumen ni el sonido, y sin caer a otra salida', () => {
    const a = mpvArgs({ device: 'wasapi/{x}', pipe: '\\\\.\\pipe\\p', ao: 'wasapi' })
    for (const o of ['--ao=wasapi', '--audio-exclusive=yes', '--audio-device=wasapi/{x}', '--audio-fallback-to-null=no', '--volume=100', '--volume-max=100', '--replaygain=no', '--no-video', '--no-config', '--input-ipc-server=\\\\.\\pipe\\p']) expect(a).toContain(o)
    expect(a.some((x) => x.startsWith('--audio-samplerate'))).toBe(false) // la frecuencia la pone el archivo
  })

  it('lee la lista de salidas de mpv (sin la automática ni las que no son WASAPI)', () => {
    const out = "List of detected audio devices:\n  'auto' (Autoselect device)\n  'wasapi/{af0c1270-97c6-43be-8354-e47a776bf051}' (Altavoz (Conexant ISST Audio))\n  'openal' (Default (openal))\n"
    expect(parseDevices(out)).toEqual([{ id: 'wasapi/{af0c1270-97c6-43be-8354-e47a776bf051}', label: 'Altavoz (Conexant ISST Audio)' }])
  })

  it('en Mac, los aparatos que mpv lista por la salida compartida, nombrados por la exclusiva (tal cual los lista mpv 0.41)', () => {
    const out = "List of detected audio devices:\n  'auto' (Autoselect device)\n  'coreaudio/BuiltInSpeakerDevice' (Bocinas de MacBook Pro)\n  'coreaudio/AppleUSBAudioEngine:Topping:D10:1:1' (D10)\n  'avfoundation/BuiltInSpeakerDevice' (Bocinas de MacBook Pro)\n"
    const son = [{ id: 'coreaudio_exclusive/BuiltInSpeakerDevice', label: 'Bocinas de MacBook Pro' }, { id: 'coreaudio_exclusive/AppleUSBAudioEngine:Topping:D10:1:1', label: 'D10' }]
    expect(parseDevices(out)).toEqual(son)
    expect(parseDevices(out + "  'coreaudio_exclusive/BuiltInSpeakerDevice' (Bocinas de MacBook Pro)\n")).toEqual(son) // si algún mpv lista las dos, una vez
    expect(mpvArgs({ device: 'coreaudio_exclusive/x', pipe: '/tmp/p.sock', ao: 'coreaudio_exclusive' })).toContain('--ao=coreaudio_exclusive')
  })

  it('sabe si sale igual a como está grabado (24 bits dentro de 32 sigue intacto; otra frecuencia no)', () => {
    expect(sameOut({ samplerate: 44100, format: 's16', channels: 'stereo' }, { samplerate: 44100, format: 's16', channels: 'stereo' })).toBe(true)
    expect(sameOut({ samplerate: 96000, format: 's24', channels: 'stereo' }, { samplerate: 96000, format: 's32', channels: 'stereo' })).toBe(true)
    expect(sameOut({ samplerate: 44100, format: 's16', channels: 'stereo' }, { samplerate: 48000, format: 's16', channels: 'stereo' })).toBe(false)
    expect(sameOut({ samplerate: 44100, format: 's32', channels: 'stereo' }, { samplerate: 44100, format: 's16', channels: 'stereo' })).toBe(false)
    expect(sameOut(null, null)).toBeNull()
  })

  it('separa respuestas y avisos del canal de control', () => {
    expect(parseLine('{"data":1.5,"request_id":3,"error":"success"}')).toEqual({ reply: { id: 3, error: 'success', data: 1.5 } })
    expect(parseLine('{"event":"end-file","reason":"eof"}')?.event?.reason).toBe('eof')
    expect(parseLine('basura')).toBeNull()
  })
})

// Error del 05/12: 26 «bp:seek error running command» en ráfaga al mover la barra con la alta fidelidad.
describe('saltos de la barra (Saltos): esperan, se juntan y un rechazo de mpv no es un error', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  /** Un mpv de mentira: anota cada salto y rechaza los que digan `rechazar` (como hace mpv sin tema cargado). */
  const falso = (rechazar: (s: number, n: number) => boolean = () => false) => {
    const mandados: number[] = []
    const mandar = vi.fn(async (s: number) => {
      mandados.push(s)
      if (rechazar(s, mandados.length)) throw new Error('error running command')
    })
    return { mandados, mandar }
  }

  it('antes de que cargue el tema no manda nada; al cargar, solo el último', async () => {
    const m = falso()
    const sal = new Saltos(m.mandar)
    sal.cargando()
    for (const s of [10, 20, 30]) sal.pedir(s)
    await vi.advanceTimersByTimeAsync(1000)
    expect(m.mandados).toEqual([])
    sal.cargado()
    await vi.advanceTimersByTimeAsync(1000)
    expect(m.mandados).toEqual([30])
  })

  it('una ráfaga al arrastrar (50 movimientos) sale como un solo salto, al final', async () => {
    const m = falso()
    const sal = new Saltos(m.mandar, { respiroMs: 60 })
    sal.cargado()
    for (let i = 0; i <= 50; i++) sal.pedir(i) // todo en el mismo instante, como el arrastre
    await vi.advanceTimersByTimeAsync(500)
    expect(m.mandados).toEqual([50])
  })

  it('arrastre largo: nunca dos saltos a la vez y siempre termina en el último', async () => {
    let enVuelo = 0, maximo = 0
    const mandados: number[] = []
    const sal = new Saltos(async (s) => {
      enVuelo++; maximo = Math.max(maximo, enVuelo); mandados.push(s)
      await new Promise((r) => setTimeout(r, 100)); enVuelo--
    }, { respiroMs: 60 })
    sal.cargado()
    for (let i = 0; i < 40; i++) { sal.pedir(i); await vi.advanceTimersByTimeAsync(16) } // un movimiento por cuadro
    await vi.advanceTimersByTimeAsync(1000)
    expect(maximo).toBe(1)
    expect(mandados.length).toBeLessThan(10)
    expect(mandados.at(-1)).toBe(39)
  })

  it('si mpv rechaza un salto, lo reintenta una vez y sale; nada sube como error', async () => {
    const m = falso((_s, n) => n === 1) // el primero lo rechaza (todavía cargando)
    const sal = new Saltos(m.mandar, { respiroMs: 60, reintentoMs: 300 })
    sal.cargado()
    expect(() => sal.pedir(42)).not.toThrow()
    await vi.advanceTimersByTimeAsync(100)
    expect(m.mandados).toEqual([42])
    await vi.advanceTimersByTimeAsync(400)
    expect(m.mandados).toEqual([42, 42])
    expect(sal.descartados).toBe(0)
  })

  it('el reintento no espera si mpv avisa antes que cargó', async () => {
    const m = falso((_s, n) => n === 1)
    const sal = new Saltos(m.mandar, { respiroMs: 60, reintentoMs: 5000 })
    sal.cargado()
    sal.pedir(7)
    await vi.advanceTimersByTimeAsync(100)
    sal.cargado() // file-loaded / playback-restart
    await vi.advanceTimersByTimeAsync(100)
    expect(m.mandados).toEqual([7, 7])
  })

  it('si mpv lo rechaza dos veces, se deja pasar en silencio (una sola vez de más, no una ráfaga)', async () => {
    const m = falso(() => true) // mpv rechaza todo
    const sal = new Saltos(m.mandar, { respiroMs: 60, reintentoMs: 300 })
    sal.cargado()
    for (let i = 0; i < 26; i++) sal.pedir(i)
    await vi.advanceTimersByTimeAsync(5000)
    expect(m.mandados).toEqual([25, 25])
    expect(sal.descartados).toBe(1)
  })

  it('cambiar de tema tira los saltos que quedaban del anterior', async () => {
    const m = falso()
    const sal = new Saltos(m.mandar, { respiroMs: 60 })
    sal.cargado()
    sal.pedir(100)
    sal.cargando() // bp:load de otro tema antes de que salga
    await vi.advanceTimersByTimeAsync(500)
    sal.cargado()
    await vi.advanceTimersByTimeAsync(500)
    expect(m.mandados).toEqual([])
  })

  it('un pedido nuevo vale más que el reintento del viejo', async () => {
    const m = falso((_s, n) => n === 1)
    const sal = new Saltos(m.mandar, { respiroMs: 60, reintentoMs: 5000 })
    sal.cargado()
    sal.pedir(5)
    await vi.advanceTimersByTimeAsync(100)
    sal.pedir(9)
    await vi.advanceTimersByTimeAsync(100)
    expect(m.mandados).toEqual([5, 9])
  })

  it('lo pedido mientras empieza el archivo nuevo no se tira (start-file / end-file del anterior)', async () => {
    const m = falso()
    const sal = new Saltos(m.mandar, { respiroMs: 60 })
    sal.cargando() // bp:load
    sal.pedir(12)
    sal.esperar() // end-file del anterior
    sal.esperar() // start-file del nuevo
    await vi.advanceTimersByTimeAsync(500)
    expect(m.mandados).toEqual([])
    sal.cargado()
    await vi.advanceTimersByTimeAsync(500)
    expect(m.mandados).toEqual([12])
  })

  it('ignora posiciones que no son números', async () => {
    const m = falso()
    const sal = new Saltos(m.mandar)
    sal.cargado()
    sal.pedir(NaN); sal.pedir(-1)
    await vi.advanceTimersByTimeAsync(500)
    expect(m.mandados).toEqual([])
  })
})

describe.skipIf(!fs.existsSync(exe))('mpv de verdad (salida nula: no suena nada)', () => {
  it('toca un WAV de 44,1 kHz y 16 bits tal cual, avisa el tiempo y el final', async () => {
    const wav = path.join(dir, 'silencio.wav')
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', '1.2', '-c:a', 'pcm_s16le', wav])
    const events: MpvEvent[] = []
    let ended!: () => void
    const done = new Promise<void>((r) => { ended = r })
    const mpv = new Mpv(exe, (e) => { events.push(e); if (e.event === 'end-file') ended() }, () => {})
    try {
      // la primera vez que se abre mpv en una compu nueva (GitHub): si no abre su canal, que se vea cuánto se esperó y qué llegó a hacer
      const registro = path.join(dir, 'mpv.log'), t0 = Date.now()
      await mpv.start('auto', { ao: 'null', registro }).catch((e: Error) => { throw new Error(`${e.message} (a los ${Date.now() - t0} ms). Dijo: ${mpv.log || 'nada'}. Su registro: ${fs.existsSync(registro) ? fs.readFileSync(registro, 'utf8').slice(-3000) : 'no llegó a escribirlo'}`) })
      await mpv.command('observe_property', 1, 'audio-params')
      await mpv.command('observe_property', 2, 'audio-out-params')
      await mpv.command('loadfile', wav, 'replace')
      await done
      const prop = (n: string) => events.filter((e) => e.name === n && e.data).map((e) => e.data as { samplerate: number; format: string }).pop()
      expect(prop('audio-params')).toMatchObject({ samplerate: 44100, format: 's16' })
      expect(sameOut(prop('audio-params') as never, prop('audio-out-params') as never)).toBe(true)
      expect(events.find((e) => e.event === 'end-file')?.reason).toBe('eof')
    } finally { await mpv.stop() }
    expect(mpv.running).toBe(false)
  }, 90_000) // la primera vez, la Mac prepara mpv antes de dejarlo correr

  it.runIf(process.platform === 'darwin')('en Mac ve todos los aparatos que hay (con la lista vacía, la alta fidelidad no se podía elegir)', () => {
    const crudo = spawnSync(exe, ['--no-config', '--audio-device=help'], { encoding: 'utf8' }).stdout.match(/'coreaudio\/[^']+'/g) ?? []
    expect(listDevices(exe).map((d) => d.id)).toEqual(crudo.map((x) => x.slice(1, -1).replace('coreaudio/', 'coreaudio_exclusive/')))
  }, 90_000)

  it.skipIf(process.platform === 'win32')('al cerrarse no deja su canal en los temporales, tanto si lo cierra PAILA como si se muere solo; una ruta de afuera no la borra', async () => {
    const canales = () => fs.readdirSync(dir).filter((f) => f.endsWith('.sock')), afuera = path.join(dir, 'afuera.sock')
    vi.stubEnv('TMPDIR', dir)
    for (const cerrar of [(m: Mpv) => m.stop(), (m: Mpv) => m.command('quit').catch(() => {})]) {
      let murio = () => {}
      const fin = new Promise<void>((r) => { murio = r }), mpv = new Mpv(exe, () => {}, () => murio())
      await mpv.start('auto', { ao: 'null' })
      expect(canales()).toHaveLength(1)
      await cerrar(mpv); if (mpv.running) await fin
      expect(canales()).toEqual([])
    }
    vi.unstubAllEnvs()
    const mpv = new Mpv(exe, () => {}, () => {})
    await mpv.start('auto', { ao: 'null', pipe: afuera }); await mpv.stop()
    expect(canales()).toEqual(['afuera.sock'])
  }, 30_000)

  it('abrir y cerrar varias veces seguidas, también en pausa: nunca hay dos mpv a la vez y no queda ninguno', async () => {
    const mpv = new Mpv(exe, () => {}, () => {}), abiertos: { exitCode: number | null; signalCode: string | null }[] = []
    const vivos = () => abiertos.filter((p) => p.exitCode == null && p.signalCode == null).length
    for (let i = 0; i < 5; i++) {
      await mpv.start('auto', { ao: 'null' })
      abiertos.push((mpv as unknown as { proc: (typeof abiertos)[0] }).proc)
      expect(vivos()).toBe(1)
      if (i % 2) await mpv.command('set_property', 'pause', true)
      void mpv.stop() // nadie lo espera, como al cambiar de aparato o apagar y prender
    }
    await mpv.stop()
    expect(vivos()).toBe(0)
  }, 30_000)

  it('si el aparato no existe, mpv no toca por otro lado: avisa con un error', async () => {
    const events: MpvEvent[] = []
    let ended!: () => void
    const done = new Promise<void>((r) => { ended = r })
    const mpv = new Mpv(exe, (e) => { events.push(e); if (e.event === 'end-file') ended() }, () => ended())
    const wav = path.join(dir, 'silencio.wav')
    try {
      await mpv.start(NO_DEVICE)
      await mpv.command('loadfile', wav, 'replace')
      await done
      expect(events.find((e) => e.event === 'end-file')?.reason).toBe('error')
    } finally { await mpv.stop() }
  }, 30_000)

  it('sin tema cargado mpv rechaza el salto (la causa del error del 05/12); con Saltos, ninguno sube como error', async () => {
    const wav = path.join(dir, 'largo.wav')
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', '20', '-c:a', 'pcm_s16le', wav])
    let sal!: Saltos
    const mpv = new Mpv(exe, (e) => {
      if (e.event === 'file-loaded') sal.cargado()
      else if (e.event === 'playback-restart') sal.cargado()
      else if (e.event === 'start-file' || e.event === 'end-file') sal.esperar()
    }, () => {})
    const fallas: string[] = []
    sal = new Saltos((s) => mpv.command('seek', s, 'absolute').catch((e: Error) => { fallas.push(e.message); throw e }))
    try {
      await mpv.start('auto', { ao: 'null' })
      await expect(mpv.command('seek', 5, 'absolute')).rejects.toThrow(/error running command/)
      // la pausa no tiene ese problema: sin tema la acepta igual (bp:pause la sigue mandando directo)
      await mpv.command('set_property', 'pause', true)
      await mpv.command('set_property', 'pause', false)
      fallas.length = 0
      sal.cargando()
      for (let i = 0; i < 26; i++) sal.pedir(i / 2) // ráfaga antes de que cargue
      await mpv.command('loadfile', wav, 'replace')
      for (let i = 0; i < 30; i++) { sal.pedir(1 + i / 3); await new Promise((r) => setTimeout(r, 10)) } // arrastre
      await new Promise((r) => setTimeout(r, 800))
      expect(fallas).toEqual([])
      expect(sal.descartados).toBe(0)
      const pos = Number(await mpv.command('get_property', 'time-pos'))
      expect(pos).toBeGreaterThanOrEqual(10.6) // el último pedido: 1 + 29/3
    } finally { await mpv.stop() }
  }, 30_000)

  it('la pausa se conserva al soltar el archivo y volver a cargarlo, y la que se pide en el medio vale (soltarReproductor cuenta con eso)', async () => {
    const wav = path.join(dir, 'pausa.wav')
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', '60', '-c:a', 'pcm_s16le', wav])
    let listo = () => {}
    const mpv = new Mpv(exe, (e) => { if (e.event === 'playback-restart') listo() }, () => {})
    const cargar = async (...mas: unknown[]) => { const p = new Promise<void>((r) => { listo = r }); await mpv.command('loadfile', wav, 'replace', ...mas); await p }
    const estado = async () => ({ pausa: await mpv.command('get_property', 'pause'), quieto: await mpv.command('get_property', 'core-idle') })
    try {
      await mpv.start('auto', { ao: 'null' })
      await cargar(); await mpv.command('set_property', 'pause', true)
      await mpv.command('stop'); await cargar(-1, 'start=20')
      expect(await estado()).toEqual({ pausa: true, quieto: true })
      await mpv.command('stop'); await mpv.command('set_property', 'pause', false); await cargar(-1, 'start=20')
      expect(await estado()).toEqual({ pausa: false, quieto: false })
    } finally { await mpv.stop() }
  }, 30_000)
})
