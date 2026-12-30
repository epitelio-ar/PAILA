// Lo que PAILA encontró al buscar música sola en la primera pantalla (core/encontrar-musica.ts): los lugares, con cuántos temas hay en
// cada uno y con cuál conviene empezar. Lo usan el proceso principal y la pantalla (Wizard.tsx).

/** Un disco de la compu, como lo dice el sistema. */
export interface DiscoVisto {
  ruta: string // "E:\" o "/Volumes/TOSHIBA"
  nombre: string // la etiqueta, o '' si no tiene
  externo: boolean
}

export interface LugarConMusica {
  ruta: string
  /** La carpeta Música del sistema, una carpeta de un disco o el disco entero. */
  tipo: 'musica' | 'carpeta' | 'disco'
  temas: number
  /** Se dejó de contar por el tope de tiempo o de cantidad: hay más de `temas`. */
  mas: boolean
  /** null: la carpeta Música. */
  disco: DiscoVisto | null
  /** Lo que Rekordbox copió a un pendrive: suelen ser copias de lo que ya está en otro lado. */
  rekordbox: boolean
}

export interface MusicaEncontrada {
  lugares: LugarConMusica[]
  /** Había más lugares que los que entran: quedaron los que tienen más temas. */
  hayMas: boolean
  /** Los que no se pudieron mirar: dormidos, lentos o sin permiso. */
  sinMirar: string[]
  /** false: el sistema no dijo a tiempo qué discos hay, así que se miró solo la carpeta Música. */
  discosVistos: boolean
}

/** Para decir «más de 11.000»: el número contado, redondeado para abajo (nunca se dice más de lo que se contó). */
export function masDe(n: number): number {
  const paso = n >= 1000 ? 1000 : n >= 100 ? 100 : n >= 10 ? 10 : 1
  return Math.floor(n / paso) * paso
}

/** Con esta cantidad, la carpeta Música se propone aunque en un disco haya más. */
const YA_ES_MUSICA = 50

/** Cuál viene elegida: la carpeta Música si tiene música de verdad; si no, donde haya más. Lo que copió Rekordbox, solo si no hay otra cosa. */
export function conCualEmpezar(lugares: readonly LugarConMusica[]): LugarConMusica | null {
  const propios = lugares.filter((l) => !l.rekordbox)
  const m = propios.find((l) => l.tipo === 'musica' && l.temas >= YA_ES_MUSICA)
  return m ?? [...(propios.length ? propios : lugares)].sort((a, b) => b.temas - a.temas)[0] ?? null
}
