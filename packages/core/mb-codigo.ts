// El paso por el código de grabación (ISRC) de «Disco, año y pista» (D227, 22/12): se pregunta por el código que ya trae el
// archivo (core/isrc.ts lo lee siempre y lo guarda en `file_isrc`). Sin ninguna clave.
// LA IDEA: el código dice QUÉ GRABACIÓN es. No dice de qué disco ni de qué año es el tema original, y no reemplaza a lo que ya
// salía bien: lo que se propone es exactamente lo que saldría sin código, y el código solo dice si queda tildado. Confirma si tiene la
// misma grabación que la elegida por el sonido o el nombre (o la misma toma, por su texto); si no, nada va tildado y se dice qué dijo cada uno
// (conElCodigo). Ningún tema queda peor con código que sin código: tests/mb-codigo-tabla.test.ts.
// - MusicBrainz: las grabaciones de los códigos de toda una tanda en un pedido (su buscador, `isrc:(A OR B…)`, que devuelve cada
//   grabación con sus discos; el pedido directo por ISRC no los trae). Un pedido por segundo, en la fila de siempre.
// - Deezer, solo si está prendido y solo para lo que ni el sonido ni el nombre resolvieron y MusicBrainz no tiene con ese código:
//   dice cómo se llama oficialmente el tema, y con ese nombre se pregunta a MusicBrainz. Su respuesta se guarda 24 h
//   (online/vence.ts); de Deezer no se propone ni el disco ni el año (suele dar una recopilación con la fecha de la reedición).
// Un código puede estar mal puesto o repetido (medido el 26/12: «ZZZZZ9999999» existe en Deezer; un código de Queen tiene dos
// grabaciones en MusicBrainz): todo pasa por el filtro de título, artista y duración de los otros caminos (misma-grabacion.ts).
// Código igual confirma; código distinto no descarta. Una grabación que solo se llama PARECIDO (otra versión, «Part 1» contra
// «Part 2») es el último recurso: después del sonido y del nombre, y sin tildar. Se manda solo el código, nunca el nombre del archivo.
import type { Db } from './db'
import { normalize } from './dupnames'
import { anotarFalla } from './fallas'
import { deEstaVersion } from './fecha-archivo'
import { isrcKey } from './listdeezer'
import { quienes, resultadoDe, type MbRecording } from './mb-resultado'
import { mismaGrabacion, type TemaAComparar } from './misma-grabacion'
import type { Candidato, MbResult } from './musicbrainz'
import { bareTitle, creditText, type RecHit } from './online/hits'
import { ERR, sinConexion, type HttpRes, type OnlineCache } from './online/http'
import { Cancelado } from './online/motor'
import { conLimite } from './online/ritmo'
import type { Deezer } from './online/sources'
import { mismaVersion, textoDeToma, versionDe } from './version-grabacion'

/** Cuántos códigos van en un pedido a MusicBrainz (devuelve hasta 100 grabaciones; un código suele tener una o dos). */
export const CODIGOS_POR_PEDIDO = 25
const MB_MAX = 100
const BIEN_ESCRITO = /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/

const VALIDO = `SELECT i.isrc FROM file_isrc i JOIN files f ON f.id = i.file_id AND ${deEstaVersion('i', 'f')} WHERE i.file_id = ? AND i.isrc IS NOT NULL`
/** El código de grabación de un tema: el que se leyó de sus tags, si el archivo no cambió desde entonces. null si no tiene (o no se leyó todavía). */
export function codigoDe(db: Db): (fileId: number) => string | null {
  const q = db.prepare(VALIDO)
  return (fileId) => { const c = (q.get(fileId) as { isrc: string } | undefined)?.isrc?.toUpperCase(); return c && BIEN_ESCRITO.test(c) ? c : null }
}

/**
 * ¿A este tema «sin resultado» le falta preguntar por su código? Sí, si hoy tiene uno y no es el que se preguntó (`cod`): se
 * buscó antes de que existiera este paso, o antes de que se leyera el código (el disco estaba desenchufado). No se da por buscado.
 */
export const faltaElCodigo = (codigo: string | null, guardado: { cod?: string } | null): boolean => !!codigo && guardado?.cod !== codigo

