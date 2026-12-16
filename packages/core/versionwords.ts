// Las palabras que dicen que un tema es otra versión (remix, edit, en vivo, remaster…) y las que son créditos o partes
// ("feat.", "Vol. 2"), en un solo lugar. Las usan Duplicados (dupnames.ts), las palabras aprendidas (junkwords.ts), las
// listas (listmatch.ts), Arreglar nombres (names.ts), la lista «Faltan o suenan mal» (wanted.ts), los discos completos
// (albumcheck.ts) y las otras búsquedas de NAPIA (sockseek/reintento.ts): una palabra nueva acá vale para todos. Cada uno
// elige qué grupos mira y, si alguna no le sirve, la deja afuera con su motivo.

/** Las palabras, en minúscula y sin tildes (las tildes se aceptan solas: "versión", "acústico"). */
export const VERSION_GROUPS = {
  /** Otra mezcla o edición de la misma grabación. */
  mezcla: ['remix', 'rmx', 'mix', 'edit', 're-edit', 'reedit', 'rework', 'reworx', 'rebassed', 'dub', 'bootleg', 'vip', 'flip', 'refix', 'mashup', 'remezcla', 'version', 'extended', 'club', 'radio'],
  /** Grabado en vivo. */
  vivo: ['live', 'en vivo', 'vivo', 'en directo', 'directo'],
  /** Otra grabación del mismo tema (además de en vivo). */
  grabacion: ['unplugged', 'acoustic', 'acustico', 'acustica', 'instrumental', 'acapella', 'acappella', 'accapella', 'a cappella', 'cappella', 'demo', 'karaoke', 'orchestral', 'sinfonico', 'alternate', 'outtake'],
  /** La misma grabación, remasterizada. */
  remaster: ['remaster', 'remastered', 'remasterizado', 'remasterizada'],
  /** Cómo salió publicada o quién la canta ("Single Version", "Mono", un "Cover"). */
  tipo: ['single', 'mono', 'stereo', 'cover'],
  /** Créditos: quién más participa o la produjo. */
  credito: ['feat', 'ft', 'featuring', 'with', 'con', 'prod', 'produced'],
  /** Partes o lugar en un disco. */
  parte: ['original', 'reprise', 'intro', 'outro', 'vol', 'part', 'pt', 'cd', 'disc', 'lado', 'side'],
} as const satisfies Record<string, readonly string[]>

export type VersionGroup = keyof typeof VERSION_GROUPS
export const ALL_VERSION_GROUPS = Object.keys(VERSION_GROUPS) as VersionGroup[]

const ACCENTS: Record<string, string> = { a: '[aá]', e: '[eé]', i: '[ií]', o: '[oó]', u: '[uúü]' }
const pattern = (w: string) => w.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&').replace(/[aeiou]/g, (v) => ACCENTS[v])

export interface VersionOpts {
  /** Palabras de esos grupos que no sirven en ese lugar. */
  except?: readonly string[]
  /** Palabras que solo sirven en ese lugar. */
  extra?: readonly string[]
  /** Dónde tiene que estar: en cualquier lado (sola, como palabra entera), al principio o al final del texto. */
  at?: 'start' | 'end'
  /** Se suman a la "i" (por ejemplo "g" para reemplazar todas). */
  flags?: string
}

/** Las palabras de esos grupos, sin las de `except` y con las de `extra`. */
export function versionWords(groups: readonly VersionGroup[], opts: Pick<VersionOpts, 'except' | 'extra'> = {}): string[] {
  const out = new Set<string>([...groups.flatMap((g) => VERSION_GROUPS[g]), ...(opts.extra ?? [])])
  for (const w of opts.except ?? []) out.delete(w)
  return [...out]
}

/** Una expresión que encuentra esas palabras enteras, sin importar mayúsculas ni tildes. */
export function versionRe(groups: readonly VersionGroup[], opts: VersionOpts = {}): RegExp {
  const alt = `(?:${versionWords(groups, opts).map(pattern).join('|')})`
  const src = opts.at === 'start' ? `^\\s*${alt}\\b` : opts.at === 'end' ? `\\b${alt}$` : `\\b${alt}\\b`
  return new RegExp(src, `i${opts.flags ?? ''}`)
}

// Un disco en vivo cuyo nombre no dice "vivo" ni "live" ("El Último Concierto", "MTV Unplugged", "Gira Me Verás Volver",
// "Ao Vivo", "World Tour 2007"): lo usa la caja de búsqueda (buscar.ts) con el nombre del disco y con la versión que Deezer
// pone aparte del título. No va en los grupos de arriba: "concierto", "gira" o "tour" en el título de un tema no dicen nada.
const ANIO = '(?:19|20)\\d\\d'
const LUGAR = '(?:estadio|stadium|teatro|theatre|theater|luna park|gran rex|obras|river plate|velez|wembley|royal albert hall|madison square garden|budokan|hollywood bowl|red rocks|olympia|auditorio nacional|palacio de los deportes|bbc|festival)'
const DISCO_VIVO = new RegExp([
  '\\b(?:live|en vivo|vivo|en directo|directo|ao vivo|dal vivo|en public|unplugged|mtv|storytellers|tiny desk|primera fila|recital|peel sessions?)\\b',
  // "El Último Concierto", "En Concierto", "In Concert", "Concert for George"; no el "Concierto de Aranjuez" ni un "Concerto" (música clásica)
  '\\b(?:concierto|concert|konzert)s?\\b(?!\\s+(?:de|del|para|pour|fur|no|n|op)\\b)',
  // de gira: "Gira Me Verás Volver", "Gira 2007", "En gira"; no "El mundo gira"
  `^gira\\b|\\ben gira\\b|\\bgira\\b.*\\b${ANIO}\\b|\\b${ANIO}\\b.*\\bgira\\b`,
  // "World Tour", "Tour 2007", "The Tour", "Tour Edition"; no "Magical Mystery Tour" ni "Tour de France"
  `\\b(?:world|farewell|reunion|the|us|european|latin american) tour\\b|\\btour\\b\\s*(?:edition|${ANIO})|\\b${ANIO}\\b.*\\btour\\b(?!\\s+de\\b)`,
  // grabado en un lugar: "En el Teatro Colón", "At Wembley", "Desde el Luna Park", "BBC Sessions"
  `\\b(?:en|desde|at|from|in)\\s+(?:el\\s+|la\\s+|the\\s+)?${LUGAR}\\b|\\bbbc\\b`,
  // un estadio o un teatro con el año, sin "en": "Estadio Chateau Carreras 2001" (o la carpeta "2001 - Estadio…") (los Redondos, tropiezos del 15/12)
  `^(?:${ANIO}\\s*-\\s*)?${LUGAR}\\b.*\\b${ANIO}\\b`,
  '\\bacustico\\b',
].join('|'), 'i')
/** ¿Ese disco (o esa versión de un tema, como la escribe el catálogo) es en vivo? */
export function discoEnVivo(nombre: string): boolean {
  return DISCO_VIVO.test(nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
}
