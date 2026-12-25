// Separar voz: lo que se baja aparte a <datos>/modelos/separar-voz, verificado por huella (SHA-256), siempre de una versión
// fija de su lugar de origen: los modelos de cada modo y onnxruntime-node (Microsoft, MIT), el motor que los corre en el
// procesador. De onnxruntime-node se saca solo lo de este sistema, sin DirectML (no hace falta): unos 30 MB de los 114 que pesa
// el paquete. DirectML.dll (la placa de video en Windows) se saca solo si se pide "Probar la placa de video" (stems/placa.ts).
// Elegidos por el autor escuchando, el 13/12 (docs/pruebas/2026-12-13-separadores.md):
// - Separar voz y Separar en 4: SCNet (starrytong, MIT), 13 MB. En 4, con la limpieza del bajo (stems/limpieza.ts).
// - Voz, la opción lenta: el BS-RoFormer de anvuew (GPL-3.0), 104 MB.
// En 4 no hay "máxima calidad": SCNet-large mejora poco (sobre todo la batería, ~1 dB) y tarda ~4 veces más con 2,6 veces la
// memoria (el autor, 13/12). Los de antes (MDX-Net Inst_HQ_3 y HT-Demucs, cuyos pesos son "solo para investigación")
// ya no se usan: si quedaron bajados, la sección ofrece borrarlos (VIEJOS).
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { textos } from '@paila/shared/idioma'
import type { StemsModo } from '@paila/shared/types'
import { reemplazar } from '../reemplazar'
import { sacarTemporal } from '../safefs'

export const STEMS_DIR = 'separar-voz'
const ORT = 'onnxruntime-node'
const NAPI = `bin/napi-v6/${process.platform}/${process.arch}/`
/** Lo de onnxruntime-node que no hace falta (la placa de video por DirectML, en Windows). */
const SOBRA = /^(DirectML|dxcompiler|dxil)\.dll$/i

export interface StemsFile {
  file: string
  url: string
  bytes: number
  sha256: string
  /** Es un paquete de npm (.tgz): se abre en npm/node_modules/<paquete> y el .tgz se borra. */
  paquete?: string
  /** Para los créditos (scripts/licencias.ts y la sección): qué es, de quién y con qué licencia. */
  nombre?: string
  autor?: string
  licencia?: string
  /** La página del original (los pesos o el código). */
  origen?: string
}

/** El motor (onnxruntime-node y su parte común, de npm): el mismo para todos los modelos. */
export const MOTOR: StemsFile[] = [
  { file: 'onnxruntime-node-1.30.0.tgz', url: 'https://registry.npmjs.org/onnxruntime-node/-/onnxruntime-node-1.30.0.tgz', bytes: 113507888, sha256: '6e3390d6b783e7be946fad629292799da28d0b42f84856e50d2c1b0383291e75', paquete: ORT, nombre: 'onnxruntime-node 1.30.0', autor: 'Microsoft', licencia: 'MIT', origen: 'https://github.com/microsoft/onnxruntime' },
  { file: 'onnxruntime-common-1.30.0.tgz', url: 'https://registry.npmjs.org/onnxruntime-common/-/onnxruntime-common-1.30.0.tgz', bytes: 66795, sha256: '7906c439e0d3e0f4048caa23b64cdfadc0f455c377f579ce1ab2a4b778f07d5f', paquete: 'onnxruntime-common', nombre: 'onnxruntime-common 1.30.0', autor: 'Microsoft', licencia: 'MIT', origen: 'https://github.com/microsoft/onnxruntime' },
]

