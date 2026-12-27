// NAPIA: el control de calidad de lo que baja una lista. Cada tema que sockseek termina queda en la carpeta de trabajo hasta
// que se revisa su calidad real (calidad.ts), de a uno y sin frenar la bajada (en la app, el análisis es un proceso aparte con
// prioridad baja). Si sirve, pasa a la carpeta de la lista; si es trucho, va a <lista>/descartados (no se borra nada), se anota
// quién lo compartía y, cuando sockseek termina su tramo de la lista (tramos.ts), se le pide otra fuente: el mismo tema, sin esos usuarios
// (--banned-users), hasta 3 veces. Si ninguna sirve, queda "Solo se encontró en calidad falsa". Así a la Bandeja de PAILA
// solo llega lo que pasó la revisión. Sin ffmpeg (`revisar` null) todo pasa directo, como antes.
// Lo que viene a reemplazar una copia que ya tenés (`tuya`: la lista «Faltan o suenan mal» manda su nota) además tiene que ser
// claramente mejor que esa (calidad.ts, esMejor) y la misma mezcla, mono o estéreo (control-partes.ts, porMezcla); si ninguna fuente lo es: "No se encontró una copia mejor que la tuya".
// Si lo único que falló fue la mezcla, al terminar la lista una va a la Bandeja para que la persona la escuche (para-escuchar.ts). Con una
// así guardada, lo que después llega y no se puede revisar también se aparta: no la tapa (si estaba en uso, se mira de nuevo al final: mirar-de-nuevo.ts). Todo lo apartado queda anotado (apartadas.ts).
// Lo que va a otra fuente se baja con otro sockseek después del principal (una sola sesión por cuenta: dos se echan entre sí),
// todos los temas de la vuelta juntos, en paralelo (como la lista). Una fuente muy lenta no frena la vuelta ni la lista
// (lentitud.ts): cuando es lo único que queda, se corta, cuenta como un intento y el tema pasa a la vuelta siguiente sin ese
// usuario (`lenta`). Si solo hubo fuentes lentas, termina como "no se pudo".
// Otra versión que no pediste (una acapella, un remix, en vivo: otraversion.ts) tampoco sirve, aunque suene bien: se aparta igual
// y se busca en otro usuario; si solo aparece así, termina como lo demás que llegó y no sirvió (`soloFalsa`, con su motivo). Hasta el
// 25/12 se lo pasaba a «no encontrado» y se borraba su revisión: «0 descartados» con las copias apartadas, y PAILA lo anotaba como que no está en Soulseek (E211).
// Lo que por dentro no es música (noesmusica.ts, D235) se aparta igual que un trucho, con su motivo. Si la revisión falla por otra
// cosa, el archivo se entrega «sin revisar» y se dice por qué (`noRevisado`): si no se llegó a él (en uso, todavía no está), antes se
// vuelve a mirar unas veces; si empieza como música y no se pudo leer (dañado, a medio bajar), llega como siempre.
// Antes de pasar a la carpeta de la lista, con `arreglar` (nombres.ts) el archivo toma el nombre y los tags de la lista.
// La lista baja en tramos (tramos.ts): la otra fuente se busca al terminar cada tramo, no al final de la lista. Y un tema que,
// mientras baja, ya suena trucho en un pedazo (muestra.ts) se corta igual que una fuente lenta (`porMuestra`).
// Cada archivo revisado, cada fuente cortada por lenta y cada pedazo que ya sonaba trucho se le anota a su usuario (`fama`):
// lo anunciado contra lo que midió PAILA (anuncio.ts, `cumplio`). De ahí NAPIA aprende a quién evitar y a quién preferir (fama.ts).
// Tests: tests/napia-calidad.test.ts, napia-lentitud.test.ts, napia-tramos.test.ts y napia-fama.test.ts.
import type { CuentaCalidad, MotivoTrucho, RevisionCalidad, TrackProgress } from '@paila/shared/napia'
import type { ControlOpciones } from './control-opciones'
import { Reparto } from './carpetas'
import { Apartadas } from './apartadas'
import { entregarParaEscuchar } from './para-escuchar'
import { mirarDeNuevo } from './mirar-de-nuevo'
import { veredicto } from './veredicto'
import { clave, cuentaCalidad, nueva, paciencia } from './control-partes'
import { T } from './control.textos'

