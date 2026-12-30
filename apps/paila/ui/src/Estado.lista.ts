// Lo que «Cómo está tu colección» y las pestañas dicen del estado de la colección (core/estado.ts; MASTERPLAN-5, 2.3 y etapa 1): un renglón por
// parte con su número de verdad, cuál sigue y qué conviene antes de Organizar. Solo decide qué decir (se prueba sin pantalla:
// tests/estado-inicio.test.ts); lo dibuja Estado.tsx. Reemplaza a los "Primeros pasos" con marcas (02/11).
import { cant, num, textos } from '@paila/shared/idioma'
import { GRUPOS_ESTADO, KINDS, type EstadoColeccion, type GrupoEstado } from '@paila/shared/types'
import type { PageKey } from './nav'
import type { AvanceAnalisis } from './avanceAnalisis'
import type { Partes } from '@paila/shared/arreglar-partes'
import { comoEsta, type LibrePapelera } from '@paila/shared/papelera-vaciar'

const T = textos({
  escuchar: { es: 'Análisis', en: 'Analysis' },
  repetidos: { es: 'Duplicados', en: 'Duplicates' },
  internet: { es: 'Nombres oficiales', en: 'Official names' },
  nombres: { es: 'Nombres', en: 'Names' },
  nombresYTags: { es: 'Nombres y tags', en: 'Names and tags' },
  tapas: { es: 'Tapas', en: 'Covers' },
  carpetas: { es: 'Carpetas', en: 'Folders' },
  sonido: { es: 'Sonido', en: 'Sound' },
  escuchados: { es: (h: number, t: number) => `${num(h)} de ${num(t)} temas`, en: (h: number, t: number) => `${num(h)} of ${num(t)} tracks` },
  // la cuenta es de todo lo que PAILA analiza (la misma de la tira de arriba): cuántos no son de Música se dice al lado
  conOtros: { es: (x: string, o: [number, string][]) => `${x} (${o.map(([k, t]) => `${num(k)} de ${t}`).join(', ')})`, en: (x: string, o: [number, string][]) => `${x} (${o.map(([k, t]) => `${num(k)} in ${t}`).join(', ')})` },
  listo: { es: 'listo', en: 'done' },
  // el análisis terminó pero no pudo leer algunos: el renglón no lleva tilde ni dice «listo» (el autor, 14/12)
  noLeidos: { es: (k: number) => `${k === 1 ? 'falta' : 'faltan'} escuchar ${num(k)}`, en: (k: number) => `${num(k)} still to listen to` },
  // lo que el análisis no pudo leer va aparte: no es algo que falte, y se dice (el autor, 1.2.0)
  noOidos: { es: (k: number) => `${k === 1 ? 'no se pudo' : 'no se pudieron'} escuchar ${num(k)}`, en: (k: number) => `${num(k)} couldn't be listened to` },
  // con el análisis corriendo no se dice «listo» (nota del autor en la 1.1.0, 14/12: «Análisis listo» con «Analizando 15 de 16» arriba)
  analizando: { es: 'analizando…', en: 'analyzing…' },
  analizandoDe: { es: (h: number, t: number) => `analizando: ${num(h)} de ${num(t)} temas`, en: (h: number, t: number) => `analyzing: ${num(h)} of ${num(t)} tracks` },
  enPausaDe: { es: (h: number, t: number) => `en pausa: ${num(h)} de ${num(t)} temas`, en: (h: number, t: number) => `paused: ${num(h)} of ${num(t)} tracks` },
  enPausa: { es: 'en pausa', en: 'paused' },
  porAhora: { es: (ok: string, k: number) => `${ok} por ahora: falta escuchar ${cant(k, 'tema', 'temas')}`, en: (ok: string, k: number) => `${ok} so far: ${cant(k, 'track', 'tracks')} still to listen to` },
  esperaEscuchar: { es: 'cuando PAILA termine de escuchar', en: 'once PAILA is done listening' },
  // con el análisis apagado o detenido PAILA no está escuchando: no va a terminar sola
  faltaAnalizar: { es: 'falta analizar tu música', en: 'your music still has to be analyzed' },
  calculando: { es: 'contando…', en: 'counting…' },
  // lo último que se supo, mientras se cuenta de nuevo: ningún renglón se queda sin su número
  deNuevo: { es: (x: string) => `${x}, contando de nuevo…`, en: (x: string) => `${x}, counting again…` },
  noSePudo: { es: (x: string) => `no se pudo contar: ${x}`, en: (x: string) => `couldn't count it: ${x}` },
  repN: { es: (k: number) => `${cant(k, 'copia duplicada', 'copias duplicadas')} para la papelera`, en: (k: number) => `${cant(k, 'duplicate copy', 'duplicate copies')} for the trash` },
  repDecidir: { es: (k: number) => `${cant(k, 'grupo', 'grupos')} para decidir vos`, en: (k: number) => `${cant(k, 'group', 'groups')} for you to decide` },
  repOk: { es: 'sin duplicados', en: 'no duplicates' },
  intN: { es: (k: number) => cant(k, 'tema sin buscar', 'temas sin buscar'), en: (k: number) => cant(k, 'track not looked up', 'tracks not looked up') },
  intOk: { es: 'todo buscado', en: 'all looked up' },
  nomN: { es: (k: number) => `${cant(k, 'tema', 'temas')} sin nombre`, en: (k: number) => `${cant(k, 'track', 'tracks')} with no name` },
  nomLetras: { es: (k: number) => `${num(k)} con letras rotas`, en: (k: number) => `${num(k)} with broken letters` },
  nomOk: { es: 'no falta nada', en: 'nothing missing' },
  tapN: { es: (k: number) => cant(k, 'disco con tapa para poner', 'discos con tapa para poner'), en: (k: number) => cant(k, 'album with a cover to add', 'albums with a cover to add') },
  tapRevisar: { es: (k: number) => cant(k, 'disco sin revisar', 'discos sin revisar'), en: (k: number) => cant(k, 'album not checked', 'albums not checked') },
  tapOk: { es: 'todas puestas', en: 'all in place' },
  carN: { es: (k: number) => cant(k, 'tema fuera de su carpeta', 'temas fuera de su carpeta'), en: (k: number) => cant(k, 'track out of its folder', 'tracks out of their folder') },
  carNombre: { es: (k: number) => `${cant(k, 'tema cambiaría', 'temas cambiarían')} de nombre`, en: (k: number) => `${cant(k, 'track would', 'tracks would')} get a new name` },
  // las mismas palabras que el aviso de la pantalla Carpetas
  carChocan: { es: (k: number) => `${cant(k, 'tema choca', 'temas chocan')} con otro`, en: (k: number) => `${cant(k, 'track clashes', 'tracks clash')} with another` },
  // en Arreglar, los mismos tres números que sus puertas
  carLlego: { es: (k: number) => `${cant(k, 'recién llegado', 'recién llegados')} para guardar`, en: (k: number) => `${cant(k, 'new arrival', 'new arrivals')} to put away` },
  carFuera: { es: (k: number) => `${cant(k, 'tema', 'temas')} para mover`, en: (k: number) => `${cant(k, 'track', 'tracks')} to move` },
  carEsperan: { es: (k: number) => cant(k, 'espera', 'esperan'), en: (k: number) => `${num(k)} waiting` },
  carLetras: { es: (k: number) => `${num(k)} con otras mayúsculas o acentos`, en: (k: number) => `${num(k)} with different capitals or accents` },
  carOk: { es: 'todo en su lugar', en: 'everything in place' },
  carNoTocar: { es: 'elegiste no tocarlas', en: 'you chose not to touch them' },
  sonN: { es: (k: number) => cant(k, 'tema suena peor de lo que podría', 'temas suenan peor de lo que podrían'), en: (k: number) => cant(k, 'track sounds worse than it could', 'tracks sound worse than they could') },
  sonOk: { es: 'nada suena mal', en: 'nothing sounds bad' },
  dejados: { es: (k: number) => (k === 1 ? '1 dejado como está' : `${num(k)} dejados como están`), en: (k: number) => `${num(k)} left as ${k === 1 ? 'it is' : 'they are'}` },
  antes: { es: (x: string) => `Conviene antes: ${x}`, en: (x: string) => `Better first: ${x}` },
  y: { es: ' · ', en: ' · ' },
  espacio: { es: 'Espacio', en: 'Space' },
  espLiberar: { es: (b: string, k: number) => `unos ${b} menos pasando ${cant(k, 'WAV o AIFF', 'WAV y AIFF')} a FLAC, sin perder calidad`, en: (b: string, k: number) => `about ${b} less by turning ${cant(k, 'WAV or AIFF', 'WAV and AIFF files')} into FLAC, with no quality loss` },
  espPapelera: { es: (b: string) => `${b} en la papelera`, en: (b: string) => `${b} in the trash` },
  espPapeleraParte: { es: (l: string, b: string) => `${l} de los ${b} de la papelera`, en: (l: string, b: string) => `${l} of the ${b} in the trash` },
  espPapeleraSinCopia: {
    es: (b: string, n: number) => `${b} en la papelera, con ${cant(n, 'archivo', 'archivos')} sin otra copia`,
    en: (b: string, n: number) => `${b} in the trash, with ${cant(n, 'file', 'files')} that have no other copy`,
  },
  espNada: { es: 'nada grande para liberar', en: 'nothing big to free up' },
})

