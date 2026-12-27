// NAPIA: la lista baja sin tandas (el autor, 08/12: "las tandas de a 25 no funcionan", "quedan los truchos esperando a que
// terminen los 25", "debería estar todo el tiempo avanzando priorizando la velocidad y además la calidad").
// Antes (tramos.ts) cada tramo de 25 era un sockseek que esperaba a su tema más lento, y lo trucho iba a otra fuente recién al
// terminar el tramo. Medido el 08/12 con una lista real: ráfagas con huecos de 4 minutos y ~30 % de la capacidad de búsqueda.
// Ahora, la idea del autor (08/12, relevo.ts):
// 1. una sola corrida de sockseek para toda la lista, que adentro busca y baja varios a la vez sin esperar a nadie;
// 2. un trucho (ya revisado) o una fuente lenta queda pendiente para el final, con ese usuario vetado, y no frena al resto;
// 3. al terminar la lista, vueltas solo con lo pendiente, cada una de otra forma (relevo.ts, FORMAS), cada tema con sus propios
//    vetados (entrada.ts), hasta que baje o no quede qué probar: entonces "no se pudo", con el motivo (control.ts);
// 4. única excepción: si la corrida se atasca entera (nada avanza durante un rato), se relanza sin esperar el final.
// 5. lo que no se pudo buscar de verdad (sin conexión, respuestas perdidas: progress.ts, NO_SE_PUDO_BUSCAR) se vuelve a buscar
//    después de la corrida principal, tras una espera y hasta REBUSCAR.veces; si sigue igual, queda para la próxima vez, nunca
//    como «nadie lo tiene» (14/12).
// Cada sockseek nuevo recibe solo las búsquedas que quedan en la ventana de Soulseek (presupuesto.ts): así no hay castigo.
// Lo único que toca a sockseek es `correr` (arranca una corrida con esos temas) y `cortar` de esa corrida: el día que sockseek
// acepte temas mientras corre (el daemon de la 4.0), se cambia solo eso y esta lógica queda igual.
// Para la pantalla es como un solo sockseek: los mismos temas de punta a punta, las cuentas, el problema y el registro.
// Cortar (o un problema que va a pasar igual con la corrida siguiente, como la cuenta) no deja empezar otra. Tests:
// tests/napia-continua.test.ts (con el sockseek de mentira: fuentes lentas, truchas, que no contestan).
import { olvidarEnIndice, olvidarSinDueno, type Reintento } from './entrada'
import { confirmarConCalma, conSuArchivo, ponerComoSePidio } from './indice-anotar'
import { LIMITE, Presupuesto, contador } from './presupuesto'
import { ATASCO, sinAvance, type Forma } from './relevo'
import { LENTITUD, VigiaLentitud } from './lentitud'
import { VigiaCola } from './cola'
import { noSePudoBuscar } from './busqueda-valida'
import type { RunEnd, SockseekRun } from './run'
import type { ExportTrack } from '../listexport'
import type { RunStatus, TrackProgress, TrackState } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { REBUSCAR, VUELTAS, type ContinuaOpciones, type Corrida, type Relevado } from './continua-tipos'
export * from './continua-tipos'