/** Cuántas veces se busca otra fuente para un tema trucho. */
export const MAX_FUENTES = 3

/** Un archivo para revisar: `fila` es el tema de la lista; `archivo`, la fila de sockseek con el archivo (la misma, u otra fuente). */
interface Pedido { fila: TrackProgress; archivo: TrackProgress }

export type { ControlOpciones }

export class ControlCalidad {
  readonly reparto: Reparto
  /** Las filas de la lista (las de la corrida principal de sockseek). */
  private filas: TrackProgress[] = []
  private cola: Pedido[] = []
  private vistos = new WeakSet<TrackProgress>()
  /** Archivos revisados que sirven (o que no se pudieron revisar): el reparto los puede pasar a la carpeta. */
  private buenos = new WeakSet<TrackProgress>()
  /** Dónde estaba la primera copia (trucha) de cada tema: si llega una buena, el índice de sockseek apunta a ella. */
  private origen = new Map<TrackProgress, string>()
  private vetados = new Map<TrackProgress, Set<string>>()
  private ronda = new Map<string, TrackProgress>()
  /** Las copias de otra fuente que sirven y todavía no se pudieron pasar a la carpeta, con su fila de la lista: se prueba de nuevo con cada aviso. */
  private porPasar = new Map<TrackProgress, TrackProgress>()
  /** Los que no llegaron en la corrida principal (su fuente iba lenta) y después llegaron de otra: el índice no los tiene. */
  readonly rescatados: TrackProgress[] = []
  private readonly apartadas = new Apartadas()
  private trabajando: Promise<void> | null = null
  private readonly max: number
  /** Está buscando otras fuentes (lo pone quien corre sockseek: otras-fuentes.ts, buscarOtrasFuentes). */
  buscandoOtra = false

  constructor(private readonly o: ControlOpciones) {
    this.max = o.maxFuentes ?? MAX_FUENTES
    this.reparto = new Reparto(o.trabajo, o.carpeta, (t) => !o.revisar || this.buenos.has(t as TrackProgress))
  }

  get activa() { return !!this.o.revisar }

  /** Empieza (o sigue) la lista de ese índice: lo que una vez cortada dejó apartado sigue pendiente (apartadas.ts). `seguir` false: solo el índice y lo anotado. */
  retomar(filas: TrackProgress[], indice: string, seguir = true) {
    this.apartadas.abrir(indice); this.apartadas.sacarDelIndice(this.reparto.movidos)
    if (!seguir || !this.activa) return
    this.filas = filas
    this.apartadas.retomar(filas, this.o.trabajo, (f) => nueva(this.o.tuya?.(f) ?? null), (f, u) => this.vetar(f, u))
  }

  /** Cada aviso de la corrida principal: lo terminado en la carpeta de trabajo se revisa (o pasa, si no se puede revisar). */
  ver(tracks: TrackProgress[]) {
    this.filas = tracks
    if (this.o.revisar) {
      for (const t of tracks) {
        if (this.vistos.has(t) || !this.reparto.enTrabajo(t)) continue
        this.vistos.add(t)
        // pedido de nuevo (reabrir): conserva lo que pasó antes (descartadas, intentos)
        t.calidad = t.calidad?.estado === 'otraFuente' ? { ...t.calidad, estado: 'revisando' } : nueva(this.o.tuya?.(t) ?? null)
        this.encolar({ fila: t, archivo: t })
      }
    }
    this.pasarLoQueFalta()
    this.reparto.repartir(tracks)
  }

  /** Una copia de otra fuente: la fila de la lista dice dónde quedó y si ya está en la carpeta (el índice de sockseek apunta ahí). */
  private alPasar(fila: TrackProgress, archivo: TrackProgress) {
    fila.path = archivo.path
    if (archivo.sinPasar) { fila.sinPasar = true; this.porPasar.set(archivo, fila) } else { delete fila.sinPasar; this.porPasar.delete(archivo) }
    const o = this.origen.get(fila)
    if (o && archivo.path) this.reparto.movidos.set(o, archivo.path)
  }
  private pasarLoQueFalta() { for (const [a, f] of this.porPasar) { this.reparto.pasar(a); this.alPasar(f, a) } }

