// Pedidos de la pantalla de NAPIA: encontrar sockseek, leer listas, correr y cancelar, la tanda y su historial, y lo que no se encontró. Solo conecta: la lógica
// está en packages/core/sockseek/ y acá al lado (ajustes, enlace, disco, calidad, correr). El puerto se abre en el router mientras baja (renovado cada 20 min; compartir
// también lo usa: puerto-usos.ts) y a los 25 s se prueba desde afuera; el router trabado se mira cada 5 s. napia.json guarda sockseek, la carpeta y las opciones; nunca la cuenta.
import { LEASE, puertoEnUso, RENOVAR, soltarPuerto, usarPuerto } from './puerto-usos'
import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, shell } from 'electron'
import { pedido } from './pedidos'
import { DEFAULT_LISTEN_PORT } from '@paila/core/sockseek/config'
import { buildArgs, otroFormato, commandLine, listFileName, listRows } from '@paila/core/sockseek/args'
import type { ExportTrack } from '@paila/core/listexport'
import { escribirEntrada } from '@paila/core/sockseek/entrada'; import { miradoPara, registerRed } from './red'; import { Reanudar } from '@paila/core/sockseek/reanudar'
import { anotarBajados, carpetaLista, limpiarAMedias, rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { arreglarArchivo } from '@paila/core/sockseek/nombres'
import { findFfmpeg } from '@paila/core/probe'
import { ControlCalidad } from '@paila/core/sockseek/control'
import { ListaContinua, VUELTAS } from '@paila/core/sockseek/continua'
import { huellaTuya, reconocer } from './huellas'; import { enlazarConPaila } from './enlace'
import { SockseekRun, killTree } from '@paila/core/sockseek/run'
import { PANTALLA_WINDOWS, arreglarFirewall, leerFirewall } from '@paila/core/sockseek/firewall-sistema'
import { hayConexion, probarDesdeAfuera, vigiaConexion, type Apertura } from '@paila/core/sockseek/router'
import { puertoDe, routerInfo } from './puerto'
import { notaParaTener, saltearTenes } from '@paila/core/sockseek/yatenes'
import { faltaNapia } from '@paila/core/sockseek/enlace-armar'
import { registerDisco } from './disco'
import { registrarFaltan } from './faltan'; import { cerrarConError } from './cierre'; import { porDisco } from '@paila/core/sockseek/otro-disco'; import { FaltaAlgo, crearPausa, crearSeguir } from './arranque'
import { alCambiarAvisos, guardarLoQueEspera } from '@paila/core/datos/archivo-cuidado'; import { TandaGuardada } from '@paila/core/sockseek/tanda-guardada'
import { Tanda, archivoNadie, conLaCarpeta, entradaDe, frenaLaTanda, leerNadie, ordenarTanda, recordarNadie, resumir, numerada } from '@paila/core/sockseek/tanda'
import { OTRA_VUELTA, aFondoDe, siguienteRonda, sinConexion } from '@paila/core/sockseek/otra-vuelta'
import { raizDe, velocidadDe, type NapiaList, type NapiaOptions, type PuertoInfo, type RunStatus, type SockseekInfo, type TandaEstado, type TandaItem, type TrackProgress, type YaTenes } from '@paila/shared/napia'
import { T, problemas } from './ipc.textos'
import { registerAjustes } from './ajustes'
import { volverAPreguntar } from './cuenta'
import { registerNotas, tropiezosDeLista } from './notas'
import { claveTema, sinRevisarDe } from '@paila/core/sockseek/disco-avance'
import { revisorDeCalidad } from './calidad'
import { sacarDeLista } from './sacar'; import { avisarLoPendiente, llegaronSiempre, registrarHistorial, sinAvisarDe, terminoLista, vecesHistorial } from './historial'
import { anotarLasQueNo, comoSeBaja, elegidaEsOtra, opcionesDeElegida } from './elegir'
import { pedidosDeTanda } from './tanda-pedidos'
import { atasco, correr, extraArgs, lentitud, motorDe, muestrasDe, registroDe, servidorSockseek, ventanaDe } from './correr'; import { cero, enMarcha, preparando, problemaVivo } from './corriendo'
import { apuntesDe, escuchaDeLista, fuentesDe } from './fuentes'

/** El mapeo dura una hora y se renueva cada 20 minutos: si NAPIA se cae, el router lo cierra solo. */
const PRUEBA_AFUERA = 25_000, VIGILAR = 5_000

export function registerNapia({ win, initialList }: { win: () => BrowserWindow | null; initialList: string | null }) {
  const { load, info, destino, pailaLib, opciones, guardarOpciones, leidos, datos } = registerAjustes({ win, initialList })
  registerNotas({ win })

  let puerto: PuertoInfo | null = null // ---------- el puerto ----------
  let apertura: Extract<Apertura, { ok: true }> | null = null
  let renovar: NodeJS.Timeout | null = null
  const puertos = puertoDe(app.getPath('userData'), {}, (r) => fuentes.verPuerto(r)) // el router y la conexión compartida (puerto.ts)
  const puertoBase = (i: SockseekInfo): PuertoInfo => {
    const port = i.listenPort ?? DEFAULT_LISTEN_PORT
    return { port, desde: i.listenPort ? 'config' : 'sockseek', router: null, afuera: null, compartida: puerto?.compartida, firewall: puerto?.firewall ?? null, gateway: puerto?.gateway ?? null, ipLocal: puerto?.ipLocal ?? null, probando: true }
  }
  /** Le pide al router que abra el puerto un momento y lo vuelve a cerrar: para saber antes de bajar si va a andar. */
  async function probarPuerto(): Promise<PuertoInfo> {
    const i = info()
    const p = puertoBase(i)
    puerto = p
    const [{ a, red, compartida }, firewall] = await Promise.all([puertos.abrir(p.port, 120), i.exe ? leerFirewall(i.exe) : null])
    // si mientras tanto arrancó una bajada, el mapeo (el mismo puerto) ya es de ella: no se borra
    if (a.ok && !(run && !current.finished) && !puertoEnUso()) await a.cerrar()
    if (puerto === p) puerto = { ...p, router: routerInfo(a), ...red, compartida, firewall, probando: false }
    return puerto ?? p
  }
  async function cerrarPuerto() {
    if (renovar) { clearInterval(renovar); renovar = null }
    const a = apertura
    apertura = null
    if (a && soltarPuerto('lista')) await a.cerrar().catch(() => {}) // compartiendo, el mismo mapeo sigue (puerto-usos.ts)
  }

  // ---------- la corrida ----------
  // `run`: el sockseek que está corriendo (el de un tramo o el que busca otra fuente); `principal`: la lista, en tramos
  let run: SockseekRun | null = null
  let principal: ListaContinua<ExportTrack> | null = null
  const presupuesto = registerRed(info), reanudar = new Reanudar() // búsquedas de todas las listas (presupuesto.ts); frenada por la conexión, sigue sola (reanudar.ts)
  let control: ControlCalidad | null = null
  const revisor = revisorDeCalidad()
  const fuentes = fuentesDe(app.getPath('userData')) // lo que NAPIA aprendió de cada usuario (fuentes.ts)
  const apuntes = apuntesDe(app.getPath('userData'), () => ({ puerto: puerto?.afuera ?? (puerto?.router ? (puerto.router.ok ? 'abierto' : 'cerrado') : null), servidor: principal?.problem?.kind ?? null })) // sin nombres (apuntes.ts)
  let runId = 0
  let closing: Promise<void> = Promise.resolve()
  /** El cierre de la lista que baja (revisión, otras fuentes, historial): cortar lo espera entero antes de contestar. */
  let cerrandoLista: Promise<void> = Promise.resolve()
  let current: { id: string | null; name: string; folder: string | null; freno: boolean; trabado: boolean; saltear: boolean; cortado: boolean; inicio: string; finished: RunStatus['finished'] } = { id: null, name: '', folder: null, freno: false, trabado: false, saltear: false, cortado: false, inicio: '', finished: null }
  let vigilar: NodeJS.Timeout | null = null
  // la tanda y el historial (core/sockseek/tanda.ts); guardada: si NAPIA se cierra bajando, sigue sola al abrirla (tanda-guardada.ts)
  const tanda = new Tanda(), listas = new TandaGuardada(path.join(app.getPath('userData'), 'tanda.json'), tanda, (sigue) => { contarTanda(); verTanda(); if (sigue) seguirSolo() }), retomar = listas.retomar()
  const historialFile = () => path.join(app.getPath('userData'), 'historial.json')
  const tandaEstado = (): TandaEstado => ({ items: tanda.items, frenada: tanda.frenada, historial: vecesHistorial(), ...datos() })
  const verTanda = () => { win()?.webContents.send('napia:tanda', tandaEstado()) }, pushTanda = () => { listas.guardar(); verTanda() }
  alCambiarAvisos(verTanda) // un archivo de datos tomado o roto se dice arriba (core/datos/archivo-cuidado.ts)
  const disco = registerDisco({ info, destino, opciones, revisor, notas: fuentes.notas, onTanda: pushTanda, onTemas: () => push(), fama: () => fuentes.cuenta(), filas: (l) => listRows(yaTenes(l).faltan, opciones()), anotar }) // Un disco: primero la carpeta entera de una persona
  const status = (): RunStatus => disco.vivo() ?? statusLista() // la carpeta entera de un disco también es «en marcha» (corriendo.ts, enCarpeta)
  const statusLista = (): RunStatus => {
    const p = principal
    const problem = problemaVivo(p?.problem, !!p && p.nadieConecta(!!current.finished), !!current.trabado, { routerTrabado: () => problemas.routerTrabado(current.freno), noConecta: () => problemas.noConecta(current.freno) })
    return {
      running: enMarcha(current), preparando: preparando(current, principal), tandaId: current.id, listName: current.name || null, folder: current.folder,
      tracks: p?.tracks ?? [], counts: p?.counts() ?? cero(),
      peerErrors: p?.peerErrors ?? 0, problem,
      puerto: run ? puerto : null, finished: current.finished, log: [...(p?.log ?? []), ...(run && p && !p.esTramo(run) ? run.progress.log : [])].slice(-200),
      calidad: control?.cuenta() ?? null, fama: fuentes.cuenta(), sacar: !!p && enMarcha(current) && p.sacaPorTema,
    }
  }
  let timer: NodeJS.Timeout | null = null
  const push = () => { if (!timer) timer = setTimeout(() => { timer = null; win()?.webContents.send('napia:status', status()) }, 150) }

  /** Lo que ya tenés en PAILA, según las opciones. */
  const yaTenes = (list: NapiaList, lib?: ReturnType<typeof pailaLib>): YaTenes => {
    const options = opciones()
    return options.saltearTenes ? saltearTenes(list.tracks, lib === undefined ? pailaLib() : lib, notaParaTener(options.notaMinima)) : { faltan: list.tracks, tenes: [], mejorar: [] }
  }
  /** Cuántos temas de cada lista en espera se van a buscar (cambia con las opciones y con lo que entra a PAILA). */
  const contarTanda = () => {
    const espera = tanda.enEspera
    if (!espera.length) return
    const options = opciones()
    const lib = options.saltearTenes ? pailaLib() : null
    for (const it of espera) it.aBajar = listRows(yaTenes(it.list, lib).faltan, options).length
  }
  pedido('napia:setOptions', (_e, o: NapiaOptions) => { guardarOpciones(o); contarTanda(); pushTanda(); return o })
  pedido('napia:yaTenes', (_e, list: NapiaList) => yaTenes(list))

  pedido('napia:puerto', async (_e, probar?: boolean) => {
    if (run && !current.finished) return puerto ?? puertoBase(info())
    return probar || !puerto ? probarPuerto() : puerto
  })
  // solo la puerta de enlace que encontró NAPIA, nunca una dirección que venga de la pantalla
  pedido('napia:openRouter', () => { if (puerto?.gateway) void shell.openExternal(`http://${puerto.gateway}/`) })
  // el firewall solo necesita sockseek (no la cuenta); lo que se lee queda en el puerto
  const conFirewall = (f: PuertoInfo['firewall']) => { if (puerto) puerto = { ...puerto, firewall: f }; return f }
  pedido('napia:firewall', async () => { const exe = info().exe; return conFirewall(exe ? await leerFirewall(exe) : null) })
  pedido('napia:arreglarFirewall', async () => {
    const exe = info().exe
    if (!exe) return { resultado: 'nada' as const, firewall: null }
    const r = await arreglarFirewall(exe)
    conFirewall(r.firewall)
    return r
  })
  // solo las dos pantallas de Windows conocidas; con la red inventada no se abre nada
  pedido('napia:abrirWindows', (_e, que: keyof typeof PANTALLA_WINDOWS) => { if (!process.env.NAPIA_RED_FALSA && PANTALLA_WINDOWS[que]) void shell.openExternal(PANTALLA_WINDOWS[que]) })
  /**
   * Baja una lista de la tanda. Si nada de la lista hay que buscarlo (todo está en PAILA), la da por terminada sin abrir
   * sockseek. Al terminar, la anota en el historial y sigue con la próxima (si la tanda no se frenó).
   */
  function bajar(item: TandaItem) {
    const i = info()
    if (!i.exe) throw new FaltaAlgo(T.sinSockseek)
    const d = destino()
    if (!d.confirmado) throw new FaltaAlgo(T.confirmaCarpeta)
    const options = opcionesDeElegida(item, opciones()) // lo elegido a mano no mira la calidad pedida (core/sockseek/versiones.ts)
    const list = numerada(item)
    const name = listFileName(list.name)
    const ya = yaTenes(list)
    const rows = ordenarTanda(listRows(ya.faltan, options), leerNadie(archivoNadie(app.getPath('userData')), Date.now())) // los limpios primero, lo que nadie tenía hace poco al final (orden-tanda.ts)
    const folder = path.join(d.folder, carpetaLista(name))
    const inicio = new Date().toISOString()
    tanda.empezar(item.id, folder, () => sinAvisarDe(historialFile(), item).temas.length > 0)
    current = { id: item.id, name, folder, freno: i.freno, trabado: false, saltear: false, cortado: false, inicio, finished: null }
    control = null
    if (!rows.length) {
      run = null; principal = null
      current.finished = { at: inicio, cancelled: false, exitCode: 0 }
      tanda.terminar(item.id, { resumen: resumir([], ya.tenes.length), cortada: false })
      anotar(item, [], inicio, false, folder)
      pushTanda(); push()
      setImmediate(seguirSolo)
      return
    }
    const csv = path.join(app.getPath('userData'), 'listas', `${name}.csv`)
    fs.mkdirSync(path.dirname(csv), { recursive: true })
    // sockseek trabaja en los datos de NAPIA; lo terminado pasa a <destino>/<lista> (siempre la misma: lo nuevo se suma)
    const trabajo = rutasTrabajo(app.getPath('userData'), name)
    fs.mkdirSync(trabajo.trabajo, { recursive: true }); fs.mkdirSync(path.dirname(trabajo.indice), { recursive: true })
    const p = puertoBase(i), vel = velocidadDe(options.velocidad)
    // la entrada es una lista de sockseek (core/sockseek/entrada.ts); cada corrida recibe las búsquedas que quedan (presupuesto.ts)
    const argsDe = (lista: string, busquedas: number, aFondo = false) => [...buildArgs({ csvPath: lista, outputDir: trabajo.trabajo, options, listenPort: p.port, freno: i.freno, comodin: i.comodin, repite: i.repite, datos: i.datos, notas: fuentes.notas, indexPath: trabajo.indice, sinAcciones: true, lista: true, jobs: vel.descargas, juntas: vel.busquedas, busquedas, ventana: ventanaDe(i.version), v4: /^4./.test(i.version ?? '') }), ...extraArgs(), ...((item.reintento && !item.eleccion) || aFondo ? aFondoDe(item.ronda) : [])]
    // cada tema terminado se revisa (la calidad real) y va a la carpeta de la lista o a descartados; lo que reemplaza una copia tuya tiene que ser claramente mejor
    const tuyas = new Map(rows.filter((r) => r.reemplaza).map((r) => [`${r.artist}|${r.title}`.toLowerCase(), r.reemplaza!]))
    // lo que llegó con la carpeta entera del disco: sockseek lo saltea ("ya estaba"), pero se bajó ahora (prueba real 05/12)
    const delDisco = new Set(item.carpeta?.temas ?? [])
    const conElDisco = (ts: TrackProgress[]) => { for (const t of ts) if (t.state === 'yaEstaba' && delDisco.has(claveTema(t))) { const sr = sinRevisarDe(item.carpeta, claveTema(t)); Object.assign(t, { state: 'bajado', percent: 100, detail: sr ? null : T.conElDisco, ...(sr ? { calidad: sr } : {}) }) } }
    const estudio = new Set(rows.filter((r) => r.estudio).map((r) => `${r.artist}|${r.title}`.toLowerCase()))
    const ffmpeg = findFfmpeg()
    const escucha = escuchaDeLista(fuentes, apuntes, name, rows, (c) => principal?.anotar(c === 'sinConexion' ? T.sinConexion : T.fama(c)))
    const ctl = control = new ControlCalidad({ maxFuentes: item.eleccion ? 0 : VUELTAS.length, buscaEstudio: (f) => estudio.has(`${f.artist}|${f.title}`.toLowerCase()), trabajo: trabajo.trabajo, carpeta: folder, calidad: options, revisar: revisor.revisar, onCambio: push,
      tuya: (f) => tuyas.get(`${f.artist}|${f.title}`.toLowerCase()) ?? null, huellaTuya, reconocer: (h, d, f) => reconocer(h, d, f, (r) => apuntes.acoustid(f, d, r, f.fuente)),
      fama: escucha.fama,
      arreglar: options.arreglarNombres !== false ? async (f, file) => (elegidaEsOtra(rows, f) ? null : arreglarArchivo(ffmpeg, f, file)) : undefined })
    const id = ++runId; puerto = p
    // una sola corrida; lo trucho o lento, en vueltas al final, cada una de otra forma; solo un atasco relanza antes (continua.ts)
    const lista: ListaContinua<ExportTrack> = principal = new ListaContinua<ExportTrack>({ rows, indice: trabajo.indice, llegaron: () => llegaronSiempre(historialFile()), control: ctl, presupuesto, ventanaPropia: !!ventanaDe(i.version), registro: registroDe(name, item.carpeta), lugares: vel.descargas, otroFormato: otroFormato(options.calidad, options.notaMinima), dirigir: (t) => miradoPara(t, options), porBusqueda: item.reintento ? 4 : 1, ...comoSeBaja(item, rows),
      lentitud: lentitud(), atasco: atasco(vel.atascoMin), muestreo: () => (ctl.activa ? muestrasDe(trabajo.carpeta, ffmpeg, revisor, options) : null), frenar: () => current.cortado || frenaLaTanda(status().problem?.kind), sinConexion: () => current.trabado, alCambiar: () => push(),
      correr: (c) => {
        const args = argsDe(escribirEntrada(path.dirname(csv), name, c.filas, c.reintentos, c.dirigidos), c.busquedas, c.aFondo)
        const r: SockseekRun = run = correr(i.exe!, args, c.tracks, () => { conElDisco(lista.tracks); ctl.ver(lista.tracks); push() }, { version: i.version, motor: motorDe(i.exe!, i.config, { listenPort: p.port, descargas: vel.descargas, busquedas: vel.busquedas, version: i.version }) })
        r.progress.log.push(`> ${commandLine(path.basename(i.exe!), args)}`); push()
        r.progress.alEvento = escucha.alEvento(() => !!r.progress.problem) // a las notas y a la memoria de servicio (fuentes.ts)
        return r
      } })
    pushTanda(); push()
    // el puerto se abre mientras sockseek entra a Soulseek y busca (antes de que alguien se quiera conectar)
    void Promise.all([puertos.abrir(p.port, LEASE), leerFirewall(i.exe)]).then(async ([{ a, red, compartida }, firewall]) => {
      if (id !== runId) { if (a.ok) await a.cerrar(); return }
      puerto = { ...(puerto ?? p), router: routerInfo(a), ...red, compartida, firewall: firewall ?? p.firewall, probando: false }
      // sockseek terminó antes de que contestara el router: se dice qué contestó, y se cierra
      if (current.finished) { if (a.ok) await a.cerrar(); push(); return }
      if (a.ok) { apertura = a; usarPuerto('lista'); renovar = setInterval(() => { void a.renovar() }, RENOVAR) }
      lista.anotar(a.ok ? T.puertoAbierto(p.port, a.mapeo.via === 'upnp' ? 'UPnP' : a.mapeo.via === 'pcp' ? 'PCP' : 'NAT-PMP', a.mapeo.confirmado) : T.puertoNo(p.port, a.detalle))
      push()
    })
    setTimeout(async () => {
      if (id !== runId || current.finished) return
      const r = await probarDesdeAfuera(p.port)
      if (id !== runId || !puerto) return
      puerto = { ...puerto, afuera: r }
      if (r) { lista.anotar(T.pruebaAfuera(p.port, r)); puertos.afuera(r) }
      push()
    }, PRUEBA_AFUERA)
    // el router trabado: dos pruebas seguidas sin conexión mientras sockseek trabaja; si vuelve, deja de estarlo (con una sola
    // corrida por lista, un tropiezo de 10 s frenaba todas las vueltas del final: 08/12). Con el servidor, su estado (sin abrir conexiones: 14/12)
    const conexion = vigiaConexion()
    if (vigilar) clearInterval(vigilar)
    vigilar = setInterval(async () => {
      if (id !== runId || current.finished) return
      const delServidor = await servidorSockseek().conexion(), ok = delServidor === 'sinServidor' ? await hayConexion() : delServidor
      if (id !== runId || current.finished || ok === null) return
      const cambio = conexion.anotar(ok)
      if (cambio) { current.trabado = cambio === 'trabado'; lista.anotar(cambio === 'trabado' ? T.trabado : T.volvio); push() }
    }, VIGILAR)
    cerrandoLista = lista.bajar().then(async (end) => {
      if (vigilar) { clearInterval(vigilar); vigilar = null }
      void revisor.cerrar()
      lista.cerrar()
      // lo que llegó de otra fuente después de que la de la lista iba lenta: al índice, para saltearlo la próxima vez
      const fila = new Map(rows.map((r) => [`${r.artist}|${r.title}`.toLowerCase(), r]))
      try { anotarBajados(trabajo.indice, ctl.rescatados.filter((f) => f.path).map((f) => ({ ...fila.get(`${f.artist}|${f.title}`.toLowerCase()), artist: f.artist, title: f.title, path: f.path! }))) } catch { /* sin permiso: se vuelve a buscar */ }
      const cortada = end.cancelled || current.cortado
      conLaCarpeta(lista.tracks, item.carpeta, trabajo.indice) // cortada antes de que sockseek dijera «ya estaba»: lo de la carpeta llegó igual
      // lo que quedó a medio bajar (una fuente lenta que se cortó): si la lista terminó sola, ya no se retoma
      if (!cortada) limpiarAMedias([trabajo.carpeta, rutasTrabajo(app.getPath('userData'), `${name} - otra fuente`).carpeta])
      current.finished = { at: new Date().toISOString(), cancelled: cortada, exitCode: end.exitCode }
      const problema = status().problem; sinConexion(lista.tracks, problema?.kind) // con la conexión cortada, "nadie lo tiene" no es cierto; y si el problema va a pasar igual con la próxima, la tanda se frena
      tanda.terminar(item.id, { resumen: resumir(lista.tracks, ya.tenes.length), cortada, saltear: current.saltear, problema })
      const ms = !cortada && tanda.frenada ? reanudar.tras(problema?.kind, () => { tanda.deNuevo(item.id); tanda.seguir(); contarTanda(); pushTanda(); seguirSolo() }) : reanudar.tras(null, () => {}); if (ms) tanda.sigueSola(item.id, T.sigoSola(Math.round(ms / 60_000)))
      anotar(item, lista.tracks, inicio, lista.intento, folder); recordarNadie(archivoNadie(app.getPath('userData')), lista.tracks, Date.now()); tropiezosDeLista(name, lista.tracks, cortada) // y lo que no se consiguió, a los tropiezos
      const otra = !cortada && options.otraVuelta !== false ? siguienteRonda(item, lista.tracks, rows) : null; if (otra) sumar({ name: list.name, source: OTRA_VUELTA, tracks: otra.tracks, skipped: [], de: raizDe(item, tanda.items) }, true, otra.ronda) // lo que nadie tenía con ese nombre, otra vez y a fondo (core/sockseek/otra-vuelta.ts)
      anotarLasQueNo(rows, lista.tracks); seguirDespues()
    }).catch((e: unknown) => cerrarConError(e, { // la lista queda cerrada igual, con su problema a la vista (cierre.ts)
      tanda, item, resumen: () => resumir(lista.tracks, ya.tenes.length), cortar: () => run?.cancel(), anotar: () => anotar(item, lista.tracks, inicio, lista.intento, folder),
      parar: () => { current.finished ??= { at: new Date().toISOString(), cancelled: current.cortado, exitCode: null }; return { cortada: current.cortado, saltear: current.saltear } },
      seguir: seguirDespues,
    }))
  }

  /** Terminó una lista: se cierra el puerto, se avisa y sigue la próxima. */
  const seguirDespues = () => { closing = cerrarPuerto(); pushTanda(); push(); void closing.then(seguirSolo) }
  /** La lista terminada va al historial (si llegó a pasar algo); en `fin`, solo "nadie lo tiene": lo que falló al bajar sí está en Soulseek. */
  function anotar(item: TandaItem, tracks: TrackProgress[], inicio: string, intento = false, carpeta: string | null | undefined = item.folder) {
    const e = entradaDe(item, tracks, inicio, new Date().toISOString(), intento, sinAvisarDe(historialFile(), item, tracks))
    if (e) terminoLista(historialFile(), enlace, e, carpeta)
  }
  // el enlace con PAILA (enlace.ts): en qué anda, lo último que pasó, qué le falta para bajar y cómo terminó cada lista, cada 2 s
  const enlace = enlazarConPaila(() => ({ st: status(), enEspera: tanda.enEspera.length, carpeta: load().destino ?? null }), () => faltaNapia(info(), destino().confirmado))
  avisarLoPendiente(historialFile(), enlace)

  // la próxima de la tanda; si no puede arrancar, queda frenada con el motivo (arranque.ts)
  const { seguir, seguirSolo } = crearSeguir({ tanda, leidos, disco, bajar, avisar: () => { pushTanda(); push() }, ocupada: () => enMarcha(current) || !!disco.vivo(), cerrada: () => listas.cerrada,
    soltar: (it) => { if (current.id === it.id) { run = null; principal = null; current.finished ??= { at: new Date().toISOString(), cancelled: false, exitCode: null } } } })
  if (retomar) setTimeout(() => { contarTanda(); seguirSolo() }, 4000)

  pedido('napia:start', () => {
    reanudar.cancelar(); if (enMarcha(current) || disco.vivo()) return status()
    volverAPreguntar() // lo pidió la persona: si la Mac no dejó abrir la cuenta, que le pregunte otra vez
    tanda.seguir()
    contarTanda()
    seguir()
    return status()
  })
  // "Cortar" frena la tanda (lo que falta queda en espera); "Saltear esta lista" corta la actual y sigue con la próxima
  pedido('napia:cancel', async (_e, saltear?: boolean) => {
    reanudar.cancelar(); tanda.noSigueSola(); if (enMarcha(current) || disco.vivo()) tanda.cortar(!!saltear, !!disco.vivo())
    pushTanda(); if (enMarcha(current)) { current.saltear = !!saltear; current.cortado = true }
    await disco.cortar(!!saltear); await run?.cancel(); await cerrandoLista; await closing
    return status()
  })
  // ---------- la tanda ----------
  const cambia = (fn: () => void) => { fn(); pushTanda(); return tandaEstado() }
  pedido('napia:tanda', () => tandaEstado())
  const sumar = (entera: NapiaList, reintento?: boolean, ronda?: number) => { for (const l of porDisco(entera, opciones())) sumarUna(l, reintento, ronda) } // el mismo tema de otro disco, en otra lista (otro-disco.ts)
  const sumarUna = (list: NapiaList, reintento?: boolean, ronda?: number) => {
    let aBajar: number | null = null
    try { aBajar = listRows(yaTenes(list).faltan, opciones()).length } catch { /* se sabe al empezar */ }
    return tanda.sumar(list, { aBajar, reintento, ronda })
  }
  pedido('napia:sumarATanda', (_e, list: NapiaList, reintento?: boolean, ronda?: number) => cambia(() => sumar(list, reintento, ronda)))
  // si la sacás de la tanda, lo que quedó a medio bajar (en los datos de NAPIA, nunca en tu música) se borra; mientras siga en ella, queda para seguir
  const aMediasDe = (name: string) => { const n = listFileName(name); return [rutasTrabajo(app.getPath('userData'), n).carpeta, rutasTrabajo(app.getPath('userData'), `${n} - otra fuente`).carpeta] }
  pedido('napia:sacarDeTanda', (_e, id: string) => cambia(() => {
    const it = tanda.items.find((x) => x.id === id)
    if (tanda.sacar(id) && it && !tanda.items.some((x) => listFileName(x.list.name) === listFileName(it.list.name))) { try { limpiarAMedias(aMediasDe(it.list.name)) } catch { /* tomado: queda */ } }
  }))
  pedidosDeTanda({ opciones, tanda, cambia }) // cambiarle el nombre, moverla, limpiar y «Elegir cuál» (tanda-pedidos.ts)
  pedido('napia:deNuevoEnTanda', (_e, id: string) => cambia(() => { tanda.deNuevo(id); contarTanda() }))
  // ---------- historial y reintento ----------
  registrarHistorial(historialFile)
  pedido('napia:sacarTema', (_e, artist: string, title: string) => sacarDeLista(principal, current.id ? tanda.get(current.id) : null, artist, title, pushTanda, push)) // la X (sacar.ts)
  pedido('napia:status', () => status())
  pedido('napia:openFolder', (_e, p: string) => { if (fs.existsSync(p)) void shell.openPath(p); else if (fs.existsSync(path.dirname(p))) void shell.openPath(path.dirname(p)) })
  registrarFaltan(win, () => ({ nombre: current.name, tracks: principal?.tracks ?? [] })) // guardar en un texto lo que no se bajó (faltan.ts)
  const pausa = crearPausa({ tanda, listas, reanudar, disco, revisor, fuentes, avisar: pushTanda, cortar: () => { current.cortado = true; return run?.cancel() }, cerrando: () => cerrandoLista.then(() => closing),
    arrancar: () => { tanda.seguir(); contarTanda(); seguirSolo(); pushTanda() } })
  return {
    /** Una lista que mandó PAILA para bajar sola (--bajar, desde Sonido): a la tanda sin repetirla y, si NAPIA está lista, arranca. Devuelve qué le falta. */
    desdePaila: (entera: NapiaList) => {
      for (const list of porDisco(entera, opciones())) {
        const ya = tanda.items.find((i) => i.list.name === list.name && !i.eleccion && i.estado !== 'bajando')
        if (ya) { ya.list = list; tanda.deNuevo(ya.id) } else if (!tanda.items.some((i) => i.list.name === list.name)) sumarUna(list)
      }
      enlace.mirarDeNuevo()
      const falta = leidos(() => {}) ? faltaNapia(info(), destino().confirmado) : null // con los ajustes tomados no se sabe: queda esperándolos (arranque.ts)
      pushTanda(); if (!falta) pausa.arrancar()
      return falta
    },
    running: () => enMarcha(current) || !!disco.vivo(), ajustes: { info, opciones }, // ajustes: para el segundo plano (segundo-plano.ts)
    pausar: pausa.pausar, alAbrirVentana: pausa.alAbrirVentana, cancel: pausa.salir, // cerrar la ventana y seguir en la bandeja, reabrirla, y cerrar del todo (arranque.ts)
    /** Al salir de golpe (sin pasar por cerrar la ventana): corta sockseek ya, sin esperar (el puerto vence solo en una hora). */
    killNow: () => { listas.congelar(); if (run?.pid && !current.finished) killTree(run.pid); void cerrarPuerto(); void revisor.cerrar(); fuentes.cerrar(); guardarLoQueEspera() },
  }
}
