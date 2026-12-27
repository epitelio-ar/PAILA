// Lo elegido en Duplicados se recuerda por archivo, vale lo último y sumar no lo borra (core/repetidos-dicho.ts, core/repetidos-mirar.ts). Los tres casos del 27/12: llega otra copia
// al grupo y se perdía lo elegido; confirmar la recomendada no contaba como elegir; «Decidir después» se olvidaba al salir de la pantalla y
// «Ordenar todo» lo volvía a sumar. En los tres, la columna y el Inicio (`cuentaRepetidos`), la pantalla (`planDeDuplicados`), lo que suma
// Ordenar todo y la lista de Aplicar tienen que cerrar.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { paraAplicar } from '@paila/core/aplicar'
import { Changes } from '@paila/core/changes'
import { openDb, type Db } from '@paila/core/db'
import { dejadosRepetidos } from '@paila/core/identidad/base'
import { Organizer } from '@paila/core/organizer'
import { cuentaRepetidos } from '@paila/core/repetidos-cuenta'
import { decidirDespues, decir, loDicho, reestamparDicho } from '@paila/core/repetidos-dicho'
import { guardarRepetidos, repetidosAlDia, sumarRepetidos } from '@paila/core/repetidos-guardados'
import { armarRepetidos, decidir } from '@paila/core/revision-armar'
import type { DupGroup } from '@paila/shared/types'
import { TODAS, alElegir, alTildar, eleccionDe, planDeDuplicados } from '../apps/paila/ui/src/duplicadosElegir'

let dir: string, db: Db, changes: Changes
const grupo = (keep: number | null, ids: number[], level: DupGroup['level'] = 'exact'): DupGroup => ({ level, keep, why: 'x', ...(level === 'probable' ? { decidir: true } : {}),
  items: ids.map((id) => ({ id, rel: `${id}.mp3`, ext: 'mp3', size: 1000, kbps: 320, duration: 200, grade: 'A', kind: 'musica', tagged: true, artist: null, title: null, playlists: [] })) }) as unknown as DupGroup
