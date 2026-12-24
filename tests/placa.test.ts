// Tests de "Probar la placa de video" (core/stems/placa.ts y la parte de DirectML de core/stems/modelo.ts): qué conviene según los
// tiempos y el parecido, que el informe no lleve rutas ni nombres, y que DirectML.dll se baje solo cuando se pide, verificada
// por su huella (con un "internet" de mentira: nada sale de la compu).
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { STEMS_MODEL, bajarStems, directml, motorListo, placaLista, type FetchLike, type StemsFile } from '@paila/core/stems/modelo'
import { PLACA_SEGUNDOS, errorCorto, fechaLocal, informePlaca, sinRutas, tramo, veredicto, type PlacaInforme } from '@paila/core/stems/placa'
import { STEMS_RATE } from '@paila/core/analysis/stems'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-placa-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('qué conviene', () => {
  const cpu = { carga: 1, segundos: 10 }
  it('falló si falta alguno de los dos', () => {
    expect(veredicto({ cpu, placa: null, error: 'x', pasoError: 'placa' })).toBe('fallo')
    expect(veredicto({ cpu: null, placa: null, error: 'x', pasoError: 'cpu' })).toBe('fallo')
  })
  it('distinto si no da lo mismo que el procesador, aunque sea rápida', () => {
    expect(veredicto({ cpu, placa: { carga: 1, segundos: 2, parecido: 12 }, error: null, pasoError: null })).toBe('distinto')
  })
  it('conviene solo si tarda menos de 0,8 veces', () => {
    expect(veredicto({ cpu, placa: { carga: 1, segundos: 7, parecido: 60 }, error: null, pasoError: null })).toBe('conviene')
    expect(veredicto({ cpu, placa: { carga: 1, segundos: 9, parecido: 60 }, error: null, pasoError: null })).toBe('no-conviene')
  })
})

describe('el informe', () => {
  it('saca rutas de Windows, de red y de Mac, y lo que se pida ocultar', () => {
    const t = sinRutas('falló C:\\Users\\ana\\AppData\\x.dll y F:/Música/tema.flac, \\\\server\\share y /Users/ana/Music/a.mp3 (ana)', ['ana'])
    expect(t).not.toMatch(/Users|Música|server|ana|tema/)
    expect(t).toContain('falló')
  })
  it('lleva placa, controlador y tiempos, sin el nombre del tema ni de la persona', () => {
    const i: PlacaInforme = {
      fecha: '2026-12-13 10:00', version: '0.9.0', sistema: 'Windows_NT 10.0.19045 x64', procesador: 'Intel i7', nucleos: 8, hilos: 4,
      placas: [{ nombre: 'NVIDIA Quadro M1000M', controlador: '31.0.15.3742', activa: true }], conTema: true,
      resultado: { cpu: { carga: 0.8, segundos: 12.34 }, placa: null, error: 'DML falló al leer D:\\Musica\\Gilda - No me arrepiento.flac de berna', pasoError: 'placa' },
    }
    const t = informePlaca(i, ['berna', 'Gilda - No me arrepiento.flac'])
    expect(t).toContain('Quadro M1000M')
    expect(t).toContain('31.0.15.3742')
    expect(t).toContain('12.3 s')
    expect(t).toContain('fallo')
    expect(t).not.toMatch(/Gilda|berna|Musica/)
  })
})

describe('el error en la pantalla', () => {
  it('la placa colgada (lo que pasó con la Quadro M1000M) se dice en simple', () => {
    const e = 'DML GPU readback failed with HRESULT 0x887A0006: N:\\_work\\1\\s\\onnxruntime\\DmlCommandRecorder.cpp(371) ... La GPU no responder\uFFFD'
    expect(errorCorto(e)).toMatch(/dejó de responder|stopped responding/)
    expect(errorCorto(e)).not.toContain('_work')
  })
  it('otro error: su primera línea, sin rutas', () => {
    expect(errorCorto('no se pudo abrir C:\\Users\\ana\\x.onnx\nmás')).toBe('no se pudo abrir …')
  })
  it('la fecha es la de la compu', () => {
    expect(fechaLocal(new Date(2026, 11, 13, 7, 5))).toBe('2026-12-13 07:05')
  })
})

describe('el tramo', () => {
  it('sin tema, un sonido de prueba de 10 s en estéreo', async () => {
    const [L, R] = await tramo('ffmpeg-que-no-se-usa', null)
    expect(L.length).toBe(STEMS_RATE * PLACA_SEGUNDOS)
    expect(R.length).toBe(L.length)
    expect(Math.max(...L.subarray(0, 44100).map(Math.abs))).toBeGreaterThan(0.05)
  })
})

