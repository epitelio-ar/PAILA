// La huella de cada renglón de la lista y la comparación «lo que se vio contra lo que hay» (core/lista-vista.ts; revisión de la junta,
// N1 y N2). Sin audio: la base se arma con SQL. Con archivos y la barra apretada: tests/lista-vista-archivos.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { Changes } from '@paila/core/changes'
import { aplicarTodo, descartarVistos, paraAplicar, type AplicarDeps } from '@paila/core/aplicar'
import { exigirVistos, loQueSigue, T } from '@paila/core/lista-vista'
import { leerRevision } from '@paila/core/revision'
import { armarRepetidos, cerrarArmado } from '@paila/core/revision-armar'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { proponerMover, proponerPapelera, sacarPropuestas } from '@paila/core/propuestas'
import { guardarRepetidos } from '@paila/core/repetidos-guardados'
import type { DupGroup, DupItem } from '@paila/shared/types'
import { vistosDe } from '../apps/paila/ui/src/aplicarOpciones'
import { vistosDeOrdenar } from '../apps/paila/ui/src/ordenarAplicar'

const TEMAS = ['A/uno.mp3', 'B/uno.mp3', 'A/dos.mp3', 'B/dos.mp3', 'C/tres.mp3']
const abiertas: { db: Db; dir: string }[] = []
afterEach(() => { for (const a of abiertas.splice(0)) { a.db.close(); fs.rmSync(a.dir, { recursive: true, force: true }) } })
const leer = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')

function base() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-lista-vista-'))
  const db = openDb(path.join(dir, 'paila.db'))
  abiertas.push({ db, dir })
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'PRUEBA', '', '2026-01-01T00:00:00.000Z')")
  db.exec("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '2026-01-01T00:00:00.000Z')")
  const poner = db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, codec, artist, title) VALUES (1, ?, 1000, 1000, 'musica', 'mp3', 'mp3', 'Artista', ?)")
  const id: Record<string, number> = {}
  for (const rel of TEMAS) id[rel] = Number(poner.run(rel, path.posix.basename(rel, '.mp3')).lastInsertRowid)
  const changes = new Changes(db, () => null, 'ffmpeg-que-no-se-usa', path.join(dir, 'resguardo'))
  const lista = () => paraAplicar(db, changes)
  // un Aplicar que no puede tocar nada: si llegara a mandar algo a la papelera o a mover, estas herramientas que no existen lo delatan
  const deps = { db, changes, trash: null, organizer: null } as unknown as AplicarDeps
  return { db, id, changes, lista, deps }
}