const buscar = (...gs: DupGroup[]) => guardarRepetidos(db, gs)
const g0 = () => repetidosAlDia(db)!.grupos[0]
/** Lo que dice cada lugar. `sobran` y `yaCuentan`, la pantalla; `papelera` y `vos`, la columna y el Inicio. */
const numeros = () => {
  const gs = repetidosAlDia(db)!.grupos, c = cuentaRepetidos(gs, dejadosRepetidos(db)), p = planDeDuplicados(gs, { ocultos: new Set() }, paraAplicar(db, changes))
  return { sobran: p.ids, yaCuentan: p.contadas, papelera: c.copias.map((x) => x.item.id), vos: c.aDecidir }
}
/** Ordenar todo la arma: lo que queda en la lista, [la que va, la que se queda]. */
const ordenarTodo = () => { armarRepetidos(db); return (db.prepare("SELECT file_id AS id, json_extract(dato, '$.kept') AS k FROM propuestas WHERE tipo = 'papelera' ORDER BY id").all() as { id: number; k: number | null }[]).map((r) => [r.id, r.k]) }
/** El botón «Sumar» de la pantalla (ipc/aplicar.ts). */
const sumar = () => {
  const gs = repetidosAlDia(db)!.grupos
  sumarRepetidos(db, planDeDuplicados(gs, { ocultos: new Set() }, paraAplicar(db, changes)).items, gs.flatMap((g) => g.items.map((i) => i.id)))
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-dicho-')); db = openDb(path.join(dir, 'paila.db'))
  db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:/'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
  for (let id = 1; id <= 4; id++) db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext) VALUES (?, 1, ?, 1000, 1000, 'musica', 'mp3')").run(id, `${id}.mp3`)
  changes = new Changes(db, () => null, 'x', path.join(dir, 'r'))
})
afterEach(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('llega otra copia al grupo (o se va una)', () => {
  it('lo elegido sigue y la nueva entra sin tildar, marcada: ni la pantalla ni Ordenar todo la mandan', () => {
    buscar(grupo(1, [1, 2])); decir(db, alElegir(g0(), 2)) // PAILA decía la 1; se queda la 2
    expect(numeros()).toEqual({ sobran: [1], yaCuentan: 1, papelera: [1], vos: 0 })
    buscar(grupo(3, [1, 2, 3])) // llega la 3, y PAILA ahora recomienda esa
    expect(g0()).toMatchObject({ keep: 2, nuevas: [3], elegida: { queda: 2, van: [1] } })
    expect(numeros()).toEqual({ sobran: [1], yaCuentan: 1, papelera: [1], vos: 1 })
    expect(ordenarTodo()).toEqual([[1, 2]])
    expect(numeros()).toEqual({ sobran: [1], yaCuentan: 1, papelera: [1], vos: 1 }) // y sumada por Ordenar, igual
  })

  it('tildar la nueva la suma; destildarla la deja; y sumar no la vuelve a tildar', () => {
    buscar(grupo(1, [1, 2])); decir(db, alElegir(g0(), 2)); buscar(grupo(1, [1, 2, 3]))
    decir(db, alTildar(g0(), 2, new Set([1]), 3, true))
    expect(numeros()).toEqual({ sobran: [1, 3], yaCuentan: 2, papelera: [1, 3], vos: 0 })
    decir(db, alTildar(g0(), 2, new Set([1, 3]), 3, false))
    expect(numeros()).toEqual({ sobran: [1], yaCuentan: 1, papelera: [1], vos: 0 }) // la 3 se queda porque lo dijo: no se le pregunta de nuevo
    buscar(grupo(1, [1, 2, 3, 4])); sumar()
    expect(paraAplicar(db, changes).map((p) => p.fileId)).toEqual([1])
    expect(numeros()).toEqual({ sobran: [1], yaCuentan: 1, papelera: [1], vos: 1 })
    expect(ordenarTodo()).toEqual([[1, 2]])
  })

  it('se va una que sobraba: lo demás sigue; se va la elegida: el grupo te espera y nada se propone', () => {
    buscar(grupo(1, [1, 2, 3])); decir(db, alElegir(g0(), 2))
    db.exec("UPDATE files SET missing_at = 'x' WHERE id = 3")
    expect(numeros()).toMatchObject({ sobran: [1], papelera: [1], vos: 0 })
    db.exec("UPDATE files SET missing_at = NULL WHERE id = 3; UPDATE files SET missing_at = 'x' WHERE id = 2")
    expect(g0()).toMatchObject({ keep: null, decidir: true })
    expect(numeros()).toEqual({ sobran: [], yaCuentan: 0, papelera: [], vos: 1 })
    expect(ordenarTodo()).toEqual([])
  })

  it('en las versiones, la destildada no pasa a sobrar aunque el grupo quede de dos', () => {
    buscar(grupo(null, [1, 2, 3], 'version')); decir(db, alElegir(g0(), 1)); decir(db, alTildar(g0(), 1, new Set([2, 3]), 2, false))
    expect(numeros()).toMatchObject({ sobran: [3], papelera: [], vos: 0 })
    db.exec("UPDATE files SET missing_at = 'x' WHERE id = 3")
    expect(numeros().sobran).toEqual([])
  })

  it('«Borrar todas» no alcanza a la que llega después, ni antes ni después de sumar', () => {
    buscar(grupo(1, [1, 2])); decir(db, alElegir(g0(), TODAS))
    expect(numeros()).toEqual({ sobran: [1, 2], yaCuentan: 0, papelera: [], vos: 1 }) // hasta que lo sumes, Ordenar todo no borra todas
    buscar(grupo(1, [1, 2, 3]))
    expect(numeros()).toMatchObject({ sobran: [1, 2] })
    buscar(grupo(1, [1, 2])); sumar(); buscar(grupo(1, [1, 2, 3]))
    expect(numeros()).toEqual({ sobran: [1, 2], yaCuentan: 2, papelera: [1, 2], vos: 1 })
    expect(ordenarTodo()).toEqual([[1, null], [2, null]])
  })
})

describe('un archivo que está en dos grupos: vale en los dos, y lo último que se dijo', () => {
  it('confirmar la recomendada en uno no decide el otro, pero ninguno la manda', () => {
    buscar(grupo(1, [1, 2]), grupo(null, [1, 3, 4], 'version'), grupo(null, [1, 4], 'probable')); const [copias, versiones, mirar] = repetidosAlDia(db)!.grupos
    decir(db, alElegir(copias, 1))
    expect(repetidosAlDia(db)!.grupos.slice(1)).toEqual([versiones, mirar])
    db.exec("UPDATE files SET missing_at = 'x' WHERE id = 2"); buscar(grupo(3, [1, 3])) // y si PAILA pasa a recomendar otra, tampoco
    expect(g0()).toMatchObject({ keep: 1, decidir: true, falta: [3] })
    expect(ordenarTodo()).toEqual([])
  })

  it('idénticos y «suenan igual»: decir otra cosa en uno saca lo que el otro ya había sumado (columna 6, pantalla 5)', () => {
    buscar(grupo(1, [1, 2]), grupo(1, [1, 3], 'quality')); sumar()
    expect(numeros()).toEqual({ sobran: [2, 3], yaCuentan: 2, papelera: [2, 3], vos: 0 })
    decir(db, alElegir(repetidosAlDia(db)!.grupos[1], 3)) // en «suenan igual» se queda la 3: la 1 se va, y la 2 ya no tiene por quién irse
    expect(paraAplicar(db, changes)).toEqual([])
    expect(numeros()).toEqual({ sobran: [1], yaCuentan: 0, papelera: [], vos: 2 })
    sumar()
    expect(numeros()).toEqual({ sobran: [1], yaCuentan: 1, papelera: [1], vos: 1 })
    expect(ordenarTodo()).toEqual([[1, 3]])
  })

  it('«Decidir después» en uno deja quieto lo de ese; lo idéntico del otro sigue, y los números cierran', () => {
    buscar(grupo(1, [1, 2]), grupo(1, [1, 3], 'quality')); sumar(); decidirDespues(db, [1, 3], true)
    expect(paraAplicar(db, changes).map((p) => p.fileId)).toEqual([2])
    expect(numeros()).toEqual({ sobran: [2], yaCuentan: 1, papelera: [2], vos: 1 })
    expect(repetidosAlDia(db)!.grupos.map((g) => !!g.despues)).toEqual([false, true])
  })

  it('idénticas [1,2] y [3,4], versiones [1,3]: se elige la 1 en las versiones y después la 3 en las idénticas: la 3 se queda', () => {
    const tres = () => repetidosAlDia(db)!.grupos
    buscar(grupo(1, [1, 2]), grupo(3, [3, 4]), grupo(null, [1, 3], 'version')); decir(db, alElegir(tres()[2], 1))
    expect(numeros().sobran).toEqual([2, 3])
    decir(db, alElegir(tres()[1], 3))
    expect(numeros()).toEqual({ sobran: [2, 4], yaCuentan: 2, papelera: [2, 4], vos: 0 })
    sumar()
    expect(ordenarTodo()).toEqual([[2, 1], [4, 3]])
    decir(db, alElegir(tres()[2], 1)) // y al revés: ahora la 3 se va, y la 4 no se queda sin la suya
    expect(ordenarTodo()).toEqual([[2, 1]])
    expect(numeros()).toMatchObject({ sobran: [2, 3], papelera: [2] })
  })
})
it('tres idénticas: me quedo con la 2, destildo las otras y sumo: se quedan las tres, y ni la pantalla ni Ordenar todo vuelven a la recomendada', () => {
  buscar(grupo(1, [1, 2, 3])); decir(db, alElegir(g0(), 2))
  decir(db, alTildar(g0(), 2, new Set([1, 3]), 1, false)); decir(db, alTildar(g0(), 2, new Set([3]), 3, false)); sumar()
  for (const _ of [1, 2]) {
    expect(g0()).toMatchObject({ queda: 2, elegida: { queda: 2, van: [] } })
    expect(numeros()).toEqual({ sobran: [], yaCuentan: 0, papelera: [], vos: 0 })
    expect(ordenarTodo()).toEqual([])
    buscar(grupo(1, [1, 2, 3]))
  }
})
it('tres idénticas, me quedo con la 2 y destildo la 1: tocar «Se queda» de nuevo, o elegir la 3, no la vuelve a tildar; Ordenar todo tampoco', () => {
  buscar(grupo(1, [1, 2, 3])); decir(db, alElegir(g0(), 2)); decir(db, alTildar(g0(), 2, new Set([1, 3]), 1, false))
  for (const _ of [1, 2]) { decir(db, alElegir(g0(), 2)); expect(numeros()).toEqual({ sobran: [3], yaCuentan: 1, papelera: [3], vos: 0 }) }
  expect(ordenarTodo()).toEqual([[3, 2]])
  decir(db, alElegir(g0(), 3)) // la única que cambia sin que la toque es la que antes se quedaba
  expect(ordenarTodo()).toEqual([[2, 3]])
  // ni si lo contesta en una carta de Ordenar todo
  buscar(grupo(1, [1, 2, 3, 4])); decidir({ db, changes, organizer: new Organizer(db, () => null) }, 'par|1,2,3,4', { quedaId: 4 }, false)
  expect(ordenarTodo()).toEqual([[2, 4], [3, 4]])
  expect(loDicho(db).get(1)?.que).toBe('deja')
})
it('la elegida se corta después: deja de ser la elegida, se nota, y vuelve a preguntar; elegir de nuevo lo cierra', () => {
  buscar(grupo(1, [1, 2, 3])); decir(db, alElegir(g0(), 2)); decir(db, alTildar(g0(), 2, new Set([1, 3]), 1, false)); decir(db, alTildar(g0(), 2, new Set([3]), 3, false))
  expect(numeros()).toMatchObject({ sobran: [], vos: 0 })
  db.exec('UPDATE files SET size = 500 WHERE id = 2'); buscar(grupo(1, [1, 2, 3], 'quality'))
  expect(g0()).toMatchObject({ queda: null, keep: null, cambiadas: [2], espera: true, decidir: true, van: [] })
  expect(numeros()).toEqual({ sobran: [], yaCuentan: 0, papelera: [], vos: 1 }); expect(ordenarTodo()).toEqual([])
  decidirDespues(db, [1, 2, 3], true); expect(g0().queda).toBeNull(); decidirDespues(db, [1, 2, 3], false) // en «Decidir después» tampoco figura como elegida
  decir(db, alElegir(g0(), 2)) // la escuchó y la quiere igual
  expect(g0()).toMatchObject({ queda: 2, espera: false }); expect(g0().cambiadas).toBeUndefined()
  db.exec('UPDATE files SET size = 510 WHERE id = 2'); reestamparDicho(db, 2, { size: 500, mtime: 1000 }); buscar(grupo(1, [1, 2, 3], 'quality')) // un tag de PAILA no la cambia
  expect(g0().queda).toBe(2)
  db.exec('UPDATE files SET size = 400 WHERE id = 2'); buscar(grupo(1, [1, 2, 3], 'quality')); decir(db, alElegir(g0(), 1)) // o se queda con la buena
  expect(numeros()).toMatchObject({ sobran: [2], vos: 1 }) // la cortada se va; la 3, que destildó, no
})
it('un grupo de 4 ya sumado que se parte en dos: lo que iba por una que ya no es su par sale de la lista, y los números cierran', () => {
  buscar(grupo(1, [1, 2, 3, 4])); sumar()
  expect(numeros()).toMatchObject({ yaCuentan: 3, papelera: [2, 3, 4] })
  buscar(grupo(1, [1, 2]), grupo(3, [3, 4]))
  expect(paraAplicar(db, changes).map((p) => p.fileId)).toEqual([2])
  expect(numeros()).toEqual({ sobran: [2, 4], yaCuentan: 2, papelera: [2, 4], vos: 0 }) // la 4 va por la 3, que es la suya
  expect(ordenarTodo()).toEqual([[2, 1], [4, 3]])
})
it('buscar en una sola carpeta no saca lo sumado de las demás', () => {
  buscar(grupo(1, [1, 2]), grupo(3, [3, 4])); sumar(); guardarRepetidos(db, [grupo(1, [1, 2])], true)
  expect(paraAplicar(db, changes).map((p) => p.fileId)).toEqual([2, 4])
})
it('si cambia el archivo por el que otro se iba, espera a la persona; si lo escribió PAILA, no', () => {
  buscar(grupo(1, [1, 2])); decir(db, alElegir(g0(), 2)); sumar()
  db.exec('UPDATE files SET size = 1100 WHERE id = 2'); reestamparDicho(db, 2, { size: 1000, mtime: 1000 })
  expect(g0() ?? { van: [] }).toMatchObject({ van: [] }) // sin buscar de nuevo, el grupo no se muestra
  buscar(grupo(1, [1, 2]))
  expect(numeros()).toMatchObject({ sobran: [1], papelera: [1], vos: 0 })
  db.exec('UPDATE files SET size = 500 WHERE id = 2'); buscar(grupo(1, [1, 2]))
  db.exec('UPDATE files SET size = 600 WHERE id = 2'); reestamparDicho(db, 2, { size: 500, mtime: 1000 }); buscar(grupo(1, [1, 2])) // y que PAILA le ponga un tag después no la da por buena
  expect(numeros()).toEqual({ sobran: [], yaCuentan: 0, papelera: [], vos: 1 })
  expect(paraAplicar(db, changes)).toEqual([])
})
it('la nueva parte el grupo en dos (el tema de un disco y dos sueltas): nada se cuenta dos veces y los números cierran (visto en la app, 27/12)', () => {
  const partido = () => buscar(grupo(2, [2, 3]), grupo(1, [1, 2], 'probable'))
  buscar(grupo(1, [1, 2])); decir(db, alElegir(g0(), 1)); expect(ordenarTodo()).toEqual([[2, 1]]); partido()
  expect(numeros()).toEqual({ sobran: [2], yaCuentan: 1, papelera: [2], vos: 1 })
  expect(g0()).toMatchObject({ keep: null, decidir: true, nuevas: [3] }) // la 2 ya se va por la 1: no puede ser la que se queda acá
  expect(ordenarTodo()).toEqual([[2, 1]])
  decir(db, alElegir(g0(), 3)) // y si te quedás con la nueva, la 2 va una vez
  expect(numeros().sobran).toEqual([2])
  // sin haber elegido nada, lo mismo
  decir(db, [[1, null], [2, null], [3, null]]); buscar(grupo(1, [1, 2])); expect(ordenarTodo()).toEqual([[2, 1]]); partido()
  expect(numeros()).toEqual({ sobran: [2], yaCuentan: 1, papelera: [2], vos: 1 })
})
it('si cambiás lo que ya estaba en la lista, Aplicar no manda la que ahora se queda', () => {
  buscar(grupo(1, [1, 2, 3])); sumar()
  expect(paraAplicar(db, changes).map((p) => p.fileId)).toEqual([2, 3])
  decir(db, alElegir(g0(), 2))
  expect(paraAplicar(db, changes)).toEqual([])
  expect(numeros()).toEqual({ sobran: [1, 3], yaCuentan: 2, papelera: [1, 3], vos: 0 })
  decir(db, alTildar(g0(), 2, new Set([1, 3]), 3, false)); sumar()
  expect(paraAplicar(db, changes).map((p) => p.fileId)).toEqual([1])
})
it('confirmar la que PAILA recomendaba es elegirla: si después recomienda otra, vale la tuya', () => {
  buscar(grupo(1, [1, 2])); decir(db, alElegir(g0(), 1)); buscar(grupo(2, [1, 2]))
  expect(numeros()).toEqual({ sobran: [2], yaCuentan: 1, papelera: [2], vos: 0 })
  expect(ordenarTodo()).toEqual([[2, 1]])
})
it('sin elegir nada, vale lo que PAILA recomienda hoy; y «Para mirar» que ahora es idéntico arranca tildado', () => {
  buscar(grupo(1, [1, 2], 'probable'))
  expect(numeros()).toEqual({ sobran: [], yaCuentan: 0, papelera: [], vos: 1 })
  buscar(grupo(2, [1, 2]))
  expect(numeros()).toEqual({ sobran: [1], yaCuentan: 1, papelera: [1], vos: 0 })
})

describe('«Decidir después»', () => {
  it('se recuerda en la base, sale de la lista si estaba, y Ordenar todo no lo vuelve a sumar', () => {
    buscar(grupo(1, [1, 2]), grupo(3, [3, 4]))
    expect(ordenarTodo()).toEqual([[2, 1], [4, 3]])
    decidirDespues(db, [1, 2], true)
    expect(ordenarTodo()).toEqual([[4, 3]])
    expect(numeros()).toEqual({ sobran: [4], yaCuentan: 1, papelera: [4], vos: 1 })
    db.close(); db = openDb(path.join(dir, 'paila.db')); changes = new Changes(db, () => null, 'x', path.join(dir, 'r')) // cerrar y abrir PAILA
    buscar(grupo(1, [1, 2]), grupo(3, [3, 4])) // y buscar de nuevo
    expect(ordenarTodo()).toEqual([[4, 3]])
    decidirDespues(db, [1, 2], false)
    expect(numeros()).toEqual({ sobran: [2, 4], yaCuentan: 2, papelera: [2, 4], vos: 0 })
  })

  it('no pierde cuál habías elegido, y sumar lo demás no lo suma', () => {
    buscar(grupo(1, [1, 2]), grupo(3, [3, 4])); decir(db, alElegir(g0(), 2)); decidirDespues(db, [1, 2], true)
    expect(eleccionDe(repetidosAlDia(db)!.grupos)).toMatchObject({ keep: new Map([[0, 2], [1, 3]]), skip: new Set([0]) })
    sumar()
    expect(paraAplicar(db, changes).map((p) => p.fileId)).toEqual([4])
    decidirDespues(db, [1, 2], false)
    expect(numeros()).toMatchObject({ sobran: [1, 4], papelera: [1, 4], vos: 0 })
  })

  it('«Para mirar» espera en «después» hasta que elijas una', () => {
    buscar(grupo(null, [1, 2], 'probable'))
    expect(eleccionDe([g0()])).toMatchObject({ keep: new Map(), skip: new Set([0]) })
    decir(db, alElegir(g0(), 1))
    expect(eleccionDe([g0()])).toMatchObject({ keep: new Map([[0, 1]]), skip: new Set() })
    expect(numeros()).toEqual({ sobran: [2], yaCuentan: 0, papelera: [], vos: 1 })
  })

  it('contestarlo en Ordenar todo es decirlo: queda igual que si lo hubiera elegido en Duplicados', () => {
    buscar(grupo(1, [1, 2])); decir(db, alElegir(g0(), 1)); decidirDespues(db, [1, 2], true)
    decidir({ db, changes, organizer: new Organizer(db, () => null) }, 'par|1,2', { quedaId: 2 }, false)
    expect([...loDicho(db)].map(([id, d]) => [id, d.que, d.por, d.despues])).toEqual([[1, 'va', 2, undefined], [2, 'queda', undefined, undefined]])
    expect(numeros()).toEqual({ sobran: [1], yaCuentan: 1, papelera: [1], vos: 0 })
  })
})
