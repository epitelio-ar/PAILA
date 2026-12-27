// IPC de Sonido, una sola historia (MASTERPLAN-5, 2.4 y etapa 5): suena mal → buscar mejor con NAPIA → llegó (la Bandeja lo reconoce y lo
// verifica) → aplicar, sin cambiar de ventana. El estado de NAPIA sale de su enlace (enlacenapia.ts, cada 3 s) y se le manda a la pantalla
// cuando cambia; "Buscar con NAPIA" abre NAPIA con `--bajar` (baja sola, minimizada); lo que llega y es mejor queda propuesto en el Aplicar
// único (core/sonido-reemplazos.ts). Lo registra ipc/inbox.ts, que tiene la Bandeja.
// El resumen trababa la ventana 2,3 s al entrar (banco de velocidad del 14/12): los nombres oficiales de la lista se calculan en un
// hilo aparte y el resumen los espera sin trabar (core/nombres-oficiales.ts).
import path from 'node:path'
import type { QuedoFin } from '@paila/core/llegada-fin'
import { pedido } from '../pedidos'
import { Hilo } from '@paila/core/hilo'
import type { NombreOficial } from '@paila/core/nombres-oficiales'
import type { OficialesJob } from '@paila/core/tidyserver'
import { cuantosSinConseguir, ENLACE_VENCE_MS, vigente, type EnlaceNapia, type FinLista } from '@paila/core/sockseek/enlace'
import { aplicarReemplazos, proponerDeLaBandeja } from '@paila/core/sonido-reemplazos'
import type { InboxFlow } from '@paila/core/inboxflow'
import { propuestas } from '@paila/core/propuestas'
import { pendingAnalysis } from '@paila/core/queue'
import { peorPrimero } from '@paila/core/peor-primero'
import { apagados, apagar, claveProp } from '@paila/core/revision-apagados'
import { fraseCalidad, fraseLlegada, fraseNoEsta, fraseOtraCopia, fraseParaEscuchar, fraseTrucho } from '@paila/shared/frases-calidad'
import { siguePorMejorar, type DestinoLlegada, type EjemploSonido, type EstadoNapia, type InboxResult, type InboxWatchState, type QueMandar, type ResumenSonido, type WantedItem } from '@paila/shared/types'
import { artistasDe } from '@paila/core/buscable'
import { MOTIVOS, partirLista, type MotivoAfuera } from '@paila/core/no-se-manda'
import { loQueFalta } from '@paila/core/lo-que-falta'
import { cuentaLlegadas } from '@paila/shared/llegadas'
import type { GrupoQueFalta } from '@paila/shared/faltan'
import { abrirNapia } from '../abrirnapia'
import type { Ctx } from '../context'
import { idioma, textos } from '@paila/shared/idioma'

const T = textos({
  llego: { es: 'Llegó: la Bandeja lo revisa', en: 'Arrived: the Inbox checks it' },
})

const EJEMPLOS = 6

/** Lo que dijo NAPIA, para la pantalla (null: NAPIA nunca escribió nada). */
export function estadoDe(e: EnlaceNapia | null, ahora = Date.now(), quedo?: (fin: FinLista, carpetaNapia: string | null) => QuedoFin): EstadoNapia | null {
  if (!e) return null
  const q = e.fin ? quedo?.(e.fin, e.carpeta) : undefined
  return {
    abierta: ahora - e.hora < ENLACE_VENCE_MS, corriendo: vigente(e, ahora), lista: e.lista, hechos: e.hechos, total: e.total, bajados: e.bajados,
    truchos: e.truchos ?? 0, noEncontrados: e.noEncontrados ?? 0, enEspera: e.enEspera ?? 0, falta: e.falta ?? null, problema: e.problema ?? null, sinRevisar: e.sinRevisar ?? 0,
    ultimos: (e.ultimos ?? []).map((u) => ({ artist: u.artist, title: u.title, estado: u.estado, frase: u.estado === 'trucho' ? fraseTrucho(u.es, u.apartada) : u.estado === 'noEsta' ? fraseNoEsta() : u.escuchar ? fraseParaEscuchar(u.es) : u.otraCopia ? fraseOtraCopia() : T.llego })),
    fin: e.fin ? { lista: e.fin.lista, bajados: e.fin.bajados, ...(e.fin.deAntes ? { deAntes: e.fin.deAntes, porCorte: !!e.fin.porCorte } : {}), ...(e.fin.paraEscuchar ? { paraEscuchar: e.fin.paraEscuchar } : {}), noConseguidos: cuantosSinConseguir(e.fin), hora: e.fin.hora, cortada: e.fin.cortada, carpeta: q?.carpeta ?? null, donde: q?.donde, carpetaNapia: e.carpeta, ...(q?.sumando !== undefined ? { sumando: q.sumando } : {}), ...(q?.faltaEscanear ? { faltaEscanear: true } : {}), ...(q?.discoAfuera ? { discoAfuera: true } : {}) } : null,
  }
}