  /** Terminó la lista: un último intento con lo que no se pudo pasar (lo que siga así termina como «no se pudo»: carpetas.ts) y el índice al día. */
  cerrar(tracks: TrackProgress[], indice: string): number { this.pasarLoQueFalta(); return this.reparto.cerrar(tracks, indice) }

  /** Espera a que se revise todo lo que está en la cola. */
  async vacio() { while (this.trabajando) await this.trabajando }

  private encolar(p: Pedido) {
    this.cola.push(p)
    if (this.trabajando) return
    this.trabajando = (async () => { while (this.cola.length) await this.revisarUno(this.cola.shift()!) })().finally(() => { this.trabajando = null })
  }

  private async revisarUno({ fila, archivo }: Pedido) {
    const c = fila.calidad ??= nueva(this.o.tuya?.(fila) ?? null)
    const file = archivo.path!
    const { r, fallo, ahora, motivo, como } = await veredicto(this.o, fila, archivo, c.tuya)
    const deOtraFuente = archivo !== fila
    // pedido de nuevo en la misma corrida (continua.ts): la misma fila, pero ya es otra fuente
    const reintento = deOtraFuente || c.intentos > 0
    // no se pudo revisar, y ya hay una buena que es otra mezcla: esta no la tapa (si solo fue que ahora no se dejó, se mira de nuevo al final)
    const tapaBuena = !motivo && !r && !!this.apartadas.paraEscuchar(fila)
    if (!motivo && !tapaBuena) {
      // sirve (o no se pudo analizar: se entrega igual, como antes de que existiera la revisión)
      // primero el nombre y los tags (mientras tanto el reparto no lo mueve: todavía no está entre los buenos)
      let nombre: string | null = null
      try { nombre = (await this.o.arreglar?.(fila, file)) ?? null } catch { nombre = null }
      this.buenos.add(archivo)
      await paciencia(() => this.reparto.pasar(archivo, nombre))
      if (deOtraFuente) {
        Object.assign(fila, { state: 'bajado', percent: 100, detail: null, format: archivo.format, fuente: archivo.fuente })
        this.alPasar(fila, archivo)
        if (!this.origen.has(fila)) this.rescatados.push(fila)
      }
      c.avance = null
      // de otra fuente: "reemplazado" si antes llegó una trucha; si solo se cortaron fuentes lentas, llegó y listo. Lo que no se
      // pudo revisar no se da por bueno, tampoco si viene a reemplazar una trucha (hasta la 1.1.13 decía «reemplazado»)
      c.estado = !r ? 'sinRevisar' : reintento && (c.descartadas || c.enMuestra) ? 'reemplazado' : 'buena'
      // sin revisar: lo que decía de la copia anterior (trucha u otra versión) ya no vale
      if (r) { c.nota = r.nota; c.es = r.es; c.noRevisado = undefined } else { c.nota = null; c.es = null; c.noRevisado = fallo }
      c.muestra = false
      if (!archivo.sinPasar) this.apartadas.olvidar([fila])
    } else {
      if (!deOtraFuente && !this.origen.has(fila)) this.origen.set(fila, file)
      await paciencia(() => this.reparto.apartar(archivo, (a) => this.apartadas.anotar({
        artist: fila.artist, title: fila.title, de: file, archivo: a, ...como, format: archivo.format, fuente: archivo.fuente ?? null,
        ...(r ? { medido: { nota: r.nota, effKbps: r.effKbps, marcas: r.marcas } } : {}),
        ...(tapaBuena && ahora ? { ahora, remoto: archivo.archivo ?? null, anunciada: archivo.notaAnticipada } : {}),
      })))
      if (deOtraFuente) fila.path = archivo.path
      this.vetar(fila, archivo.fuente)
      Object.assign(c, { ...(tapaBuena ? {} : como), descartadas: c.descartadas + 1, avance: null, estado: 'trucho', muestra: false })
      if (c.intentos >= this.max) this.rendirse(fila)
    }
    this.o.onCambio?.()
  }

  private vetar(fila: TrackProgress, usuario: string | null | undefined) {
    if (!usuario) return
    const v = this.vetados.get(fila) ?? new Set(); v.add(usuario); this.vetados.set(fila, v)
  }

