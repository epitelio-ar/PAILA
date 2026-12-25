// «Compartir en Soulseek» (core/sockseek/compartir.ts; decisión del autor para la 1.1, 13/12/2026): de fábrica no se comparte
// nada; nunca la raíz de un disco, una carpeta «PAILA-trabajo» ni una de datos de NAPIA o PAILA (ni lo que las contiene); los
// límites quedan dentro de lo razonable; y a sockseek solo se le pasa algo si sabe compartir (desde 3.1.0-napia.5).
// Lo que hace sockseek con eso (índice, búsquedas, subidas, pausa) lo prueba compartir.patch (NapiaShareTests).
import { describe, expect, it } from 'vitest'
import { argsCompartir, COMPARTIR_FABRICA, compartirDe, leerSubidas, noSePuedeCompartir, subidasDeLaSemana } from '@paila/core/sockseek/compartir'
import { aceptaCompartir } from '@paila/core/sockseek/config'

const datos = ['C:\\Users\\ana\\AppData\\Roaming\\NAPIA', 'C:\\Users\\ana\\AppData\\Roaming\\PAILA']

describe('compartir en Soulseek', () => {
  it('de fábrica no se comparte nada, con 2 subidas a la vez y 500 KB/s', () => {
    expect(COMPARTIR_FABRICA).toEqual({ carpeta: null, subidas: 2, velocidadKib: 500, pausarAlBajar: false, alPrender: false })
    expect(compartirDe(undefined)).toEqual(COMPARTIR_FABRICA)
    expect(argsCompartir(COMPARTIR_FABRICA, 'p', '3.1.0-napia.5', datos)).toEqual([])
  })

  it('los límites guardados quedan dentro de lo razonable', () => {
    expect(compartirDe({ carpeta: 'D:\\Musica', subidas: 0, velocidadKib: 1, pausarAlBajar: true })).toEqual({ carpeta: 'D:\\Musica', subidas: 1, velocidadKib: 50, pausarAlBajar: true, alPrender: false })
    expect(compartirDe({ subidas: 99, velocidadKib: Number.NaN })).toMatchObject({ subidas: 10, velocidadKib: 500 })
  })

  it('nunca un disco entero, una carpeta de trabajo de PAILA ni una de datos', () => {
    const no = (c: string) => noSePuedeCompartir(c, datos, { plataforma: 'win32' })
    expect(no('F:\\')).toBe('raiz')
    expect(no('D:\\PAILA-trabajo')).toBe('trabajo')
    expect(no('D:\\PAILA-trabajo\\Música-copia')).toBe('trabajo')
    expect(no('C:\\Users\\ana\\AppData\\Roaming\\NAPIA\\sockseek')).toBe('datos')
    expect(no('C:\\Users\\ana\\AppData')).toBe('datos') // la contiene
    expect(no('F:\\Música')).toBeNull()
    expect(no('C:\\Users\\ana\\Music')).toBeNull()
  })

  it('en Mac: nunca un disco entero (están en /Volumes, sin letra), la carpeta personal, ni un enlace que lleve ahí (25/12)', () => {
    const soporte = '/Users/ana/Library/Application Support', suyos = [`${soporte}/NAPIA`, `${soporte}/PAILA`]
    const real = (p: string) => p.replace(/^\/Volumes\/Macintosh HD(?=\/|$)/, '').replace('/Users/ana/Music/atajo', '/Volumes/MiDisco') || '/'
    const no = (c: string) => noSePuedeCompartir(c, suyos, { plataforma: 'darwin', casa: '/Users/ana', real, esDisco: (p) => p === '/Users/ana/montado' })
    for (const c of ['/', '/Volumes', '/Volumes/MiDisco', '/Volumes/MiDisco/', '/volumes/midisco', '/Volumes/Macintosh HD', '/System/Volumes/Data', '/Users', '/Users/ana/montado', '/Users/ana/Music/atajo']) expect(no(c), c).toBe('raiz')
    for (const c of ['/Users/ana', '/Users/ana/', '/users/ANA', '/Users/otra', '/Volumes/Macintosh HD/Users/ana']) expect(no(c), c).toBe('casa')
    expect(no('/Volumes/MiDisco/PAILA-trabajo/copia')).toBe('trabajo')
    for (const c of [`${soporte}/NAPIA/sockseek`, soporte, '/Users/ana/Library', `/Volumes/Macintosh HD${soporte}`]) expect(no(c), c).toBe('datos')
    for (const c of ['/Volumes/MiDisco/Música', '/Users/ana/Music', '/Users/ana/Music/NAPIA', '/Volumes/Macintosh HD/Users/ana/Music']) expect(no(c), c).toBeNull()
    // una carpeta personal en otro disco, y lo que la contiene
    expect(noSePuedeCompartir('/Volumes/Otro/casas', [], { plataforma: 'darwin', casa: '/Volumes/Otro/casas/ana', real: (p) => p, esDisco: () => false })).toBe('casa')
  })

  it('a sockseek: la carpeta y los límites, solo si sabe compartir y la carpeta se puede', () => {
    const c = compartirDe({ carpeta: 'F:\\Música' })
    expect(argsCompartir(c, 'C:\\datos\\compartir-pausa', '3.1.0-napia.6', datos)).toEqual(['--share', 'F:\\Música', '--upload-slots', '2', '--upload-speed-limit-kib', '500', '--share-pause-file', 'C:\\datos\\compartir-pausa'])
    expect(argsCompartir(c, 'p', '3.1.0-napia.5', datos)).toEqual([]) // sin la clave del servidor (revisión del 13/12, M1)
    expect(argsCompartir(c, 'p', '3.1.0-napia.4', datos)).toEqual([])
    expect(argsCompartir(c, 'p', '3.1.0', datos)).toEqual([])
    expect(argsCompartir(compartirDe({ carpeta: 'D:\\PAILA-trabajo\\x' }), 'p', '3.1.0-napia.6', datos)).toEqual([])
    expect(aceptaCompartir('3.1.0-napia.6')).toBe(true)
    expect(aceptaCompartir('3.1.0-napia.5')).toBe(false)
    expect(aceptaCompartir('3.1.1-napia.1')).toBe(true)
    expect(aceptaCompartir(null)).toBe(false)
  })

  it('el registro de subidas: se pasa a sockseek y cuenta los temas de los últimos 7 días, sin saber quién', () => {
    const c = compartirDe({ carpeta: 'F:\\Música' })
    expect(argsCompartir(c, 'p', '3.1.0-napia.7', datos, 'C:\\datos\\compartir-subidas.log').slice(-2)).toEqual(['--share-log', 'C:\\datos\\compartir-subidas.log'])
    expect(argsCompartir(c, 'p', '3.1.0-napia.6', datos, 'C:\\datos\\compartir-subidas.log')).not.toContain('--share-log') // la napia.6 no lo conoce
    const ahora = Date.parse('2026-12-13T21:00:00Z')
    const texto = [
      '2026-12-13T20:00:00Z\t5140530\tMusica\\Zamba.mp3',
      '2026-12-10T08:00:00Z\t2777043\tMusica\\Italy.mp3',
      'renglón roto',
      '2026-12-01T08:00:00Z\t100\tMusica\\viejo.mp3',
      '2026-10-01T08:00:00Z\t100\tMusica\\muy viejo.mp3',
    ].join('\r\n')
    const s = leerSubidas(texto)
    expect(s).toHaveLength(4)
    expect(subidasDeLaSemana(s, ahora)).toEqual({ temas: 2, bytes: 5140530 + 2777043 })
    expect(subidasDeLaSemana([], ahora).temas).toBe(0)
  })

  it('el registro no se achica por antigüedad (D215): renglones de 31, 90 y 400 días quedan, y la semana da lo mismo', async () => {
    const ahora = Date.parse('2026-12-13T21:00:00Z')
    const iso = (d: number) => new Date(ahora - d * 24 * 3600_000).toISOString().replace(/\.\d{3}Z$/, 'Z')
    const texto = [1, 31, 90, 400].map((d, i) => `${iso(d)}\t${100 + i}\tMusica\\${i}.mp3`).join('\n') + '\n'
    const s = leerSubidas(texto)
    expect(s.map((x) => x.bytes)).toEqual([100, 101, 102, 103])
    expect(subidasDeLaSemana(s, ahora)).toEqual({ temas: 1, bytes: 100 })
    expect(await import('@paila/core/sockseek/compartir')).not.toHaveProperty('podarSubidas')
  })
})