const T = textos({
  sacado: { es: 'La sacaste de la lista.', en: 'You took it off the list.' },
  cola: { es: (t: string) => `[napia] ${t}: hace rato que espera en la cola de alguien sin recibir nada; pruebo otra copia.`, en: (t: string) => `[napia] ${t}: it's been waiting in someone's queue for a while without receiving anything; trying another copy.` },
  atasco: {
    es: (lentas: number, siguen: number) => `[napia] Nada avanzaba: vuelvo a arrancar. ${lentas === 1 ? '1 tema queda' : `${lentas} temas quedan`} para el final, ${siguen} ${siguen === 1 ? 'sigue' : 'siguen'} ya.`,
    en: (lentas: number, siguen: number) => `[napia] Nothing was moving: restarting. ${lentas === 1 ? '1 track is left' : `${lentas} tracks are left`} for the end, ${siguen} ${siguen === 1 ? 'carries' : 'carry'} on now.`,
  },
  vuelta: {
    es: (n: number, f: Forma, temas: number) => `[napia] Vuelta ${n} con lo pendiente (${temas === 1 ? '1 tema' : `${temas} temas`}): ${f === 'otrosUsuarios' ? 'otros usuarios' : f === 'otroFormato' ? 'otro formato' : f === 'soloTitulo' ? 'buscando solo el título' : 'búsqueda a fondo'}.`,
    en: (n: number, f: Forma, temas: number) => `[napia] Round ${n} with what is pending (${temas === 1 ? '1 track' : `${temas} tracks`}): ${f === 'otrosUsuarios' ? 'other users' : f === 'otroFormato' ? 'another format' : f === 'soloTitulo' ? 'searching by title only' : 'deep search'}.`,
  },
  rebuscar: {
    es: (n: number, s: number) => `[napia] ${n === 1 ? '1 tema no se pudo buscar bien' : `${n} temas no se pudieron buscar bien`} (se cortó la conexión o se perdieron respuestas): en ${s} s se buscan de nuevo.`,
    en: (n: number, s: number) => `[napia] ${n === 1 ? "1 track couldn't be searched properly" : `${n} tracks couldn't be searched properly`} (the connection dropped or answers were lost): searching again in ${s} s.`,
  },
  proximaVez: {
    es: 'No se pudo buscar ahora (se cortó la conexión o se perdieron respuestas): no es que nadie lo tenga. Se vuelve a buscar la próxima vez.',
    en: "Couldn't search right now (the connection dropped or answers were lost): it doesn't mean nobody has it. It will be searched again next time.",
  },
  turno: {
    es: (s: number) => `Esperando turno de Soulseek (deja hacer pocas búsquedas por minuto): ${s} s.`,
    en: (s: number) => `Waiting for a turn on Soulseek (it allows few searches per minute): ${s} s.`,
  },
  rebuscarEn: {
    es: (s: number) => `No se pudo buscar bien (se cortó la conexión o se perdieron respuestas): se busca de nuevo en ${s} s.`,
    en: (s: number) => `Couldn't search properly (the connection dropped or answers were lost): searching again in ${s} s.`,
  },
  espera: {
    es: (s: number) => `[napia] Espero ${s} s antes de buscar más, para no pasarme del límite de búsquedas de Soulseek.`,
    en: (s: number) => `[napia] Waiting ${s} s before searching more, to stay within Soulseek's search limit.`,
  },
})

const LOG = 300
const enMarcha = (t: TrackProgress) => t.state === 'espera' || t.state === 'buscando' || t.state === 'bajando'

export class ListaContinua<R extends ExportTrack = ExportTrack> {
  private readonly base: TrackProgress[]
  private readonly enBase: Set<TrackProgress>
  private readonly fila = new Map<TrackProgress, R>()
  private readonly corridas: SockseekRun[] = []
  /** Cortados en un relanzamiento sin culpa: vuelven en la corrida siguiente. */
  private readonly aRetomar = new Set<TrackProgress>()
  private readonly propio: string[] = []
  private readonly presupuesto: Presupuesto
  actual: SockseekRun | null = null
  /** Los temas de la corrida de ahora (para saber si sacar uno pasa por sockseek). */
  private enActual = new Set<TrackProgress>()
  private ultima: SockseekRun | null = null
  private n = 0
  /** Cada relanzamiento (para el registro, las mediciones y los tests). */
  readonly relevos: Relevado[] = []

  constructor(private readonly o: ContinuaOpciones<R>) {
    this.base = o.rows.map((r) => ({ artist: r.artist, title: r.title, state: 'espera', percent: null, detail: null, path: null, format: null }))
    this.base.forEach((t, i) => this.fila.set(t, o.rows[i]))
    this.enBase = new Set(this.base)
    this.presupuesto = o.presupuesto ?? new Presupuesto(LIMITE)
  }