export type ClaveEstado = GrupoEstado | 'escuchar'
export interface Renglon {
  clave: ClaveEstado; titulo: string; texto: string; page: PageKey
  /** hecho = 0 · falta = hay algo para hacer · espera = todavía no se puede saber */
  como: 'hecho' | 'falta' | 'espera'
  /** con `espera`: PAILA lo está mirando ahora mismo (si no, espera otra cosa: que siga el análisis) */
  mirando?: boolean
  /** se puede abrir "Ver cuáles" (hay temas para mirar o dejar como están) */
  lista: boolean
}

export const PAGINA: Record<ClaveEstado, PageKey> = { escuchar: 'home', repetidos: 'dups', internet: 'tidy', nombres: 'tidy', tapas: 'albums', carpetas: 'organize', sonido: 'wishlist' }
export const TITULO: Record<ClaveEstado, string> = { get escuchar() { return T.escuchar }, get repetidos() { return T.repetidos }, get internet() { return T.internet }, get nombres() { return T.nombres }, get tapas() { return T.tapas }, get carpetas() { return T.carpetas }, get sonido() { return T.sonido } }

/**
 * Lo que PAILA está haciendo ahora y cambia algún número (lo arma hooks/useTrabajando.ts con la tira de arriba y los trabajos en curso).
 * Con algo de esto andando, ningún renglón dice «listo» o «todas puestas»: dice qué está pasando.
 */
