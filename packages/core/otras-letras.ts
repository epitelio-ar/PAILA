// Comparar títulos escritos en otros alfabetos (japonés, cirílico, devanagari…), para «Disco, año y pista» (mb-pista.ts, comoSeLlama):
// el texto comparable de siempre (dupnames.ts, normalize) deja solo a-z y 0-9, y dos títulos en japonés quedaban vacíos e «iguales»
// (revisión del 26/12). Acá no se toca ese texto (Duplicados lo usa tal cual): es una mirada aparte sobre lo que él deja afuera. Puro.

/**
 * Las letras de un texto que no son latinas, en minúscula y con sus marcas: en japonés «バ» y «パ», y en devanagari «दिल» y «दाल»,
 * se distinguen solo por una marca. Las tildes de las letras latinas no cuentan (esas ya las iguala el texto de siempre).
 */
export function otrasLetras(s: string | null | undefined): string {
  return [...(s ?? '').normalize('NFC').toLowerCase()].filter((ch) => /[\p{L}\p{M}]/u.test(ch) && !/\p{Script=Latin}/u.test(ch) && !/[\u0300-\u036f]/.test(ch)).join('')
}

/**
 * Lo que las otras letras cambian de una comparación hecha con el texto de siempre. `latinA`, `latinB`: ese texto de cada título.
 * - Ninguno tiene nada latino: son iguales solo si se escriben igual (las otras letras; o, si son solo signos, el texto entero).
 *   Vacío contra vacío nunca es «igual».
 * - Los dos tienen otras letras y son distintas («Tema バス» y «Tema パス»): a lo sumo, parecido.
 * - Si no, null: vale la comparación de siempre («Sakura» y «Sakura (桜)» siguen igual).
 */
export function porOtrasLetras(a: string, b: string, latinA: string, latinB: string): 'igual' | 'parecido' | 'otro' | null {
  const x = otrasLetras(a), y = otrasLetras(b)
  if (!latinA && !latinB) {
    const crudo = (s: string) => s.toLowerCase().replace(/\s+/g, '')
    return (x || y ? x === y : crudo(a) === crudo(b)) ? 'igual' : 'otro'
  }
  return x && y && x !== y ? 'parecido' : null
}