  get tracks(): TrackProgress[] {
    const extra = this.corridas.flatMap((c) => c.progress.tracks.filter((t) => !this.enBase.has(t)))
    return extra.length ? [...this.base, ...extra] : this.base
  }

  counts(): Record<TrackState, number> {
    const c: Record<TrackState, number> = { espera: 0, buscando: 0, bajando: 0, bajado: 0, yaEstaba: 0, noEncontrado: 0, fallo: 0, cancelado: 0 }
    for (const t of this.tracks) c[t.state]++
    return c
  }

  get problem(): RunStatus['problem'] { return (this.actual ?? this.ultima)?.progress.problem ?? null }
  get peerErrors() { return this.corridas.reduce((n, c) => n + c.progress.peerErrors, 0) }
  get log(): string[] { return this.actual ? [...this.propio, ...this.actual.progress.log] : this.propio }
  /** ¿Sockseek llegó a buscar o a pedir algo? (para el historial: una lista cortada sin nada bajado también se anota). */
  get intento() { return this.corridas.some((c) => c.progress.busquedas > 0 || c.progress.tracks.some((t) => !!t.fuente)) }
  /** Es una de las corridas de la lista (su registro ya está en `log`). */
  esTramo = (r: SockseekRun) => this.corridas.includes(r)
  anotar = (linea: string) => { this.propio.push(linea); if (this.propio.length > LOG) this.propio.splice(0, this.propio.length - LOG) }
  nadieConecta(terminado = false) {
    const c = this.actual ?? this.ultima
    return !!c && !this.base.some((t) => t.state === 'bajado') && c.progress.nadieConecta(terminado)
  }

  private dormir(ms: number) { return new Promise<void>((r) => { setTimeout(r, ms) }) }

  /** Espera `ms` de a poco, mirando si hay que frenar. Devuelve false si hay que frenar. `quedan`: cada segundo, cuántos faltan. */
  private async esperar(ms: number, quedan?: (s: number) => void): Promise<boolean> {
    for (const hasta = Date.now() + ms; Date.now() < hasta;) {
      if (this.o.frenar(this.problem)) return false
      quedan?.(Math.ceil((hasta - Date.now()) / 1000))
      await this.dormir(Math.min(1000, hasta - Date.now()))
    }
    return !this.o.frenar(this.problem)
  }

  /**
   * Lo que se lee en cada tema mientras espera (el autor, 14/12: «se clava la búsqueda por uno o dos minutos»): la espera y los
   * segundos que faltan. Devuelve cómo sacarlo (solo a los que siguen con ese mismo texto).
   */
  private mostrar(temas: TrackProgress[], texto: (s: number) => string) {
    const puestos = new Map<TrackProgress, string>()
    return {
      quedan: (s: number) => { for (const t of temas) if (t.state === 'espera' || noSePudoBuscar(t)) { t.detail = texto(s); puestos.set(t, t.detail) }; this.o.alCambiar?.() },
      sacar: () => { for (const [t, d] of puestos) if (t.detail === d) t.detail = null },
    }
  }

  /**
   * Espera el cupo de búsquedas para una corrida de `temas` temas (cada uno puede hacer hasta 3 búsquedas: sockseek 3.1 prueba
   * más simple si no encuentra nada). Devuelve cuántas puede hacer (null: hay que frenar).
   */
  private async cupo(temas: TrackProgress[]): Promise<number | null> {
    if (this.o.ventanaPropia) return this.o.frenar(this.problem) ? null : LIMITE.busquedas
    const m = this.mostrar(temas, T.turno)
    try {
      for (;;) {
        if (this.o.frenar(this.problem)) return null
        const p = this.presupuesto.paraCorrida(Date.now(), temas.length * (this.o.porBusqueda ?? 1) * 3)
        if (!p.espera) return p.busquedas
        this.anotar(T.espera(Math.ceil(p.espera / 1000)))
        if (!await this.esperar(p.espera, m.quedan)) return null
      }
    } finally { m.sacar() }
  }