export interface Trabajando {
  /** El análisis, andando o en pausa: el mismo avance que dice la tira de arriba (avanceAnalisis.ts). Null o sin dato: no hay. */
  analizando?: AvanceAnalisis | null
  /** Las partes con un trabajo de PAILA en marcha que les cambia el número, con lo que se dice mientras («buscando tapas…»). */
  grupos?: Partial<Record<GrupoEstado, string>>
}

/** La música está escuchada: falta como mucho el 2 % (como core/estado.ts). */
const escuchada = (e: EstadoColeccion) => e.total > 0 && e.escuchados >= Math.floor(e.total * 0.98)

/** Lo que dice cada parte cuando hay algo para hacer. */
function cuanto(g: GrupoEstado, n: number, aparte: number, chocan: number): string {
  const partes = {
    repetidos: [n ? T.repN(n) : '', aparte ? T.repDecidir(aparte) : ''],
    internet: [T.intN(n)],
    nombres: [n - aparte ? T.nomN(n - aparte) : '', aparte ? T.nomLetras(aparte) : ''],
    tapas: [n - aparte ? T.tapN(n - aparte) : '', aparte ? T.tapRevisar(aparte) : ''],
    carpetas: [n - aparte ? T.carN(n - aparte) : '', aparte ? T.carNombre(aparte) : '', chocan ? T.carChocan(chocan) : ''],
    sonido: [T.sonN(n)],
  }[g]
  return partes.filter(Boolean).join(T.y)
}
// con getters: en el idioma de ahora (armado al cargar quedaba en castellano aunque se cambiara a inglés)
const OK: Record<GrupoEstado, string> = { get repetidos() { return T.repOk }, get internet() { return T.intOk }, get nombres() { return T.nomOk }, get tapas() { return T.tapOk }, get carpetas() { return T.carOk }, get sonido() { return T.sonOk } }

