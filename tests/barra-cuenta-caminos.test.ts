// Después de aplicar, CADA renglón que se mandó termina en un resultado con nombre (core/lista-vista.ts, `Cuenta`), por todos los
// caminos: cancelar, «Borrar definitivo», un tema con dato y mover, papelera y mover del mismo archivo, el archivo que tiene tomado
// otro programa, reintentar, reintentar y cancelar, la lista que cambió, aplicar una parte, un mover que ya no corresponde, lo que no
// es música (Espacio). En todos: la suma de los resultados es lo que se mandó, y `sinExplicar` es 0. Si un camino nuevo saca un
// renglón de la lista sin decir por qué, acá aparece. Con archivos de verdad y el Aplicar de la app (los caminos son los de la
// revisión de E206/1.1.15). Los textos de la barra y de Ordenar: los arman las mismas funciones que usan las pantallas.
import fs from 'node:fs'
import { spawn, type ChildProcess } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { paraAplicar } from '@paila/core/aplicar'
import { aplicarYBorrar } from '@paila/core/aplicar-borrar'
import { guardarRegla } from '@paila/core/estado-dejar'
import { proponerMover, proponerPapelera } from '@paila/core/propuestas'
import { proponerLimpieza } from '@paila/core/propuestas-rutas'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { enCadaIdioma } from '@paila/shared/idioma'
import { RESULTADOS_DE_APLICAR, type CuentaDeAplicar, type PendingChange } from '@paila/shared/types'
import { avisosDeAplicar, loQueAplicaLaBarra, vistosDe } from '../apps/paila/ui/src/aplicarOpciones'
import { trasAplicarOrdenar } from '../apps/paila/ui/src/ordenarAplicar'
import { bloquearEnMac } from './archivo-tomado'
import { armar, REGLA, TEMAS, type Bib } from './deshacer-borrado-base'

let b: Bib | null = null
const trabas: ChildProcess[] = [], bloqueos: (() => void)[] = []
const cerrar = () => { b?.cerrar(); b = null }
afterEach(() => { for (const t of trabas.splice(0)) t.kill(); for (const f of bloqueos.splice(0)) f(); cerrar() })

type Resultado = Awaited<ReturnType<typeof aplicarYBorrar>>
/** Lo que no es cero de la cuenta, y que cierra: los resultados suman lo que se mandó y ninguno quedó sin explicar. */
function cuenta(r: Resultado, mandados: number): Partial<CuentaDeAplicar> {
  const c = r.cuenta!
  expect(RESULTADOS_DE_APLICAR.reduce((n, k) => n + c[k], 0), 'los resultados suman lo pedido').toBe(c.pedidos)
  expect(c.pedidos, 'lo pedido es lo que se mandó').toBe(mandados)
  expect(c.sinExplicar, 'ningún renglón sin explicar').toBe(0)
  // «aplicados» son renglones; `applied` es lo que suman las partes: tienen que ser lo mismo
  expect(c.aplicados).toBe(r.applied)
  return Object.fromEntries(Object.entries(c).filter(([k, v]) => v && k !== 'pedidos'))
}

