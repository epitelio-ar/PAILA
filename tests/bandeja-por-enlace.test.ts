// La Música (o la carpeta de NAPIA) por un enlace: quien la tiene en otro disco y dejó un enlace en su lugar; en Mac, además, la
// carpeta temporal lo es. La prueba en la Mac del 26/12 encontró que PAILA guardaba la Bandeja con la ruta de verdad, NAPIA mandaba
// la escrita y, comparadas como texto, parecían distintas: se volvía a elegir la misma carpeta cada 3 s (40 revisiones de los
// mismos 2 temas en 30 s), sin Bandeja lo bajado no aparecía solo y Sonido decía «Quedó en …». Ahora la ruta de verdad sale de un
// solo lugar (core/ruta-real.ts). Con un enlace de verdad: junction en Windows, enlace simbólico en Mac.
// De paso, de la misma prueba: la Bandeja elegida a mano no vuelve sola a la de NAPIA, y si PAILA no toma una carpeta lo dice.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Inbox } from '@paila/core/inbox'
import { InboxWatcher } from '@paila/core/inboxwatch'
import { Wanted } from '@paila/core/wanted'
import { quedoFin } from '@paila/core/llegada-fin'
import { raizDe } from '@paila/core/llegada'
import { rutaReal } from '@paila/core/ruta-real'
import { bandejaCubre, bandejaTapaRaiz } from '@paila/core/sockseek/paila'
import { guardarAjuste, leerAjuste } from '@paila/core/datos/ajustes'

const mundo = vi.hoisted(() => ({ avisos: [] as string[] }))
vi.mock('electron', () => ({ app: { getPath: () => os.tmpdir(), getVersion: () => '0.0.0' }, BrowserWindow: { getAllWindows: () => [] }, shell: {}, Notification: class { static isSupported = () => false } }))
vi.mock('../apps/paila/ui/src/toast', () => ({ avisarError: (e: unknown) => { mundo.avisos.push(String((e as Error)?.message ?? e)) } }))
const { vigilarNapia, SIGUE_NAPIA } = await import('../apps/paila/electron/enlacenapia')
const { escribirEnlace } = await import('@paila/core/sockseek/enlace')
const { Jobs } = await import('@paila/core/jobs')
const { elegirBandeja } = await import('../apps/paila/ui/src/inbox-elegir')

const ffprobe = findFfprobe()!
let dir = '', lib: Library, inbox: Inbox
/** La Música como la tiene guardada PAILA: por el enlace. */
const M = (rel = '') => path.join(dir, 'enlace', ...rel.split('/').filter(Boolean))
/** La misma, por su ruta de verdad. */
const R = (rel = '') => path.join(fs.realpathSync.native(path.join(dir, 'otro disco', 'Musica')), ...rel.split('/').filter(Boolean))
const poner = (ruta: string, texto: string) => { fs.mkdirSync(path.dirname(ruta), { recursive: true }); fs.writeFileSync(ruta, texto) }
async function armar() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-enlace-'))
  fs.mkdirSync(path.join(dir, 'otro disco', 'Musica', 'NAPIA', 'Rock'), { recursive: true })
  fs.symlinkSync(path.join(dir, 'otro disco', 'Musica'), path.join(dir, 'enlace'), 'junction')
  poner(M('Viejo/uno.mp3'), 'uno')
  lib = new Library(path.join(dir, 'paila.db'), ffprobe)
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  inbox = new Inbox(lib.db, ffprobe, path.join(dir, 'work'), null, new Wanted(lib.db), (rid) => lib.roots().find((r) => r.id === rid)?.path ?? null)
  const viejo = new Date(Date.now() - 60_000)
  for (const n of ['a.mp3', 'b.mp3']) { poner(M(`NAPIA/Rock/${n}`), n); fs.utimesSync(M(`NAPIA/Rock/${n}`), viejo, viejo) }
}
afterEach(() => { vi.useRealTimers(); if (dir) lib.close(); if (dir) { try { fs.unlinkSync(path.join(dir, 'enlace')) } catch { try { fs.rmdirSync(path.join(dir, 'enlace')) } catch { /* ya no está */ } } fs.rmSync(dir, { recursive: true, force: true }) } dir = ''; mundo.avisos = [] })
const fin = { lista: 'Rock', hora: 1000, bajados: 2, noConseguidos: [], cortada: false }
const quieto = { activo: false, corriendo: false, enteroDesde: () => false }