  /** Una corrida de sockseek: la mira hasta que termina y junta su registro. Devuelve si se relanzó por atasco y cómo terminó. */
  private async una(c: Omit<Corrida<R>, 'n'>): Promise<{ atasco: boolean; end: RunEnd }> {
    const r = this.o.correr({ ...c, n: this.n++ })
    this.actual = r; this.corridas.push(r); this.enActual = new Set(c.tracks)
    if (this.o.registro) { r.progress.registro = this.o.registro.aviso; this.o.registro.napia('corrida', { n: this.n - 1, temas: c.tracks.length, aFondo: !!c.aFondo }) }
    const atasco = await this.vigilar(r, c.tracks)
    const end = await r.done
    for (const l of r.progress.log) this.anotar(l)
    this.actual = null; this.ultima = r; this.enActual = new Set()
    // terminó sola: lo que sockseek dejó sin terminar no se repite (si no, una corrida que no arranca daría vueltas para siempre)
    if (!atasco && !end.cancelled) for (const t of c.tracks) if (enMarcha(t)) Object.assign(t, { state: 'cancelado', percent: null })
    this.o.control.ver(this.tracks)
    return { atasco, end }
  }

  /** ¿Se puede sacar un tema que ya está en la corrida de ahora? Solo por la conexión única (sockseek lo cancela sin cortar la lista). */
  get sacaPorTema(): boolean { return !this.actual || this.actual.porTema }

  /**
   * Saca un tema de la lista (el autor, 15/12: «sacar de los siguientes de la lista con una x»): si está en la corrida de ahora,
   * se lo pide a sockseek (servidor-temas.ts) y el resto sigue; si espera una vuelta, ya no entra. No se busca más en esta lista.
   * false: ya terminó, o está en una corrida que no va por la conexión única (no se lo puede sacar sin cortar todo).
   */
  async sacar(t: TrackProgress): Promise<boolean> {
    if (t.sacado) return true
    if (['bajado', 'yaEstaba', 'noEncontrado', 'fallo'].includes(t.state) && !(t.calidad && ['trucho', 'otraFuente'].includes(t.calidad.estado))) return false
    if (this.actual && this.enActual.has(t) && enMarcha(t)) {
      if (!await this.actual.tema(t.artist, t.title, 'sacar')) return false
    }
    Object.assign(t, { sacado: true, state: 'cancelado', percent: null, detail: T.sacado })
    this.aRetomar.delete(t); this.o.registro?.napia('sacada', { tema: `${t.artist} - ${t.title}` })
    this.o.alCambiar?.()
    return true
  }

  /** Terminó: lo último a la carpeta, y el índice al día, con cada tema como se pidió (también el que se buscó solo por el título). */
  cerrar() {
    this.o.control.cerrar(this.tracks, this.o.indice)
    ponerComoSePidio(this.o.indice, this.base.map((t) => ({ ...this.fila.get(t)!, path: t.path })))
  }

