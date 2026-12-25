// Un solo lugar para todos los reproductores de la app (el de abajo, Duplicados, Silencios, la comparación de calidad, los sets…): lo
// que suena cambió por dentro (PAILA le escribió tags o tapa) o ya no está en su lugar (se movió o se borró desde afuera). Lo avisa
// electron/media.ts. Si cambió, se carga de nuevo y sigue en el mismo segundo, en marcha o en pausa. Si ya no está, se avisa y el
// reproductor recibe un error común: el de abajo pasa al que sigue, si estaba sonando. Y un salto que el reproductor no pudo hacer
// (`vigilarSaltos`): no es un tema roto, se lo deja lo más cerca que llega. Los dos los prende main.tsx una sola vez.
// Para que ande en una pantalla nueva alcanza con un <audio> en la página y la dirección de `window.paila.audioUrl`
// (tests/tema-sonando.test.ts). Los saltos: tests/audio-saltos.test.ts y, en una página de verdad, tests/audio-saltos-pagina.test.ts.
import { useEffect, useState } from 'react'
import { textos } from '@paila/shared/idioma'
import { toast } from './toast'

const T = textos({ noEsta: { es: 'Lo que estaba sonando ya no está en su lugar: se movió o se borró desde afuera de PAILA.', en: 'What was playing is no longer in its place: it was moved or deleted outside PAILA.' } })
const deQuien = (src: string | null) => Number(/^paila:\/\/audio\/(-?\d+)/.exec(src ?? '')?.[1] ?? NaN)

/**
 * Pone un tema en un reproductor y dice desde qué segundo, siempre: Chromium guarda el «empezá en 7:30» de una carga que falló y se lo
 * aplica al que sigue (24/12: con el archivo vaciado desde afuera, el siguiente arrancaba por la mitad o, si era corto, terminado).
 */
export function cargarAudio(a: HTMLAudioElement, url: string, desde = 0) { a.src = url; a.currentTime = desde }

/** Carga de nuevo ese tema en los `audios` que lo tengan. Con la dirección al día (`url`), en el mismo segundo. */
export function recargarAudios(audios: Iterable<HTMLAudioElement>, id: number, url: string): number {
  let n = 0
  for (const a of audios) {
    const src = a.getAttribute('src')
    if (deQuien(src) !== id || src === url) continue
    const at = a.currentTime, sonaba = !a.paused
    cargarAudio(a, url, url.includes('?v=') ? at : 0)
    if (sonaba) void a.play().catch(() => { /* lo avisa el propio reproductor */ })
    n++
  }
  return n
}

export function vigilarAudios() {
  const enCurso = new Set<number>() // los avisos llegan de a varios juntos
  return window.paila.onAudioCambio((id) => {
    if (enCurso.has(id)) return
    enCurso.add(id)
    void window.paila.audioUrl(id).then((url) => {
      if (recargarAudios(document.querySelectorAll('audio'), id, url) && !url.includes('?v=')) toast(T.noEsta, 'error')
    }).catch(() => {}).finally(() => enCurso.delete(id))
  })
}

/** Cuánto antes del lugar pedido (s) se prueba cada vez que un salto falla: de a poco, y el doble cada vez. */
const ATRAS = [0.05, 0.1, 0.2, 0.4, 0.8, 1.6]
/** Así avisa Chromium que no pudo leer (`MediaError.MEDIA_ERR_NETWORK`): es lo que da un salto fallido. Otro número es un archivo que no sirve. */
const NO_LEYO = 2
/**
 * Un salto que el reproductor no pudo hacer no es un tema roto. Medido el 25/12 (PAILA-coordinacion/e98-onda/alta-fidelidad-fallas.md):
 * en un FLAC, Chromium no llega a ciertos lugares pegados al final (los que le caen en el antepenúltimo cuadro: entre 0,12 y 0,22 s antes
 * del final en un FLAC común) y el <audio> queda en error («demuxer seek failed»), como si el archivo no sirviera: el reproductor de
 * abajo pasaba al tema siguiente. Acá se lo carga de nuevo un poco antes del lugar pedido, sonando o en pausa como estaba, y ese error no
 * le llega a nadie más. Si no estaba saltando, si el error es otro o si ni 1,6 s antes llega, es otra falla y sigue su camino.
 * Vale para todos los <audio> de la app. Devuelve cómo dejar de mirar.
 */
export function vigilarSaltos(documento: Pick<Document, 'addEventListener' | 'removeEventListener'> = document) {
  // por <audio>: de qué tema y lugar pedido fue el último intento, cuántos iban y dónde se lo dejó. Si lo que falla ahora no es ese
  // intento (otro tema, u otro lugar), es un salto nuevo
  const intentos = new WeakMap<EventTarget, { src: string; pedido: number; hechos: number; lugar: number }>()
  const fallo = (e: Event) => {
    const a = e.target as HTMLAudioElement, src = a.getAttribute?.('src')
    if (!src || !a.seeking || a.error?.code !== NO_LEYO) { intentos.delete(a); return }
    const i = intentos.get(a), sigue = i && i.src === src && Math.abs(a.currentTime - i.lugar) < 0.001
    const pedido = sigue ? i.pedido : a.currentTime, hechos = sigue ? i.hechos : 0, lugar = pedido - ATRAS[hechos]
    if (!(lugar > 0)) { intentos.delete(a); return } // no quedan intentos (o no hay más atrás): que lo sepa el reproductor
    e.stopImmediatePropagation()
    const sonaba = !a.paused
    intentos.set(a, { src, pedido, hechos: hechos + 1, lugar })
    cargarAudio(a, src, lugar)
    if (sonaba) void a.play().catch(() => { /* lo avisa el propio reproductor */ })
  }
  // este aviso no sube desde el <audio>: se lo escucha de bajada, antes de que le llegue a él (y a quien lo mira)
  const antes = { capture: true }
  documento.addEventListener('error', fallo, antes)
  return () => documento.removeEventListener('error', fallo, antes)
}

/** Las direcciones de varios temas para escucharlos juntos; null hasta tenerlas (o si `si` es false). */
export function useDirecciones(ids: number[], si: boolean): string[] | null {
  const [urls, setUrls] = useState<string[] | null>(null)
  const clave = ids.join()
  useEffect(() => {
    setUrls(null)
    if (!si) return
    let ok = true
    void Promise.all(clave.split(',').map((id) => window.paila.audioUrl(Number(id)))).then((x) => { if (ok) setUrls(x) }, () => {})
    return () => { ok = false }
  }, [clave, si])
  return urls
}