describe('la huella de cada renglón', () => {
  it('todo renglón de la lista la lleva; no cambia al releer, y cambia si cambia lo que dice', () => {
    const x = base()
    proponerPapelera(x.db, [{ id: x.id['B/uno.mp3'], kept: x.id['A/uno.mp3'] }], 'Duplicados')
    proponerMover(x.db, [{ fileId: x.id['C/tres.mp3'], rootId: 1, from: 'C/tres.mp3', to: 'Biblioteca/tres.mp3' } as never])
    x.changes.stage([x.id['A/dos.mp3']], 'genre', 'Cumbia')
    x.db.prepare("INSERT INTO propuestas_rutas (tipo, root_id, rel, dato, size, mtime, error, creada) VALUES ('limpieza', 1, 'A/nota.txt', '{}', 1, 1, NULL, '2026-12-01T10:00:00.000Z')").run()
    const a = x.lista()
    expect(a.map((p) => p.field).sort()).toEqual(['genre', 'limpieza', 'mover', 'papelera'])
    expect(a.every((p) => typeof p.huella === 'string' && p.huella.length === 16)).toBe(true)
    expect(new Set(a.map((p) => p.huella)).size).toBe(4)
    expect(x.lista().map((p) => p.huella)).toEqual(a.map((p) => p.huella))
    // otro valor para el mismo dato, otro lugar para el mismo tema, otra copia que se queda: ya no es lo que se vio
    x.changes.stageMany([{ id: x.id['A/dos.mp3'], field: 'genre', value: 'Latin' }])
    proponerMover(x.db, [{ fileId: x.id['C/tres.mp3'], rootId: 1, from: 'C/tres.mp3', to: 'Rock/tres.mp3' } as never])
    x.db.prepare("UPDATE propuestas SET dato = json_set(dato, '$.kept', ?) WHERE tipo = 'papelera'").run(x.id['A/dos.mp3'])
    const de = (l: ReturnType<typeof x.lista>, campo: string) => l.find((p) => p.field === campo)!.huella
    const hoy = x.lista()
    for (const campo of ['genre', 'mover', 'papelera']) expect(de(hoy, campo), campo).not.toBe(de(a, campo))
    expect(de(hoy, 'limpieza')).toBe(de(a, 'limpieza'))
    // una falla anotada no la cambia: «Probar de nuevo» manda el mismo renglón
    x.db.prepare("UPDATE propuestas SET error = 'estaba en uso' WHERE tipo = 'mover'").run()
    expect(de(x.lista(), 'mover')).toBe(de(hoy, 'mover'))
  })

  it('una tapa con otra imagen es otro renglón, aunque en la lista las dos digan «tapa nueva»', () => {
    const x = base()
    const poner = (ref: string) => x.db.prepare("INSERT INTO pending_changes (file_id, field, before, after, created_at) VALUES (?, 'cover', NULL, ?, '2026-12-01T10:00:00.000Z') ON CONFLICT (file_id, field) DO UPDATE SET after = excluded.after").run(x.id['A/uno.mp3'], JSON.stringify({ mime: 'image/jpeg', ref }))
    poner('aaa'); const a = x.lista()[0]
    poner('bbb'); const b = x.lista()[0]
    expect([a.id, a.after]).toEqual([b.id, b.after]) // mismo número y mismo texto en pantalla
    expect(a.huella).not.toBe(b.huella)
  })

  it('Ordenar manda los mismos renglones con la misma huella que la lista de arriba', () => {
    const x = base()
    proponerPapelera(x.db, [{ id: x.id['B/uno.mp3'], kept: x.id['A/uno.mp3'] }], 'Duplicados')
    x.changes.stage([x.id['A/dos.mp3']], 'title', 'Dos')
    const rev = leerRevision(x.db, x.changes, null as never, null)
    const deOrdenar = vistosDeOrdenar(rev).sort((p, q) => p.id - q.id)
    expect(deOrdenar).toEqual(vistosDe(x.lista()).sort((p, q) => p.id - q.id))
    expect(deOrdenar).toHaveLength(2)
    expect(loQueSigue(x.lista(), deOrdenar).cambiaron).toEqual([])
  })
})

