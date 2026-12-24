// Completar tags desde MusicBrainz (y tapas desde Cover Art Archive). Solo se envían artista y título (y la duración) del tema.
// Respeta el límite de MusicBrainz (1 pedido por segundo, en la fila que comparte todo el programa: online/ritmo.ts) y solo
// completa lo vacío: nunca pisa un tag (un año de una reedición, sin tildar: mb-anio.ts). Va de a tandas de LOTE temas: primero el
// sonido de cada uno (AcoustID), después las grabaciones reconocidas de toda la tanda en un solo pedido a MusicBrainz, y por el
// nombre, de a uno, solo lo que el sonido no resolvió (el autor, 14/12: iba a 11 temas por minuto, «falta 1 h»: eran hasta 3
// pedidos por tema, de a uno). Guarda en `mb_lookup`: no es una lista del motor común, pero usa su ritmo, su tiempo límite y su corte.
import { visible, type Db } from './db'
import { normalize } from './duplicates'
import { ERR, OnlineCache, Polite, realFetch, sinConexion, type FetchFn, type HttpRes } from './online/http'
import { Cancelado, Seguidas, conCorte, motivoDeCorte } from './online/motor'
import { TIEMPO_LIMITE_MS, conLimite } from './online/ritmo'
import type { Avance } from './online/avance'
import { anotarFalla } from './fallas'
import { discoPorCarpeta, type DiscoCandidato } from './mb-carpeta'
import { LE_FALTA, correccionDeAnio, anioParaVacio, correccionesDeCompletos, unificarAnioOriginal } from './mb-anio'
import { carpetasDesparejas, coincidenPorNombre, enLetrasLatinas, pickRelease, resultadoDe, yaSinGrabacion, type MbRecording } from './mb-resultado'
import { recKey } from './official-findings'
import { sinAnioAjeno } from './mb-guardadas'
import type { RecHit } from './online/hits'
export { enLetrasLatinas, pickRelease }
import { carpetaDe, comoSeLlama, esEsteTema, marcarChoques, numerosPorCarpeta, pistaPara, sinNumero, type Pista, type PistaPropuesta } from './mb-pista'

export type Confidence = 'alta' | 'media'
export interface MbResult {
  mbid: string; score: number; confidence: Confidence
  artist: string; title: string
  album: string | null; year: string | null; releaseId: string | null; track: string | null
  genre: string | null
  /** El release parece un vivo, una recopilación o similar: no se tilda solo. */
  suspicious: boolean
  /** El año en que salió el tema por primera vez ("first-release-date"): el de una recopilación no sirve (docs/pruebas/mp5-internet-dudoso.md). */
  anioOriginal?: string | null
  /** El disco se eligió entre todas las grabaciones que coinciden (desde el 05/12; las de antes miraban solo la mejor puntuada). */
  todas?: true
  /** Salió de las grabaciones que AcoustID reconoce por el sonido del archivo (no por el nombre). */
  sonido?: true
  /** Se preguntó con las grabaciones de la huella que se llaman como el tema (desde el 13/12: sonido-mb.ts, idsDeSonido). */
  porTema?: true
  /** Y solo con las de su artista que duran parecido (desde el 22/12): las de antes pueden traer el año de otro (mb-guardadas.ts). */
  porArtista?: true
  /** Los discos donde aparece (para elegir el mismo disco para toda la carpeta, mb-carpeta.ts; desde el 05/12). */
  discos?: DiscoCandidato[]
  /** El disco se eligió por la carpeta: cuántos de sus temas están en él (y cuántos tiene la carpeta). */
  carpeta?: { temas: number; de: number }
  /** El lugar de la grabación en cada disco propuesto (mb-pista.ts; desde el 13/12: las guardadas antes no lo tienen). */
  pistas?: Record<string, Pista>
}
export interface MbProposal extends MbResult { fileId: number; rel: string; /** lo que el tema ya tiene hoy */ current: { artist: string; title: string; album: string | null; year: string | null; genre: string | null; track: string | null }; fills: MbFill[] }
export interface MbFill {
  field: 'album' | 'year' | 'genre' | 'track'; value: string; /** el año original del tema (de un disco sospechoso) */ original?: true
  /** D137: el año que el tema ya tiene y MusicBrainz dice que salió antes (una reedición o una recopilación): nunca entra tildado */ corrige?: string
  /** número de pista: salió del tag de álbum que ya tenía; o puede estar mal (caja, otra edición, choca con otro tema) */ desdeTag?: true; dudoso?: true
}
export type MbStatus = 'ok' | 'sin_resultado' | 'error'

