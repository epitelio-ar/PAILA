// La revisión única, "Ordenar" (MASTERPLAN-5, 2.2 y etapa 3): lee todo lo que está para aplicar y lo junta en grupos (repetidos,
// nombres y datos, de internet, tapas, a su carpeta), con lo destildado a la vista, y arma "Para decidir vos": los repetidos que se
// parecen solo por el nombre, los que irían al mismo lugar y los temas sin artista o título. Solo lee: lo suma core/revision-armar.ts.
import { mismaGrabacion, visible, type Db } from './db'
import { temasSinNombre } from './sin-nombre'
import { artistaVacio, tituloVacio } from './trackid-nombres'
import { alRevesSegunLosTags, esLoQueQuedaEnDisco } from './nombre-en-disco'
import { paraMirar } from './mirar-de-a-uno'
import type { Changes } from './changes'
import type { Organizer } from './organizer'
import { pendingRows } from './changes-meta'
import { propuestas } from './propuestas'
import { herencias, lugaresHeredados } from './heredar'
import { huellaProp, huellasDeCambios } from './lista-vista'
import { repetidosAlDia } from './repetidos-guardados'
import { dejadosDe, hayRegla, reglaElegida } from './estado-dejar'
import { formaDeLaBiblioteca, REGLA_ORDENAR } from './forma-actual'
import { aMano, apagados, armadoSola, claveCambio, claveProp } from './revision-apagados'
import { delNombre, idsPorLugar, modoCarpetas, parPendiente, planOrdenar, quedaDe } from './revision-armar'
import { inRekordbox } from './rbmoving'
import { internetElegido } from './revision-internet'
import { temasNuevos } from './ordenar-nuevos'
// los stems sueltos de otro programa no son temas para preguntar de quién son: Ordenar los lleva a «Stems (PAILA)» (stems-sueltos.ts)
import { STEM_SUELTO } from './stems-sueltos'
import { GRUPOS_REVISION, TAPAS_ORDENAR, vaEnOrdenar, type CartaRevision, type FilaRevision, type GrupoRevision, type OrganizePlan, type RevisionOrdenar } from '@paila/shared/types'

/** Lo que vino de internet (MusicBrainz, nombres oficiales): su propio grupo, para verlo aparte. */
const DE_INTERNET = new Set(['internet', 'oficial'])
// Lo que no es de Ordenar y elegiste vos en otra pantalla (volumen, recortes, BPM…) sigue en la barra de arriba, no en estos grupos:
// `vaEnOrdenar`, de shared. Lo que PAILA armó sola va siempre acá, sea el dato que sea: así se ve y se puede destildar.
/** Cuántas cartas de cada tipo se muestran de una (las demás aparecen al resolver estas). */
const TOPE_CARTAS = 60

/**
 * `plan`: la cuenta de las carpetas que se acaba de hacer al armar (así no se hace dos veces: ~1 s con 5.000 temas). Sin `plan` se
 * hace acá; con `null`, no se hace: lo que depende de ella (dos que irían al mismo lugar) llega con la próxima lectura (Ordenar se
 * muestra con lo guardado mientras arma: banco de velocidad del 14/12).
 */
