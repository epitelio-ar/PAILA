// Cómo terminó cada lista de NAPIA llega a PAILA aunque PAILA esté cerrada y terminen varias (24/12: quedaba solo la última y no se anotaba
// qué faltó de las otras). Las dos puntas de verdad: apps/napia/electron/enlace.ts escribe y apps/paila/electron/enlacenapia.ts lee, en
// una carpeta temporal. Que PAILA no pierda un fin con la base ocupada es aparte (tests/napia-fin.test.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { EntradaHistorial, NapiaList, RunStatus, TrackProgress } from '@paila/shared/napia'
import { tomar, tomarAlGuardar } from './archivo-tomado'

const mundo = vi.hoisted(() => ({ dir: '', avisos: [] as string[], alSalir: [] as (() => void)[] }))
vi.mock('electron', () => ({
  app: { getPath: () => mundo.dir, once: (_e: string, f: () => void) => { mundo.alSalir.push(f) } },
  BrowserWindow: { getAllWindows: () => [] },
  Notification: class { static isSupported = () => true; constructor(private o: { title: string; body: string }) {} on() {} show() { mundo.avisos.push(`${this.o.title}: ${this.o.body}`) } },
}))
const { enlazarConPaila } = await import('../apps/napia/electron/enlace')
const { vigilarNapia } = await import('../apps/paila/electron/enlacenapia')
const { estadoDe } = await import('../apps/paila/electron/ipc/sonido')
const { MAX_FINES, finesDe, leerEnlace } = await import('@paila/core/sockseek/enlace')
const { contarFines, finDe } = await import('@paila/core/sockseek/fines')
const { Tanda, entradaDe, resumir, sumarAlHistorial } = await import('@paila/core/sockseek/tanda')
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
  const parar = vigilarNapia({ jobs: new Jobs(() => {}), db, carpetasNapia: () => [mundo.dir], raices: () => [], cambiarBandeja: () => {}, cambioLista: () => {}, quedo: () => ({ carpeta: null, donde: 'bandeja' as const }), setting: (k) => (/visto/.test(k) ? visto : null), setSetting: (k, v) => { if (!/visto/.test(k)) return; visto = v } })
  vi.advanceTimersByTime(ms); parar()
}
const anotados = () => db.prepare("SELECT title FROM wanted WHERE note LIKE 'no_soulseek:%' ORDER BY id").all().map((r) => r.title)

beforeEach(() => {
  vi.useFakeTimers(); visto = null; mundo.avisos = []
  mundo.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-fines-')); db = openDb(path.join(mundo.dir, 'paila.db'))
  for (const t of ['Uno', 'Dos', 'Tres']) db.prepare("INSERT INTO wanted (artist, title, status, reason, added_at, updated_at) VALUES ('A', ?, 'pedido', 'falta', '', '')").run(t)
})
afterEach(() => { cerrarNapia(); vi.restoreAllMocks(); vi.useRealTimers(); db.close(); for (const d of [mundo.dir, ...otras.splice(0)]) fs.rmSync(d, { recursive: true, force: true }) })
/**
 * NAPIA cerrada y abierta de nuevo de verdad, sin nada en la memoria: los datos pasan a otra carpeta, porque en un mismo proceso el
 * archivo cuidado recuerda por su ruta lo que ya leyó (core/datos/archivo-cuidado.ts, `compartidos`).
 */
const otras: string[] = []
function otroDia() {
  cerrarNapia()
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-fines-'))
  for (const a of fs.readdirSync(mundo.dir).filter((x) => /\.json(\.pendiente)?$/.test(x))) fs.copyFileSync(path.join(mundo.dir, a), path.join(d, a))
  otras.push(mundo.dir); mundo.dir = d
}

it('con PAILA cerrada terminan dos seguidas, NAPIA se cierra, se abre y termina otra: PAILA anota lo que faltó de las tres, en orden y una vez', () => {
  let n = abrirNapia()
  n.termino(fin('Primera', 'Uno')); n.termino(fin('Segunda', 'Dos'))
  cerrarNapia() // en el mismo instante: no espera a los 2 s
  n = abrirNapia(); vi.advanceTimersByTime(10_000)
  n.termino(fin('Tercera', 'Tres'))
  pailaAbierta(12_000)
  expect(anotados()).toEqual(['Uno', 'Dos', 'Tres'])
  expect(mundo.avisos).toEqual(['NAPIA terminó 3 listas: 3 bajados, 3 no se consiguieron (quedan marcados como «No está en Soulseek»). Lo bajado está en la Bandeja.']) // uno por todas
  pailaAbierta(12_000) // PAILA de nuevo: ya las vio
  expect(mundo.avisos).toHaveLength(1)
})

