// Los cambios que son solo de mayúsculas, acentos o signos del nombre del archivo van en Ordenar y en Arreglar sin tildar de fábrica
// (con la base del autor eran 420 de 529 y tapaban los 15 que de verdad están en otra carpeta). Se destildan una vez, la primera vez
// que aparecen: si después la persona los tilda, quedan tildados. Lo elegido a mano en otra pantalla no se toca. Quién está ya mirado
// se guarda en `resultados`; el que sale de la lista se olvida, y si lo había destildado PAILA se vuelve a tildar: si no, al elegir otra
// forma para las carpetas quedaba sin tildar uno que ahora sí cambia de carpeta, como si lo hubiera destildado la persona. Lo llama core/revision-armar.ts. Tests: tests/revision-letras.test.ts.
import type { Db } from './db'
import { guardarResultado, leerResultado, propuestas } from './propuestas'
import { aMano, apagados, apagar, claveProp } from './revision-apagados'
import { soloLetras } from '@paila/shared/arreglar-partes'

const CLAVE = 'revision.letras'
/** El tema y si lo destildó PAILA (1) o ya lo decidió la persona (0: lo destildó antes, o lo tildó después). */
type Mirado = [number, 0 | 1]

export function destildarSoloLetras(db: Db) {
  const era = leerResultado<Mirado[]>(db, CLAVE)?.datos ?? [], antes = new Map(era), ahora: Mirado[] = []
  const mano = aMano(db), off = apagados(db), destildar: string[] = [], tildar: string[] = []
  for (const p of propuestas(db, 'mover')) {
    const clave = claveProp(p.fileId, 'mover'), ya = antes.get(p.fileId)
    antes.delete(p.fileId)
    if (mano.has(clave)) continue
    if (ya === 0 || (ya === 1 && !off.has(clave))) ahora.push([p.fileId, 0]) // lo decidió la persona: no se le cambia más, tampoco si va y vuelve de otra carpeta
    else if (p.despues && soloLetras(p.rel, p.despues)) {
      if (ya == null && !off.has(clave)) destildar.push(clave)
      ahora.push([p.fileId, ya ?? (off.has(clave) ? 0 : 1)])
    } else if (ya === 1) tildar.push(clave) // ahora cambia de carpeta: vuelve a como va de fábrica
  }
  for (const [id, quien] of antes) if (quien === 1 && off.has(claveProp(id, 'mover'))) tildar.push(claveProp(id, 'mover')) // ya no se mueve
  if (destildar.length) apagar(db, destildar)
  if (tildar.length) apagar(db, tildar, false)
  if (JSON.stringify(ahora) !== JSON.stringify(era)) guardarResultado(db, CLAVE, ahora)
}