export function leerRevision(db: Db, changes: Changes, organizer: Organizer, plan?: OrganizePlan | null): RevisionOrdenar {
  const off = apagados(db)
  // lo que la persona eligió en otra pantalla: la página lo cuenta aparte de lo que propone PAILA (así dice el mismo número que la barra)
  const mano = aMano(db)
  const elegida = (clave: string) => (mano.has(clave) ? { aMano: true } : {})
  const grupos = Object.fromEntries(GRUPOS_REVISION.map((g) => [g, [] as FilaRevision[]])) as Record<GrupoRevision, FilaRevision[]>
  const rel = db.prepare('SELECT rel_path AS r FROM files WHERE id = ?')

  const h = herencias(db), lugar = lugaresHeredados(db, h)
  for (const p of propuestas(db)) {
    if (p.tipo === 'reemplazo') continue // las copias mejores (Sonido) van en la barra de arriba y en Sonido, no en estos grupos
    const clave = claveProp(p.fileId, p.tipo)
    const queda = p.dato.kept != null ? (rel.get(p.dato.kept) as { r: string } | undefined)?.r ?? null : null
    grupos[p.tipo === 'papelera' ? 'rep' : 'mov'].push({ clave, id: -p.id, huella: huellaProp(p), fileId: p.fileId, rel: p.rel, campo: p.tipo, antes: p.tipo === 'mover' ? p.rel : queda,
      despues: p.despues, on: !off.has(clave), ...(p.tipo === 'mover' && lugar.has(p.fileId) ? { hereda: true } : {}), ...(queda != null ? { quedaId: p.dato.kept! } : {}), ...elegida(clave), ...(p.error ? { error: p.error } : {}),
      // sin otra copia igual (ninguna queda, o la que queda no es la misma grabación): con «Borrar definitivo» no vuelve (E154)
      ...(p.tipo === 'papelera' && (p.dato.kept == null || !mismaGrabacion(db, p.fileId, p.dato.kept)) ? { sinOtraCopia: true } : {}) })
  }
  // los cambios de tags: el texto de la lista (las tapas, en palabras) y de dónde vino cada uno
  const origen = new Map(pendingRows(db).map((r) => [r.id, r.source]))
  const huellas = huellasDeCambios(db) // la misma huella que lleva la lista única (core/aplicar.ts): va con el número al aplicar
  for (const c of changes.list()) {
    const clave = claveCambio(c.fileId, c.field)
    if (!vaEnOrdenar({ field: c.field, sola: armadoSola(mano, clave) })) continue
    const g: GrupoRevision = TAPAS_ORDENAR.has(c.field) ? 'tap' : DE_INTERNET.has(origen.get(c.id) ?? '') ? 'net' : 'nom'
    // lo de internet que cambia letras o saca un artista se mira de a uno: ningún «Tildar los N» lo incluye (core/mirar-de-a-uno.ts)
    const mirar = g === 'net' ? paraMirar(c.field, c.before, c.after) : null
    grupos[g].push({ clave, id: c.id, huella: huellas.get(c.id), fileId: c.fileId, rel: c.rel, campo: c.field, antes: c.before, despues: c.after, on: !off.has(clave), ...(origen.get(c.id) === 'copia' && h.van.has(c.fileId) ? { hereda: true } : {}), ...elegida(clave), ...(c.error ? { error: c.error } : {}), ...(c.nota ? { nota: c.nota } : {}), ...(c.notaTip ? { notaTip: c.notaTip } : {}), ...(mirar ? { mirar } : {}) })
  }

  const carpetas = modoCarpetas(db)
  // la primera vez se propone la forma que ya tienen tus carpetas, no la de fábrica (948 temas se renombraban, 13/11)
  const formaHoy = carpetas === null && !hayRegla(db) ? formaDeLaBiblioteca(db) : null
  const regla = formaHoy ?? (hayRegla(db) ? reglaElegida(db) : REGLA_ORDENAR)
  const pares = cartasPar(db)
  // dos que irían al mismo lugar y ya están como "¿son el mismo tema?": se pregunta una vez (al decidir el par se resuelve el choque)
  const enPar = new Set(pares.flatMap((c) => (c.tipo === 'par' ? c.items.map((i) => c.clave + '|' + i.id) : [])))
  const yaPreguntado = (c: CartaRevision) => c.tipo === 'choque' && c.conId != null && pares.some((p) => enPar.has(p.clave + '|' + c.fileId) && enPar.has(p.clave + '|' + c.conId))
  const cuenta = carpetas === 'regla' ? (plan === undefined ? planOrdenar({ db, organizer }) : plan) : null
  const choques = cuenta ? cartasChoque(db, cuenta).filter((c) => !yaPreguntado(c)) : []
  const quienes = cartasQuien(db, cuenta), discos = cuenta?.esperan?.discos ?? []
  // en pantalla va una tanda de cada una; el número dice cuántas hay de verdad
  const decidir = [pares, choques, quienes].flatMap((c) => c.slice(0, TOPE_CARTAS))
  const decidirN = { par: pares.length, choque: choques.length, quien: quienes.length }
  const listos = GRUPOS_REVISION.reduce((n, g) => n + grupos[g].filter((f) => f.on && !f.error).length, 0)
  const enRekordbox = inRekordbox(db, grupos.mov.filter((f) => f.on).map((f) => f.fileId)) // también sin regla: ahí se mueve la que toma el lugar de otra
  return { grupos, decidir, decidirN, carpetas, regla, formaHoy, listos, enRekordbox, internet: { elegido: internetElegido(db), buscando: false }, nuevos: temasNuevos(db), ...(h.dudan.length ? { noHeredan: h.dudan } : {}), ...(discos.length ? { esperan: { temas: discos.reduce((n, x) => n + x.ids.length, 0), discos } } : {}) }
}

/** Repetidos que se parecen solo por el nombre (o perdieron la copia que se quedaba): se escuchan y se decide. */
function cartasPar(db: Db): CartaRevision[] {
  const out: CartaRevision[] = []
  for (const g of repetidosAlDia(db)?.grupos ?? []) {
    if (!parPendiente(g)) continue
    out.push({ tipo: 'par', clave: `par|${g.items.map((i) => i.id).join(',')}`, keep: quedaDe(g), porQue: g.warning ?? g.why,
      items: g.items.map((i) => ({ id: i.id, rel: i.rel, kbps: i.kbps, duration: i.duration, grade: i.grade, canales: i.canales ?? null })) })
  }
  return out
}