describe('la Música por un enlace', () => {
  it('el enlace es de verdad, y la ruta de verdad sale de un solo lugar, también para lo que todavía no existe', async () => {
    await armar()
    expect(M()).not.toBe(R())
    expect([rutaReal(M('NAPIA')), rutaReal(M('NAPIA/Todavía no/x.mp3'))]).toEqual([R('NAPIA'), R('NAPIA/Todavía no/x.mp3')])
    // la misma carpeta, escrita de las dos formas
    expect([bandejaCubre(R('NAPIA'), M('NAPIA')), bandejaCubre(M('NAPIA'), R('NAPIA/Rock')), bandejaCubre(M('NAPIA'), R('Viejo'))]).toEqual([true, true, false])
    expect([bandejaTapaRaiz(R(), [M()]), bandejaTapaRaiz(M('NAPIA'), [R()])]).toEqual([true, false])
    expect([raizDe(lib.roots(), M('NAPIA/Rock')), raizDe(lib.roots(), R('NAPIA/Rock')), raizDe(lib.roots(), dir)]).toEqual([lib.roots()[0].id, lib.roots()[0].id, null])
  })

  it('la Bandeja sigue a NAPIA sin elegir la misma carpeta una y otra vez: la carpeta se revisa entera una vez, no cada 3 s', async () => {
    await armar()
    const datos = path.join(dir, 'datos-napia'); fs.mkdirSync(datos)
    escribirEnlace(datos, { hora: Date.now(), corriendo: false, lista: 'Rock', hechos: 2, total: 2, bajados: 2, carpeta: M('NAPIA'), fin: null } as never)
    let revisiones = 0, cambios = 0 // revisiones: las veces que se mira la carpeta entera (cada una vuelve a pasar por todos sus temas)
    const vigia = new InboxWatcher({ handle: async () => {}, list: (p) => { if (p.length === 1 && rutaReal(p[0]) === R('NAPIA')) revisiones++; return inbox.expand(p) }, canWork: () => true }, { stableMs: 0, pollMs: 50, debounceMs: 20 })
    // como la app (ipc/inbox.ts, `cambiar` y `restart`): se pone al día y se vigila la carpeta guardada
    const reiniciar = () => { inbox.llegadas.alDia(lib.roots()); vigia.start(leerAjuste(lib.db, 'inbox_dir')!) }
    inbox.llegadas.elegir(M('NAPIA'), lib.roots()); guardarAjuste(lib.db, SIGUE_NAPIA, '1'); reiniciar()
    const parar = vigilarNapia({ jobs: new Jobs(() => {}), db: lib.db, carpetasNapia: () => [datos], raices: () => lib.roots().map((r) => r.path), cambioLista: () => {},
      setting: (k) => leerAjuste(lib.db, k), setSetting: (k, v) => guardarAjuste(lib.db, k, v),
      cambiarBandeja: (d) => { cambios++; inbox.llegadas.elegir(d, lib.roots()); reiniciar() } })
    try { await new Promise((r) => setTimeout(r, 8500)); await vigia.idle() } finally { parar(); vigia.stop() } // PAILA mira a NAPIA al segundo y medio y después cada 3 s
    expect([cambios, revisiones]).toEqual([0, 1])
    expect(leerAjuste(lib.db, 'inbox_dir')).toBe(M('NAPIA')) // y queda guardada como se eligió: la misma carpeta por el enlace no es una mudanza
    // y lo que espera ahí sigue siendo de la Bandeja: un escaneo no lo suma
    await lib.scan()
    expect((lib.db.prepare('SELECT COUNT(*) AS n FROM files').get() as { n: number }).n).toBe(1)
  }, 40_000)

  it('dónde quedó lo que bajó la lista: en la Bandeja o en tu música, nunca «Quedó en …», y el escaneo de después sabe de qué carpeta de música es', async () => {
    await armar()
    const ver = (carpetaNapia: string, e = quieto) => quedoFin(lib.db, inbox.llegadas.conCarpetas(), fin, carpetaNapia, e).donde
    // sin Bandeja: adentro de tu música, se suma al escanear (antes «afuera»: no pedía el escaneo y no aparecía solo)
    expect([ver(M('NAPIA')), ver(R('NAPIA')), inbox.llegadas.destino(M('NAPIA'))]).toEqual(['musica', 'musica', 'musica'])
    expect(quedoFin(lib.db, inbox.llegadas.conCarpetas(), { ...fin, carpeta: M('NAPIA/Rock') }, null, { ...quieto, activo: true })).toMatchObject({ donde: 'musica', sumando: true })
    // con Bandeja, elegida por el enlace o por la ruta de verdad
    for (const b of [M('NAPIA'), R('NAPIA')]) {
      inbox.llegadas.elegir(b, lib.roots()); inbox.llegadas.alDia(lib.roots())
      expect([ver(M('NAPIA')), ver(R('NAPIA')), inbox.llegadas.destino(M('NAPIA'))]).toEqual(['bandeja', 'bandeja', 'bandeja'])
      expect(inbox.llegadas.apartado(M('NAPIA/usados/x.mp3'))).toBe(true) // y sus canastos se reconocen escritos de las dos formas
      expect(inbox.llegadas.apartado(R('NAPIA/Rock/descartados/x.mp3'))).toBe(true)
    }
    inbox.llegadas.elegir(null, lib.roots())
    await lib.scan(); inbox.llegadas.olvidar()
    expect(quedoFin(lib.db, inbox.llegadas.conCarpetas(), fin, M('NAPIA'), quieto)).toMatchObject({ donde: 'musica', sumando: false })
  })
})

