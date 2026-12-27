// Los acentos entre tu texto y el de una fuente, en un solo lugar (nombres oficiales y lo que reconoce la huella): agregar el que
// falta está bien; sacarlo, nunca; cambiar uno que ya estaba lo mira la persona, porque la fuente también se equivoca.
const clusters = (s: string) => s.normalize('NFD').match(/\P{M}\p{M}*/gu) ?? []
/**
 * Pone los acentos de `official` sobre el texto del usuario, respetando sus mayúsculas: "SE QUE NO SE" + "Sé que no sé"
 * → "SÉ QUE NO SÉ". null si no se pueden alinear letra por letra (cambian signos o letras).
 */
export function transferMarks(mine: string, official: string): string | null {
  const a = clusters(mine), b = clusters(official)
  if (a.length !== b.length) return null
  let out = ''
  for (let i = 0; i < a.length; i++) {
    if (a[i][0].toLowerCase() !== b[i][0].toLowerCase()) return null
    out += a[i][0] + b[i].slice(1)
  }
  return out.normalize('NFC')
}

/**
 * ¿El oficial le saca acentos o tildes al nombre del usuario? Muchas bases los pierden ("Eladio Carrion", "Como le Digo",
 * "INVOKER"): PAILA solo agrega acentos, nunca los saca.
 */
export function dropsMarks(mine: string, official: string): boolean {
  const a = clusters(mine), b = clusters(official)
  if (a.length === b.length && a.every((x, i) => x[0].toLowerCase() === b[i][0].toLowerCase())) return a.some((x, i) => x.length > 1 && b[i].length === 1)
  const marks = (s: string) => (s.normalize('NFD').match(/\p{M}/gu) ?? []).length
  return marks(official) < marks(mine)
}

/** El texto completado (`to`) con los acentos que `mine` ya tenía en la parte que comparten: completar no los toca. */
export function conMisAcentos(mine: string, to: string): string {
  const a = clusters(mine.trim()), b = clusters(to)
  for (let i = 0; i < a.length && i < b.length && a[i][0].toLowerCase() === b[i][0].toLowerCase(); i++) if (a[i].length > 1) b[i] = b[i][0] + a[i].slice(1)
  return b.join('').normalize('NFC')
}

const palabras = (s: string) => s.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
const sinAcento = (c: string) => c.normalize('NFD').replace(/\p{M}/gu, '')
/**
 * ¿La fuente le cambia o le saca un acento a una palabra que tu texto ya escribe con acento? Agregar uno donde no había está bien
 * («Aqui» → «aquí»); moverlo o sacarlo, no: «AUTOMÁTICO» → «Autómatico». Palabra por palabra: vale también si uno de los dos trae más.
 */
export function cambiaAcentos(propio: string, fuente: string): boolean {
  const suyas = palabras(fuente)
  return palabras(propio).some((w) => {
    const mismas = suyas.filter((s) => sinAcento(s) === sinAcento(w))
    return mismas.length > 0 && !mismas.some((s) => [...w].every((c, k) => c === sinAcento(c) || c === [...s][k]))
  })
}

/**
 * El último control de lo que se propone para un tema, venga de donde venga: lo seguro que le cambia un acento a lo que ya decía
 * pasa a «para mirar». Cada propuesta contra su propio dato («Él» en el título no dice nada del artista); la de la huella, contra los
 * dos, porque pueden venir cambiados de lugar, y va junta.
 */
export function cuidarAcentos<F extends { field: 'artist' | 'title'; to: string; conf: 'alta' | 'media'; sources: string[] }>(propio: { artist: string | null; title: string | null }, found: F[]): F[] {
  const deHuella = (f: F) => f.sources.includes('acoustid')
  const mal = found.filter((f) => cambiaAcentos(deHuella(f) ? `${propio.artist ?? ''} ${propio.title ?? ''}` : propio[f.field] ?? '', f.to)), huella = mal.some(deHuella)
  return mal.length ? found.map((f) => (f.conf === 'alta' && (mal.includes(f) || (huella && deHuella(f))) ? { ...f, conf: 'media' as const } : f)) : found
}