/** SCNet (Separar voz y Separar en 4): el ONNX int8 de audiojs, en su versión fija. */
export const SCNET: StemsFile = {
  file: 'scnet.int8.onnx', url: 'https://huggingface.co/audiojs/scnet/resolve/e71bcdb42bce1d62b7fae25ba90fcbcf90f73f46/scnet.int8.onnx',
  bytes: 12900277, sha256: '98228931494151762a1c4ab1ec7899a894b1f81fd4a509921a9d2f9bacc50845',
  nombre: 'SCNet', autor: 'starrytong (pesos y código); conversión a ONNX de audiojs', licencia: 'MIT', origen: 'https://github.com/starrytong/SCNet',
}
/**
 * El BS-RoFormer de anvuew (voz, la opción lenta). No hay un ONNX publicado por su autor: es bs_roformer_ft1_anvuew_sdr_12.55.ckpt
 * (anvuew/BS-RoFormer @ 24988f47, sha256 60347271…) pasado a ONNX en fp16 con export-roformer.py de audiojs (MIT), y se
 * reparte desde las versiones del repositorio público de PAILA con su licencia (GPL-3.0) y cómo se convirtió.
 */
export const ROFORMER: StemsFile = {
  file: 'bs-roformer-anvuew-ft1.fp16.onnx', url: 'https://github.com/epitelio-ar/PAILA/releases/download/modelos-separar-1/bs-roformer-anvuew-ft1.fp16.onnx',
  bytes: 103573252, sha256: '279e70dc16510e002472186cc354385cae2978f72fb111df8d8594f4aaebbda1',
  nombre: 'BS-RoFormer ft1', autor: 'anvuew (pesos); conversión a ONNX hecha para PAILA', licencia: 'GPL-3.0', origen: 'https://huggingface.co/anvuew/BS-RoFormer',
}

/** El modelo de cada modo (el primero de su lista) y lo que se baja para él, con su tamaño y su huella. */
export const ARCHIVOS: Record<StemsModo, StemsFile[]> = {
  voz: [SCNET, ...MOTOR],
  vozmax: [ROFORMER, ...MOTOR],
  cuatro: [SCNET, ...MOTOR],
}
export const MODELO_DE: Record<StemsModo, string> = { voz: SCNET.file, vozmax: ROFORMER.file, cuatro: SCNET.file }
/** Lo de Separar voz (el de todos los días). */
export const STEMS_FILES = ARCHIVOS.voz
export const STEMS_MODEL = SCNET.file
/** Lo que se baja en total para Separar voz (para el botón "Bajar"). */
export const STEMS_BYTES = STEMS_FILES.reduce((s, f) => s + f.bytes, 0)
/** Todo lo que se puede bajar, una vez cada archivo (para los créditos). */
export const TODOS: StemsFile[] = [...new Map(Object.values(ARCHIVOS).flat().map((f) => [f.file, f])).values()]

/**
 * Los modelos de antes, que PAILA ya no usa: MDX-Net Inst_HQ_3 (Separar voz hasta el 13/12) y HT-Demucs y sus cuatro
 * especialistas (Separar en 4 y máxima calidad; sus pesos son "solo para investigación", según su autor). Si alguien los tenía
 * bajados, la sección ofrece borrarlos de la carpeta de modelos (no toca la música ni lo que ya se separó con ellos).
 */
export const VIEJOS = ['UVR-MDX-NET-Inst_HQ_3.onnx', 'htdemucs_fp16weights.onnx', 'htdemucs_ft_drums.onnx', 'htdemucs_ft_bass.onnx', 'htdemucs_ft_other.onnx', 'htdemucs_ft_vocals.onnx']
/** Los modelos viejos que siguen en la carpeta, y cuánto ocupan. */
export function viejos(dir: string): { files: string[]; bytes: number } {
  const files: string[] = []
  let bytes = 0
  for (const f of VIEJOS) { try { const st = fs.statSync(path.join(dir, f)); if (st.isFile()) { files.push(f); bytes += st.size } } catch { /* no está */ } }
  return { files, bytes }
}
/** Borra los modelos viejos (solo esos nombres, solo en la carpeta de modelos). */
export function quitarViejos(dir: string) { for (const f of VIEJOS) fs.rmSync(path.join(dir, f), { force: true }) }

const T = textos({
  distinto: { es: (f: string) => `${f} no llegó igual al original: no se usa. Probá bajarlo de nuevo.`, en: (f: string) => `${f} didn't arrive identical to the original: it isn't used. Try downloading it again.` },
  noSePudo: { es: (f: string, st: number) => `No se pudo bajar ${f} (${st})`, en: (f: string, st: number) => `Couldn't download ${f} (${st})` },
  cortado: { es: 'Se cortó la descarga', en: 'The download was stopped' },
  sinSistema: { es: 'Separar voz todavía no anda en este sistema', en: "Voice separation doesn't work on this system yet" },
})