  /** Baja la lista entera: la corrida principal (relanzada solo si se atasca) y después las vueltas de lo pendiente. */
  async bajar(): Promise<RunEnd> {
    const { control } = this.o
    let end: RunEnd = { exitCode: 0, cancelled: false }
    let frenada = false
    // lo que la carpeta entera de un disco dejó por confirmar (entregas.ts): si llegó, sockseek no lo baja de nuevo
    await confirmarConCalma(this.o.indice)
    // lo que quedó anotado sin artista (indice-anotar.ts): si el Historial dice de quién es ese archivo, sockseek lo reconoce y no lo baja otra vez
    ponerComoSePidio(this.o.indice, conSuArchivo(this.base.map((t) => this.fila.get(t)!), this.o.llegaron?.() ?? []))
    // lo que se apartó la vez que se cortó sigue pendiente: va derecho a las vueltas (apartadas.ts)
    control.retomar(this.base, this.o.indice)
    // la corrida principal: toda la lista de una vez
    for (let primera = true; ; primera = false) {
      const resto = this.base.filter((t) => !t.sacado && (t.state === 'espera' || (t.state === 'cancelado' && this.aRetomar.has(t))))
      if (!resto.length) break
      const busquedas = await this.cupo(resto)
      if (busquedas == null) { frenada = true; break }
      for (const t of resto) if (t.state === 'cancelado') Object.assign(t, { state: 'espera', percent: null })
      this.aRetomar.clear()
      // lo ya mirado va derecho al archivo (mirado.ts); si de ahí no llega, la vuelta siguiente lo busca como siempre
      const dirigidos = new Map<TrackProgress, string>()
      if (primera && this.o.dirigir) for (const t of resto) { const d = this.o.dirigir(t); if (d) { dirigidos.set(t, d.enlace); t.alias = d.nombre } }
      if (dirigidos.size && !olvidarSinDueno(this.o.indice, [...dirigidos.keys()].map((t) => t.alias!))) { for (const t of dirigidos.keys()) delete t.alias; dirigidos.clear() }
      const filas = resto.filter((t) => !dirigidos.has(t)).map((t) => this.fila.get(t)!)
      const u = await this.una({ filas, reintentos: [], dirigidos: [...dirigidos.values()], tracks: resto, busquedas })
      for (const t of dirigidos.keys()) {
        delete t.alias
        if (t.state === 'fallo' || t.state === 'noEncontrado') Object.assign(t, { state: 'espera', percent: null, detail: null })
      }
      end = u.end
      if (end.cancelled) { frenada = true; break }
    }
    // lo que no se pudo buscar de verdad (sin conexión, respuestas perdidas) se busca de nuevo, después de una espera
    const reb = this.o.rebuscar ?? REBUSCAR
    for (let i = 0; !frenada && i < reb.veces; i++) {
      const pend = this.base.filter((t) => noSePudoBuscar(t) && !t.sacado)
      if (!pend.length) break
      this.anotar(T.rebuscar(pend.length, Math.round(reb.espera / 1000)))
      const m = this.mostrar(pend, T.rebuscarEn)
      const sigue = await this.esperar(reb.espera, m.quedan)
      m.sacar()
      if (!sigue) { frenada = true; break }
      const busquedas = await this.cupo(pend)
      if (busquedas == null) { frenada = true; break }
      try { olvidarEnIndice(this.o.indice, pend) } catch { /* sin permiso: lo saltearía */ }
      for (const t of pend) Object.assign(t, { state: 'espera', percent: null, detail: null, motivo: null })
      const u = await this.una({ filas: pend.map((t) => this.fila.get(t)!), reintentos: [], tracks: pend, busquedas })
      end = u.end
      if (end.cancelled) { frenada = true; break }
    }
    for (const t of this.base) if (noSePudoBuscar(t)) t.detail = T.proximaVez
    // las vueltas: solo lo pendiente, cada una de otra forma
    await control.vacio()
    control.cerrarReintentos(this.base, false) // lo retomado con otra copia sin revisar que al final no estaba
    const formas = this.o.formas ?? VUELTAS
    for (let v = 0; !frenada && v < formas.length; v++) {
      await control.vacio()
      const pend = control.reintentos().filter((t) => !t.sacado)
      if (!pend.length) break
      const busquedas = await this.cupo(pend)
      if (busquedas == null) { frenada = true; break }
      const forma = formas[v]
      control.reabrir(pend)
      try { olvidarEnIndice(this.o.indice, pend) } catch { /* sin permiso: lo saltearía */ }
      this.anotar(T.vuelta(v + 1, forma, pend.length)); this.o.registro?.napia('vuelta', { n: v + 1, forma, temas: pend.length })
      const soloTitulo = forma === 'soloTitulo' && olvidarSinDueno(this.o.indice, pend.map((t) => t.title))
      const reintentos: Reintento<R>[] = pend.map((t) => ({ fila: this.fila.get(t)!, vetados: control.vetadosDe(t), pref: forma === 'otroFormato' ? this.o.otroFormato : undefined, soloTitulo }))
      const u = await this.una({ filas: [], reintentos, tracks: pend, busquedas, aFondo: forma === 'aFondo' })
      end = u.end
      await control.vacio()
      control.cerrarReintentos(pend, v === formas.length - 1)
      if (end.cancelled) frenada = true
    }
    if (frenada) for (const t of this.base) if (enMarcha(t)) Object.assign(t, { state: 'cancelado', percent: null })
    await control.vacio()
    control.terminar()
    await control.cerrarApartadas(frenada)
    this.o.registro?.napia('fin', { frenada, ...this.counts() })
    return { exitCode: end.exitCode, cancelled: end.cancelled }
  }