/**
 * Las grabaciones que MusicBrainz tiene con cada código, con sus discos. Uno con la lista vacía: MusicBrainz no lo conoce. Si la
 * respuesta viene cortada (un código basura puede estar en más de 100 grabaciones), los códigos que no se llegaron a ver se
 * preguntan de nuevo en dos mitades, hasta quedar de a uno: uno malo no deja sin respuesta a los otros de su pedido. El que
 * solo viene cortado se usa con lo que vino.
 */
export async function grabacionesPorCodigo(get: (url: string) => Promise<HttpRes>, codigos: string[], alPedir?: () => void): Promise<Map<string, MbRecording[]>> {
  const out = new Map<string, MbRecording[]>()
  const pedir = async (parte: string[]): Promise<void> => {
    const res = await get(`https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(`isrc:(${parte.join(' OR ')})`)}&fmt=json&limit=${MB_MAX}`)
    alPedir?.()
    if (!res.ok) throw new Error(res.status === 503 || res.status === 429 ? ERR.despacio('MusicBrainz') : ERR.respondio('MusicBrainz', res.status))
    const j = (await res.json()) as { count?: number; recordings?: MbRecording[] }
    const recs = j.recordings ?? [], cortada = (j.count ?? recs.length) > recs.length
    const de = new Map<string, MbRecording[]>()
    for (const r of recs) for (const c of new Set((r.isrcs ?? []).map((x) => x.toUpperCase()))) if (parte.includes(c)) de.set(c, [...(de.get(c) ?? []), r])
    if (!cortada || parte.length === 1) { for (const c of parte) out.set(c, de.get(c) ?? []); return }
    // cortada: lo que vino puede no ser todo, de ninguno. De a mitades, hasta que cada respuesta entre entera
    const medio = Math.ceil(parte.length / 2)
    await pedir(parte.slice(0, medio))
    await pedir(parte.slice(medio))
  }
  const todos = [...new Set(codigos)]
  for (let i = 0; i < todos.length; i += CODIGOS_POR_PEDIDO) await pedir(todos.slice(i, i + CODIGOS_POR_PEDIDO))
  return out
}

/**
 * De las grabaciones de un código, las de este tema, por el filtro común (título, artista, duración ±7 s): las que se llaman igual
 * y, aparte, las que se llaman parecido (otra versión: último recurso, lo decide musicbrainz.ts). Las demás no son este tema (el
 * código está mal puesto, o es de otra canción) y no se usan.
 */
export function delCodigo(tema: TemaAComparar, recs: MbRecording[]): { iguales: MbRecording[]; parecidas: MbRecording[] } {
  const como = recs.map((r) => ({ r, m: mismaGrabacion(tema, { title: r.title, artist: quienes(r), length: r.length ? r.length / 1000 : null }) }))
  return { iguales: como.filter((x) => x.m === 'igual').map((x) => x.r), parecidas: como.filter((x) => x.m === 'parecido').map((x) => x.r) }
}

/** Lo que salió del paso por código para un tema. */
export interface PasoCodigo {
  /** el código con el que se preguntó */ codigo: string
  /** las grabaciones de MusicBrainz con ese código que son este tema (se llaman igual) */ iguales: MbRecording[]
  /** las que se llaman parecido: otra versión, o un código puesto en el tema de al lado */ parecidas: MbRecording[]
  /** no se pudo preguntar (a MusicBrainz, o a Deezer cuando hacía falta): la próxima búsqueda lo prueba de nuevo */ fallo?: true
}

/** La grabación del código, como se muestra en la pantalla: quién, cómo se llama y la aclaración de MusicBrainz. */
const grabacionDe = (r: MbRecording) => ({ artist: quienes(r), title: r.title, ...(r.disambiguation?.trim() ? { aclaracion: r.disambiguation.trim() } : {}) })