describe('lo que elige la persona manda', () => {
  it('con «seguir a NAPIA» apagado PAILA no cambia la Bandeja; elegir a mano lo apaga, aceptar la de NAPIA o seguirla lo deja prendido', async () => {
    await armar()
    const datos = path.join(dir, 'datos-napia'), aMano = path.join(dir, 'Mis descargas'); fs.mkdirSync(datos); fs.mkdirSync(aMano)
    escribirEnlace(datos, { hora: Date.now(), corriendo: false, lista: 'Rock', hechos: 2, total: 2, bajados: 2, carpeta: M('NAPIA'), fin: null } as never)
    const mirar = (sigue: string) => {
      let cambios = 0
      inbox.llegadas.elegir(aMano, lib.roots()); guardarAjuste(lib.db, SIGUE_NAPIA, sigue)
      vi.useFakeTimers()
      const parar = vigilarNapia({ jobs: new Jobs(() => {}), db: lib.db, carpetasNapia: () => [datos], raices: () => lib.roots().map((r) => r.path), cambioLista: () => {},
        setting: (k) => leerAjuste(lib.db, k), setSetting: (k, v) => guardarAjuste(lib.db, k, v), cambiarBandeja: () => { cambios++ } })
      try { vi.advanceTimersByTime(10_000) } finally { parar(); vi.useRealTimers() }
      return cambios
    }
    expect(mirar('1')).toBeGreaterThan(0) // así volvía sola a la de NAPIA a los segundos
    expect(mirar('0')).toBe(0)
    const ipc = fs.readFileSync(path.join(__dirname, '..', 'apps/paila/electron/ipc/inbox.ts'), 'utf8')
    expect(ipc).toMatch(/c\.setSetting\(SIGUE_NAPIA, sigueNapia \? '1' : '0'\)/)
    expect(ipc).toMatch(/throw new Error\(T\.eligeMusica\)\n\s+cambiar\(r\.filePaths\[0\]\)\n/) // a mano: sin seguir
    expect(ipc).toMatch(/cambiarBandeja: \(d\) => \{ if \(crearBandeja\(process\.env, d\)\) cambiar\(d, true\) \}/) // la que sigue a NAPIA
    expect(ipc.match(/cambiar\(\w+, true\)/g)).toHaveLength(3)
  })

  it('si PAILA no toma la carpeta elegida (es la de tu música), la pantalla lo dice; si la toma, se pone al día', async () => {
    const motivo = 'Esa carpeta es la de tu música (o la contiene): la Bandeja revisaría todos tus temas como nuevos. Elegí la carpeta donde bajás los temas nuevos.'
    let alDia = 0
    const paila = { pickInboxFolder: (): Promise<string | null> => Promise.reject(new Error(motivo)) }
    vi.stubGlobal('window', { paila })
    try {
      await elegirBandeja(() => { alDia++ })
      expect([mundo.avisos, alDia]).toEqual([[motivo], 0])
      paila.pickInboxFolder = () => Promise.resolve('C:/x'); await elegirBandeja(() => { alDia++ })
      paila.pickInboxFolder = () => Promise.resolve(null); await elegirBandeja(() => { alDia++ }) // canceló el diálogo
      expect([mundo.avisos.length, alDia]).toEqual([1, 1])
    } finally { vi.unstubAllGlobals() }
    expect(fs.readFileSync(path.join(__dirname, '..', 'apps/paila/ui/src/Inbox.tsx'), 'utf8')).toMatch(/const pick = \(\) => elegirBandeja\(/)
    // el motivo va en los dos idiomas
    expect(fs.readFileSync(path.join(__dirname, '..', 'apps/paila/electron/ipc/inbox.ts'), 'utf8')).toMatch(/eligeMusica: \{\n\s+es: 'Esa carpeta es la de tu música[^\n]+\n\s+en: 'That folder is your music folder/)
  })
})