/** El servicio pidió ir más despacio y no aflojó (ya se esperó y se reintentó: online/http.ts). */
const despacio = (res: HttpRes) => res.status === 503 || res.status === 429

/** Con qué nombre se preguntó (para saber si después cambió). */
const consulta = (t: { artist: string; title: string }) => `${normalize(t.artist)}|${normalize(t.title)}`

export class MusicBrainz {
  private mb: Polite
  private caa: Polite
  /** Las grabaciones de MusicBrainz que AcoustID reconoce por la huella de ese tema (la app lo conecta si hay clave; si no, nada). */
  sonidoDe: ((fileId: number) => Promise<string[]>) | null = null
  /** `gapMs`: solo para los tests (sin él, el ritmo de cada servicio). */
  constructor(private db: Db, ua: string, fetchFn: FetchFn = realFetch, gapMs?: number) {
    this.mb = new Polite('MusicBrainz', gapMs, fetchFn, ua)
    this.caa = new Polite('Cover Art Archive', gapMs, fetchFn, ua)
  }

  // MusicBrainz pide ir más despacio seguido ("volvé en 1 segundo": es su tope para todos los programas juntos, no un reto a
  // PAILA): `Polite` le hace caso y reintenta
  private get(url: string): Promise<HttpRes> { return this.mb.get(url) }