  /**
   * Una fuente iba tan lenta que se cortó su sockseek (lentitud.ts): cuenta como un intento, ese usuario no se vuelve a usar y
   * el tema espera otra fuente. `deOtraFuente`: la fila es de la corrida de otra fuente (si no, de la lista).
   */
  lenta(t: TrackProgress, deOtraFuente = false) {
    if (t.fuente) this.o.fama?.(t.fuente, { tipo: 'lenta' }, t, null)
    this.cortada(t, deOtraFuente, (c) => ({ lentas: (c.lentas ?? 0) + 1, motivo: 'lenta' }))
  }

  /**
   * Mientras bajaba, un pedazo ya sonaba trucho (muestra.ts) y se cortó su sockseek: como una fuente lenta (un intento, ese
   * usuario vetado), pero con lo que se vio en el pedazo. No va a descartados: no llegó ningún archivo entero.
   */
  porMuestra(t: TrackProgress, m: Pick<RevisionCalidad, 'nota' | 'es'> & { motivo: MotivoTrucho }, deOtraFuente = false) {
    if (t.fuente && (m.motivo === 'inflado' || m.motivo === 'sinPerdidaFalso')) this.o.fama?.(t.fuente, { tipo: 'trucha', archivo: t.archivo }, t, m.nota ?? null)
    this.cortada(t, deOtraFuente, (c) => ({ enMuestra: (c.enMuestra ?? 0) + 1, motivo: m.motivo, nota: m.nota, es: m.es, muestra: true }))
  }

  private cortada(t: TrackProgress, deOtraFuente: boolean, cambios: (c: RevisionCalidad) => Partial<RevisionCalidad>) {
    const fila = deOtraFuente ? this.ronda.get(clave(t)) : t
    if (!fila || (deOtraFuente && fila.calidad?.estado !== 'otraFuente')) return
    const c = fila.calidad ??= nueva(this.o.tuya?.(fila) ?? null)
    this.vetar(fila, t.fuente)
    // de la lista: todavía no llegó, se sigue buscando (con otra fuente)
    if (!deOtraFuente) Object.assign(fila, { state: 'buscando', percent: null, detail: null })
    Object.assign(c, cambios(c), { avance: null, estado: 'trucho' })
    if (c.intentos >= this.max) this.rendirse(fila)
    this.o.onCambio?.()
  }

  /**
   * Cómo termina un tema sin una copia que sirva: sin una mejor que la tuya, o solo trucho. Si nunca llegó ninguna (solo
   * fuentes lentas), no se pudo bajar, como cualquier otro que falló.
   */
  private rendirse(fila: TrackProgress) {
    const c = fila.calidad
    if (!c) return
    if (!c.descartadas && (c.lentas || c.enMuestra) && fila.state !== 'bajado') { Object.assign(fila, { state: 'fallo', percent: null, detail: c.enMuestra ? T.soloMuestra : T.soloLentas, calidad: null }); return }
    c.avance = null
    c.estado = c.tuya ? 'sinMejor' : 'soloFalsa'
  }

  /** Los temas truchos que todavía pueden probar otra fuente, y los usuarios que no hay que volver a usar. */
  paraOtraFuente(): { filas: TrackProgress[]; vetados: string[] } {
    const filas = this.filas.filter((f) => f.calidad?.estado === 'trucho' && f.calidad.intentos < this.max)
    // sockseek separa la lista con comas: un nombre con coma no se puede vetar
    const vetados = [...new Set(filas.flatMap((f) => [...(this.vetados.get(f) ?? [])]))].filter((u) => !u.includes(','))
    return { filas, vetados }
  }

  /** Los truchos que todavía pueden probar otra fuente (para pedirlos de nuevo en la lista continua: continua.ts). */
  reintentos(): TrackProgress[] { return this.paraOtraFuente().filas }