/** Dos temas que irían al mismo lugar: ninguno se mueve hasta decidir (riesgo 3). Lo ya resuelto ("los dos, con (2)") no vuelve. */
function cartasChoque(db: Db, plan: OrganizePlan): CartaRevision[] {
  const resueltos = new Set(propuestas(db, 'mover').filter((p) => p.dato.choque).map((p) => p.fileId))
  const dejados = dejadosDe(db, 'carpetas')
  const van = (plan.clashes ?? []).filter((c) => !resueltos.has(c.fileId) && !resueltos.has(c.conId ?? 0) && !dejados.has(c.fileId)), idDe = idsPorLugar(db, van.map((c) => c.with))
  return van.map((c) => ({ tipo: 'choque', clave: `choque|${c.fileId}`, fileId: c.fileId, rel: c.from, conId: c.conId ?? idDe(c.with), con: c.with, destino: c.to }))
}

/**
 * Lo que se sugiere en la carta: el nombre del archivo para el dato que no sirve. El que sí sirve va como está en el tag, que es
 * el dato entero: «Así está» escribe los dos, y el nombre del archivo le sacaría la barra a "AC/DC" (core/nombre-en-disco.ts).
 * `iguales`: varios temas con los mismos tags; ahí el nombre dice cuál es cada uno y vale para los dos datos, menos cuando es
 * solo lo que quedó del tag.
 */
function sugerir(f: { rel: string; artist: string | null; title: string | null }, iguales: boolean): { artista: string; titulo: string } | null {
  const leido = delNombre(f.rel)
  // la mitad del nombre que ya es un tag del tema no es el dato que falta: "Highway - AC_DC.mp3" con título «Highway» es de AC_DC
  const n = leido && alRevesSegunLosTags(leido.artista, leido.titulo, artistaVacio(f.artist) ? null : f.artist, tituloVacio(f.title) ? null : f.title) ? { artista: leido.titulo, titulo: leido.artista } : leido
  const dato = (tag: string | null, nombre: string | undefined, vacio: boolean) => (vacio ? nombre : nombre && iguales && !esLoQueQuedaEnDisco(nombre, tag) ? nombre : tag!)
  const a = dato(f.artist, n?.artista, artistaVacio(f.artist)), t = dato(f.title, n?.titulo, tituloVacio(f.title))
  return a || t ? { artista: a ?? '', titulo: t ?? '' } : null
}

/**
 * Lo que Organizar no puede ordenar y nada de lo que está para aplicar arregla: sin artista o título que sirvan, o varios temas con
 * los mismos tags (`cuenta.skipped`, "AL046" / "KAS:ST"). Los sin nombre son los que cuentan el Inicio y Track ID
 * (core/sin-nombre.ts), menos los que ya tienen algo propuesto para aplicar (un nombre, la papelera o su carpeta). El nombre del archivo puede decir quién es (corrida supervisada, 13/11).
 */
function cartasQuien(db: Db, cuenta: OrganizePlan | null): CartaRevision[] {
  const dejados = dejadosDe(db, 'nombres')
  // lo que ya va a su carpeta no espera nada: salía en «no se tocan hasta que elijas» y a la vez tildado para moverse (26/12)
  const seMueven = new Set([...(cuenta?.moves ?? []), ...propuestas(db, 'mover')].map((m) => m.fileId))
  const mismos = new Set((cuenta?.skipped ?? []).filter((s) => s.motivo === 'mismosTags').map((s) => s.fileId))
  const sin = new Set(temasSinNombre(db).map((r) => r.id))
  const filas = db.prepare(`SELECT f.id, f.rel_path AS rel, f.artist, f.title FROM files f WHERE ${visible('f')} AND f.error IS NULL AND f.kind = 'musica'
      AND NOT EXISTS (SELECT 1 FROM pending_changes p WHERE p.file_id = f.id AND p.field IN ('artist', 'title'))
      AND NOT EXISTS (SELECT 1 FROM propuestas p WHERE p.file_id = f.id AND p.tipo = 'papelera')
    ORDER BY f.rel_path`).all() as { id: number; rel: string; artist: string | null; title: string | null }[]
  return filas.filter((f) => !dejados.has(f.id) && !seMueven.has(f.id) && !STEM_SUELTO.test(f.rel.slice(f.rel.lastIndexOf('/') + 1)) && (sin.has(f.id) || mismos.has(f.id)))
    .map((f) => ({ tipo: 'quien', clave: `quien|${f.id}`, fileId: f.id, rel: f.rel, sugerido: sugerir(f, mismos.has(f.id)) }))
}