// El autor (18/12): «fijate si hay problemas de seguirdad o demas, al compartir archivos por ej». Compartiendo toda la carpeta de música entraban
// «_PAILA» (papelera y respaldos), los inéditos, la producción, proyectos de Ableton y notas de voz. sockseek 3.1.0-napia.12
// (compartir-fuera.patch) saltea lo fijo y lee --share-exclude; NAPIA le pasa las carpetas que PAILA marcó privadas.
describe('lo que nunca se comparte', () => {
  it('--share-exclude va solo a la napia.12 o más nueva', async () => {
    const { aceptaExcluir } = await import('@paila/core/sockseek/config')
    const c = compartirDe({ carpeta: 'F:\\Música' })
    expect(argsCompartir(c, 'p', '3.1.0-napia.12', datos, 'r', 'C:\\datos\\compartir-fuera.txt').slice(-2)).toEqual(['--share-exclude', 'C:\\datos\\compartir-fuera.txt'])
    expect(argsCompartir(c, 'p', '3.1.0-napia.11', datos, 'r', 'C:\\datos\\compartir-fuera.txt')).not.toContain('--share-exclude')
    expect([aceptaExcluir('3.1.0-napia.12'), aceptaExcluir('3.1.0-napia.11'), aceptaExcluir(null)]).toEqual([true, false, false])
  })

  it('privadas: Inéditos, Producción y Excluir, con la ruta entera; Música y Sets se comparten', async () => {
    const { rutasPrivadas } = await import('@paila/core/sockseek/compartir')
    expect(rutasPrivadas([
      { raiz: 'F:\\Música', rel: 'Proyectos', kind: 'proyectos' },
      { raiz: 'F:\\Música', rel: 'Samples7remixes/Kit', kind: 'produccion' },
      { raiz: 'F:\\Música', rel: 'Raro', kind: 'excluir' },
      { raiz: 'F:\\Música', rel: 'Biblioteca/Enganchados', kind: 'sets' },
      { raiz: 'F:\\Música', rel: 'Biblioteca', kind: 'musica' },
      { raiz: null, rel: 'Demos', kind: 'proyectos' }, // un disco que nunca se montó: no se sabe dónde está
    ]).map((p) => p.replace(/\//g, '\\'))).toEqual(['F:\\Música\\Proyectos', 'F:\\Música\\Samples7remixes\\Kit', 'F:\\Música\\Raro'])
  })

  it('la base de PAILA se lee solo para leer; si está y no se puede leer, null (y NAPIA no comparte nada)', async () => {
    const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path')
    const { openDb } = await import('@paila/core/db')
    const { privadasDePaila } = await import('@paila/core/sockseek/paila')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-privadas-'))
    try {
      const db = openDb(path.join(dir, 'paila.db'))
      db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'F:\\')").run()
      db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'Música', '')").run()
      db.prepare("INSERT INTO rules (root_id, rel_prefix, kind) VALUES (1, 'Proyectos', 'proyectos')").run()
      db.close()
      expect(privadasDePaila([path.join(dir, 'no.db'), path.join(dir, 'paila.db')])).toEqual([{ rel: 'Proyectos', kind: 'proyectos', raiz: path.join('F:\\', 'Música') }])
      fs.writeFileSync(path.join(dir, 'rota.db'), 'esto no es una base')
      expect(privadasDePaila([path.join(dir, 'rota.db')])).toBeNull()
      expect(privadasDePaila([path.join(dir, 'nada.db')])).toEqual([])
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })

  it('NAPIA escribe la lista antes de prender el servidor, y si la base no se leyó la borra', () => {
    const t = require('node:fs').readFileSync('apps/napia/electron/compartir.ts', 'utf8') as string
    expect(t).toMatch(/argsCompartir\(leer\(\), pausa\(\), version, datos\(\), registro\(\), escribirFuera\(\)\)/)
    const p = require('node:fs').readFileSync('apps/napia/electron/privadas.ts', 'utf8') as string // escribirFuera vive ahí desde la tercera revisión de D215
    expect(p).toMatch(/if \(r\) fs\.writeFileSync\(fuera\(\)[^]*else fs\.rmSync\(fuera\(\)/)
  })
})