describe('lo que se vio contra lo que hay', () => {
  const hoy = [{ id: -1, huella: 'aaa' }, { id: 7, huella: 'bbb' }]
  const visto = (id: number, huella: string) => ({ id, huella, fileId: Math.abs(id), rel: `A/${Math.abs(id)}.mp3` })
  it('pasa lo que sigue igual; lo que dice otra cosa, lo que ya no está y lo que vino sin huella, no', () => {
    expect(loQueSigue(hoy, [visto(-1, 'aaa'), visto(7, 'bbb')])).toEqual({ ids: [-1, 7], cambiaron: [] })
    const r = loQueSigue(hoy, [visto(-1, 'zzz'), visto(7, 'bbb'), visto(9, 'ccc'), visto(7, '')])
    expect(r.ids).toEqual([7])
    expect(r.cambiaron.map((v) => v.id)).toEqual([-1, 9, 7])
    expect(loQueSigue([{ id: 5 }], [visto(5, '')]).ids).toEqual([]) // ninguno de los dos trae huella: no coincide (del lado seguro)
  })

  it('el número reusado con lo mismo que corre Ordenar al rearmarse: lo elegido en Organizar ya no está y su número es un repetido de Ordenar', async () => {
    const x = base()
    proponerMover(x.db, [{ fileId: x.id['C/tres.mp3'], rootId: 1, from: 'C/tres.mp3', to: 'Biblioteca/tres.mp3' } as never])
    sumadoAMano(x.db, { mover: [x.id['C/tres.mp3']] })
    const foto = x.lista() // lo que la barra tiene dibujado: «Para aplicar: 1»
    // por atrás: Ordenar se rearma (sin regla de carpetas elegida ahí, saca los «mover») y propone sola un repetido encontrado
    cerrarArmado({ db: x.db, organizer: null as never })
    const item = (rel: string): DupItem => ({ id: x.id[rel], rel, ext: 'mp3', size: 1000, kbps: 128, duration: 1, grade: 'B', kind: 'musica' } as DupItem)
    const grupo: DupGroup = { level: 'exact', label: 'exact', why: 'prueba', items: [item('A/uno.mp3'), item('B/uno.mp3')], keep: x.id['A/uno.mp3'], similarity: null, warning: null }
    guardarRepetidos(x.db, [grupo])
    armarRepetidos(x.db)
    expect(x.lista().map((p) => `${p.id} ${p.field} ${p.rel} ${p.sola ? 'sola' : 'elegido'}`)).toEqual([`${foto[0].id} papelera B/uno.mp3 sola`])
    // la barra aprieta Aplicar con su lista vieja: ese renglón no se aplica, vuelve como falla con el nombre que se vio, y no queda nada marcado
    const r = await aplicarTodo(x.deps, { vistos: vistosDe(foto) })
    expect(r).toMatchObject({ applied: 0, cambiaron: 1, tanda: null, failed: [{ fileId: x.id['C/tres.mp3'], rel: 'C/tres.mp3', error: T.cambio }] })
    expect(x.lista().map((p) => `${p.field} ${p.rel} ${p.error ?? 'sin falla'}`)).toEqual(['papelera B/uno.mp3 sin falla'])
    // y Descartar con esa lista vieja tampoco saca el repetido de Ordenar
    expect(descartarVistos(x.db, x.changes, vistosDe(foto))).toBe(1)
    expect(x.lista()).toHaveLength(1)
  })

  it('con la lista al día se descarta lo pedido y nada más', () => {
    const x = base()
    proponerPapelera(x.db, [{ id: x.id['B/uno.mp3'], kept: x.id['A/uno.mp3'] }, { id: x.id['B/dos.mp3'], kept: x.id['A/dos.mp3'] }], 'Duplicados')
    const l = x.lista()
    expect(descartarVistos(x.db, x.changes, vistosDe([l[0]]))).toBe(0)
    expect(x.lista().map((p) => p.id)).toEqual([l[1].id])
    sacarPropuestas(x.db)
  })
})