it('el aviso de Windows dice cuántos no se consiguieron con la misma cuenta que la franja, y marcados solo los que nadie tenía', () => {
  const n = abrirNapia()
  n.termino({ ...fin('Una', 'Uno'), sinConseguir: 3 })
  pailaAbierta(6000)
  expect(mundo.avisos).toEqual([expect.stringContaining('1 bajado, 3 no se consiguieron (1 queda marcado como «No está en Soulseek»).')])
  expect(estadoDe(leerEnlace([mundo.dir]))!.fin!.noConseguidos).toBe(3); expect(anotados()).toEqual(['Uno'])
  n.termino({ ...fin('Otra'), sinConseguir: 2 }); pailaAbierta(6000)
  expect(mundo.avisos.at(-1)).toContain('1 bajado, 2 no se consiguieron. ')
})

// La vuelta automática es otra lista con el mismo nombre: hasta el 26/12 lo que faltaba en la lista y en sus vueltas se decía varias veces
it('terminan juntas una lista y sus vueltas: el aviso cuenta cada tema una vez, y marcados solo los que siguen sin tenerlos nadie', () => {
  const n = abrirNapia(), tanda = new Tanda(), h = path.join(mundo.dir, 'historial.json')
  let hora = Date.parse('2026-12-26T10:00:00Z')
  const pasada = (tracks: NapiaList['tracks'], como: string[]) => {
    const it = tanda.sumar({ name: 'Rock', source: 'x', skipped: [], tracks }), t = tracks.map((x, i) => ({ artist: x.artist, title: x.title, state: como[i], path: null, detail: null })) as unknown as TrackProgress[]
    tanda.empezar(it.id, '/m'); tanda.terminar(it.id, { resumen: resumir(t), cortada: false })
    const e = entradaDe(it, t, new Date(hora += 60_000).toISOString(), new Date(hora).toISOString())!
    sumarAlHistorial(h, e); n.termino(finDe(e))
  }
  const T = (title: string, origen?: string) => ({ artist: 'A', title, album: null, duration: null, ...(origen ? { origen: { artist: 'A', title: origen } } : {}) })
  pasada([T('Uno (Remix)'), T('Dos (Live)'), T('Tres'), T('Cuatro')], ['noEncontrado', 'noEncontrado', 'fallo', 'bajado'])
  pasada([T('Uno', 'Uno (Remix)'), T('Dos', 'Dos (Live)')], ['bajado', 'noEncontrado'])
  pasada([T('Do', 'Dos (Live)')], ['noEncontrado'])
  pailaAbierta(6000)
  expect(mundo.avisos).toEqual([expect.stringMatching(/^NAPIA terminó «Rock»: 2 bajados, 2 no se consiguieron \(1 queda marcado como «No está en Soulseek»\)\./)])
  // el que no está en el Historial (lo sacaste, o es de una NAPIA de antes) suma sus números
  fs.writeFileSync(h, '[]'); visto = null; pailaAbierta(6000)
  expect(mundo.avisos.at(-1)).toContain('«Rock»: 2 bajados, 5 no se consiguieron')
})

it('lo que había llegado antes de un apagón también se avisa, con una lista o con varias, y se dice cuánto es', () => {
  const t = (title: string) => ({ artist: 'A', title, path: null, quality: null })
  const e = { id: 'a-1', lista: 'Rock', inicio: '2026-12-26T10:00:00Z', fin: '2026-12-26T10:01:00Z', carpeta: null, cortada: false, bajados: 1, yaEstaban: 2, yaEnPaila: 0, llegaron: [t('Tres')], faltan: [], deAntes: [t('Uno'), t('Dos')], porCorte: true } as unknown as EntradaHistorial
  const otra = { ...e, id: 'b-1', lista: 'Tango', llegaron: [t('Cuatro')], deAntes: undefined } as EntradaHistorial, fines = [e, otra].map((x, i) => ({ ...finDe(x), hora: i + 1 }))
  expect(contarFines(fines.slice(0, 1), () => [e, otra])).toMatchObject({ bajados: 3, deAntes: 2, porCorte: true })
  expect(contarFines(fines, () => [e, otra])).toMatchObject({ bajados: 4, deAntes: 2, porCorte: true })
  expect(contarFines(fines, () => [])).toMatchObject({ bajados: 4, deAntes: 2, porCorte: true }) // sin el Historial, los números de cada fin
})