/** "Probar la placa de video" (stems/placa.ts): de lo que sobra, solo DirectML.dll, y verificado por su propia huella. */
export const DIRECTML = { file: 'DirectML.dll', bytes: 18527584, sha256: '234e8898778cdec88d3cb0539508273494082812c968699f3de665a018971625' }

/** Qué guardar de cada paquete (la ruta adentro de su carpeta, o null). Con `placa`, también DirectML.dll. */
function guardar(paquete: string, entry: string, placa = false): string | null {
  const rel = entry.replace(/^package\//, '')
  if (rel.includes('..') || rel.startsWith('/')) return null
  if (rel === 'package.json' || rel === 'LICENSE') return rel
  if (paquete === ORT) {
    if (/^dist\/[^/]+\.js$/.test(rel)) return rel
    const f = rel.slice(NAPI.length)
    if (rel.startsWith(NAPI) && !f.includes('/') && (!SOBRA.test(f) || (placa && f === DIRECTML.file))) return rel
    return null
  }
  return /^dist\/cjs\/.+\.(js|json)$/.test(rel) ? rel : null
}

/** El binario de onnxruntime-node para este sistema (si el paquete no lo trae, Separar voz no anda acá). */
const binding = (dir: string) => path.join(dir, 'npm', 'node_modules', ORT, ...NAPI.split('/').filter(Boolean), 'onnxruntime_binding.node')
/** DirectML.dll, al lado del binario (onnxruntime la busca ahí solo si se le pide la placa). */
export const directml = (dir: string) => path.join(path.dirname(binding(dir)), DIRECTML.file)
/** ¿Está DirectML.dll, con su tamaño justo? (la huella se mira al bajarla) */
export const placaLista = (dir: string, bytes = DIRECTML.bytes) => { try { return fs.statSync(directml(dir)).size === bytes } catch { return false } }

/** ¿Está el motor (onnxruntime-node) para este sistema? */
export const motorListo = (dir: string) => fs.existsSync(binding(dir)) && fs.existsSync(path.join(dir, 'npm', 'node_modules', 'onnxruntime-common', 'package.json'))

/** ¿Falta bajar algo? (cada modelo con su tamaño justo, y el motor) */
export function stemsToDownload(dir: string, files: StemsFile[] = STEMS_FILES): boolean {
  for (const f of files.filter((x) => !x.paquete)) { try { if (fs.statSync(path.join(dir, f.file)).size !== f.bytes) return true } catch { return true } }
  return !fs.existsSync(binding(dir)) || !fs.existsSync(path.join(dir, 'npm', 'node_modules', 'onnxruntime-common', 'package.json'))
}

/** Saca de un .tgz lo que diga `keep` (null = no), sin juntarlo entero en memoria. Lee las rutas largas (ustar y pax). */
export async function sacarTgz(file: string, dest: string, keep: (entry: string) => string | null): Promise<string[]> {
  const out: string[] = []
  let buf: Buffer = Buffer.alloc(0)
  let cur: { left: number; pad: number; fd: number | null; pax: Buffer[] | null } | null = null
  let paxPath: string | null = null
  const str = (h: Buffer, a: number, b: number) => { const s = h.subarray(a, b).toString('utf8'); const z = s.indexOf('\0'); return z < 0 ? s : s.slice(0, z) }
  try {
    for await (const chunk of fs.createReadStream(file).pipe(zlib.createGunzip()) as AsyncIterable<Buffer>) {
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk
      for (;;) {
        if (!cur) {
          if (buf.length < 512) break
          const h = buf.subarray(0, 512)
          buf = buf.subarray(512)
          if (h.every((b) => b === 0)) continue
          const size = parseInt(str(h, 124, 136).trim() || '0', 8)
          const type = String.fromCharCode(h[156] || 48)
          const prefix = str(h, 345, 500), name = paxPath ?? (prefix ? `${prefix}/${str(h, 0, 100)}` : str(h, 0, 100))
          if (type !== 'x' && type !== 'g') paxPath = null
          let fd: number | null = null
          const rel = type === '0' ? keep(name) : null
          if (rel) {
            const to = path.join(dest, ...rel.split('/'))
            fs.mkdirSync(path.dirname(to), { recursive: true })
            fd = fs.openSync(to, 'w')
            out.push(rel)
          }
          cur = { left: size, pad: (512 - (size % 512)) % 512, fd, pax: type === 'x' ? [] : null }
        }
        const take = Math.min(cur.left, buf.length)
        if (take) {
          if (cur.fd != null) fs.writeSync(cur.fd, buf.subarray(0, take))
          if (cur.pax) cur.pax.push(Buffer.from(buf.subarray(0, take)))
          buf = buf.subarray(take); cur.left -= take
        }
        if (cur.left > 0 || buf.length < cur.pad) break
        buf = buf.subarray(cur.pad)
        if (cur.fd != null) fs.closeSync(cur.fd)
        if (cur.pax) paxPath = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(Buffer.concat(cur.pax).toString('utf8'))?.[1] ?? null
        cur = null
      }
    }
  } finally {
    if (cur?.fd != null) fs.closeSync(cur.fd)
  }
  return out
}

/** Lo mínimo de fetch que se usa (en la app, el `net.fetch` de Electron; en los tests, uno de mentira). */
export type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; body: ReadableStream<Uint8Array> | null }>

