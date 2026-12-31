// Tapas chicas (240 px) para mostrar muchas a la vez: Inicio, tabla de temas, cola. Se piden de a pocas (la primera vez
// ffmpeg las saca del archivo) y se recuerdan mientras la app está abierta. Ver electron/media.ts: coverThumb.
import { useEffect, useState } from 'react'

/** La que se ve va con el número del tema; la de solo adentro del archivo, aparte. */
type Clave = number | string
const claveDe = (id: number, adentro: boolean): Clave => (adentro ? `adentro:${id}` : id)
const cache = new Map<Clave, Promise<string | null>>()
const listo = new Map<Clave, string | null>()
const cola: { id: number; adentro: boolean; ok: (s: string | null) => void }[] = []
let andando = 0
const A_LA_VEZ = 3
/** Cuánto se espera para pedir de nuevo una tapa que no se pudo mirar (disco dormido, archivo ocupado): no en cada dibujo de la pantalla. */
export const REINTENTO_MS = 5 * 60_000
const fallo = new Map<Clave, number>()
/** Si ya pasó la espera de una que falló, se olvida: el próximo que la muestre la pide de nuevo. */
function olvidarSiToca(id: Clave) {
  const t = fallo.get(id)
  if (t !== undefined && Date.now() - t >= REINTENTO_MS) for (const m of [fallo, cache, listo]) m.delete(id)
}

/**
 * La imagen, si el navegador la puede abrir; si no, null (y se muestran las iniciales). Una tapa guardada rota dentro del archivo
 * salía como un cuadro de imagen rota en el reproductor («Pink Kink», prueba del 16/12) y en la tabla.
 */
export function seAbre(src: string | null | undefined): Promise<string | null> {
  if (!src) return Promise.resolve(null)
  return new Promise((ok) => { const im = new Image(); im.onload = () => ok(im.naturalWidth > 0 ? src : null); im.onerror = () => ok(null); im.src = src })
}

/**
 * La tapa grande de un tema para el reproductor, la ficha y Tapas; si la guardada no abre, la chica (que se rehace aparte y suele
 * abrir): «Pink Kink» mostraba iniciales en el reproductor y la tapa en la tabla (segunda prueba del 16/12).
 */
export async function tapaGrande(id: number): Promise<string | null> {
  return (await seAbre(await window.paila.getCover(id).catch(() => null))) ?? (await thumb(id, true))
}

function seguir() {
  while (andando < A_LA_VEZ && cola.length) {
    const { id, adentro, ok } = cola.shift()!, k = claveDe(id, adentro)
    andando++
    ;(adentro ? window.paila.coverThumb(id, true) : window.paila.coverThumb(id)).catch(() => undefined).then((s) => { if (s === undefined) fallo.set(k, Date.now()); return seAbre(s) }).then((s) => { listo.set(k, s); ok(s) }).finally(() => { andando--; seguir() })
  }
}

/** La tapa chica de un tema (data URL) o null si no hay. `urgente` la pone primera en la fila; `adentro`, solo la del archivo. */
export function thumb(id: number, urgente = false, adentro = false): Promise<string | null> {
  const k = claveDe(id, adentro)
  olvidarSiToca(k)
  let p = cache.get(k)
  if (!p) {
    p = new Promise((ok) => { if (urgente) cola.unshift({ id, adentro, ok }); else cola.push({ id, adentro, ok }) })
    cache.set(k, p)
    seguir()
  }
  return p
}

/** Lo que ya se sabe de un tema sin esperar (undefined = todavía no se pidió o no llegó). */
export const thumbYa = (id: number, adentro = false) => { const k = claveDe(id, adentro); olvidarSiToca(k); return listo.get(k) }

/** Hook: la tapa chica de un tema. Con `espera` (ms) la pide solo si sigue a la vista ese tiempo (al scrollear rápido no se piden todas). */
export const useThumb = (id: number | null, espera = 0): string | null => useTieneTapa(id, espera) ?? null
/** Lo mismo, y dice si todavía no se sabe (undefined): para no decir «sin tapa» mientras está en camino. */
export function useTieneTapa(id: number | null, espera = 0, adentro = false): string | null | undefined {
  const [src, setSrc] = useState<string | null | undefined>(() => (id != null ? thumbYa(id, adentro) : null))
  useEffect(() => {
    if (id == null) { setSrc(null); return }
    const ya = thumbYa(id, adentro)
    if (ya !== undefined) { setSrc(ya); return }
    setSrc(undefined)
    let ok = true
    const t = setTimeout(() => { void thumb(id, false, adentro).then((s) => { if (ok) setSrc(s) }) }, espera)
    return () => { ok = false; clearTimeout(t) }
  }, [id, espera, adentro])
  return src
}

/** Un color propio de cada nombre (siempre el mismo), para la tapa que falta. */
export function colorDe(name: string): string {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360
  return `linear-gradient(135deg, hsl(${h} 38% 34%), hsl(${(h + 50) % 360} 30% 14%))`
}
export const iniciales = (name: string) => name.split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w[0] ?? '')).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?'