/** Con qué decide Sonido si le avisa a la pantalla: todo, y del fin de lista su hora, dónde quedó y si todavía se está sumando. */
export const claveDeEstado = (x: EstadoNapia | null) => JSON.stringify(x && { ...x, fin: x.fin && [x.fin.hora, x.fin.donde, x.fin.sumando, x.fin.faltaEscanear, x.fin.carpeta, x.fin.discoAfuera] })

export interface SonidoDeps {
  flow: InboxFlow
  /** La carpeta de la Bandeja, si existe. */
  carpeta: () => string | null
  bandeja: () => InboxWatchState
  /** Lo que se le manda a NAPIA (la misma lista de "Bajar con NAPIA"): el archivo y cuántos temas. */
  lista: (que: QueMandar) => Promise<{ path: string; count: number; bandeja: string | null } | null>
  /** «Mejorar calidad» (la lista entera, con los que faltan), con las casillas de siempre y desde qué nota es mala. */
  wanted: () => WantedItem[]
  /** Lo que le falta a cada disco que pediste completar. */
  discosFaltan: () => Promise<GrupoQueFalta[]>
  /** Los resultados de la Bandeja, sin lo ignorado. */
  resultados: () => InboxResult[]
  /** Cuántos archivos trae «Pasar a tu Música»: los nuevos y los que vienen con su disco. */
  pasan: (rs: InboxResult[]) => number
  /** Dónde quedó lo que bajó esa lista, por sus archivos (core/llegada-fin.ts). */
  quedo?: (fin: FinLista, carpetaNapia: string | null) => QuedoFin
  /** Dónde queda lo que baja NAPIA, por su carpeta (null: no se sabe cuál es). */
  dondeBaja?: () => DestinoLlegada | null
}