/**
 * El resultado de un tema con código. `otras`: las grabaciones que trajo el camino de siempre (`fuente`: el sonido o el nombre);
 * vacío si no trajo nada. EL CRITERIO: la grabación manda, y el código no toca nada más que el tilde y la nota. Lo que se propone
 * es EXACTAMENTE lo que saldría sin código (`resultadoDe(otras)`: el mismo disco, año, discos candidatos y pistas).
 * - CONFIRMA (queda tildado como sin código) si el código tiene la grabación elegida (el mismo id: un hecho), o una que es la misma
 *   toma: el mismo texto de título y aclaración, sin invitados ni ediciones (version-grabacion.ts, textoDeToma; MusicBrainz tiene
 *   el original y su remaster como grabaciones distintas). Si ese texto dice vivo, remix u otra toma, solo vale el mismo id: dos
 *   «Tema (Live)» pueden ser dos conciertos.
 * - Si NO confirma: nada va tildado y se guarda qué dice cada uno (`desacuerdo`). Se miran todas las del código que pasaron el
 *   filtro, las que se llaman igual y las que se llaman parecido: el código no se descarta antes de compararlo.
 * - Solo el código la encontró (sin código no había nada): se ofrece lo de esa grabación sola, sin tildar, y no cuenta para elegir
 *   el disco de la carpeta (mb-propuestas.ts). `variasPorCodigo`: ahí, el código está en dos versiones (mono y estéreo).
 */
export function conElCodigo(otras: MbRecording[], cod: PasoCodigo | undefined, fuente: 'sonido' | 'nombre'): MbResult | null {
  const ig = cod?.iguales ?? [], delCod = [...ig, ...(cod?.parecidas ?? [])]
  const dudoso = { confidence: 'media' as const, dudosoPorCodigo: true as const }
  if (!otras.length) {
    if (!ig.length) return null
    const vs = ig.map(versionDe)
    return { ...resultadoDe(ig.map((x) => ({ ...x, score: 100 }))), codigo: true, grabacion: grabacionDe(ig[0]), ...dudoso, soloCodigo: true, ...(vs.some((v) => !mismaVersion(v, vs[0])) ? { variasPorCodigo: true as const } : {}) }
  }
  const base = resultadoDe(otras)
  if (!delCod.length) return base
  const elegida = otras.find((r) => r.id === base.mbid) ?? otras[0]
  const deEstudio = (r: MbRecording) => versionDe(r).clase === 'estudio'
  const mismaToma = (c: MbRecording) => c.id === elegida.id || (deEstudio(c) && deEstudio(elegida) && textoDeToma(c) === textoDeToma(elegida))
  const confirma = delCod.find(mismaToma)
  if (confirma) return { ...base, codigo: true, grabacion: grabacionDe(confirma) }
  const c = delCod[0], distintas = !mismaVersion(versionDe(c), versionDe(elegida))
  const dice = (r: MbRecording) => (distintas ? { v: versionDe(r) } : { crudo: `${r.title}${r.disambiguation?.trim() ? ` (${r.disambiguation.trim()})` : ''}` })
  return { ...base, codigo: true, grabacion: grabacionDe(c), ...dudoso, desacuerdo: { codigo: dice(c), otro: dice(elegida), fuente } }
}

/**
 * ¿Esta respuesta guardada existe SOLO por el código de grabación? (solo él encontró el tema, o vino por el nombre que dio Deezer, o
 * por una grabación parecida). Sin código no habría nada: se ofrece sin tildar y NO cuenta para nada que decida entre varios temas
 * (el disco de la carpeta, los choques de pista, el año del disco, el género de los vecinos). El único lugar donde se pregunta:
 * lo usan mb-propuestas.ts y genres-find.ts; quien lea `mb_lookup` para decidir sobre otros temas tiene que apartarlas con esto.
 */
export const soloPorElCodigo = (r: Pick<MbResult, 'soloCodigo' | 'codigo'> | null | undefined): boolean => !!r?.soloCodigo || r?.codigo === 'deezer'

/** El último recurso: nada lo encontró y el código está en una grabación que solo se llama parecido. Sin tildar. */
export function porParecida(cod: PasoCodigo | undefined): MbResult | null {
  if (!cod || cod.fallo || cod.iguales.length || !cod.parecidas.length) return null
  return { ...resultadoDe(cod.parecidas.map((x) => ({ ...x, score: 100 }))), confidence: 'media', codigo: 'parecida', grabacion: grabacionDe(cod.parecidas[0]), soloCodigo: true, dudosoPorCodigo: true }
}

/**
 * Cuántas fallas seguidas de Deezer hacen que no se le pregunte más en esta búsqueda, y cuánto se lo espera: es una ayuda, no puede
 * tener parada la búsqueda. Lo que quedó sin preguntar no se da por preguntado (`fallo`): la próxima búsqueda lo prueba.
 */