/** El renglón «Análisis»: «listo» solo sin nada por escuchar; con el análisis andando, por dónde va (el número del trabajo, no el recuento). */
function renglonEscuchar(e: EstadoColeccion, t: Trabajando): Renglon {
  const oido = escuchada(e)
  // qué falta y qué no se pudo lo dice el núcleo (core/estado-escuchar.ts); sin ese dato, la resta de antes
  const s = e.escuchar
  const faltan = s ? s.faltan : Math.max(0, e.total - e.escuchados), noSePudo = s?.noSePudo ?? 0
  const van = s ? T.escuchados(s.de - faltan - noSePudo, s.de) : T.escuchados(e.escuchados, e.total)
  const cuenta = s?.otros.length ? T.conOtros(van, s.otros.map((o) => [o.n, KINDS[o.kind].label])) : van
  const base = { clave: 'escuchar' as const, titulo: T.escuchar, page: PAGINA.escuchar, lista: !!s && s.filasFaltan.length + s.filasNoSePudo.length > 0 }
  const a = t.analizando
  if (a) return { ...base, como: 'espera', mirando: !a.pausa, texto: a.de ? (a.pausa ? T.enPausaDe : T.analizandoDe)(a.van, a.de) : a.pausa ? T.enPausa : T.analizando }
  // terminó recién y falta volver a contar: con mucho sin escuchar, el número de antes está por cambiar, y se dice
  if (e.viejo && faltan > 0 && !oido) return { ...base, como: 'espera', mirando: true, texto: T.deNuevo(cuenta) }
  if (faltan === 0 && noSePudo === 0) return { ...base, como: 'hecho', texto: T.listo }
  // casi todo escuchado (lo que no se puede leer no traba, ni cuenta en «Seguir»): va el número y cuántos faltan, sin tilde
  const resto = [faltan ? T.noLeidos(faltan) : '', noSePudo ? T.noOidos(noSePudo) : ''].filter(Boolean)
  return { ...base, como: 'falta', texto: oido || noSePudo ? [cuenta, ...resto].join(' · ') : cuenta }
}

/** Las partes cuyo número sale de lo que PAILA escuchó: con el análisis andando, su «0» es provisorio (los temas sin nombre se buscan por cómo suenan). */
const DEL_ANALISIS: ReadonlySet<GrupoEstado> = new Set(['repetidos', 'sonido', 'internet', 'nombres'])

export function renglones(e: EstadoColeccion, t: Trabajando = {}): Renglon[] {
  const out: Renglon[] = [renglonEscuchar(e, t)]
  // con el análisis andando, o sin haber escuchado casi nada: el número es de lo escuchado hasta ahora
  const a = t.analizando, faltanEscuchar = a || (e.total > 0 && !escuchada(e)) ? Math.max(1, a?.faltan || e.escuchar?.faltan || e.total - e.escuchados) : 0
  // PAILA lo está mirando: escucha ahora, o ya escuchó y falta volver a contar
  const escuchando = !!a && !a.pausa, recontar = !a && !!e.viejo
  for (const g of GRUPOS_ESTADO) {
    const c = e.grupos[g]
    const n = c.n
    const extra = c.dejados ? `${T.y}${T.dejados(c.dejados)}` : ''
    if (n == null) {
      const contando = c.espera === 'calculando' || (recontar && c.espera !== 'error')
      out.push({ clave: g, titulo: TITULO[g], texto: contando ? T.calculando : c.espera === 'error' ? T.noSePudo(c.error ?? '') : a ? T.esperaEscuchar : T.faltaAnalizar, page: PAGINA[g], como: 'espera', mirando: contando || (escuchando && c.espera !== 'error'), lista: false })
      continue
    }
    // los repetidos "para decidir vos" se muestran, pero no son pendiente de PAILA: los decide la persona escuchándolos
    const aparte = g === 'repetidos' ? c.aparte ?? 0 : Math.min(c.aparte ?? 0, n)
    const chocan = c.chocan ?? 0 // van al mismo lugar que otro: como esos repetidos, los resuelve la persona
    const hay = n > 0 || (g === 'repetidos' && aparte > 0) || chocan > 0
    const lista = c.filas.length > 0 || c.dejados > 0 // con todo «dejado como está» igual se abre: ahí está «Volver a contar»
    // un «0» con un trabajo andando que lo puede cambiar no es «hecho»: se dice qué está pasando
    const trabajo = !hay ? (c.espera === 'calculando' ? T.deNuevo(OK[g]) : null) ?? t.grupos?.[g] ?? (DEL_ANALISIS.has(g) && faltanEscuchar ? (recontar ? T.deNuevo(OK[g]) : T.porAhora(OK[g], faltanEscuchar)) : null) : null
    if (trabajo) { out.push({ clave: g, titulo: TITULO[g], texto: trabajo + extra, page: PAGINA[g], como: 'espera', mirando: escuchando || recontar || c.espera === 'calculando' || !!t.grupos?.[g], lista }); continue }
    out.push({ clave: g, titulo: TITULO[g], texto: (hay ? cuanto(g, n, aparte, chocan) : c.noTocar ? T.carNoTocar : OK[g]) + extra, page: PAGINA[g], como: n > 0 ? 'falta' : 'hecho', lista })
  }
  return out
}

/**
 * Se muestran «Nombres oficiales» y «Nombres» en un solo renglón, «Nombres y tags», con los dos números adentro: los dos
 * abrían la misma pantalla y parecían dos tareas (pasada de diseño 13/12, P3). Las pestañas siguen contando las dos partes.
 * `tambien`: la otra parte que va en el renglón (para abrir sus temas y marcar «toca»).
 */