  /** Los usuarios que no hay que volver a usar para ese tema (sin los que sockseek no puede leer en una condición). */
  vetadosDe(fila: TrackProgress): string[] { return [...(this.vetados.get(fila) ?? [])].filter((u) => !/[,;"\r\n]/.test(u)) }

  /**
   * Vuelven a la lista continua (continua.ts) con otra fuente: cuenta como un intento y, cuando llegue, se revisa de nuevo (la
   * misma fila; sockseek la vuelve a buscar sin sus vetados).
   */
  reabrir(filas: TrackProgress[]) {
    for (const f of filas) {
      const c = f.calidad ??= nueva(this.o.tuya?.(f) ?? null)
      c.intentos++; c.estado = 'otraFuente'; c.avance = null
      this.vistos.delete(f); this.buenos.delete(f)
      Object.assign(f, { state: 'espera', percent: null, detail: null })
    }
    this.o.onCambio?.()
  }

  /**
   * Terminó una vuelta: lo que se pidió de nuevo y no llegó. Cortado, vuelve a esperar (no cuenta el intento); si no apareció y
   * queda otra vuelta (`ultima` false), sigue pendiente; si no, termina como en la otra fuente de siempre.
   */
  cerrarReintentos(tracks: TrackProgress[], ultima = true) {
    for (const f of tracks) {
      const c = f.calidad
      if (!c || c.estado !== 'otraFuente' || f.state === 'bajado' || f.state === 'yaEstaba' || f.state === 'espera' || f.state === 'buscando' || f.state === 'bajando') continue
      if (f.state === 'cancelado') { c.intentos = Math.max(0, c.intentos - 1); c.estado = 'trucho'; continue }
      // llegó trucho antes: la fila vuelve a ser esa copia (en descartados), como con la otra fuente de siempre
      if (c.descartadas) Object.assign(f, { state: 'bajado', percent: 100, detail: null })
      if (!ultima) { c.estado = 'trucho'; if (!c.descartadas) Object.assign(f, { state: 'buscando', percent: null, detail: null }); continue }
      this.rendirse(f)
    }
    this.o.onCambio?.()
  }

  /** Arranca una ronda de otra fuente con esos temas. */
  empezarRonda(filas: TrackProgress[]) {
    this.ronda = new Map(filas.map((f) => [clave(f), f]))
    for (const f of filas) { f.calidad!.intentos++; f.calidad!.estado = 'otraFuente' }
    this.o.onCambio?.()
  }

  /** Cada aviso de la corrida de otra fuente: lo que llegó se revisa por el tema de la lista; lo que no, se termina ahí. */
  verOtraFuente(tracks: TrackProgress[], terminada = false) {
    for (const t of tracks) {
      const f = this.ronda.get(clave(t))
      if (!f?.calidad || f.calidad.estado !== 'otraFuente') continue
      if (this.reparto.enTrabajo(t)) {
        if (!this.vistos.has(t)) { this.vistos.add(t); f.calidad.estado = 'revisando'; this.encolar({ fila: f, archivo: t }) }
      } else if (t.state === 'noEncontrado' || t.state === 'fallo' || (terminada && t.state !== 'bajado' && t.state !== 'yaEstaba')) {
        // nadie más lo tiene (o se cortó): no hay otra fuente para probar
        if (t.state === 'cancelado') f.calidad.estado = 'trucho'
        else this.rendirse(f)
      } else f.calidad.avance = t.state === 'bajando' ? t.percent : null
    }
    this.o.onCambio?.()
  }

  /** Al terminar las rondas: lo que siguió trucho queda como "solo se encontró en calidad falsa". */
  terminar() {
    for (const f of this.filas) if (f.calidad && (f.calidad.estado === 'trucho' || f.calidad.estado === 'otraFuente')) this.rendirse(f)
    this.buscandoOtra = false
    this.o.onCambio?.()
  }

  /**
   * El final de la lista (con `terminar` ya hecho). Si no se cortó, lo que solo apareció en otra mezcla va a la Bandeja para escuchar (al
   * índice como lo rescatado: no se baja otra vez) y lo demás ya no espera otra fuente. Cortada, todo queda anotado para cuando se siga.
   */
  async cerrarApartadas(cortada: boolean) {
    // antes de elegir, otra mirada a lo que estaba en uso: puede ser justo la que se buscaba (mirar-de-nuevo.ts)
    if (!cortada) this.rescatados.push(...await mirarDeNuevo(this.filas, this.apartadas, this.reparto.carpeta, (f, a) => veredicto(this.o, f, a, f.calidad?.tuya), this.o.arreglar))
    if (!cortada) this.rescatados.push(...await entregarParaEscuchar(this.filas, this.apartadas, this.reparto.carpeta, this.o.arreglar))
    this.apartadas.sacarDelIndice(this.reparto.movidos)
    if (!cortada) this.apartadas.terminar(this.filas)
    this.o.onCambio?.()
  }

  cuenta(): CuentaCalidad { return { activa: this.activa, buscandoOtra: this.buscandoOtra, ...cuentaCalidad(this.filas) } }
}