it('PAILA se cierra con varias sin anotar porque la base estaba ocupada: al abrirla de nuevo están todas', () => {
  const n = abrirNapia()
  for (const [l, t] of [['Primera', 'Uno'], ['Segunda', 'Dos'], ['Tercera', 'Tres']]) n.termino(fin(l, t))
  db.exec("CREATE TEMP TRIGGER ocupada BEFORE UPDATE ON wanted BEGIN SELECT RAISE(ABORT, 'database is locked'); END")
  pailaAbierta(12_000)
  expect([anotados(), mundo.avisos, visto]).toEqual([[], [], null])
  cerrarNapia()
  db.exec('DROP TRIGGER ocupada')
  pailaAbierta(12_000)
  expect(anotados()).toEqual(['Uno', 'Dos', 'Tres'])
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
  // una NAPIA de antes de la 1.1.15: no tiene fines.json, solo deja el último fin en para-paila.json
  mundo.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-fines-vieja-'))
  fs.writeFileSync(path.join(mundo.dir, 'para-paila.json'), JSON.stringify({ hora: 1, corriendo: false, fin: { ...fin('Vieja', 'Uno'), hora: 5 } }))
  pailaAbierta(6000)
  expect([mundo.avisos, visto]).toEqual([[expect.stringMatching(/^NAPIA terminó «Vieja»: 1 bajado, 1 no se consiguió/)], '5'])
})

// E211: el fin vivía solo en la memoria de NAPIA y en para-paila.json, que se rehace entero cada 2 s. Si justo no se dejaba leer o
// guardar y NAPIA se cerraba antes del intento siguiente, PAILA no se enteraba nunca de lo que faltó
const enPaila = () => { pailaAbierta(12_000); return anotados() }

it('termina una lista con para-paila.json sin dejarse guardar y NAPIA se cierra enseguida: PAILA igual anota lo que faltó', () => {
  const n = abrirNapia(), soltar = tomarAlGuardar((x) => x.endsWith('para-paila.json'))
  n.termino(fin('Primera', 'Uno'))
  cerrarNapia(); soltar()
  expect(enPaila()).toEqual(['Uno'])
})

it('lo mismo si al abrir NAPIA no se dejaba leer: el fin no espera a que lo suelten', () => {
  const soltar = tomar((x) => x.endsWith('para-paila.json')), n = abrirNapia()
  fs.writeFileSync(path.join(mundo.dir, 'para-paila.json'), JSON.stringify({ hora: 1, corriendo: false, fin: null }))
  n.termino(fin('Primera', 'Uno'))
  cerrarNapia(); soltar()
  expect(enPaila()).toEqual(['Uno'])
})

it('si tampoco se deja guardar fines.json, el fin espera al lado y PAILA lo lee de ahí; cuando lo sueltan queda en su archivo, una vez', () => {
  const n = abrirNapia(), soltar = tomarAlGuardar((x) => /(para-paila|fines)\.json$/.test(x))
  n.termino(fin('Primera', 'Uno'))
  expect(fs.readdirSync(mundo.dir).filter((f) => /fines/.test(f))).toEqual(['fines.json.pendiente'])
  expect(enPaila()).toEqual(['Uno'])
  soltar(); vi.advanceTimersByTime(4000)
  expect(fs.readdirSync(mundo.dir).filter((f) => /fines/.test(f))).toEqual(['fines.json'])
  expect(JSON.parse(fs.readFileSync(path.join(mundo.dir, 'fines.json'), 'utf8')).map((f: { lista: string }) => f.lista)).toEqual(['Primera'])
  expect([enPaila(), mundo.avisos.length]).toEqual([['Uno'], 1])
})

