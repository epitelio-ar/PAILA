// El enlace con PAILA (core/sockseek/enlace.ts): cada 2 s NAPIA deja en sus datos en qué anda (lo arma core/sockseek/enlace-armar.ts):
// la lista que baja, cuánto falta, qué llegó trucho, lo último que pasó y qué le falta para poder bajar. PAILA lo muestra arriba en
// Sonido, sin cambiar de ventana (MASTERPLAN-5, etapa 5). Lo que le falta a NAPIA (sockseek, la cuenta, la carpeta) se mira cada
// 30 s: mirarlo cada 2 s abriría procesos de más (buscar SoulseekQt). Cómo terminó cada lista no vive acá: se guarda en el momento en
// fines.json (core/sockseek/fines.ts), que no depende de que este archivo se deje leer o guardar; acá va una copia, para una PAILA de
// antes. Con PAILA cerrada pueden terminar varias, y NAPIA se puede cerrar y abrir en el medio (24/12). Tests: tests/napia-fines.test.ts.
import path from 'node:path'
import { app } from 'electron'
import { leerArchivoJson } from '@paila/core/datos/ajustes'
import { ARCHIVO_ENLACE, escribirEnlace, finesDe, type EnlaceNapia, type FaltaNapia, type FinLista } from '@paila/core/sockseek/enlace'
import { faltaSuFin, finesGuardados } from '@paila/core/sockseek/fines'
import { armarEnlace, ultimoDe } from '@paila/core/sockseek/enlace-armar'
import type { EntradaHistorial, RunStatus, TrackProgress } from '@paila/shared/napia'

export interface DatosEnlace { st: RunStatus; enEspera: number; carpeta: string | null }

/** Empieza a escribir el enlace. `falta`: qué le falta para bajar (se llama cada 30 s). */
export function enlazarConPaila(datos: () => DatosEnlace, falta: () => FaltaNapia | null) {
  const dir = app.getPath('userData')
  let lista: string | null = null, orden: TrackProgress[] = [], vistos = new Set<string>()
  let faltaHoy: FaltaNapia | null = null, mirado = 0
  const guardados = finesGuardados(dir)
  /** Los fines, como están guardados (null: hay que leerlos; solo los cambia esta NAPIA, así que no se releen cada 2 s). */
  let fines: FinLista[] | null = null
  /** Los fines que una NAPIA de antes de la 1.1.15 dejó solo en este archivo pasan a fines.json, una vez (false: todavía no se dejó leer). */
  let pasados = false
  /** Los fines que ya lleva para-paila.json: los que tenía al abrir NAPIA, o los últimos que se escribieron. */
  let publicados: FinLista[] = []
  const pasarLosDeAntes = () => {
    if (pasados) return true
    const r = leerArchivoJson<EnlaceNapia>(path.join(dir, ARCHIVO_ENLACE), (v) => !!v && typeof v === 'object')
    if (r.estado === 'tomado') return false
    if (r.estado === 'ok') { publicados = finesDe(r.valor); guardados.sumar(publicados); fines = null }
    return pasados = true
  }
  const escribir = () => {
    try {
      // tomado por otro programa: escribir ahora borraría los fines que solo están ahí
      if (!pasarLosDeAntes()) return
      // fines.json sin dejarse leer: en qué anda NAPIA se sigue diciendo igual (hasta el 25/12 no se escribía nada y para PAILA NAPIA «no
      // bajaba»), con los fines que este archivo ya llevaba. No se le suma ninguno nuevo: sin saber cuáles hay guardados, una PAILA de
      // antes daría por vistos los que falten. La PAILA de ahora los lee de fines.json y de lo que espera al lado (fines.ts)
      if (!fines) { const f = guardados.leer(); if (guardados.sabido) fines = f }
      const van = fines ?? publicados
      const d = datos()
      if (Date.now() - mirado > 30_000) { faltaHoy = falta(); mirado = Date.now() }
      // lo que termina, en el orden en que termina (lo último va primero en PAILA)
      if (d.st.listName !== lista) { lista = d.st.listName; orden = []; vistos = new Set() }
      for (const tr of d.st.tracks) {
        const k = `${tr.artist}|${tr.title}`, u = ultimoDe(tr)
        if (u && !vistos.has(k)) { vistos.add(k); orden.push(tr) }
      }
      const vivos = new Map(d.st.tracks.map((tr) => [`${tr.artist}|${tr.title}`, tr]))
      const fin = van.at(-1) ?? null, anteriores = van.slice(0, -1)
      escribirEnlace(dir, armarEnlace(d.st, { carpeta: d.carpeta, fin, anteriores, enEspera: d.enEspera, falta: faltaHoy }, orden.map((tr) => vivos.get(`${tr.artist}|${tr.title}`) ?? tr)))
      publicados = van
    } catch { /* sin permiso: PAILA no se entera, NAPIA sigue y prueba de nuevo en 2 s */ }
  }
  const t = setInterval(escribir, 2000)
  app.once('will-quit', () => clearInterval(t))
  return {
    /** La última entrada del Historial quedó sin avisar (se cortó justo en el medio). Si los fines no se dejan leer no se sabe: no. */
    sinAvisar: (e: EntradaHistorial | undefined) => { const hay = pasarLosDeAntes() ? guardados.leer() : []; return guardados.sabido && pasados && faltaSuFin(hay, e) },
    /** Que lo próximo mire de nuevo qué falta (al confirmar la carpeta o poner la cuenta). */
    mirarDeNuevo: () => { mirado = 0 },
    /** Terminó una lista: queda guardado ya, pase lo que pase con este archivo. PAILA anota los fines por su hora: cada uno lleva una más nueva que el de antes. */
    termino: (f: Omit<FinLista, 'hora'>) => {
      pasarLosDeAntes()
      guardados.sumar([{ ...f, hora: Math.max(Date.now(), (guardados.leer().at(-1)?.hora ?? 0) + 1) }])
      fines = null
      escribir()
    },
  }
}
