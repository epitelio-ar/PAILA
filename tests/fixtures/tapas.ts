// Ayudas de tests/tapas-volumen.test.ts (se mudaron acá para que el test entre en el tope de 350 renglones): imágenes y
// temas de prueba hechos con ffmpeg, la tapa como la guarda PAILA en un tag, y los cover.jpg que quedaron en la papelera.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')

/** Las ayudas sobre la carpeta de prueba que devuelve `carpeta()` (se crea en el beforeAll del test). */
export function ayudasTapas(carpeta: () => string) {
  /** Una imagen cuadrada de un color, guardada en la carpeta de prueba; devuelve sus bytes. */
  const img = (name: string, size: number, color = 'red') => {
    const f = path.join(carpeta(), name)
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=${size}x${size}`, '-frames:v', '1', f])
    return fs.readFileSync(f)
  }
  /** Un tema de 2 s (un tono) en M/<rel>, con esos tags. */
  const tone = (rel: string, meta: Record<string, string>, freq = 440) => {
    const out = path.join(carpeta(), 'M', ...rel.split('/'))
    fs.mkdirSync(path.dirname(out), { recursive: true })
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=2`, ...Object.entries(meta).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), out])
  }
  /** Los cover.jpg que hay en la papelera de PAILA, en las tandas con ese nombre. */
  const enPapelera = (tanda: string, nombre = /cover( \(\d+\))?\.jpg$/i) => {
    const pap = path.join(carpeta(), 'M', '_PAILA', 'papelera')
    return (fs.existsSync(pap) ? fs.readdirSync(pap) : []).filter((d) => d.includes(tanda))
      .flatMap((d) => (fs.readdirSync(path.join(pap, d), { recursive: true }) as string[]).filter((f) => nombre.test(f)).map((f) => path.join(pap, d, f)))
  }
  return { img, tone, enPapelera }
}

/** La tapa como la guarda PAILA en el campo `cover` de un tag. */
export const coverOf = (data: Buffer) => JSON.stringify({ mime: 'image/jpeg', data: data.toString('base64') })