describe('sin lista no es «todo» (N2)', () => {
  it('la app exige la lista de renglones vistos para aplicar y para descartar', () => {
    for (const malo of [undefined, null, 'todo', 5, {}, [1, 2], [{ id: 1 }], [{ id: 1.5, huella: 'a' }], [null]]) expect(() => exigirVistos(malo), JSON.stringify(malo)).toThrow(T.sinLista)
    expect(exigirVistos([])).toEqual([])
    // acepta el renglón entero de la lista (así una herramienta pide la lista y la manda), y se queda solo con lo que usa
    expect(exigirVistos([{ id: -3, huella: 'abc', fileId: 9, rel: 'A/x.mp3', field: 'papelera', after: 'A la papelera' }])).toEqual([{ id: -3, huella: 'abc', fileId: 9, rel: 'A/x.mp3', field: 'papelera' }])
    const ipc = leer('apps/paila/electron/ipc/aplicar.ts')
    expect(ipc).toContain("pedido('changes:discard', (_e, vistos: unknown) => { const cambiaron = descartarVistos(db, changes, exigirVistos(vistos));")
    expect(ipc).toContain("pedido('changes:apply', (_e, pedidos: unknown, opts?: ApplyOptions) => { const vistos = exigirVistos(pedidos); return c.jobs.run('apply', T.aplicando,")
    expect(ipc).toContain('const borrar = !!opts?.borrar')
    expect(ipc).toContain('{ vistos, borrar, parte: !!opts?.parte, onProgress')
    expect(ipc).not.toMatch(/descartar\(db, changes\b/) // el «descartar todo» del núcleo no se llama desde la app
    const api = leer('packages/shared/types/api-aplicar.ts')
    expect(api).toContain('applyChanges(vistos: Visto[], opts?: ApplyOptions): Promise<ApplyResult>')
    expect(api).toContain('discardChanges(vistos: Visto[]): Promise<{ pendientes: PendingChange[]; cambiaron: number }>')
  })

  it('ninguna pantalla manda números sueltos: todas pasan por `vistosDe`', () => {
    const ui = (f: string) => leer(`apps/paila/ui/src/${f}`)
    expect(ui('ChangesBar.tsx')).toContain('const opts = opcionesAplicar(borrar, reintento)')
    expect(ui('ChangesBar.tsx')).toContain('const r = await onApply(vistosDe(ps), opts)')
    expect(ui('ChangesBar.tsx').match(/onApply\(/g)).toHaveLength(1)
    expect(ui('ChangesBar.tsx')).toContain('const descartar = (ps: PendingChange[]) => onDiscard(vistosDe(ps))')
    expect(ui('ChangesBar.tsx').match(/onDiscard\(/g)).toHaveLength(1)
    expect(ui('Ordenar.tsx')).toContain('onApply(...pedidoDeOrdenar(rev, borrar))')
    expect(ui('CopiasMejores.tsx')).toContain('onApply(vistosDe(van))') // Bandeja y Sonido: lo que muestra la ventana, y nada más
    expect(ui('ArreglarPuerta.tsx')).toContain('onApply(vistosDe(manda), { parte: true })') // una puerta: lo suyo y nada más
    expect(ui('ArreglarPuerta.tsx')).toContain('const manda = useMemo(() => (p ? loQueAplica(p) : []), [p])')
    expect(ui('ArreglarPuerta.tsx').match(/onApply\(/g)).toHaveLength(1)
    // un solo lugar llama a la app: la barra, Ordenar, la Bandeja, Sonido y las puertas pasan por el `aplicar` de App.tsx
    const llamadas = fs.readdirSync(path.join(__dirname, '..', 'apps/paila/ui/src'), { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f))
      .flatMap((f) => [...ui(f).matchAll(/window\.paila\.(applyChanges|discardChanges)\(([^)]*)\)/g)].map((m) => `${f.replace(/\\/g, '/')}: ${m[1]}(${m[2]})`))
    expect(llamadas.sort()).toEqual(['App.tsx: applyChanges(vistos, o)', 'hooks/useChanges.ts: discardChanges(vistos)'])
  })
})

describe('la lista se relee cuando Ordenar termina de rearmarse, en cualquier pantalla (N1)', () => {
  it("la app entera escucha 'ordenar:listo' (antes, solo la pantalla Ordenar)", () => {
    const h = leer('apps/paila/ui/src/hooks/useChanges.ts')
    expect(h).toContain("useEffect(() => window.paila.onRevisionLista(() => { void loadChanges('proponer') }), [loadChanges])")
    expect(leer('apps/paila/electron/preload-ordenar.ts')).toContain("ipc.on('ordenar:listo', l)")
    // Ordenar ya no lo escucha por su cuenta (se enteraba dos veces): relee con el aviso de la lista de arriba
    expect(leer('apps/paila/ui/src/Ordenar.tsx')).not.toContain('onRevisionLista')
    expect(leer('apps/paila/ui/src/Ordenar.tsx')).toContain('useAlCambiarCambios(() => {')
  })
})
