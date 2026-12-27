// Qué se hace con un grupo de archivos que Duplicados juntó (E179, paso 3): cuál queda, cuáles se proponen tildados, cuáles van
// «Para mirar» sin tildar y cuáles son otra versión. Cada archivo se compara con EL QUE QUEDA (core/identidad/mismo.ts), no en
// cadena: que A sea B y B sea C no alcanza para sacar A y quedarse con C.
// Qué se tilda sola lo dice un solo punto: core/identidad/politica.ts (`TILDA_SOLA`). Lo único que prueba que dos archivos son el mismo es el audio
// idéntico: eso se tilda y Ordenar lo suma sola. Lo que «suena igual» no se sabe si es la misma versión: Ordenar no lo suma nunca
// sola, y que Duplicados lo muestre tildado o no es un renglón de esa tabla.
// Además, nada sale solo si es parte de un disco, si la persona dijo «no es un duplicado» o si lo devolvió de la papelera a mano.
// Lo que no sale puede tener un gemelo idéntico entre los del grupo: ese gemelo sí es claro, sobra respecto de su par aunque no se
// sepa qué son los dos respecto del que queda. Va en una decisión aparte (`gemelos`). Puro: no toca la base ni los archivos.
import { mismoAudio, sonElMismo, type Sonido, type Tema } from './mismo'
import { copiaEnElDisco, type ParteDeDisco } from './disco'
import { TILDA_SOLA } from './politica'
import { T } from './identidad.textos'

export interface Candidato extends Tema {
  disco: ParteDeDisco
  /** Cuántos otros temas del mismo artista o disco hay en su carpeta (core/identidad/disco.ts): para elegir entre idénticos. */
  hermanos?: number
  /** La persona dijo que ese archivo se queda: «No son duplicados» / «Dejar así», o lo devolvió de la papelera a mano. */
  dejado: boolean
}
export interface Aparte { id: number; motivo: string }
export interface Decision {
  /** El que queda. */
  keep: number
  /** Se proponen para la papelera: el mismo audio que el que queda, bit a bit, y nada los frena. */
  identicos: number[]
  /** Suenan igual que el que queda y nada los frena: no se sabe si son la misma versión (`TILDA_SOLA.igual`). */
  iguales: number[]
  /** «Para mirar»: no se sabe, o algo frena (es parte de un disco, ya dijo que no). Sin tildar. */
  mirar: Aparte[]
  /** Otra versión del que queda: no se propone ni se pregunta. */
  otras: Aparte[]
}
/** La decisión del grupo y, aparte, las de los gemelos idénticos entre lo que no sale (cada una con su propio «queda»). */
export interface DecisionGrupo extends Decision { gemelos: Decision[] }
export interface Pruebas { sonido: (a: Tema, b: Tema) => Sonido | null }

/** ¿Algo frena sacar `c` cuando queda `k`, aunque sean el mismo audio? El motivo, o null. */
function freno(c: Candidato, k: Candidato): string | null {
  if (c.dejado) return T.dejado
  // parte de un disco: no sale sola, salvo la copia idéntica del que queda en ese mismo lugar del disco
  if (c.disco !== 'no' && !(mismoAudio(c, k) && copiaEnElDisco(c, k))) return c.disco === 'si' ? T.enDisco : T.quizasDisco
  return null
}

/**
 * `mejor`: la copia de mejor calidad (core/dupkeeper.ts). Queda esa, salvo que esté suelta y haya una idéntica bit a bit que es
 * parte de un disco: ahí queda la del disco (es el mismo audio: no se pierde nada y el disco no se desarma). Y entre idénticas
 * sueltas, la que tiene más temas del mismo artista o disco en su carpeta: ahí vive (un disco sin tags ni números de pista).
 */
export function decidirGrupo(items: Candidato[], mejor: number, p: Pruebas): DecisionGrupo {
  let k = items.find((i) => i.id === mejor) ?? items[0]
  if (k.disco === 'no') {
    const gemelos = items.filter((i) => i.id !== k.id && mismoAudio(i, k)), deDisco = gemelos.filter((i) => i.disco !== 'no')
    k = deDisco.find((i) => i.disco === 'si') ?? deDisco[0] ?? gemelos.reduce((m, i) => ((i.hermanos ?? 0) > (m.hermanos ?? 0) ? i : m), k)
  }
  const d: DecisionGrupo = { keep: k.id, identicos: [], iguales: [], mirar: [], otras: [], gemelos: [] }
  for (const c of items) {
    if (c.id === k.id) continue
    const v = sonElMismo(c, k, () => p.sonido(c, k))
    const f = freno(c, k)
    if (v.r === 'otra') d.otras.push({ id: c.id, motivo: v.motivo })
    else if (v.r === 'nose') d.mirar.push({ id: c.id, motivo: v.motivo })
    else if (f) d.mirar.push({ id: c.id, motivo: f })
    else if (!TILDA_SOLA[v.r].duplicados) d.mirar.push({ id: c.id, motivo: v.motivo })
    else (v.r === 'identico' ? d.identicos : d.iguales).push(c.id)
  }
  // gemelos idénticos entre lo que no sale: queda uno (el del disco, si hay) y los otros, si nada los frena, sobran
  const quedan = [...d.mirar, ...d.otras].map((x) => items.find((i) => i.id === x.id)!)
  const visto = new Set<number>()
  const sinHuella = () => null
  for (const a of quedan) {
    if (visto.has(a.id)) continue
    // idénticos de verdad para el módulo: dos lugares distintos del mismo disco no lo son, aunque el audio sea el mismo
    const clase = quedan.filter((b) => b.id === a.id || sonElMismo(a, b, sinHuella).r === 'identico')
    for (const c of clase) visto.add(c.id)
    if (clase.length < 2 || !TILDA_SOLA.identico.duplicados) continue
    const queda = clase.find((c) => c.disco === 'si') ?? clase.find((c) => c.disco !== 'no') ?? clase[0]
    const sobran = clase.filter((c) => c.id !== queda.id && !freno(c, queda)).map((c) => c.id)
    if (!sobran.length) continue
    d.gemelos.push({ keep: queda.id, identicos: sobran, iguales: [], mirar: [], otras: [] })
    d.mirar = d.mirar.filter((x) => !sobran.includes(x.id)); d.otras = d.otras.filter((x) => !sobran.includes(x.id))
  }
  return d
}