async function escena() {
  const x = await armar({ temas: TEMAS }); b = x
  const db = x.lib.db
  const elegir = (tema: string, campo: 'genre' | 'title', valor: string) => { x.changes.stage([x.id(tema)], campo, valor); sumadoAMano(db, { cambios: x.changes.armados }) }
  const papelera = () => { proponerPapelera(db, [{ id: x.id('uno (1).mp3'), kept: x.id('Descargas/uno.mp3') }], 'Duplicados'); sumadoAMano(db, { papelera: [x.id('uno (1).mp3')] }) } // idioma-ok: el motivo de la tanda
  const moverTodo = () => sumadoAMano(db, { mover: db.prepare("SELECT file_id AS f FROM propuestas WHERE tipo = 'mover'").all().map((r) => (r as { f: number }).f) })
  const mover = () => { x.mover(); moverTodo() }
  const lista = () => paraAplicar(db, x.changes)
  const aplicar = (ps: PendingChange[], mas: object = {}) => aplicarYBorrar(x.deps, x.roots, { vistos: vistosDe(ps), ...mas })
  return { x, db, elegir, papelera, mover, moverTodo, lista, aplicar }
}
/** Toma un archivo como lo tiene un reproductor: los demás pueden leerlo, no moverlo ni escribirlo. Devuelve cómo soltarlo. */
async function tomar(archivo: string) {
  if (process.platform === 'darwin') { const f = bloquearEnMac(archivo); bloqueos.push(f); return async () => f() }
  const p = spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${archivo.replace(/'/g, "''")}','Open','Read','Read'); 'ok'; Start-Sleep 120`], { windowsHide: true })
  trabas.push(p)
  await new Promise<void>((ok, no) => { p.stdout!.setEncoding('utf8').on('data', (d: string) => { if (d.includes('ok')) ok() }); p.on('exit', () => no(new Error('no se pudo tomar el archivo'))) })
  return () => new Promise<void>((ok) => { p.once('exit', () => ok()); p.kill() })
}

describe('cada renglón que se manda a aplicar termina en un resultado con nombre', () => {
  it('cancelar, con y sin «Borrar definitivo»: lo que no se llegó a tocar es «sin tocar», y la cuenta no sale', async () => {
    for (const borrar of [false, true]) {
      const e = await escena(); e.papelera(); e.elegir('uno (1).mp3', 'genre', 'Cumbia'); e.elegir('tres.mp3', 'title', 'Tres (bien)'); e.elegir('Descargas/dos.mp3', 'genre', 'Folklore')
      const van = loQueAplicaLaBarra(e.lista()), r = await e.aplicar(van, { isCancelled: () => e.x.enPapelera() > 0, borrar })
      // se cancela apenas el repetido llegó a la papelera; el dato del que se fue sale con él
      expect(cuenta(r, van.length)).toEqual({ aplicados: 1, conSuTema: 1, sinTocar: 2 })
      cerrar()
    }
  }, 120_000)

  it('un tema con dato y mover, papelera y mover del mismo archivo, y todo junto sin fallas: todo aplicado y sin cuenta', async () => {
    let e = await escena(); e.mover(); e.elegir('tres.mp3', 'title', 'Tres (bien)'); e.elegir('tres.mp3', 'genre', 'Pop'); e.elegir('Descargas/dos.mp3', 'genre', 'Folklore')
    let van = loQueAplicaLaBarra(e.lista()), r = await e.aplicar(van)
    const c = cuenta(r, van.length)
    // el título nuevo cambia adónde va «tres»: ese mover no se hace acá (va a otro lugar que el que se vio) y queda con su motivo
    expect(c.fallaron ?? 0).toBeLessThanOrEqual(1)
    expect((c.aplicados ?? 0) + (c.fallaron ?? 0)).toBe(van.length)
    cerrar()
    e = await escena(); e.mover(); e.papelera(); e.elegir('uno (1).mp3', 'genre', 'Cumbia')
    van = loQueAplicaLaBarra(e.lista()); r = await e.aplicar(van)
    // el que fue a la papelera tenía además un mover y un género: los dos salieron con él. Y el mover de la copia que se queda
    // no se hace (sin el repetido al lado ya no va al lugar que se vio): queda en la lista con el lugar nuevo, sin marca de falla
    expect(cuenta(r, van.length)).toEqual({ aplicados: van.length - 3, fallaron: 1, conSuTema: 2 })
    expect(e.lista().map((p) => [p.field, !!p.error])).toEqual([['mover', false]])
    expect(avisosDeAplicar(r).cuenta).toMatch(/2 ya no hacían falta porque su tema fue a la papelera\.$/)
    cerrar()
    e = await escena(); e.mover(); e.elegir('Descargas/dos.mp3', 'genre', 'Folklore')
    van = loQueAplicaLaBarra(e.lista()); r = await e.aplicar(van)
    expect(cuenta(r, van.length)).toEqual({ aplicados: van.length })
    expect(avisosDeAplicar(r).cuenta).toBe('')
    expect(trasAplicarOrdenar(r)).toEqual({ msg: null, carteles: [] })
  }, 180_000)

  it('el tema que tiene tomado otro programa, reintentar, y reintentar cancelando: lo cancelado no saca ningún cartel', async () => {
    const e = await escena(); e.elegir('tres.mp3', 'title', 'Tres (bien)'); e.elegir('tres.mp3', 'genre', 'Pop'); e.elegir('Descargas/dos.mp3', 'genre', 'Folklore')
    const soltar = await tomar(e.x.M('Otros/tres.mp3'))
    const van = loQueAplicaLaBarra(e.lista()), r = await e.aplicar(van)
    // una falla por tema abajo, dos renglones que fallaron: ahí sí hace falta la cuenta
    expect(cuenta(r, 3)).toEqual({ aplicados: 1, fallaron: 2 })
    expect(r.failed).toHaveLength(1)
    expect(avisosDeAplicar(r).cuenta).toBe('De los 3 que había para aplicar: 1 aplicado, 2 no se pudieron.')
    expect(trasAplicarOrdenar(r).msg).toMatch(/^2 cambios quedaron marcados/)
    // reintentar y cancelar antes de llegar: los dos siguen con el motivo de la vez anterior, pero esta vez no falló nada
    let malos = e.lista().filter((p) => p.error)
    expect(malos).toHaveLength(2)
    const cancelado = await e.aplicar(malos, { isCancelled: () => true })
    expect(cuenta(cancelado, 2)).toEqual({ sinTocar: 2 })
    expect(avisosDeAplicar(cancelado).cuenta).toBe('')
    expect(trasAplicarOrdenar(cancelado)).toEqual({ msg: null, carteles: [] })
    // ya suelto, reintentar de verdad: se aplican y no hay nada que explicar
    await soltar()
    malos = e.lista().filter((p) => p.error)
    const bien = await e.aplicar(malos)
    expect(cuenta(bien, 2)).toEqual({ aplicados: 2 })
    expect(avisosDeAplicar(bien).cuenta).toBe('')
  }, 180_000)

  it('la lista cambió mientras se miraba: «De los N» es el N de la barra, y lo que cambió se dice una sola vez', async () => {
    const e = await escena(); e.papelera(); e.elegir('uno (1).mp3', 'genre', 'Cumbia'); e.elegir('tres.mp3', 'title', 'Tres (bien)'); e.elegir('Descargas/dos.mp3', 'genre', 'Folklore')
    const van = loQueAplicaLaBarra(e.lista())
    expect(van).toHaveLength(4)
    e.elegir('Descargas/dos.mp3', 'genre', 'Jazz') // otro valor que el que la barra mostró
    const r = await e.aplicar(van)
    expect(cuenta(r, 4)).toEqual({ aplicados: 2, cambiaron: 1, conSuTema: 1 })
    const a = avisosDeAplicar(r)
    expect(a.cuenta).toBe('De los 4 que había para aplicar: 2 aplicados, 1 cambió desde que lo miraste y no se tocó, 1 ya no hacía falta porque su tema fue a la papelera.')
    expect(a.cambiaron).toBe('')
    expect(trasAplicarOrdenar(r).carteles.map((c) => c.texto)).toEqual([a.cuenta])
    // sin nada más que explicar, lo que cambió se dice con el cartel de siempre
    const e2 = await escena(); e2.elegir('tres.mp3', 'title', 'Tres (bien)'); e2.elegir('Descargas/dos.mp3', 'genre', 'Folklore')
    const van2 = loQueAplicaLaBarra(e2.lista())
    e2.x.changes.discard([van2.find((p) => p.field === 'title')!.id]) // uno que ya no está
    const r2 = await e2.aplicar(van2)
    expect(cuenta(r2, 2)).toEqual({ aplicados: 1, cambiaron: 1 })
    expect(avisosDeAplicar(r2).cuenta).toBe('')
    expect(avisosDeAplicar(r2).cambiaron).not.toBe('')
  }, 180_000)

  it('aplicar solo una parte, y después el resto', async () => {
    const e = await escena(); e.papelera(); e.elegir('uno (1).mp3', 'genre', 'Cumbia'); e.elegir('tres.mp3', 'title', 'Tres (bien)'); e.elegir('tres.mp3', 'genre', 'Pop'); e.elegir('Descargas/dos.mp3', 'genre', 'Folklore')
    const generos = loQueAplicaLaBarra(e.lista()).filter((p) => p.field === 'genre')
    expect(cuenta(await e.aplicar(generos), 3)).toEqual({ aplicados: 3 })
    const resto = loQueAplicaLaBarra(e.lista())
    expect(cuenta(await e.aplicar(resto), 2)).toEqual({ aplicados: 2 })
  }, 120_000)

  it('un mover que ya no corresponde no se cuenta dos veces ni se dice con un motivo que no es', async () => {
    const e = await escena()
    e.mover(); await e.aplicar(loQueAplicaLaBarra(e.lista())) // todo a su lugar con la regla de siempre
    const otra = { rule: '%artista% - %titulo%', dest: 'Otra' }
    guardarRegla(e.db, otra)
    proponerMover(e.db, e.x.organizer.plan(otra, true).moves)
    e.moverTodo()
    e.elegir('Dos.mp3', 'genre', 'Folklore')
    const van = loQueAplicaLaBarra(e.lista()), movers = van.filter((p) => p.field === 'mover').length
    expect(movers).toBeGreaterThan(1)
    guardarRegla(e.db, REGLA) // vuelve la regla de antes: con esa ya están todos en su lugar
    const r = await e.aplicar(van)
    expect(cuenta(r, van.length)).toEqual({ aplicados: 1, yaNoVan: movers })
    expect(e.lista()).toEqual([])
    // abajo, una falla por cada mover, con su motivo; arriba, la cuenta los nombra igual y una sola vez
    expect(r.failed.map((f) => f.error)).toEqual(Array(movers).fill('Con los nombres de ahora ya no se mueve: revisalo de nuevo en «Ordenar todo»'))
    const a = avisosDeAplicar(r)
    expect(a.cuenta).toBe(`De los ${van.length} que había para aplicar: 1 aplicado, ${movers} ya no se mueven con los nombres de ahora.`)
    expect(a.cuenta).not.toMatch(/papelera|hacía/)
    // Ordenar no dice que quedaron marcados en la lista: la lista está vacía
    const o = trasAplicarOrdenar(r)
    expect(o.msg).toBeNull()
    expect(o.carteles.map((c) => c.texto)).toEqual([a.cuenta])
  }, 120_000)

  it('lo que no es música (Espacio) entra en la cuenta: uno que ya no está en el disco falla, los demás se aplican', async () => {
    const x = await armar({ temas: TEMAS, sueltos: [['Descargas/leeme.txt', 'hola'], ['Descargas/Thumbs.db', 'x'], ['Otros/nota.nfo', 'y']] }); b = x
    const db = x.lib.db
    proponerLimpieza(db, [{ rootId: x.rootId, rel: 'Descargas/leeme.txt' }, { rootId: x.rootId, rel: 'Descargas/Thumbs.db' }, { rootId: x.rootId, rel: 'Otros/nota.nfo' }], x.rootPath, () => null)
    proponerPapelera(db, [{ id: x.id('uno (1).mp3'), kept: x.id('Descargas/uno.mp3') }], 'Duplicados'); sumadoAMano(db, { papelera: [x.id('uno (1).mp3')] }) // idioma-ok: el motivo de la tanda
    fs.rmSync(x.M('Otros/nota.nfo'))
    const van = loQueAplicaLaBarra(paraAplicar(db, x.changes))
    const rutas = van.filter((p) => p.field === 'limpieza').length
    expect(rutas).toBeGreaterThan(0)
    const r = await aplicarYBorrar(x.deps, x.roots, { vistos: vistosDe(van) })
    expect(cuenta(r, van.length)).toEqual({ aplicados: van.length - 1, fallaron: 1 })
  }, 120_000)
})

describe('el texto de la cuenta, en los dos idiomas', () => {
  const todo: CuentaDeAplicar = { pedidos: 17, aplicados: 2, fallaron: 1, yaNoVan: 2, cambiaron: 1, destildados: 2, sinTocar: 3, conSuTema: 1, yaEstaban: 2, sobraron: 0, sinExplicar: 3 }
  const r = { batchId: null, applied: 2, failed: [], cuenta: todo }
  it('nombra cada resultado una vez, en el idioma de la app', () => {
    const { es, en } = enCadaIdioma(() => avisosDeAplicar(r).cuenta)
    expect(es).toBe('De los 17 que había para aplicar: 2 aplicados, 1 no se pudo, 2 ya no se mueven con los nombres de ahora, 1 cambió desde que lo miraste y no se tocó, 2 están sin tildar, 3 quedaron sin tocar, 1 ya no hacía falta porque su tema fue a la papelera, 2 ya estaban en su lugar, 3 quedaron sin un resultado claro (mirá la lista).')
    expect(en).toBe("Of the 17 there were to apply: 2 applied, 1 couldn't be applied, 2 no longer move with the names they have now, 1 changed since you looked at it and was left alone, 2 are unticked, 3 left untouched, 1 was no longer needed because its track went to the trash, 2 were already in place, 3 ended without a clear result (check the list).")
    // y Ordenar muestra ese mismo texto, no uno propio
    expect(enCadaIdioma(() => trasAplicarOrdenar(r).carteles.map((c) => c.texto))).toEqual({ es: [es], en: [en] })
  })
})
