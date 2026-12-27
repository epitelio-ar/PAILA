// Completar tags desde MusicBrainz (y tapas desde Cover Art Archive). Solo se envían el código de grabación, o el artista y el
// título (y la duración) del tema. Respeta el límite de MusicBrainz (1 pedido por segundo, en la fila que comparte todo el programa:
// online/ritmo.ts) y solo completa lo vacío: nunca pisa un tag (un año de una reedición, sin tildar: mb-anio.ts). Va de a tandas de
// LOTE temas: el código de grabación de los que lo traen (mb-codigo.ts, D227: sus grabaciones se suman, no reemplazan), el sonido (AcoustID), las
// grabaciones reconocidas de toda la tanda en un solo pedido a MusicBrainz, y por el nombre, de a uno, solo lo que quedó sin resolver (el autor, 14/12: iba a 11 temas por minuto, «falta 1 h»: eran hasta 3
// pedidos por tema, de a uno). Guarda en `mb_lookup`: no es una lista del motor común, pero usa su ritmo, su tiempo límite y su corte.
import { visible, type Db } from './db'
import { normalize } from './duplicates'
import { ERR, OnlineCache, Polite, realFetch, sinConexion, type FetchFn, type HttpRes } from './online/http'
import { Cancelado, Seguidas, conCorte, motivoDeCorte } from './online/motor'
import { TIEMPO_LIMITE_MS, conLimite } from './online/ritmo'
import type { Avance } from './online/avance'
import type { Desacuerdo } from '@paila/shared/version-grabacion'
import { anotarFalla } from './fallas'
import type { DiscoCandidato } from './mb-carpeta'
import { LE_FALTA } from './mb-anio'
import { coincidenPorNombre, enLetrasLatinas, pickRelease, resultadoDe, yaSinGrabacion, type MbRecording } from './mb-resultado'
import { recKey } from './official-findings'
import { repreguntar } from './mb-guardadas'
import { propuestas } from './mb-propuestas'
import type { RecHit } from './online/hits'
import type { Deezer } from './online/sources'
import { Codigos, codigoDe, conElCodigo, faltaElCodigo, porParecida, type PasoCodigo } from './mb-codigo'
export { enLetrasLatinas, pickRelease }
import type { Pista } from './mb-pista'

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
  /**
   * El código de grabación del archivo ayudó (mb-codigo.ts). true: MusicBrainz tiene una grabación con ese código que se llama como
   * el tema. 'deezer': Deezer dio el nombre oficial y con ese se encontró. 'parecida': la del código solo se llama parecido (último recurso).
   */
  codigo?: true | 'deezer' | 'parecida'
  /** El código dice una versión y el sonido (o lo encontrado por el nombre) dice otra: queda lo del camino de siempre, sin tildar, y se dice. */
  desacuerdo?: Desacuerdo
  /** La grabación del código, para mostrarla: de quién es, cómo se llama y la aclaración de MusicBrainz («live», «mono»). */
  grabacion?: { artist: string; title: string; aclaracion?: string }
  /** Solo el código la encontró (ni el sonido ni el nombre): el disco y el año son los de esa grabación sola. */
  soloCodigo?: true
  /** El código está en dos grabaciones que MusicBrainz distingue (mono y estéreo, vivo y estudio): no dice cuál es; nada va tildado. */
  variasPorCodigo?: true
  /** Solo el código la encontró, no coincide con la otra fuente, vino por Deezer o se llama parecido: nada va tildado. */
  dudosoPorCodigo?: true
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
  /** Deezer, si está prendido en Configuración (la app lo conecta): confirma el código de grabación que MusicBrainz no conoce. */
  deezerDe: (() => Deezer | null) | null = null
  /** Cuánto se espera a Deezer por cada código (solo lo cambian los tests). */
  esperaDeezerMs?: number
  private codigo: (fileId: number) => string | null
  /** `gapMs`: solo para los tests (sin él, el ritmo de cada servicio). */
  constructor(private db: Db, ua: string, fetchFn: FetchFn = realFetch, gapMs?: number) {
    this.mb = new Polite('MusicBrainz', gapMs, fetchFn, ua)
    this.caa = new Polite('Cover Art Archive', gapMs, fetchFn, ua)
    this.codigo = codigoDe(db)
  }

  // MusicBrainz pide ir más despacio seguido ("volvé en 1 segundo": es su tope para todos los programas juntos, no un reto a
  // PAILA): `Polite` le hace caso y reintenta
  private get(url: string): Promise<HttpRes> { return this.mb.get(url) }

  /**
   * Busca un tema por artista y título. null = no encontró nada convincente. `limite`: cuántas grabaciones pedir (MusicBrainz deja
   * hasta 100); de un tema muy grabado, en las primeras 25 a veces solo hay recopilaciones (core/otra-cancion.ts pide 100).
   */
  async lookup(artist: string, title: string, durationSec: number | null, limite = 25, armar: (recs: MbRecording[]) => MbResult | null = resultadoDe): Promise<MbResult | null> {
    const esc = (s: string) => s.replace(/["\\]/g, ' ')
    const q = `recording:"${esc(title)}" AND artist:"${esc(artist)}"`
    const res = await this.get(`https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(q)}&fmt=json&limit=${limite}`)
    if (!res.ok) throw new Error(despacio(res) ? ERR.despacio('MusicBrainz') : ERR.respondio('MusicBrainz', res.status))
    const data = (await res.json()) as { recordings?: MbRecording[] }
    // `armar`: con el código de grabación del archivo, las que se llaman igual se comparan con las del código (mb-codigo.ts)
    const good = coincidenPorNombre(data.recordings ?? [], artist, title, durationSec)
    return good.length ? armar(good) : null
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
  async porSonidoMuchos(grupos: string[][], armar: ((recs: MbRecording[]) => MbResult | null)[] = []): Promise<(MbResult | null)[]> {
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
    return usar.map((ids, k) => {
      const recs = ids.map((id) => de.get(id)).filter((r): r is MbRecording => !!r)
      const r = recs.length ? (armar[k] ?? resultadoDe)(recs) : null
      return r ? { ...r, sonido: true } : null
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
  /** Se contestó sin el sonido o sin el código porque ese paso falló: la próxima búsqueda lo prueba de nuevo, sola. Qué pasos faltaron. */
  private aMedias(fileId: number): string {
    const r = this.db.prepare("SELECT result FROM mb_lookup WHERE file_id = ? AND status != 'error'").get(fileId) as { result: string | null } | undefined
    const g = r?.result ? JSON.parse(r.result) as { sinSonido?: boolean; sinCodigo?: boolean } : null
    return `${g?.sinSonido === true ? 's' : ''}${g?.sinCodigo === true ? 'c' : ''}`
  }

  /** Ya se preguntó por el nombre, con este mismo nombre, y no había nada: no se repite (aunque vuelva a buscarse por su código o por el sonido). */
  private sinNadaPorNombre(c: Candidato): boolean {
    const r = this.db.prepare("SELECT result FROM mb_lookup WHERE file_id = ? AND status = 'sin_resultado'").get(c.id) as { result: string | null } | undefined
    return !!r?.result && (JSON.parse(r.result) as { q?: string }).q === consulta(c)
  }

  cached(fileId: number, tema?: { artist: string; title: string }): { status: MbStatus; result: MbResult | null } | null {
    const r = this.db.prepare('SELECT status, result FROM mb_lookup WHERE file_id = ?').get(fileId) as { status: MbStatus; result: string | null } | undefined
    if (!r) return null
    const data = r.result ? JSON.parse(r.result) as Partial<MbResult> & { q?: string; cod?: string } : null
    if (tema && data?.q && data.q !== consulta(tema)) return null
    // «sin resultado» de antes de que se le leyera el código de grabación (o de que existiera ese paso): falta preguntar por él
    if (tema && r.status === 'sin_resultado' && faltaElCodigo(this.codigo(fileId), data)) return null
    return { status: r.status, result: r.status === 'ok' ? data as MbResult : null }
  }

  /** Cancelar corta el pedido en camino (y deja de esperar al reconocimiento por sonido). */
  run(onProgress: (p: Avance) => void, isCancelled: () => boolean, opts: { retryFailed?: boolean } = {}): Promise<{ looked: number; found: number; errors: number }> {
    const dz = this.deezerDe?.() ?? null
    return conCorte(isCancelled, [this.mb, dz?.http], (corte) => this.buscar(onProgress, isCancelled, opts, corte, dz))
  }
  private async buscar(onProgress: (p: Avance) => void, isCancelled: () => boolean, opts: { retryFailed?: boolean }, corte: AbortSignal, dz: Deezer | null): Promise<{ looked: number; found: number; errors: number }> {
    // lo guardado con una versión anterior a la que le falta algo se vuelve a preguntar una vez (mb-guardadas.ts, repreguntar)
    const vieja = repreguntar(this.candidates().map((c) => ({ c, k: this.cached(c.id, c) })))
    const todo = this.candidates().filter((c) => { const k = this.cached(c.id, c); return !k || (opts.retryFailed && k.status === 'error') || vieja(c, k) || !!this.aMedias(c.id) })
    let done = 0, found = 0, errors = 0, sonidoCaido = 0, mbHechos = 0, sonidoHechos = 0
    const seguidas = new Seguidas()
    const put = this.db.prepare('INSERT INTO mb_lookup (file_id, status, result, looked_at) VALUES (?, ?, ?, ?) ON CONFLICT (file_id) DO UPDATE SET status = excluded.status, result = excluded.result, looked_at = excluded.looked_at')
    // la franja dice de qué depende (online/avance.ts): AcoustID, un tema por pedido; MusicBrainz, de a muchos por el sonido y de a
    // uno por el nombre. Lo de MusicBrainz se cuenta en pedidos; lo que queda por el nombre se sabe recién después del sonido.
    const conSonido = !!this.sonidoDe
    const cache = new OnlineCache(this.db)
    // 0. el código de grabación de los que lo traen, antes que el sonido (mb-codigo.ts): sus grabaciones se suman a las del sonido y
    // del nombre (no los reemplazan), y sus pedidos a MusicBrainz y a Deezer se ven en la franja
    const codigos = new Codigos(this.db, (u) => this.get(u), dz, cache, corte, this.esperaDeezerMs)
    let mbTotal = Math.ceil(todo.length / LOTE)
    const avisar = (current: string) => onProgress({ done, total: todo.length, current, found, errors,
      bySource: { ...(conSonido ? { acoustid: { done: sonidoHechos, total: todo.length } } : {}), musicbrainz: { done: mbHechos + codigos.pedidos, total: Math.max(mbTotal, mbHechos) + codigos.pedidos },
        ...(codigos.deezerHechos ? { deezer: { done: codigos.deezerHechos, total: codigos.deezerHechos } } : {}) } })
    const anotar = (c: Candidato, r: MbResult | null, falloSonido: boolean, cod?: PasoCodigo) => {
      // con el nombre con que se preguntó (`q`): si después cambia, se vuelve a preguntar (cached). `cod`: el código con que se preguntó
      put.run(c.id, r ? 'ok' : 'sin_resultado', JSON.stringify({ ...r, q: consulta(c), ...(falloSonido ? { sinSonido: true } : {}), ...(cod?.fallo ? { sinCodigo: true } : cod ? { cod: cod.codigo } : {}) }), new Date().toISOString())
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
    type Sonido = { c: Candidato; ids: string[]; falloSonido: boolean; saltear: boolean; contado?: true; cod?: PasoCodigo }
    let parar = false
    const sonidoDeLote = async (lote: Candidato[]): Promise<Sonido[]> => {
      const sonido: Sonido[] = []
      const cods = await codigos.lote(lote)
      for (const c of lote) {
        if (parar || isCancelled()) break
        avisar(`${c.artist} - ${c.title}`)
        const cod = cods.get(c.id)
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
        // ya se buscó por el nombre y lo que falló (el sonido, el código) sigue sin andar: queda como estaba
        const faltan = `${falloSonido ? 's' : ''}${cod?.fallo ? 'c' : ''}`
        sonido.push({ c, ids, falloSonido, cod, saltear: !!faltan && !!this.cached(c.id, c) && this.aMedias(c.id) === faltan })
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
          const rs = await this.porSonidoMuchos(conIds.map((x) => x.ids), conIds.map((x) => (recs: MbRecording[]) => conElCodigo(recs, x.cod, 'sonido')))
          porSonido = new Map(conIds.map((x, k) => [x.c, rs[k]]))
          mbHechos += Math.ceil(new Set(conIds.flatMap((x) => x.ids.slice(0, 3))).size / POR_PEDIDO)
        } catch (e) {
          if (e instanceof Cancelado) break
          for (const x of conIds) { fallo(x.c, e); x.saltear = true; x.contado = true; done++ }
        }
      }
      // 3. por el nombre, de a uno, solo lo que el sonido no resolvió. No se pregunta lo que Nombres oficiales ya le preguntó a
      // MusicBrainz sin que viniera una grabación así, ni lo que ya se buscó con este nombre sin encontrar nada (vuelve por su código,
      // leído después, o porque el sonido había fallado). Deezer, solo para lo que sigue sin aparecer y tiene código (mb-codigo.ts)
      const guardado = (c: Candidato) => { const g = cache.get<RecHit[]>('musicbrainz', recKey(c.artist, c.title)); return g?.status === 'ok' && Array.isArray(g.data) ? g.data : null }
      const sinPedido = (x: Sonido) => !!porSonido.get(x.c) || yaSinGrabacion(guardado(x.c), x.c.title, x.c.duration) || this.sinNadaPorNombre(x.c)
      mbTotal += sonido.filter((x) => !x.saltear && !sinPedido(x)).length
      let cortado = false
      for (const x of sonido) {
        if (isCancelled()) { cortado = true; break }
        if (x.saltear) { if (!x.contado) done++; continue }
        const ya = porSonido.get(x.c), nombre = `${x.c.artist} - ${x.c.title}`
        try {
          let r: MbResult | null = ya ? { ...ya, porTema: true, porArtista: true } : null
          if (!sinPedido(x)) { avisar(nombre); mbHechos++; r = await this.lookup(x.c.artist, x.c.title, x.c.duration, 25, (recs) => conElCodigo(recs, x.cod, 'nombre')) }
          r ??= conElCodigo([], x.cod, 'nombre') // solo el código la encontró
          if (!r && codigos.paraDeezer(x.cod)) {
            avisar(`Deezer: ${nombre}`)
            const dz = await codigos.nombreEnDeezer(x.c, x.cod)
            const otro = dz && await this.lookup(dz.artist, dz.title, x.c.duration)
            if (dz) { mbTotal++; mbHechos++ }
            if (otro) r = { ...otro, confidence: 'media', codigo: 'deezer', grabacion: dz, dudosoPorCodigo: true }
          }
          anotar(x.c, r ?? porParecida(x.cod), x.falloSonido, x.cod)
        } catch (e) {
          if (e instanceof Cancelado) { cortado = true; break }
          fallo(x.c, e)
        }
        done++; avisar('')
      }
      if (cortado) break
    }
    } finally { parar = true }
    avisar('')
    return { looked: done, found, errors }
  }

  /** Propuestas a partir de la caché: completa lo vacío, y corrige sin tildar un año que es de una reedición (mb-propuestas.ts). */
  proposals(): MbProposal[] { return propuestas(this.db, this.candidates(), (id, c) => this.cached(id, c)) }
}

/** Cuántos temas por tanda (el sonido de cada uno, y sus grabaciones de a muchas en un pedido) y cuántas grabaciones por pedido. */
export const LOTE = 30, POR_PEDIDO = 90

export type Candidato = { id: number; rel: string; artist: string; title: string; duration: number | null; album: string | null; year: string | null; genre: string | null; track: string | null }