  /**
   * Mira la corrida hasta que termina. Lo trucho o lento no la corta: queda pendiente para las vueltas. Solo si nada avanza
   * durante `atasco.espera`, la corta: lo malo va a pendientes (un intento, sin ese usuario) y lo demás sigue en la próxima.
   */
  private vigilar(r: SockseekRun, tracks: TrackProgress[]): Promise<boolean> {
    const { control } = this.o
    const l = this.o.lentitud ?? LENTITUD
    const espera = (this.o.atasco ?? ATASCO).espera
    const v = new VigiaLentitud(l), cola = new VigiaCola(this.o.cola)
    const m = this.o.muestreo?.(r) ?? null
    const cuenta = contador(this.presupuesto, this.o.porBusqueda ?? 1)
    let desde: number | null = null
    return new Promise((resolve) => {
      const timer = setInterval(() => {
        const ahora = Date.now()
        cuenta(r.progress.busquedas, ahora)
        if (this.o.sinConexion?.()) r.progress.busquedaDudosa()
        if (this.o.frenar(r.progress.problem)) return
        v.anotar(tracks, ahora); m?.mirar(tracks)
        // un tema clavado en la cola de alguien prueba otra copia, sin cortar la lista (cola.ts; solo por la conexión única)
        if (r.porTema) for (const t of cola.aOtraCopia(tracks, ahora)) void r.tema(t.artist, t.title, 'otraFuente').then((ok) => { if (ok) { this.anotar(T.cola(`${t.artist} - ${t.title}`)); this.o.registro?.napia('otraCopia', { tema: `${t.artist} - ${t.title}`, de: t.fuente }) } })
        const marcha = tracks.filter(enMarcha)
        const malas = marcha.filter((t) => v.lenta(t, ahora) || (t.state === 'bajando' && !!m?.trucho(t)))
        if (!sinAvance(marcha, malas)) { desde = null; return }
        desde ??= ahora
        if (ahora - desde < espera) return
        clearInterval(timer)
        for (const t of malas) { const x = m?.trucha(t); if (x) control.porMuestra(t, x); else control.lenta(t) }
        const siguen = marcha.filter((t) => !malas.includes(t))
        for (const t of siguen) this.aRetomar.add(t)
        this.relevos.push({ motivo: 'atasco', at: ahora, malas: malas.map((t) => t.title), siguen: siguen.map((t) => t.title) })
        this.anotar(T.atasco(malas.length, siguen.length)); this.o.registro?.napia('atasco', { malas: malas.map((t) => t.title), siguen: siguen.length })
        r.cortar(malas)
        resolve(true)
      }, l.cada)
      void r.done.then(() => { clearInterval(timer); cuenta(r.progress.busquedas, Date.now()); resolve(false) })
    })
  }
}
