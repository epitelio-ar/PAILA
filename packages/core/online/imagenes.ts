// Las imágenes de internet que muestra la caja de búsqueda (tapas de discos, fotos de artistas y playlists de Deezer). La
// muestra de 30 segundos ya no: suena en el reproductor de Deezer (su widget). La pantalla nunca sale a internet: se las pide al programa (`napia://img/…`,
// `paila://img/…`), que las baja de a una, al ritmo de su servicio (online/ritmo.ts), y las guarda en una carpeta con tope de
// tamaño: al pasarse, se borran las que hace más que no se usan. Sin internet no se rompe nada: no hay imagen y la pantalla
// muestra su dibujo. Cada imagen vale 24 horas desde que se bajó (lo mismo que lo demás de Deezer, online/vence.ts: sus
// condiciones no permiten copias locales; decisión del autor, docs/DECISIONES.md): pasado eso se borra y, si se vuelve a
// mirar, se pide de nuevo. Solo se piden direcciones de los servidores permitidos (los de Deezer): la pantalla no puede hacerle
// bajar cualquier cosa al programa. Puro salvo el disco y el pedido (se prueba con los dos simulados: tests/imagenes.test.ts).
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { Polite, realFetch, type FetchFn } from './http'
import { agenteActual } from './agente'
import { VENCE_DEEZER_MS } from './vence'

/** De dónde se aceptan imágenes y muestras: los servidores de archivos de Deezer. */
export const SERVIDORES = ['dzcdn.net']
/** Cuánto ocupa la carpeta como mucho (64 MB: unas 5.000 tapas de 250 px). */
export const TOPE_IMAGENES = 64 * 1024 * 1024
/** Una imagen sola no pasa de esto (una tapa de 250 px pesa unos 12 KB; más que esto no es una tapa). */
const TOPE_UNA = 3 * 1024 * 1024
/** Después de un pedido que falló, cuánto se espera antes de volver a intentar esa misma dirección. */
const ESPERA_FALLA_MS = 30_000
/** El servicio en la fila de ritmos (ritmo.ts, `SERVICIOS`). */
export const SERVICIO_IMAGENES = 'Imágenes de Deezer'

export interface Imagen { bytes: Buffer; tipo: string }

/** ¿Se le puede pedir eso a internet? Solo https y solo a los servidores permitidos. */
export function permitida(url: string, servidores: readonly string[] = SERVIDORES): boolean {
  let u: URL
  try { u = new URL(url) } catch { return false }
  return u.protocol === 'https:' && !u.username && !u.port && servidores.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))
}

/** Qué imagen es, por sus primeros bytes (no se confía en lo que diga el servidor); null: no es una imagen. */
export function tipoDeImagen(b: Uint8Array): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp'
  return null
}
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const TIPO: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

export interface OpcionesImagenes {
  tope?: number
  fetchFn?: FetchFn
  ua?: string
  servidores?: readonly string[]
  /** Cada cuánto sale un pedido (ms); sin esto, el ritmo de `SERVICIO_IMAGENES`, en la fila que comparte todo el programa. */
  gapMs?: number
  /** El reloj (para los tests). */
  ahora?: () => number
  /** Cuánto vale una imagen desde que se bajó (ms); sin esto, lo de Deezer (`VENCE_DEEZER_MS`). */
  vence?: number
}

/** La carpeta de imágenes guardadas. Una por programa (NAPIA y PAILA tienen cada una la suya, en su carpeta de datos). */
export class CacheImagenes {
  private http: Polite
  private tope: number
  private servidores: readonly string[]
  private ahora: () => number
  private vence: number
  /** Lo que se está bajando ahora: dos pedidos de la misma imagen son uno solo. */
  private enCamino = new Map<string, Promise<Imagen | null>>()
  /** Lo que falló hace poco (y cuándo): no se insiste enseguida. */
  private fallas = new Map<string, number>()
  /** Cuánto ocupa la carpeta (null: todavía no se miró). */
  private total: number | null = null

  constructor(readonly carpeta: string, o: OpcionesImagenes = {}) {
    this.tope = o.tope ?? TOPE_IMAGENES
    this.servidores = o.servidores ?? SERVIDORES
    this.ahora = o.ahora ?? Date.now
    this.vence = o.vence ?? VENCE_DEEZER_MS
    this.http = new Polite(SERVICIO_IMAGENES, o.gapMs, o.fetchFn ?? realFetch, o.ua ?? agenteActual(), { ciegos: 0, dichos: 0, limiteMs: 15_000 })
  }

  /** `usado`: la última vez que se miró (la fecha de acceso); `bajada`: cuándo se bajó (la de modificación). */
  private archivos(): { ruta: string; bytes: number; usado: number; bajada: number }[] {
    let nombres: string[]
    try { nombres = fs.readdirSync(this.carpeta) } catch { return [] }
    const out = []
    for (const n of nombres) {
      if (!/^[0-9a-f]{40}\.(?:jpg|png|webp)$/.test(n)) continue // solo lo que guardó esta caché: nunca se borra otra cosa
      try { const st = fs.statSync(path.join(this.carpeta, n)); out.push({ ruta: path.join(this.carpeta, n), bytes: st.size, usado: st.atimeMs, bajada: st.mtimeMs }) } catch { /* se fue mientras tanto */ }
    }
    return out
  }