/**
 * Deja un paquete ya abierto y revisado en su lugar, de una vez (dos renombres seguidos, en el mismo disco): el lugar tiene siempre
 * un paquete entero o ninguno. El que estaba pasa a `viejo` y, si el nuevo no se puede poner, vuelve.
 */
function poner(nuevo: string, lugar: string, viejo: string) {
  fs.mkdirSync(path.dirname(lugar), { recursive: true })
  const habia = fs.existsSync(lugar)
  if (habia) reemplazar(lugar, viejo)
  try { reemplazar(nuevo, lugar) } catch (e) { if (habia) reemplazar(viejo, lugar); throw e }
}

/**
 * Baja lo que falta a `dir`, de a un archivo, verificando tamaño y huella antes de usarlo (a una carpeta "-bajando-…" al lado,
 * propia de esta llamada: dos bajadas a la vez ya no se borran el archivo a medio bajar una a la otra; revisión del 13/12, M6;
 * a su lugar recién cuando está bien). Los paquetes también se abren y se revisan ahí: antes se abrían en su lugar, y una bajada
 * borraba lo que la otra acababa de abrir (23/12). Lo que ya está bien no se vuelve a bajar. Con `placa` (la prueba de la placa de
 * video), el motor se vuelve a abrir con DirectML.dll si no la tenía, y DirectML.dll se verifica por su huella.
 */
