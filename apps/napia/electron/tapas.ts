// Las tapas de lo que bajó NAPIA (`napia://tapa/?p=<archivo>`): la que el archivo trae adentro, achicada. Queda guardada en los datos de
// NAPIA, así se sigue viendo cuando el tema pasa a tu música y el archivo ya no está donde llegó. Solo lee: no toca la música ni sale a
// internet. Sin tapa contesta 404 y la pantalla pone su dibujo (TapaDeDisco, @paila/diseno).
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app, nativeImage } from 'electron'
import { fechaDeStat } from '@paila/core/fecha-archivo'
import { bytesDeTapa } from '@paila/core/tapa-adentro'

const LADO = 240
/** Cuántas se guardan: las más viejas se van (son unos 10 KB cada una). */
const TOPE = 1500
const DE_MUSICA = /\.(mp3|flac|m4a|aac|ogg|opus|wav|aiff?|wma|ape|wv)$/i
const carpeta = () => path.join(app.getPath('userData'), 'tapas')

/** Solo archivos de música de un disco de esta compu: una ruta de red haría que Windows se conecte a otra máquina con solo mostrar una imagen. */
export const seMira = (f: string) => path.isAbsolute(f) && !/^[\\/]{2}/.test(f) && DE_MUSICA.test(f)

const responde = (b: Buffer) => new Response(new Uint8Array(b), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=3600' } })
const nada = () => new Response(null, { status: 404 })

export function tapaBajada(url: string): Response {
  const f = new URL(url).searchParams.get('p') ?? ''
  if (!seMira(f)) return nada()
  const guardada = path.join(carpeta(), `${createHash('sha1').update(f.toLowerCase()).digest('hex')}.jpg`)
  try { return responde(fs.readFileSync(guardada)) } catch { /* todavía no se miró */ }
  try {
    if (!fs.existsSync(f)) return nada()
    const bytes = bytesDeTapa(f), i = bytes ? nativeImage.createFromBuffer(bytes) : null
    if (!i || i.isEmpty()) return nada()
    const { width, height } = i.getSize()
    const chica = i.resize({ ...(width < height ? { width: LADO } : { height: LADO }), quality: 'good' }).toJPEG(82)
    try { fs.mkdirSync(carpeta(), { recursive: true }); fs.writeFileSync(guardada, chica) } catch { /* sin lugar: se muestra igual */ }
    return responde(chica)
  } catch { return nada() } // el archivo está en uso o no se entiende
}

/** Las más viejas, afuera (al rato de abrir). */
export function limpiarTapas() {
  try {
    const xs = fs.readdirSync(carpeta()).filter((x) => x.endsWith('.jpg')).map((x) => ({ x: path.join(carpeta(), x), t: fechaDeStat(fs.statSync(path.join(carpeta(), x))) })).sort((a, b) => b.t - a.t)
    for (const { x } of xs.slice(TOPE)) fs.rmSync(x, { force: true })
  } catch { /* todavía no hay ninguna */ }
}