  /** Cuánto ocupa lo guardado. */
  ocupa(): number {
    if (this.total == null) this.total = this.archivos().reduce((a, f) => a + f.bytes, 0)
    return this.total
  }

  /** Borra las imágenes vencidas (bajadas hace más que `vence`). Devuelve cuántas borró. */
  limpiarVencidas(): number {
    let n = 0
    for (const f of this.archivos()) {
      if (this.ahora() - f.bajada < this.vence) continue
      try { fs.unlinkSync(f.ruta); n++ } catch { /* en uso: queda para la próxima */ }
    }
    if (n) this.total = null
    return n
  }

  /** Si se pasó del tope, borra lo que hace más que no se usa hasta quedar en el 80 % (para no borrar con cada imagen nueva). */
  private achicar(): void {
    if (this.ocupa() <= this.tope) return
    const fs_ = this.archivos().sort((a, b) => a.usado - b.usado)
    let total = fs_.reduce((a, f) => a + f.bytes, 0)
    for (const f of fs_) {
      if (total <= this.tope * 0.8) break
      try { fs.unlinkSync(f.ruta); total -= f.bytes } catch { /* en uso: queda para la próxima */ }
    }
    this.total = total
  }

  private guardada(clave: string): Imagen | null {
    for (const ext of Object.keys(TIPO)) {
      const ruta = path.join(this.carpeta, `${clave}.${ext}`)
      let bytes: Buffer, bajada: number
      try { bajada = fs.statSync(ruta).mtimeMs; bytes = fs.readFileSync(ruta) } catch { continue }
      // vencida: se borra y se pide de nuevo
      if (this.ahora() - bajada >= this.vence) { try { fs.unlinkSync(ruta); this.total = null } catch { /* en uso */ } return null }
      // se anota que se usó (la fecha de acceso; la de modificación sigue siendo cuándo se bajó): lo que se mira seguido no se borra
      try { fs.utimesSync(ruta, new Date(this.ahora()), new Date(bajada)) } catch { /* solo lectura: igual sirve */ }
      return { bytes, tipo: TIPO[ext] }
    }
    return null
  }

  /** La imagen de esa dirección: la guardada o, si no está, la de internet (y se guarda). null: no se pudo (sin internet, no es una imagen, dirección no permitida). */
  traer(url: string): Promise<Imagen | null> {
    if (!permitida(url, this.servidores)) return Promise.resolve(null)
    const clave = createHash('sha1').update(url).digest('hex')
    const ya = this.guardada(clave)
    if (ya) return Promise.resolve(ya)
    const fallo = this.fallas.get(clave)
    if (fallo != null && this.ahora() - fallo < ESPERA_FALLA_MS) return Promise.resolve(null)
    let p = this.enCamino.get(clave)
    if (!p) {
      p = this.bajar(url, clave).catch(() => null).then((r) => {
        this.enCamino.delete(clave)
        if (r) this.fallas.delete(clave); else this.fallas.set(clave, this.ahora())
        return r
      })
      this.enCamino.set(clave, p)
    }
    return p
  }

  private async bajar(url: string, clave: string): Promise<Imagen | null> {
    const r = await this.http.get(url, { Accept: 'image/*' })
    if (!r.ok || !r.arrayBuffer) return null
    const bytes = Buffer.from(await r.arrayBuffer())
    const tipo = tipoDeImagen(bytes)
    if (!tipo || bytes.length > TOPE_UNA || bytes.length > this.tope) return null
    try {
      fs.mkdirSync(this.carpeta, { recursive: true })
      const antes = this.ocupa() // antes de escribir: si no, la primera vez la imagen nueva se cuenta dos veces
      // primero entera con otro nombre: si se corta, no queda media imagen con el nombre bueno
      const ruta = path.join(this.carpeta, `${clave}.${EXT[tipo]}`), tmp = `${ruta}.${process.pid}.tmp`
      fs.writeFileSync(tmp, bytes)
      fs.renameSync(tmp, ruta)
      const t = new Date(this.ahora())
      fs.utimesSync(ruta, t, t)
      this.total = antes + bytes.length
      this.achicar()
    } catch { /* disco lleno o sin permiso: la imagen se muestra igual, sin guardar */ }
    return { bytes, tipo }
  }
}

/**
 * Lo que contesta el protocolo del programa (`…://img/?u=<dirección>`); 404 si no hay. La muestra de 30 segundos ya no pasa por
 * acá: suena en el reproductor de Deezer (su widget, @paila/shared/buscar `widgetDeezer`), como piden sus condiciones (13/12/2026).
 */
export async function responder(url: string, imagenes: CacheImagenes): Promise<Response> {
  const u = new URL(url)
  if (u.hostname === 'img') {
    const i = await imagenes.traer(u.searchParams.get('u') ?? '')
    return i ? new Response(new Uint8Array(i.bytes), { headers: { 'Content-Type': i.tipo, 'Cache-Control': 'max-age=86400' } }) : new Response(null, { status: 404 })
  }
  return new Response(null, { status: 404 })
}
