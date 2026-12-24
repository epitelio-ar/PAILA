// Un solo lugar para todos los reproductores de la app (el de abajo, Duplicados, Silencios, la comparación de calidad, los sets…): lo
// que suena cambió por dentro (PAILA le escribió tags o tapa) o ya no está en su lugar (se movió o se borró desde afuera). Lo avisa
// electron/media.ts. Si cambió, se carga de nuevo y sigue en el mismo segundo, en marcha o en pausa. Si ya no está, se avisa y el
// reproductor recibe un error común: el de abajo pasa al que sigue. Lo prende main.tsx una sola vez.
// Para que ande en una pantalla nueva alcanza con un <audio> en la página y la dirección de `window.paila.audioUrl` (tests/audios-app.test.ts).
import { useEffect, useState } from 'react'
import { textos } from '@paila/shared/idioma'
import { toast } from './toast'

const T = textos({ noEsta: { es: 'Lo que estaba sonando ya no está en su lugar: se movió o se borró desde afuera de PAILA.', en: 'What was playing is no longer in its place: it was moved or deleted outside PAILA.' } })
const deQuien = (src: string | null) => Number(/^paila:\/\/audio\/(-?\d+)/.exec(src ?? '')?.[1] ?? NaN)

/** Carga de nuevo ese tema en los `audios` que lo tengan. Con la dirección al día (`url`), en el mismo segundo. */
export function recargarAudios(audios: Iterable<HTMLAudioElement>, id: number, url: string): number {
  let n = 0
  for (const a of audios) {
    const src = a.getAttribute('src')
    if (deQuien(src) !== id || src === url) continue
    const at = a.currentTime, sonaba = !a.paused
    a.src = url
    // si ya no está, a cero: Chromium guarda el pedido de «empezá en 7:30» y se lo aplicaría al tema que sigue
    a.currentTime = url.includes('?v=') ? at : 0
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
