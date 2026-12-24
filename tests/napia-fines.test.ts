// Cómo terminó cada lista de NAPIA llega a PAILA aunque PAILA esté cerrada y terminen varias (24/12: quedaba solo la última y no se anotaba
// qué faltó de las otras). Las dos puntas de verdad: apps/napia/electron/enlace.ts escribe y apps/paila/electron/enlacenapia.ts lee, en
// una carpeta temporal. Que PAILA no pierda un fin con la base ocupada es aparte (tests/napia-fin.test.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RunStatus } from '@paila/shared/napia'
import { tomar } from './archivo-tomado'

const mundo = vi.hoisted(() => ({ dir: '', avisos: [] as string[], alSalir: [] as (() => void)[] }))
vi.mock('electron', () => ({
  app: { getPath: () => mundo.dir, once: (_e: string, f: () => void) => { mundo.alSalir.push(f) } },
  BrowserWindow: { getAllWindows: () => [] },
  Notification: class { static isSupported = () => true; constructor(private o: { title: string }) {} on() {} show() { mundo.avisos.push(this.o.title) } },
}))
const { enlazarConPaila } = await import('../apps/napia/electron/enlace')
const { vigilarNapia } = await import('../apps/paila/electron/enlacenapia')
const { MAX_FINES, finesDe, leerEnlace } = await import('@paila/core/sockseek/enlace')
const { openDb } = await import('@paila/core/db')
const { Jobs } = await import('@paila/core/jobs')

const ST = { running: false, listName: null, tracks: [], problem: null, counts: { espera: 0, buscando: 0, bajando: 0, bajado: 0, yaEstaba: 0, noEncontrado: 0, fallo: 0, cancelado: 0 } } as unknown as RunStatus
const abrirNapia = () => enlazarConPaila(() => ({ st: ST, enEspera: 0, carpeta: null }), () => null)
const cerrarNapia = () => { for (const f of mundo.alSalir.splice(0)) f() }
const fin = (lista: string, ...faltan: string[]) => ({ lista, bajados: 1, cortada: false, noConseguidos: faltan.map((title) => ({ artist: 'A', title })) })
const enElDisco = () => finesDe(leerEnlace([mundo.dir])).map((f) => f.lista)

let db: ReturnType<typeof openDb>, visto: string | null
/** PAILA abierta un rato; después se cierra. */
function pailaAbierta(ms: number) {
  const parar = vigilarNapia({ jobs: new Jobs(() => {}), db, carpetasNapia: () => [mundo.dir], raices: () => [], cambiarBandeja: () => {}, cambioLista: () => {}, setting: (k) => (/visto/.test(k) ? visto : null), setSetting: (_k, v) => { visto = v } })
  vi.advanceTimersByTime(ms); parar()
}
const anotados = () => db.prepare("SELECT title FROM wanted WHERE note LIKE 'no_soulseek:%' ORDER BY id").all().map((r) => r.title)

beforeEach(() => {
  vi.useFakeTimers(); visto = null; mundo.avisos = []
  mundo.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-fines-')); db = openDb(path.join(mundo.dir, 'paila.db'))
  for (const t of ['Uno', 'Dos', 'Tres']) db.prepare("INSERT INTO wanted (artist, title, status, reason, added_at, updated_at) VALUES ('A', ?, 'pedido', 'falta', '', '')").run(t)
})
afterEach(() => { cerrarNapia(); vi.restoreAllMocks(); vi.useRealTimers(); db.close(); fs.rmSync(mundo.dir, { recursive: true, force: true }) })

it('con PAILA cerrada terminan dos seguidas, NAPIA se cierra, se abre y termina otra: PAILA anota lo que faltó de las tres, en orden y una vez', () => {
  let n = abrirNapia()
  n.termino(fin('Primera', 'Uno')); n.termino(fin('Segunda', 'Dos'))
  cerrarNapia() // en el mismo instante: no espera a los 2 s
  n = abrirNapia(); vi.advanceTimersByTime(10_000)
  n.termino(fin('Tercera', 'Tres'))
  pailaAbierta(12_000)
  expect(anotados()).toEqual(['Uno', 'Dos', 'Tres'])
  expect(mundo.avisos).toEqual(['NAPIA terminó «Primera»', 'NAPIA terminó «Segunda»', 'NAPIA terminó «Tercera»'])
  pailaAbierta(12_000) // PAILA de nuevo: ya las vio
  expect(mundo.avisos).toHaveLength(3)
})

it('si al abrir NAPIA el archivo está tomado, no lo pisa: los fines de antes siguen ahí y se suma el nuevo', () => {
  abrirNapia().termino(fin('Primera', 'Uno')); cerrarNapia()
  const soltar = tomar((x) => x.endsWith('para-paila.json')), n = abrirNapia()
  vi.advanceTimersByTime(4000); n.termino(fin('Segunda', 'Dos'))
  soltar()
  expect(enElDisco()).toEqual(['Primera'])
  vi.advanceTimersByTime(2000)
  expect(enElDisco()).toEqual(['Primera', 'Segunda'])
})

it('guarda hasta 30, los últimos; un archivo de una NAPIA vieja (sin los de antes) se lee igual', () => {
  const n = abrirNapia()
  for (let i = 1; i <= MAX_FINES + 5; i++) n.termino(fin(`L${i}`))
  expect([enElDisco().length, enElDisco()[0], enElDisco().at(-1)]).toEqual([MAX_FINES, 'L6', `L${MAX_FINES + 5}`])
  cerrarNapia()
  fs.writeFileSync(path.join(mundo.dir, 'para-paila.json'), JSON.stringify({ hora: 1, corriendo: false, fin: { ...fin('Vieja', 'Uno'), hora: 5 } }))
  pailaAbierta(6000)
  expect([mundo.avisos, visto]).toEqual([['NAPIA terminó «Vieja»'], '5'])
})
