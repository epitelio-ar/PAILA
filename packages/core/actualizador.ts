// El actualizador que usan PAILA y NAPIA (viene en el mismo instalador y las dos avisan de una versión nueva): buscar en las versiones
// publicadas (core/updates.ts), bajar el instalador de a un programa (core/actualizar-compartido.ts), instalar cerrando a los dos.
// Sin Electron: lo que depende del programa (ajustes, el instalador, salir, la firma) entra por `deps`. Sin reloj: el tiempo y los
// procesos vivos también entran por parámetro, así se prueba sin esperar (tests/actualizador.test.ts).
import path from 'node:path'
import { checkForUpdate, cleanDownloads, downloadUpdate, novedadDeVersion, REINTENTAR_MS, tocaBuscar, type UpdateInfo } from './updates'
import { avisarInstalacion, bajandoOtro, ocupacionDe, soltarTurno, tomarTurno, type Quien, type Reloj } from './actualizar-compartido'
import type { UpdateState } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import { sacarTemporal } from './safefs'

const T = textos({
  firma: { es: 'El instalador nuevo no tiene la misma firma que este PAILA: no se instala.', en: "The new installer doesn't have the same signature as this PAILA: it won't be installed." },
  ocupada: { es: (quien: string, busy: string) => `Ahora ${quien} está ${busy}. Cuando termine, tocá «Instalar ahora» de nuevo.`, en: (quien: string, busy: string) => `${quien} is ${busy} right now. When it's done, click "Install now" again.` },
  otraBaja: { es: (quien: string) => `${quien} ya está bajando la versión nueva. Cuando termine, tocá «Instalar ahora».`, en: (quien: string) => `${quien} is already downloading the new version. When it's done, click "Install now".` },
})

/** Cómo se abrió el programa: solo con la ventana a la vista busca sola (en la bandeja o bajando sola, no). */
export type Modo = 'ventana' | 'bandeja' | 'bajando'

export interface DepsActualizador extends Reloj {
  quien: Quien
  feed: string
  current: string
  /** Dónde se baja el instalador: la misma carpeta para los dos programas (así lo bajado por uno lo usa el otro). */
  dir: string
  /** La carpeta común donde se coordinan (ajustes, turno, aviso de instalación). */
  compartida: string
  /** Por qué no se pueden buscar versiones (null = se puede). */
  why: () => string | null
  portable: boolean
  mac: boolean
  idioma: () => 'es' | 'en'
  ajustes: { auto: () => boolean; skip: () => string | null; ponerSkip: (v: string) => void; ponerAuto: (on: boolean) => void; ultima: () => string | null; ponerUltima: (at: string) => void }
  enviar: (st: UpdateState) => void
  /** Qué está haciendo este programa que no se puede cortar (null = nada). */
  ocupada: () => string | null
  /** Corre el instalador sin preguntas. */
  instalador: (file: string, reabrir: boolean) => void
  salir: () => void
  abrirPagina: (url: string) => void
  /** Quién firmó un .exe (null = sin firma válida) y quién firmó este programa (null = sin firmar). */
  firma?: (file: string) => Promise<string | null>
  miFirma?: () => Promise<string | null>
  fetch?: typeof fetch
  programar?: (f: () => void, ms: number) => void
}