export async function bajarStems(dir: string, fetch: FetchLike, on: { progress?: (bytes: number, total: number) => void; cancelled?: () => boolean } = {}, files: StemsFile[] = STEMS_FILES, placa: { bytes: number; sha256: string } | null = null): Promise<void> {
  const total = files.reduce((s, f) => s + f.bytes, 0)
  fs.mkdirSync(dir, { recursive: true })
  const tmp = fs.mkdtempSync(`${dir}-bajando-`)
  const listo = (f: StemsFile) => f.paquete ? fs.existsSync(path.join(dir, 'npm', 'node_modules', f.paquete, 'package.json')) && (f.paquete !== ORT || (fs.existsSync(binding(dir)) && (!placa || placaLista(dir, placa.bytes))))
    : (() => { try { return fs.statSync(path.join(dir, f.file)).size === f.bytes } catch { return false } })()
  let hecho = 0
  try {
    for (const f of files) {
      if (listo(f)) { hecho += f.bytes; on.progress?.(hecho, total); continue }
      const r = await fetch(f.url)
      if (!r.ok || !r.body) throw new Error(T.noSePudo(f.file, r.status))
      const part = path.join(tmp, f.file)
      const hash = crypto.createHash('sha256'), fd = fs.openSync(part, 'w')
      let n = 0
      try {
        const reader = r.body.getReader()
        for (;;) {
          if (on.cancelled?.()) { await reader.cancel(); throw new Error(T.cortado) }
          const { done, value } = await reader.read()
          if (done) break
          hash.update(value); fs.writeSync(fd, value); n += value.length
          on.progress?.(hecho + n, total)
        }
      } finally { fs.closeSync(fd) }
      if (n !== f.bytes || hash.digest('hex') !== f.sha256) { sacarTemporal(part, 'bajar el modelo'); throw new Error(T.distinto(f.file)) }
      if (f.paquete) {
        const abierto = path.join(tmp, 'npm', 'node_modules', f.paquete)
        await sacarTgz(part, abierto, (e) => guardar(f.paquete!, e, !!placa))
        sacarTemporal(part, 'bajar el modelo')
        if (f.paquete === ORT && !fs.existsSync(binding(tmp))) throw new Error(T.sinSistema)
        if (f.paquete === ORT && placa) {
          const dll = fs.existsSync(directml(tmp)) ? fs.readFileSync(directml(tmp)) : null
          if (!dll) throw new Error(T.sinSistema)
          if (dll.length !== placa.bytes || crypto.createHash('sha256').update(dll).digest('hex') !== placa.sha256) throw new Error(T.distinto(DIRECTML.file))
        }
        // si mientras tanto lo dejó listo otra bajada, queda el de ella (puede tener DirectML.dll, y este no)
        if (!listo(f)) poner(abierto, path.join(dir, 'npm', 'node_modules', f.paquete), path.join(tmp, `viejo-${f.paquete}`))
      } else if (!listo(f)) reemplazar(part, path.join(dir, f.file))
      hecho += f.bytes
    }
    // para que createRequire encuentre los paquetes desde esta carpeta
    fs.writeFileSync(path.join(tmp, 'package.json'), '{"name":"paila-separar-voz","private":true}\n')
    if (!fs.existsSync(path.join(dir, 'npm', 'package.json'))) reemplazar(path.join(tmp, 'package.json'), path.join(dir, 'npm', 'package.json'))
  } finally {
    sacarTemporal(tmp, 'bajar el modelo', 5)
  }
}

/** Saca solo el modelo de un modo (el motor y los modelos que usan otros modos quedan). 'voz' saca todo (quitarStems). */
export function quitarModelo(dir: string, modo: StemsModo) {
  if (modo === 'voz') return quitarStems(dir)
  const usados = new Set((Object.keys(MODELO_DE) as StemsModo[]).filter((m) => m !== modo).map((m) => MODELO_DE[m]))
  if (!usados.has(MODELO_DE[modo])) fs.rmSync(path.join(dir, MODELO_DE[modo]), { force: true })
}
/** Lo que falta bajar de un juego (el motor puede estar ya, de otro modo). */
export function faltaBajar(dir: string, files: StemsFile[]): number {
  return files.reduce((n, f) => {
    if (f.paquete) return n + (motorListo(dir) ? 0 : f.bytes)
    try { return n + (fs.statSync(path.join(dir, f.file)).size === f.bytes ? 0 : f.bytes) } catch { return n + f.bytes }
  }, 0)
}

/**
 * Saca todo lo bajado (Configuración → Quitar), con lo que haya quedado de una bajada cortada («-bajando», «-bajando-…»). Quien
 * llama se fija antes que nadie esté bajando ni usando el motor (ipc/separar.ts, motorOcupado).
 */
export function quitarStems(dir: string) {
  fs.rmSync(dir, { recursive: true, force: true })
  const padre = path.dirname(dir), base = `${path.basename(dir)}-bajando`
  let hijos: string[] = []
  try { hijos = fs.readdirSync(padre) } catch { /* no hay carpeta */ }
  for (const n of hijos) if (n === base || n.startsWith(`${base}-`)) fs.rmSync(path.join(padre, n), { recursive: true, force: true })
}