it('con fines.json sin dejarse leer PAILA no da nada por visto: uno más viejo que esté ahí no se saltea', () => {
  const n = abrirNapia()
  n.termino(fin('Primera', 'Uno')); n.termino(fin('Segunda', 'Dos'))
  cerrarNapia()
  // el aviso de en qué anda NAPIA quedó con el último solo, como lo dejaría una NAPIA que no pudo leer los de antes
  const e = JSON.parse(fs.readFileSync(path.join(mundo.dir, 'para-paila.json'), 'utf8'))
  fs.writeFileSync(path.join(mundo.dir, 'para-paila.json'), JSON.stringify({ ...e, anteriores: [] }))
  const soltar = tomar((x) => x.endsWith('fines.json'))
  expect([enPaila(), visto]).toEqual([[], null])
  soltar()
  expect(enPaila()).toEqual(['Uno', 'Dos'])
})

it('los fines que una NAPIA de antes dejó solo en para-paila.json pasan a fines.json y no se anotan dos veces', () => {
  fs.writeFileSync(path.join(mundo.dir, 'para-paila.json'), JSON.stringify({ hora: 1, corriendo: false, fin: { ...fin('Segunda', 'Dos'), hora: 6 }, anteriores: [{ ...fin('Primera', 'Uno'), hora: 5 }] }))
  const n = abrirNapia()
  vi.advanceTimersByTime(2000)
  n.termino(fin('Tercera', 'Tres'))
  expect(JSON.parse(fs.readFileSync(path.join(mundo.dir, 'fines.json'), 'utf8')).map((f: { lista: string }) => f.lista)).toEqual(['Primera', 'Segunda', 'Tercera'])
  expect(enElDisco()).toEqual(['Primera', 'Segunda', 'Tercera']) // lo que lee una PAILA de antes
  expect([enPaila(), mundo.avisos.length]).toEqual([['Uno', 'Dos', 'Tres'], 1])
})

// Ronda 2 de E211: con fines.json sin dejarse leer NAPIA dejaba de escribir para-paila.json entero (medido: 60 s sin latido), y para
// PAILA «no estaba bajando». El latido sigue; lo que no se hace es publicar ahí un fin nuevo sin saber cuáles hay guardados
it('con fines.json sin dejarse leer, NAPIA sigue diciendo en qué anda, con los fines que ya llevaba; cuando lo sueltan suma el nuevo', () => {
  abrirNapia().termino(fin('Primera', 'Uno')); otroDia()
  const antes = leerEnlace([mundo.dir])!.hora, soltar = tomar((x) => x.endsWith('fines.json')), n = abrirNapia()
  vi.advanceTimersByTime(60_000)
  expect(leerEnlace([mundo.dir])!.hora - antes).toBeGreaterThanOrEqual(58_000) // el último latido es de hace nada, no de antes de abrir
  expect(enElDisco()).toEqual(['Primera'])
  n.termino(fin('Segunda', 'Dos'))
  expect(enElDisco()).toEqual(['Primera'])
  soltar(); vi.advanceTimersByTime(2000)
  expect(enElDisco()).toEqual(['Primera', 'Segunda'])
  expect([enPaila(), mundo.avisos.length]).toEqual([['Uno', 'Dos'], 1])
})

it('sin haber leído los fines guardados no publica uno nuevo solo: una PAILA de antes daría por vistos los que faltan', () => {
  const primera = abrirNapia()
  primera.termino(fin('Primera', 'Uno')); primera.termino(fin('Segunda', 'Dos')); otroDia()
  fs.rmSync(path.join(mundo.dir, 'para-paila.json')) // quedan solo en fines.json
  const soltar = tomar((x) => x.endsWith('fines.json')), n = abrirNapia()
  vi.advanceTimersByTime(4000); n.termino(fin('Tercera', 'Tres')); vi.advanceTimersByTime(4000)
  expect([enElDisco(), leerEnlace([mundo.dir])?.corriendo]).toEqual([[], false]) // el latido está, sin fines
  soltar(); vi.advanceTimersByTime(2000)
  expect(enElDisco()).toEqual(['Primera', 'Segunda', 'Tercera'])
})