export function juntarNombres(r: Renglon[]): (Renglon & { tambien?: ClaveEstado })[] {
  const a = r.find((x) => x.clave === 'internet'), b = r.find((x) => x.clave === 'nombres')
  if (!a || !b) return r
  const como: Renglon['como'] = a.como === 'falta' || b.como === 'falta' ? 'falta' : a.como === 'espera' || b.como === 'espera' ? 'espera' : 'hecho'
  // lo que falta va primero; si las dos están hechas, un solo «no falta nada»
  const textos = [a, b].filter((x) => x.como !== 'hecho').map((x) => x.texto)
  const junto: Renglon & { tambien?: ClaveEstado } = { clave: 'nombres', tambien: 'internet', titulo: T.nombresYTags, texto: textos.length ? [...new Set(textos)].join(T.y) : T.nomOk, page: b.page, como, lista: a.lista || b.lista }
  return r.filter((x) => x !== a).map((x) => (x === b ? junto : x))
}

/** El renglón «Carpetas» con la cuenta de las puertas de Arreglar (shared/arreglar-partes.ts): un mismo dato, un mismo número. */
export function conPartes<R extends Renglon>(rs: R[], p: Partes | null | undefined, enDiscos = 0): R[] {
  if (!p) return rs
  const fuera = p.carpetas.aplica.length, llego = p.llego.aplica.length, esperan = p.carpetas.n + p.llego.n - fuera - llego + enDiscos, letras = p.carpetas.letras.length
  const texto = [llego ? T.carLlego(llego) : '', fuera ? T.carFuera(fuera) : '', esperan ? T.carEsperan(esperan) : '', letras ? T.carLetras(letras) : ''].filter(Boolean).join(T.y)
  return rs.map((r) => (r.clave === 'carpetas' && r.como !== 'espera' && texto ? { ...r, texto, como: fuera + llego + esperan > 0 ? 'falta' as const : 'hecho' as const } : r))
}

/** «Está todo al día»: nada para hacer y nada contándose ni andando (si no, sería un «listo» con trabajo pendiente). */
export const alDia = (r: Renglon[]) => r.every((x) => x.como === 'hecho' || (x.clave === 'escuchar' && x.como !== 'espera'))

/** Las partes hechas (para las pestañas): 0 de verdad, no "esperando". */
export const hechos = (r: Renglon[]) => new Set(r.filter((x) => x.como === 'hecho').map((x) => x.clave))

/** Para Organizar: lo que conviene hacer antes (las partes anteriores con algo para hacer), en un renglón. Vacío si no falta nada. */
export function convieneAntes(r: Renglon[]): string {
  const org = r.findIndex((x) => x.clave === 'carpetas')
  const faltan = r.filter((x, i) => i < org && x.clave !== 'escuchar' && x.como === 'falta')
  return faltan.length ? T.antes(faltan.map((x) => `${x.titulo} (${x.texto})`).join(', ')) : ''
}

/**
 * El renglón «Espacio» (el autor, 12/12, D191): cuánto lugar se puede hacer sin perder nada. Es un dato, no un pendiente: no cuenta
 * para «Seguir» ni para «Está todo al día» (liberar espacio se ofrece, no se promete). Sale de las mismas cuentas que la pantalla
 * Espacio (WAV y AIFF → FLAC) y que el panel de vaciar la Papelera (`libre`: lo que se borra sin perder nada).
 */
export function renglonEspacio(ahorro: { count: number; saving: number }, papelera: number | null, peso: (b: number) => string, libre: LibrePapelera | null = null): { titulo: string; texto: string; hay: boolean } {
  const wav = ahorro.count > 0 && ahorro.saving > 0 ? T.espLiberar(peso(ahorro.saving), ahorro.count) : ''
  // de la papelera, solo lo que se borra sin perder nada (E176); mientras no se sabe, cuánto ocupa
  const como = papelera && libre ? comoEsta(libre, papelera) : 'todo'
  const pap = !papelera ? '' : !libre || como === 'todo' ? T.espPapelera(peso(papelera))
    : como === 'mezcla' ? T.espPapeleraParte(peso(libre.bytes), peso(papelera)) : T.espPapeleraSinCopia(peso(papelera), libre.sinCopia)
  const texto = [wav, pap].filter(Boolean).join(T.y) || T.espNada
  return { titulo: T.espacio, texto, hay: !!wav || (!!pap && como !== 'casiNada') }
}