const DEEZER_CAIDO = 3
export const DEEZER_ESPERA_MS = 8000

/** El paso por código de una búsqueda: de a tandas, con lo que cada servicio contestó y cuántos pedidos se le hicieron a cada uno. */
export class Codigos {
  /** Pedidos hechos a MusicBrainz y a Deezer (para la franja). */
  pedidos = 0
  deezerHechos = 0
  private dzCaido = 0
  private codigo: (id: number) => string | null
  constructor(db: Db, private get: (url: string) => Promise<HttpRes>, private deezer: Deezer | null, private cache: OnlineCache, private corte?: AbortSignal, private esperaMs = DEEZER_ESPERA_MS) { this.codigo = codigoDe(db) }

  /** Los temas de la tanda que tienen código, con lo que MusicBrainz tiene de cada uno. No tira: lo que no se pudo preguntar queda con `fallo`. */
  async lote(lote: Candidato[]): Promise<Map<number, PasoCodigo>> {
    const out = new Map<number, PasoCodigo>()
    for (const c of lote) { const codigo = this.codigo(c.id); if (codigo) out.set(c.id, { codigo, iguales: [], parecidas: [], fallo: true }) }
    if (!out.size) return out
    let grabaciones: Map<string, MbRecording[]>
    try { grabaciones = await grabacionesPorCodigo(this.get, [...out.values()].map((p) => p.codigo), () => { this.pedidos++ }) } catch (e) {
      if (!(e instanceof Cancelado) && !sinConexion(e)) anotarFalla('reconocer el tema por el código de grabación (MusicBrainz)', e)
      return out
    }
    for (const c of lote) {
      const p = out.get(c.id), recs = p && grabaciones.get(p.codigo)
      if (p && recs) out.set(c.id, { codigo: p.codigo, ...delCodigo(c, recs) })
    }
    return out
  }

  /** ¿Sirve preguntarle a Deezer por este tema? Solo si está prendido y MusicBrainz no tiene ninguna grabación suya con ese código. */
  paraDeezer(cod: PasoCodigo | undefined): cod is PasoCodigo { return !!this.deezer && !!cod && !cod.fallo && !cod.iguales.length }

  /**
   * El nombre oficial del tema de ese código según Deezer, si es este tema (el mismo filtro) y se llama distinto que en el archivo.
   * null: Deezer no lo conoce, es otro tema o se llama igual (no hay nada nuevo que preguntar). Si no se pudo preguntar (caído, sin
   * internet, o ya falló 3 veces seguidas en esta búsqueda), el paso queda con `fallo`: no se da por preguntado.
   */
  async nombreEnDeezer(c: Candidato, cod: PasoCodigo): Promise<{ artist: string; title: string } | null> {
    const h = this.dzCaido < DEEZER_CAIDO ? await this.enDeezer(cod.codigo) : undefined
    if (h === undefined) { cod.fallo = true; return null }
    if (!h || !h.credit[0]?.name || mismaGrabacion(c, { title: bareTitle(h.title), artist: creditText(h.credit), length: h.length }) === 'otro') return null
    const dz = { artist: h.credit[0].name, title: bareTitle(h.title) }
    return normalize(dz.artist) === normalize(c.artist) && normalize(dz.title) === normalize(c.title) ? null : dz
  }

  /** El tema de Deezer de ese código, de la caché (24 h) o preguntando. null: Deezer no lo conoce. undefined: no se pudo preguntar. */
  private async enDeezer(codigo: string): Promise<RecHit | null | undefined> {
    const g = this.cache.get<RecHit | null>('deezer', isrcKey(codigo))
    if (g?.status === 'ok') return g.data
    try {
      const h = await conLimite(this.deezer!.byIsrc(codigo), 'Deezer', this.esperaMs, this.corte)
      this.deezerHechos++
      this.cache.put('deezer', isrcKey(codigo), 'ok', h)
      this.dzCaido = 0
      return h
    } catch (e) {
      if (e instanceof Cancelado) throw e
      this.dzCaido++
      if (!sinConexion(e)) anotarFalla('confirmar el código de grabación (Deezer)', e)
      return undefined
    }
  }
}