  /**
   * Busca un tema por artista y título. null = no encontró nada convincente. `limite`: cuántas grabaciones pedir (MusicBrainz deja
   * hasta 100); de un tema muy grabado, en las primeras 25 a veces solo hay recopilaciones (core/otra-cancion.ts pide 100).
   */
  async lookup(artist: string, title: string, durationSec: number | null, limite = 25): Promise<MbResult | null> {
    const esc = (s: string) => s.replace(/["\\]/g, ' ')
    const q = `recording:"${esc(title)}" AND artist:"${esc(artist)}"`
    const res = await this.get(`https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(q)}&fmt=json&limit=${limite}`)
    if (!res.ok) throw new Error(despacio(res) ? ERR.despacio('MusicBrainz') : ERR.respondio('MusicBrainz', res.status))
    const data = (await res.json()) as { recordings?: MbRecording[] }
    const good = coincidenPorNombre(data.recordings ?? [], artist, title, durationSec)
    return good.length ? resultadoDe(good) : null
  }

  /**
   * Por el sonido (el autor, 05/12: «la versión tiene que partir del sonido, no del nombre»): las grabaciones de MusicBrainz que
   * AcoustID reconoce por la huella acústica del archivo. El disco y el año salen de esas, no de las que se llaman igual. null si
   * ninguna se pudo leer.
   */
  async porSonido(ids: string[]): Promise<MbResult | null> {
    return (await this.porSonidoMuchos([ids]))[0]
  }

  /**
   * Lo mismo para varios temas en un solo pedido: el buscador de MusicBrainz acepta «esta grabación O aquella» (rid:(a OR b…))
   * y devuelve cada una con sus discos, sus lugares en cada disco y sus etiquetas, como la búsqueda por nombre (`lookup`). Hasta
   * POR_PEDIDO grabaciones por pedido (3 por tema, como antes); un pedido por segundo igual, pero de a muchos temas.
   */
  async porSonidoMuchos(grupos: string[][]): Promise<(MbResult | null)[]> {
    const usar = grupos.map((ids) => ids.slice(0, 3))
    const todas = [...new Set(usar.flat())]
    const de = new Map<string, MbRecording>()
    for (let i = 0; i < todas.length; i += POR_PEDIDO) {
      const parte = todas.slice(i, i + POR_PEDIDO)
      const q = `rid:(${parte.join(' OR ')})`
      const res = await this.get(`https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(q)}&fmt=json&limit=${POR_PEDIDO}`)
      if (!res.ok) throw new Error(despacio(res) ? ERR.despacio('MusicBrainz') : ERR.respondio('MusicBrainz', res.status))
      for (const r of ((await res.json()) as { recordings?: MbRecording[] }).recordings ?? []) if (parte.includes(r.id)) de.set(r.id, { ...r, score: 100 })
    }
    return usar.map((ids) => {
      const recs = ids.map((id) => de.get(id)).filter((r): r is MbRecording => !!r)
      return recs.length ? { ...resultadoDe(recs), sonido: true } : null
    })
  }

  /** Tapa frontal de un release (500 px). null si no hay. */
  async cover(releaseId: string): Promise<Uint8Array | null> {
    const res = await this.caa.get(`https://coverartarchive.org/release/${releaseId}/front-500`, { Accept: 'image/*' })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(ERR.respondio('Cover Art Archive', res.status))
    const buf = new Uint8Array(await res.arrayBuffer!())
    return buf.length > 1000 ? buf : null
  }

  // ---------- por lotes, con caché ----------

  /** Temas con artista y título pero sin álbum, año, género o número de pista. */
  candidates(): Candidato[] {
    return this.db.prepare(
      `SELECT id, rel_path AS rel, artist, title, duration, album, year, genre, track FROM files
       WHERE ${visible()} AND error IS NULL AND kind = 'musica' AND artist IS NOT NULL AND artist != '' AND title IS NOT NULL AND title != ''
         AND ${LE_FALTA}`,
    ).all() as unknown as Candidato[]
  }

  /**
   * Lo que ya se le preguntó por ese tema. Con `tema` (su artista y título de hoy): si se preguntó con otro nombre (lo cambiaste
   * después, en Arreglar nombres), es como si no se hubiera preguntado, y se vuelve a buscar (la vuelta 1 de
   * docs/diseno/repensar-usabilidad.md: lo que se buscó con un nombre mal escrito quedaba "sin resultado" para siempre). Lo
   * guardado antes de que se anotara el nombre (sin `q`) sigue valiendo.
   */
  /** Se contestó por el nombre porque el reconocimiento por sonido falló: la próxima búsqueda prueba el sonido de nuevo, sola. */
  private sinSonido(fileId: number): boolean {
    const r = this.db.prepare("SELECT result FROM mb_lookup WHERE file_id = ? AND status != 'error'").get(fileId) as { result: string | null } | undefined
    return !!r?.result && (JSON.parse(r.result) as { sinSonido?: boolean }).sinSonido === true
  }

  cached(fileId: number, tema?: { artist: string; title: string }): { status: MbStatus; result: MbResult | null } | null {
    const r = this.db.prepare('SELECT status, result FROM mb_lookup WHERE file_id = ?').get(fileId) as { status: MbStatus; result: string | null } | undefined
    if (!r) return null
    const data = r.result ? JSON.parse(r.result) as Partial<MbResult> & { q?: string } : null
    if (tema && data?.q && data.q !== consulta(tema)) return null
    return { status: r.status, result: r.status === 'ok' ? data as MbResult : null }
  }

  /** Cancelar corta el pedido en camino (y deja de esperar al reconocimiento por sonido). */
  run(onProgress: (p: Avance) => void, isCancelled: () => boolean, opts: { retryFailed?: boolean } = {}): Promise<{ looked: number; found: number; errors: number }> {
    return conCorte(isCancelled, [this.mb], (corte) => this.buscar(onProgress, isCancelled, opts, corte))
  }
  private async buscar(onProgress: (p: Avance) => void, isCancelled: () => boolean, opts: { retryFailed?: boolean }, corte: AbortSignal): Promise<{ looked: number; found: number; errors: number }> {
    // un tema sin año cuya respuesta guardada es de un disco sospechoso y no trae el año original (se guardaba desde el 13/11): se
    // vuelve a preguntar una vez, para tener el año en que salió el tema y no el de la recopilación
    const sinOriginal = (c: { year: string | null }, k: { result: MbResult | null }) => !c.year && !!k.result?.suspicious && k.result.anioOriginal === undefined
    // una respuesta de un disco sospechoso guardada antes del 05/12 (el disco salía solo de la grabación mejor puntuada: el vivo
    // de La Renga en vez de Esquivando charcos) se vuelve a preguntar una vez
    const sospechosaVieja = (k: { result: MbResult | null }) => !!k.result?.suspicious && !k.result.todas
    // y una guardada sin la lista de discos (antes del 05/12), en una carpeta de 3 temas o más donde no todos dicen el mismo
    // disco: se vuelve a preguntar una vez para poder elegir el disco de toda la carpeta (mb-carpeta.ts)
    const desparejas = carpetasDesparejas(this.candidates().map((c) => ({ c, k: this.cached(c.id, c) })))
    const sinDiscos = (c: { rel: string }, k: { status: MbStatus; result: MbResult | null }) => k.status === 'ok' && !k.result?.discos && desparejas.has(carpetaDe(c.rel))
    // un tema sin número de pista con una respuesta guardada antes del 13/12 (sin el lugar en cada disco): se pregunta una vez
    const sinPistas = (c: Candidato, k: { status: MbStatus; result: MbResult | null }) => sinNumero(c.track) && k.status === 'ok' && !!k.result && !k.result.pistas
    // una respuesta por el sonido que trajo otra canción, guardada antes del 13/12 (la huella también tenía grabaciones de este
    // tema, pero se usaban las primeras: "Billie Jean" → "Vietnam"): se pregunta una vez, ahora con las que se llaman como el tema
    const otraVieja = (c: Candidato, k: { status: MbStatus; result: MbResult | null }) => k.status === 'ok' && !!k.result?.sonido && !k.result.porTema && comoSeLlama(c.title, k.result.title) === 'otro'
    const todo = this.candidates().filter((c) => { const k = this.cached(c.id, c); return !k || (opts.retryFailed && k.status === 'error') || sinOriginal(c, k) || sospechosaVieja(k) || sinDiscos(c, k) || sinPistas(c, k) || otraVieja(c, k) || this.sinSonido(c.id) })
    let done = 0, found = 0, errors = 0, sonidoCaido = 0, mbHechos = 0, sonidoHechos = 0
    const seguidas = new Seguidas()
    const put = this.db.prepare('INSERT INTO mb_lookup (file_id, status, result, looked_at) VALUES (?, ?, ?, ?) ON CONFLICT (file_id) DO UPDATE SET status = excluded.status, result = excluded.result, looked_at = excluded.looked_at')
    // la franja dice de qué depende (online/avance.ts): AcoustID, un tema por pedido; MusicBrainz, de a muchos por el sonido y de a
    // uno por el nombre. Lo de MusicBrainz se cuenta en pedidos; lo que queda por el nombre se sabe recién después del sonido.
    const conSonido = !!this.sonidoDe
    const cache = new OnlineCache(this.db)
    let mbTotal = Math.ceil(todo.length / LOTE)
    const avisar = (current: string) => onProgress({ done, total: todo.length, current, found, errors,
      bySource: { ...(conSonido ? { acoustid: { done: sonidoHechos, total: todo.length } } : {}), musicbrainz: { done: mbHechos, total: Math.max(mbTotal, mbHechos) } } })
    const anotar = (c: Candidato, r: MbResult | null, falloSonido: boolean) => {
      // con el nombre con que se preguntó (`q`): si después cambia, se vuelve a preguntar (cached)
      put.run(c.id, r ? 'ok' : 'sin_resultado', JSON.stringify({ ...r, q: consulta(c), ...(falloSonido ? { sinSonido: true } : {}) }), new Date().toISOString())
      if (r) found++
      seguidas.ok()
    }
    const fallo = (c: Candidato, e: unknown) => {
      errors++
      // sin internet no dice nada del tema: no se anota, y la próxima búsqueda lo pregunta sola (como las demás fuentes)
      if (!sinConexion(e)) put.run(c.id, 'error', JSON.stringify({ error: (e as Error).message, q: consulta(c) }), new Date().toISOString())
      if (seguidas.falla(e)) throw new Error(motivoDeCorte(e)) // probablemente sin internet o bloqueados
    }
    // 1. el sonido de cada tema de una tanda (AcoustID, a su ritmo; lo ya preguntado sale de online_cache)
    type Sonido = { c: Candidato; ids: string[]; falloSonido: boolean; saltear: boolean; contado?: true }
    let parar = false
    const sonidoDeLote = async (lote: Candidato[]): Promise<Sonido[]> => {
      const sonido: Sonido[] = []
      for (const c of lote) {
        if (parar || isCancelled()) break
        avisar(`${c.artist} - ${c.title}`)
        // si el reconocimiento por sonido falla, se busca por el nombre y queda marcado: la próxima búsqueda prueba el sonido de nuevo
        let falloSonido = !!this.sonidoDe && sonidoCaido >= 5
        const ids = this.sonidoDe && !falloSonido ? await conLimite(this.sonidoDe(c.id), 'AcoustID', 2 * TIEMPO_LIMITE_MS, corte).then((x) => { sonidoCaido = 0; return x }, (e) => {
          if (e instanceof Cancelado) throw e
          falloSonido = true; sonidoCaido++
          if (!sinConexion(e)) anotarFalla('reconocer el tema por el sonido (AcoustID)', e)
          return [] as string[]
        }).catch((e) => { if (e instanceof Cancelado) return null; throw e }) : []
        if (ids === null) break
        sonidoHechos++
        // ya se buscó por el nombre y el sonido sigue sin andar: queda como estaba
        sonido.push({ c, ids, falloSonido, saltear: falloSonido && !!this.cached(c.id, c) && this.sinSonido(c.id) })
      }
      return sonido
    }
    let siguiente: Promise<Sonido[]> | null = todo.length ? sonidoDeLote(todo.slice(0, LOTE)) : null
    try {
    for (let i = 0; siguiente && !isCancelled(); i += LOTE) {
      const sonido = await siguiente
      // el sonido de la tanda siguiente mientras MusicBrainz contesta esta: son servicios distintos, cada uno a su ritmo
      siguiente = i + LOTE < todo.length ? sonidoDeLote(todo.slice(i + LOTE, i + 2 * LOTE)) : null
      siguiente?.catch(() => {}) // si esta tanda corta la búsqueda, la siguiente no queda como error suelto
      if (isCancelled()) break
      // 2. las grabaciones reconocidas de toda la tanda, en un pedido (o pocos)
      const conIds = sonido.filter((x) => !x.saltear && x.ids.length)
      let porSonido = new Map<Candidato, MbResult | null>()
      if (conIds.length) {
        avisar('')
        try {
          const rs = await this.porSonidoMuchos(conIds.map((x) => x.ids))
          porSonido = new Map(conIds.map((x, k) => [x.c, rs[k]]))
          mbHechos += Math.ceil(new Set(conIds.flatMap((x) => x.ids.slice(0, 3))).size / POR_PEDIDO)
        } catch (e) {
          if (e instanceof Cancelado) break
          for (const x of conIds) { fallo(x.c, e); x.saltear = true; x.contado = true; done++ }
        }
      }
      // 3. por el nombre, de a uno, solo lo que el sonido no resolvió
      // lo que Nombres oficiales ya le preguntó a MusicBrainz sin que viniera una grabación así no se pregunta de nuevo
      const guardado = (c: Candidato) => { const g = cache.get<RecHit[]>('musicbrainz', recKey(c.artist, c.title)); return g?.status === 'ok' && Array.isArray(g.data) ? g.data : null }
      for (const x of sonido) if (!x.saltear && !porSonido.get(x.c) && yaSinGrabacion(guardado(x.c), x.c.title, x.c.duration)) { anotar(x.c, null, x.falloSonido); x.saltear = true; x.contado = true; done++ }
      const porNombre = sonido.filter((x) => !x.saltear && !porSonido.get(x.c))
      mbTotal += porNombre.length
      let cortado = false
      for (const x of sonido) {
        if (isCancelled()) { cortado = true; break }
        if (x.saltear) { if (!x.contado) done++; continue }
        const ya = porSonido.get(x.c)
        if (ya) { anotar(x.c, { ...ya, porTema: true, porArtista: true }, x.falloSonido); done++; avisar(''); continue }
        avisar(`${x.c.artist} - ${x.c.title}`)
        try { anotar(x.c, await this.lookup(x.c.artist, x.c.title, x.c.duration), x.falloSonido) } catch (e) {
          if (e instanceof Cancelado) { cortado = true; break }
          fallo(x.c, e)
        }
        mbHechos++; done++
      }
      if (cortado) break
    }
    } finally { parar = true }
    avisar('')
    return { looked: done, found, errors }
  }

  /** Propuestas a partir de la caché: completa lo vacío, y corrige sin tildar un año que es de una reedición (mb-anio.ts). */
  proposals(): MbProposal[] {
    const out: MbProposal[] = []
    // lo que ya está propuesto (en Cambios pendientes) no se vuelve a ofrecer: después de proponer seguía el mismo "Proponer 2
    // cambios" (el autor, 01/11)
    const yaPropuesto = new Set((this.db.prepare("SELECT file_id AS id, field FROM pending_changes WHERE field IN ('album', 'year', 'genre', 'track')").all() as { id: number; field: string }[]).map((r) => `${r.id}:${r.field}`))
    // la grabación encontrada tiene que ser este tema: si es otra canción (el sonido a veces trae otra del mismo disco), su disco,
    // su año y su género no son del tema y no se proponen; si se llama parecido, van sin tildar (mb-pista.ts, comoSeLlama). Lo mismo
    // si se llama igual pero es de otro artista (mismo-artista.ts): vale también para las respuestas guardadas antes del 22/12,
    // que además pueden traer el año original de otro (mb-guardadas.ts)
    const limpiar = sinAnioAjeno(this.db), guardada = (id: number, c: Candidato) => limpiar(c, this.cached(id, c))
    const cands = this.candidates().map((c) => { const k = guardada(c.id, c); return { c, k, nombre: esEsteTema(c, k?.result) } })
    // el disco entero por carpeta: el que comparten más temas de la carpeta, el mismo nombre y año para todos (mb-carpeta.ts)
    const elegidos = discoPorCarpeta(cands.filter(({ k, nombre }) => k?.status === 'ok' && k.result?.discos?.length && nombre !== 'otro').map(({ c, k }) => ({ fileId: c.id, carpeta: carpetaDe(c.rel), discos: k!.result!.discos!, albumHoy: c.album })))
    const pistas: { rel: string; album: string; p: PistaPropuesta; fill: MbFill }[] = []
    for (const { c, k, nombre } of cands) {
      if (!k || k.status !== 'ok' || !k.result || nombre === 'otro') continue
      const e = elegidos.get(c.id)
      const r: MbResult = e ? { ...k.result, album: e.album, year: e.year, releaseId: e.releaseId, suspicious: !e.normal && k.result.suspicious, confidence: e.normal ? 'alta' : k.result.confidence, carpeta: { temas: e.temas, de: e.deCarpeta } } : k.result
      const fills: MbProposal['fills'] = []
      if (!c.album && r.album && !yaPropuesto.has(`${c.id}:album`)) fills.push({ field: 'album', value: r.album })
      // de un disco sospechoso, el año del disco es el de la recopilación: se ofrece el original, si lo hay
      if (!c.year && !yaPropuesto.has(`${c.id}:year`)) {
        if (r.suspicious && r.anioOriginal) fills.push({ field: 'year', value: r.anioOriginal, original: true })
        else if (r.year) fills.push(anioParaVacio(c, r, nombre))
      } else if (!yaPropuesto.has(`${c.id}:year`)) {
        // con año: si MusicBrainz dice que el tema salió antes, se ofrece como corrección, sin tildar (D137)
        fills.push(...[correccionDeAnio(c, k.result, nombre)].filter((f) => f !== null))
      }
      if (!c.genre && r.genre && !yaPropuesto.has(`${c.id}:genre`)) fills.push({ field: 'genre', value: r.genre })
      const p = yaPropuesto.has(`${c.id}:track`) ? null : pistaPara(c, r)
      if (p) {
        const fill: MbFill = { field: 'track', value: String(p.n), ...(p.desdeTag ? { desdeTag: true as const } : {}) }
        fills.push(fill)
        pistas.push({ rel: c.rel, album: (p.desdeTag ? c.album : r.album) ?? '', p, fill })
      }
      if (nombre === 'parecido') for (const f of fills) f.dudoso = true
      // sin el año original (pudo venir de otro artista) no se sabe si el año del disco es el de una reedición: sin tildar
      if (k.sinAnio) for (const f of fills) if (f.field === 'year') f.dudoso = true
      if (fills.length) out.push({ ...r, fileId: c.id, rel: c.rel, current: { artist: c.artist, title: c.title, album: c.album, year: c.year, genre: c.genre, track: c.track }, fills })
    }
    marcarChoques(pistas, numerosPorCarpeta(this.db))
    for (const x of pistas) if (x.p.dudoso) x.fill.dudoso = true
    // los temas completos no se buscan, pero si ya tienen respuesta guardada, su año también se puede corregir (D137)
    out.push(...correccionesDeCompletos(this.db, guardada, yaPropuesto))
    return unificarAnioOriginal(out).sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === 'alta' ? -1 : 1) || a.rel.localeCompare(b.rel))
  }
}

/** Cuántos temas por tanda (el sonido de cada uno, y sus grabaciones de a muchas en un pedido) y cuántas grabaciones por pedido. */
export const LOTE = 30, POR_PEDIDO = 90

export type Candidato = { id: number; rel: string; artist: string; title: string; duration: number | null; album: string | null; year: string | null; genre: string | null; track: string | null }
