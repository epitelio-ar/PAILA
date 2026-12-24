// El enlace con PAILA (core/sockseek/enlace.ts): cada 2 s NAPIA deja en sus datos en qué anda (lo arma core/sockseek/enlace-armar.ts):
// la lista que baja, cuánto falta, qué llegó trucho, lo último que pasó y qué le falta para poder bajar. PAILA lo muestra arriba en
// Sonido, sin cambiar de ventana (MASTERPLAN-5, etapa 5). Lo que le falta a NAPIA (sockseek, la cuenta, la carpeta) se mira cada
// 30 s: mirarlo cada 2 s abriría procesos de más (buscar SoulseekQt). Cómo terminó cada lista se escribe en el momento y no se pisa:
// con PAILA cerrada pueden terminar varias, y NAPIA se puede cerrar y abrir en el medio (24/12). Tests: tests/napia-fines.test.ts.
import path from 'node:path'
import { app } from 'electron'
import { leerArchivoJson } from '@paila/core/datos/ajustes'
import { ARCHIVO_ENLACE, MAX_FINES, escribirEnlace, finesDe, type EnlaceNapia, type FaltaNapia, type FinLista } from '@paila/core/sockseek/enlace'
import { armarEnlace, ultimoDe } from '@paila/core/sockseek/enlace-armar'
import type { RunStatus, TrackProgress } from '@paila/shared/napia'

export interface DatosEnlace { st: RunStatus; enEspera: number; carpeta: string | null }

/** Empieza a escribir el enlace. `falta`: qué le falta para bajar (se llama cada 30 s). */
export function enlazarConPaila(datos: () => DatosEnlace, falta: () => FaltaNapia | null) {
  const dir = app.getPath('userData')
  let lista: string | null = null, orden: TrackProgress[] = [], vistos = new Set<string>()
  let faltaHoy: FaltaNapia | null = null, mirado = 0
  /** Los fines que dejó la NAPIA de antes (null: todavía no se pudieron leer) y los de ahora. */
  let deAntes: FinLista[] | null = null, fines: FinLista[] = []
  const leerDeAntes = () => {
    if (deAntes) return true
    const r = leerArchivoJson<EnlaceNapia>(path.join(dir, ARCHIVO_ENLACE), (v) => !!v && typeof v === 'object')
    if (r.estado !== 'tomado') deAntes = r.estado === 'ok' ? finesDe(r.valor) : []
    return !!deAntes
  }
  const escribir = () => {
    try {
      if (!leerDeAntes()) return // tomado por otro programa: escribir ahora los borraría
      const d = datos()
      if (Date.now() - mirado > 30_000) { faltaHoy = falta(); mirado = Date.now() }
      // lo que termina, en el orden en que termina (lo último va primero en PAILA)
      if (d.st.listName !== lista) { lista = d.st.listName; orden = []; vistos = new Set() }
      for (const tr of d.st.tracks) {
        const k = `${tr.artist}|${tr.title}`, u = ultimoDe(tr)
        if (u && !vistos.has(k)) { vistos.add(k); orden.push(tr) }
      }
      const vivos = new Map(d.st.tracks.map((tr) => [`${tr.artist}|${tr.title}`, tr]))
      const fin = fines.at(-1) ?? null, anteriores = [...deAntes!, ...fines.slice(0, -1)].slice(1 - MAX_FINES)
      escribirEnlace(dir, armarEnlace(d.st, { carpeta: d.carpeta, fin, anteriores, enEspera: d.enEspera, falta: faltaHoy }, orden.map((tr) => vivos.get(`${tr.artist}|${tr.title}`) ?? tr)))
    } catch { /* sin permiso: PAILA no se entera, NAPIA sigue y prueba de nuevo en 2 s */ }
  }
  const t = setInterval(escribir, 2000)
  app.once('will-quit', () => clearInterval(t))
  return {
    /** Que lo próximo mire de nuevo qué falta (al confirmar la carpeta o poner la cuenta). */
    mirarDeNuevo: () => { mirado = 0 },
    /** Terminó una lista. PAILA anota los fines por su hora: cada uno lleva una más nueva que el de antes. */
    termino: (f: Omit<FinLista, 'hora'>) => {
      leerDeAntes()
      fines = [...fines, { ...f, hora: Math.max(Date.now(), ((fines.at(-1) ?? deAntes?.at(-1))?.hora ?? 0) + 1) }].slice(-MAX_FINES)
      escribir()
    },
  }
}