export function registerSonido(c: Ctx, d: SonidoDeps) {
  const db = c.lib.db
  let ultimo: EstadoNapia | null = null, visto = ''
  // el Aplicar único aplica los reemplazos con la Bandeja de ahora
  c.reemplazar = (props, avance, cancel) => aplicarReemplazos({ db, flow: d.flow, replacer: c.replacer, wanted: c.wanted, carpeta: d.carpeta }, props, avance, cancel)

  const ejemplo = (i: WantedItem, kbps: Map<number, number | null>): EjemploSonido => ({ key: i.key, fileId: i.fileId, artist: i.artist, title: i.title, grade: i.grade,
    frase: fraseCalidad({ ext: i.ext, kbps: i.fileId != null ? kbps.get(i.fileId) ?? null : null, effKbps: i.effKbps, grade: i.grade, reasons: i.reasons, requests: i.requests, fileId: i.fileId }) })
  async function resumen(): Promise<ResumenSonido> {
    const discos = await d.discosFaltan(), todos = d.wanted()
    // de peor a mejor sonido (el autor, 13/11), sin mirar si ya se había pedido
    const mal = todos.filter((i) => siguePorMejorar(i.status) && i.fileId != null).sort(peorPrimero), faltan = loQueFalta(todos, discos)
    // los ejemplos, de los que se buscan: los que no se mandan están aparte, con su motivo
    const spell = artistasDe(db), partidos = partirLista(mal, spell), muestra = partidos.van.slice(0, EJEMPLOS)
    const ids = muestra.map((i) => i.fileId!)
    const kbps = new Map(ids.map((id) => [id, (db.prepare('SELECT kbps FROM files WHERE id = ?').get(id) as { kbps: number | null } | undefined)?.kbps ?? null]))
    // PAILA propone: lo que llegó y es mejor queda en lo que vas a aplicar
    try { proponerDeLaBandeja(db, d.flow, d.carpeta()) } catch { /* la Bandeja se está moviendo: la próxima vez */ }
    const off = apagados(db)
    const reps = propuestas(db, 'reemplazo')
    const res = d.resultados()
    const llegada = (r: InboxResult) => ({ path: r.path, name: r.name, decision: r.decision, frase: fraseLlegada(r), artist: r.artist, title: r.title })
    const b = d.bandeja()
    const afuera = noSeMandan(partidos.afuera)
    const llegadas = cuentaLlegadas(res) // la misma cuenta que la Bandeja (shared/llegadas.ts)
    const otros = res.filter((r) => r.decision === 'no-sirve' || r.decision === 'mirar' || r.decision === 'error')
    return {
      suenanMal: { n: mal.length, ejemplos: muestra.map((i) => ejemplo(i, kbps)) },
      porEscuchar: pendingAnalysis(db),
      faltan: { n: faltan.n, van: partirLista([...faltan.anotados, ...faltan.sinAnotar], spell).van.length, ejemplos: faltan.anotados.slice(0, EJEMPLOS).map((i) => ejemplo(i, kbps)) },
      llegaron: {
        enLista: reps.filter((p) => !p.error && !off.has(claveProp(p.fileId, 'reemplazo'))).length,
        apagadas: reps.filter((p) => p.error || off.has(claveProp(p.fileId, 'reemplazo'))).length,
        nuevos: llegadas.nuevos, pasan: llegadas.nuevos ? d.pasan(res) : 0,
        otros: otros.slice(0, 12).map(llegada), otrosN: otros.length, noSirven: llegadas.noSirven, mirar: llegadas.mirar, conError: llegadas.error,
        mejores: reps.map((p) => ({ path: p.dato.archivo ?? '', name: path.basename(p.dato.archivo ?? ''), decision: off.has(claveProp(p.fileId, 'reemplazo')) ? 'apagado' : 'reemplazar',
          frase: p.error ?? p.dato.frase ?? '', artist: null, title: null, fileId: p.fileId, rel: p.rel })),
        revisando: b.queue,
      },
      noSeMandan: afuera,
      bandeja: b.folder,
      napiaBaja: b.folder ? null : d.dondeBaja?.() ?? null,
    }
  }
  /** Lo que PAILA no manda solo a NAPIA (core/no-se-manda.ts), agrupado por por qué. */
  function noSeMandan(afuera: { item: WantedItem; motivo: MotivoAfuera }[]): ResumenSonido['noSeMandan'] {
    const por = new Map<string, { key: string; artist: string; title: string }[]>()
    for (const a of afuera) por.set(MOTIVOS[a.motivo], [...(por.get(MOTIVOS[a.motivo]) ?? []), { key: a.item.key, artist: a.item.artist, title: a.item.title }])
    const grupos = [...por].map(([motivo, temas]) => ({ motivo, temas })).sort((x, y) => y.temas.length - x.temas.length)
    return { n: grupos.reduce((s, g) => s + g.temas.length, 0), grupos }
  }

  const oficiales = new Hilo<OficialesJob, [number, NombreOficial][]>(path.join(__dirname, 'tidy-worker.js'), false)
  c.wanted.official?.enHilo?.(() => oficiales.correr({ file: path.join(c.userData, 'paila.db'), idioma: idioma(), oficiales: true }))
  pedido('sonido:resumen', async () => { await c.wanted.official?.alDia?.(); return resumen() })
  pedido('sonido:napia', () => ultimo)
  pedido('sonido:mandar', async (_e, que: QueMandar) => {
    const l = await d.lista(que)
    if (!l) return null
    await abrirNapia([l.path, '--bajar'])
    return { count: l.count, bandeja: l.bandeja }
  })
  pedido('sonido:verNapia', () => abrirNapia())
  // tildar o destildar una copia mejor (sigue en la lista, a la vista; Aplicar la saltea)
  pedido('sonido:tildar', (_e, fileIds: number[], on: boolean) => { apagar(db, fileIds.map((id) => claveProp(id, 'reemplazo')), !on); return resumen() })

  return {
    /** Lo que dijo NAPIA (lo llama enlacenapia.ts cada vez que mira): a la pantalla, solo si cambió. */
    enlace(e: EnlaceNapia | null) {
      const x = estadoDe(e, Date.now(), d.quedo)
      const k = claveDeEstado(x)
      if (k === visto) return
      visto = k; ultimo = x
      c.send('sonido:napia', x)
    },
  }
}
