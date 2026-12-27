// Las propuestas de «Disco, año y pista» a partir de lo que MusicBrainz ya contestó (`mb_lookup`): qué se ofrece para cada tema y
// qué va sin tildar. Solo lee: no pide nada a internet (se arma en un hilo aparte, mbworker.ts). Vivía en musicbrainz.ts, proposals.
import type { Db } from './db'
import { discoPorCarpeta } from './mb-carpeta'
import { correccionDeAnio, anioParaVacio, correccionesDeCompletos, unificarAnioOriginal } from './mb-anio'
import { soloPorElCodigo } from './mb-codigo'
import { sinAnioAjeno, type Guardada } from './mb-guardadas'
import { carpetaDe, esEsteTema, marcarChoques, numerosPorCarpeta, pistaPara, type PistaPropuesta } from './mb-pista'
import type { Candidato, MbFill, MbProposal, MbResult } from './musicbrainz'

/**
 * Completa lo vacío, y corrige sin tildar un año que es de una reedición (mb-anio.ts). `cached`: lo guardado de ese tema (musicbrainz.ts).
 * Los temas que solo encontró el código de grabación (mb-codigo.ts, soloPorElCodigo) se apartan UNA vez, acá en la entrada: todo
 * lo que decide entre varios temas (el disco de la carpeta, los choques de pista, el año del disco) recibe únicamente a los demás,
 * que quedan idénticos a como estarían sin ese tema; los apartados se arman de a uno, solos, y van sin tildar.
 */
export function propuestas(db: Db, candidatos: Candidato[], cached: (id: number, c: Candidato) => Guardada | null): MbProposal[] {
  // lo que ya está propuesto (en Cambios pendientes) no se vuelve a ofrecer: después de proponer seguía el mismo "Proponer 2
  // cambios" (el autor, 01/11)
  const yaPropuesto = new Set((db.prepare("SELECT file_id AS id, field FROM pending_changes WHERE field IN ('album', 'year', 'genre', 'track')").all() as { id: number; field: string }[]).map((r) => `${r.id}:${r.field}`))
  // la grabación encontrada tiene que ser este tema: si es otra canción (el sonido a veces trae otra del mismo disco), su disco,
  // su año y su género no son del tema y no se proponen; si se llama parecido, van sin tildar (mb-pista.ts, comoSeLlama). Lo mismo
  // si se llama igual pero es de otro artista (mismo-artista.ts): vale también para las respuestas guardadas antes del 22/12,
  // que además pueden traer el año original de otro (mb-guardadas.ts)
  const limpiar = sinAnioAjeno(db), guardada = (id: number, c: Candidato) => limpiar(c, cached(id, c))
  const aparte = (id: number, c: Candidato) => soloPorElCodigo(cached(id, c)?.result)
  const de = (apartados: boolean) => (id: number, c: Candidato) => (aparte(id, c) === apartados ? guardada(id, c) : null)
  const numeros = numerosPorCarpeta(db)
  // los temas completos no se buscan, pero si ya tienen respuesta guardada, su año también se puede corregir (D137)
  const out = armar(candidatos, de(false), yaPropuesto, numeros, correccionesDeCompletos(db, de(false), yaPropuesto))
  for (const c of candidatos) if (aparte(c.id, c)) out.push(...armar([c], de(true), yaPropuesto, numeros, []))
  for (const p of correccionesDeCompletos(db, de(true), yaPropuesto)) out.push(...armar([], de(true), yaPropuesto, numeros, [p]))
  return out.sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === 'alta' ? -1 : 1) || a.rel.localeCompare(b.rel))
}

/** Las propuestas de un grupo de temas que se deciden juntos. `completos`: la corrección del año de los temas a los que no les falta nada. */
function armar(candidatos: Candidato[], guardada: (id: number, c: Candidato) => Guardada | null, yaPropuesto: Set<string>, numeros: ReturnType<typeof numerosPorCarpeta>, completos: MbProposal[]): MbProposal[] {
  const out: MbProposal[] = []
  const cands = candidatos.map((c) => { const k = guardada(c.id, c); return { c, k, nombre: esEsteTema(c, k?.result) } })
  // el disco entero por carpeta: el que comparten más temas de la carpeta, el mismo nombre y año para todos (mb-carpeta.ts)
  const elegidos = discoPorCarpeta(cands.filter(({ k, nombre }) => k?.status === 'ok' && k.result?.discos?.length && nombre !== 'otro').map(({ c, k }) => ({ fileId: c.id, carpeta: carpetaDe(c.rel), discos: k!.result!.discos!, albumHoy: c.album })))
  const pistas: { rel: string; album: string; p: PistaPropuesta; fill: MbFill }[] = []
  for (const { c, k, nombre } of cands) {
    if (!k || k.status !== 'ok' || !k.result || nombre === 'otro') continue
    const e = elegidos.get(c.id)
    const r: MbResult = e ? { ...k.result, album: e.album, year: e.year, releaseId: e.releaseId, suspicious: !e.normal && k.result.suspicious, confidence: e.normal && !k.result.dudosoPorCodigo && !k.result.variasPorCodigo ? 'alta' : k.result.confidence, carpeta: { temas: e.temas, de: e.deCarpeta } } : k.result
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
    // lo mismo si el código de grabación está en dos grabaciones distintas (mono y estéreo, vivo y estudio): no dice cuál es
    // o si solo el código la encontró, no coincide con el sonido o el nombre, o solo se llama parecido (mb-codigo.ts, conElCodigo)
    if (nombre === 'parecido' || r.variasPorCodigo || r.dudosoPorCodigo) for (const f of fills) f.dudoso = true
    // sin el año original (pudo venir de otro artista) no se sabe si el año del disco es el de una reedición: sin tildar
    if (k.sinAnio) for (const f of fills) if (f.field === 'year') f.dudoso = true
    if (fills.length) out.push({ ...r, fileId: c.id, rel: c.rel, current: { artist: c.artist, title: c.title, album: c.album, year: c.year, genre: c.genre, track: c.track }, fills })
  }
  marcarChoques(pistas, numeros)
  for (const x of pistas) if (x.p.dudoso) x.fill.dudoso = true
  out.push(...completos)
  return unificarAnioOriginal(out)
}
