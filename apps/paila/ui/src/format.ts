// Formatos para mostrar en pantalla: números, tamaños, duraciones, formato del archivo y artista/título de un tema.
import type { Track } from '@paila/shared/types'
import { num, textos } from '@paila/shared/idioma'

const T = textos({
  minutos: { es: (m: number) => `${m} min`, en: (m: number) => `${m} min` },
  horas: { es: (h: string, m: number) => `${h} h${m ? ` ${m} min` : ''}`, en: (h: string, m: number) => `${h} h${m ? ` ${m} min` : ''}` },
})

export const n = (x: number) => num(x)
/** Lo que dice un error del programa, sin el prefijo técnico de Electron. */
export const mensajeDe = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
/** La fecha y la hora sin los segundos, como en el Historial: Papelera, Respaldos y Espacio (pasada de diseño, 13/12). */
export const SIN_SEGUNDOS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }

export function bytes(b: number): string {
  if (!b) return '0 KB' // nada es nada: «0 archivos (1 KB)» (26/12)
  if (b >= 1e9) return `${num(b / 1e9, { maximumFractionDigits: 1 })} GB`
  if (b >= 1e6) return `${num(b / 1e6, { maximumFractionDigits: 1 })} MB`
  return `${Math.max(1, Math.round(b / 1e3))} KB`
}

export function duration(s: number | null): string {
  if (!s) return ''
  s = Math.round(s) // redondear antes de partir: con 239,6 s salía «3:60» en vez de «4:00»
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return `${h ? h + ':' : ''}${mm}:${String(sec).padStart(2, '0')}`
}

/** Cuánto dura una lista: «45 min», «2 h 10 min». */
export const minutos = (s: number): string => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? T.minutos(m) : T.horas(num(Math.floor(m / 60)), m % 60) }

export function sampleRate(t: Track): string {
  if (!t.sampleRate) return ''
  const khz = num(t.sampleRate / 1000, { maximumFractionDigits: 1 })
  return t.bits ? `${khz} kHz / ${t.bits} bits` : `${khz} kHz`
}

// Lo que se muestra de cada tema (artista y título, formato, carpeta) vive en shared/trackinfo.ts: también lo usa el
// proceso principal para ordenar y buscar en bibliotecas grandes.
export { display, fileName, folder, format } from '@paila/shared/trackinfo'