// un .tgz de npm de mentira (como en separar-voz-modelo.test.ts)
function entrada(name: string, data: Buffer): Buffer {
  const h = Buffer.alloc(512)
  h.write(name, 0, 100, 'utf8'); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116)
  h.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124); h.write('00000000000\0', 136); h.write('        ', 148)
  h.write('0', 156); h.write('ustar\0', 257); h.write('00', 263)
  let sum = 0
  for (const b of h) sum += b
  h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148)
  return Buffer.concat([h, data, Buffer.alloc((512 - (data.length % 512)) % 512)])
}
const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex')
const NAPI = `package/bin/napi-v6/${process.platform}/${process.arch}`

describe('bajar DirectML para la prueba', () => {
  const modelo = Buffer.alloc(4096, 7), dll = Buffer.alloc(3000, 3)
  const ort = zlib.gzipSync(Buffer.concat([
    entrada('package/package.json', Buffer.from('{"name":"onnxruntime-node"}')),
    entrada(`${NAPI}/onnxruntime_binding.node`, Buffer.from('binario')),
    entrada(`${NAPI}/DirectML.dll`, dll),
    entrada(`${NAPI}/dxcompiler.dll`, Buffer.alloc(500, 1)),
    Buffer.alloc(1024),
  ]))
  const common = zlib.gzipSync(Buffer.concat([entrada('package/package.json', Buffer.from('{"name":"onnxruntime-common"}')), Buffer.alloc(1024)]))
  const files: StemsFile[] = [
    { file: STEMS_MODEL, url: 'u/modelo', bytes: modelo.length, sha256: sha(modelo) },
    { file: 'ort.tgz', url: 'u/ort', bytes: ort.length, sha256: sha(ort), paquete: 'onnxruntime-node' },
    { file: 'common.tgz', url: 'u/common', bytes: common.length, sha256: sha(common), paquete: 'onnxruntime-common' },
  ]
  const red = (pedidos: string[] = []): FetchLike => async (url) => {
    pedidos.push(url)
    const b = ({ 'u/modelo': modelo, 'u/ort': ort, 'u/common': common } as Record<string, Buffer>)[url]
    return b ? { ok: true, status: 200, body: new Blob([new Uint8Array(b)]).stream() } : { ok: false, status: 404, body: null }
  }

  it('si el motor ya estaba sin DirectML, lo vuelve a abrir con ella (y nada más de lo que sobra)', async () => {
    const d = path.join(dir, 'con')
    await bajarStems(d, red(), {}, files)
    expect(placaLista(d, dll.length)).toBe(false) // Separar voz no la baja
    const pedidos: string[] = []
    await bajarStems(d, red(pedidos), {}, files, { bytes: dll.length, sha256: sha(dll) })
    expect(pedidos).toEqual(['u/ort']) // el modelo y lo demás ya estaban
    expect(placaLista(d, dll.length)).toBe(true)
    expect(fs.existsSync(path.join(path.dirname(directml(d)), 'dxcompiler.dll'))).toBe(false)
  })

  it('si DirectML.dll no tiene la huella esperada, no queda', async () => {
    const d = path.join(dir, 'mala')
    await expect(bajarStems(d, red(), {}, files, { bytes: dll.length, sha256: '0'.repeat(64) })).rejects.toThrow(/DirectML/)
    expect(fs.existsSync(directml(d))).toBe(false)
  })

  it('si la prueba falla o no puede poner el motor nuevo, el que ya andaba queda entero', async () => {
    const d = path.join(dir, 'ya-andaba')
    await bajarStems(d, red(), {}, files)
    const motor = path.join(d, 'npm', 'node_modules', 'onnxruntime-node')
    fs.writeFileSync(path.join(motor, 'marca.txt'), 'el de antes')
    const elDeAntes = () => motorListo(d) && fs.existsSync(path.join(motor, 'marca.txt'))
    await expect(bajarStems(d, red(), {}, files, { bytes: dll.length, sha256: '0'.repeat(64) })).rejects.toThrow(/DirectML/)
    expect(elDeAntes()).toBe(true)
    // el disco no deja poner el nuevo: vuelve el que estaba
    const renombrar = fs.renameSync
    let fallas = 0
    const espia = vi.spyOn(fs, 'renameSync').mockImplementation((de, a) => { if (String(a) === motor && !fallas++) throw new Error('no se pudo'); renombrar(de, a) })
    try { await expect(bajarStems(d, red(), {}, files, { bytes: dll.length, sha256: sha(dll) })).rejects.toThrow('no se pudo') } finally { espia.mockRestore() }
    expect(elDeAntes()).toBe(true)
  })

  it('una bajada común que termina después no le saca DirectML.dll a la de la prueba', async () => {
    const d = path.join(dir, 'comun-despues')
    let soltar!: () => void
    const espera = new Promise<void>((ok) => { soltar = ok })
    const comun = bajarStems(d, async (url) => { const r = await red()(url); if (url === 'u/ort') await espera; return r }, {}, files)
    await bajarStems(d, red(), {}, files, { bytes: dll.length, sha256: sha(dll) })
    soltar()
    await comun
    expect(placaLista(d, dll.length)).toBe(true)
  })
})