export function crearActualizador(d: DepsActualizador) {
  const why0 = d.why()
  let info: UpdateInfo | null = null
  let file: string | null = null
  let st: UpdateState = {
    enabled: !why0, why: why0, auto: d.ajustes.auto(), portable: d.portable, mac: d.mac, current: d.current,
    phase: 'quieta', available: null, progress: null, onQuit: false, error: null, lastCheck: d.ajustes.ultima(),
  }
  const set = (p: Partial<UpdateState>) => { st = { ...st, ...p, why: d.why() }; d.enviar(st); return st }
  const reloj: Reloj = { ahora: d.ahora, pid: d.pid, vivo: d.vivo }
  const f = { fetch: d.fetch }

  const check = async (): Promise<UpdateState> => {
    if (!st.enabled || st.phase === 'bajando' || st.phase === 'lista') return st
    set({ phase: 'buscando', error: null })
    try {
      info = await checkForUpdate(d.feed, st.current, { skip: d.ajustes.skip(), ...f })
      const at = new Date(d.ahora ?? Date.now()).toISOString(); d.ajustes.ponerUltima(at)
      // qué trae la versión nueva: se pide aparte y se suma al aviso cuando llega (el aviso no espera por eso)
      const nueva = info
      if (nueva) void novedadDeVersion(d.feed, nueva.version, d.idioma(), f).then((novedad) => { if (novedad && st.available?.version === nueva.version) set({ available: { ...st.available, novedad } }) })
      return set({ phase: info ? 'hay' : 'quieta', available: info && { version: info.version, releaseDate: info.releaseDate }, lastCheck: at })
    } catch (e) { return set({ phase: 'error', error: (e as Error).message }) }
  }

  const download = async (): Promise<UpdateState> => {
    if (!info || st.phase === 'bajando') return st
    // la portable no se reemplaza a sí misma: se baja a mano de la página de la versión
    if (d.portable || d.mac) { d.abrirPagina(d.feed.replace(/\/download\/?$/, '')); return st }
    // el otro programa ya la está bajando: no se baja dos veces (cuando termine, este usa lo bajado)
    const turno = tomarTurno(d.compartida, d.quien, 'bajando', reloj)
    if (!turno.ok) return set({ phase: 'error', progress: null, error: T.otraBaja(turno.de.quien) })
    set({ phase: 'bajando', progress: 0, error: null })
    try {
      let last = 0
      file = await downloadUpdate(d.feed, info, d.dir, { ...f, onProgress: (hecho, total) => { const p = total ? hecho / total : 0; if (p - last >= 0.01) { last = p; set({ progress: p }) } } })
      cleanDownloads(d.dir, path.basename(file))
      // si este programa está firmado, el instalador nuevo tiene que estar firmado por el mismo
      const mia = d.miFirma ? await d.miFirma() : null
      if (mia && d.firma && await d.firma(file) !== mia) { sacarTemporal(file, 'bajar la versión nueva'); file = null; return set({ phase: 'error', progress: null, error: T.firma }) }
      return set({ phase: 'lista', progress: 1 })
    } catch (e) { return set({ phase: 'error', progress: null, error: (e as Error).message }) } finally { soltarTurno(d.compartida, d.pid) }
  }

  const instalarAhora = (): UpdateState => {
    if (st.phase !== 'lista' || !file) return st
    // nunca en medio de algo que escribe archivos, ni de este programa ni del otro (los dos se cierran al instalar)
    const otro: Quien = d.quien === 'PAILA' ? 'NAPIA' : 'PAILA'
    const busy = d.ocupada(), busyOtro = ocupacionDe(d.compartida, otro, d.vivo)
    if (busy) return set({ error: T.ocupada(d.quien, busy) })
    if (busyOtro) return set({ error: T.ocupada(otro, busyOtro) })
    if (st.error) set({ error: null })
    avisarInstalacion(d.compartida, d.quien, reloj) // el otro, si está abierto (también NAPIA en la bandeja), se cierra solo
    d.instalador(file, true)
    d.programar ? d.programar(() => d.salir(), 300) : setTimeout(() => d.salir(), 300)
    return st
  }
  // el botón único del aviso: baja y, apenas termina, instala. Si justo hay algo escribiendo archivos, queda lista con su «Instalar ahora».
  const actualizar = async () => { const s = st.phase === 'lista' ? st : await download(); return s.phase === 'lista' ? instalarAhora() : s }
  const instalar = (cuando: 'ahora' | 'al-cerrar') => {
    if (st.phase !== 'lista') return st
    if (cuando === 'al-cerrar') return set({ onQuit: true })
    return instalarAhora()
  }
  const saltear = () => {
    if (st.available) d.ajustes.ponerSkip(st.available.version)
    info = null
    return set({ phase: 'quieta', available: null, progress: null, onQuit: false })
  }
  const auto = (on: boolean) => { d.ajustes.ponerAuto(on); return set({ auto: on }) }

  // Sola: una vez al abrir (solo con la ventana a la vista), si no la apagaron y si el otro programa no está justo buscando.
  // Si falla (sin internet), reintenta a la media hora, como mucho dos veces. Nada periódico.
  let hechos = 0
  const sola = async (modo: Modo): Promise<UpdateState> => {
    st = { ...st, auto: d.ajustes.auto() } // PAILA pudo apagarla desde la última vez
    if (modo !== 'ventana' || !st.enabled || !st.auto || !tocaBuscar(st.phase, hechos)) return st
    const turno = tomarTurno(d.compartida, d.quien, 'buscando', reloj)
    if (!turno.ok) return st // el otro está buscando o bajando: lo suyo alcanza
    hechos++
    try {
      if ((await check()).phase === 'error' && tocaBuscar('error', hechos)) (d.programar ?? ((fn, ms) => { setTimeout(fn, ms).unref() }))(() => { void sola(modo) }, REINTENTAR_MS)
    } finally { soltarTurno(d.compartida, d.pid) }
    return st
  }

  return {
    estado: () => ({ ...st, why: d.why() }), check, download, actualizar, instalar, saltear, auto, sola,
    /** Lo que el otro programa dejó bajado y este todavía no limpió: el arranque de PAILA borra instaladores viejos solo si nadie está bajando. */
    limpiarViejos: () => { if (!bajandoOtro(d.compartida, reloj)) try { cleanDownloads(d.dir, null) } catch { /* en uso: queda para la próxima */ } },
    alCerrar: () => { if (st.onQuit && st.phase === 'lista' && file) d.instalador(file, false) },
  }
}
export type Actualizador = ReturnType<typeof crearActualizador>
