// La primera vez PAILA supone qué es cada carpeta sin preguntarlo (D239): los samples quedan protegidos igual, una carpeta dudosa no se toma
// por Música sin que se vea, y la persona la contesta desde el Inicio. Con carpetas inventadas; los archivos son de relleno.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { analyzeFolder } from '@paila/core/collections'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { carpetasRecien, contestarDuda, dudasAlMirar, recienAgregada, recienVisto } from '@paila/core/carpetas-recien'
import { leerAjuste } from '@paila/core/datos/ajustes'
import { conDudas, reglasDe } from '@paila/shared/carpetas-recien'
import type { FolderAnalysis } from '@paila/shared/types'

const ffmpeg = createRequire(import.meta.url)('ffmpeg-static') as string
let dir: string, musica: string
/** Un archivo del tamaño pedido sin escribirlo entero (queda hueco en el disco). */
const archivo = (rel: string, bytes: number) => {
  const p = path.join(musica, rel)
  fs.mkdirSync(path.dirname(p), { recursive: true })
  const f = fs.openSync(p, 'w'); fs.ftruncateSync(f, bytes); fs.closeSync(f)
}
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-recien-')); musica = path.join(dir, 'Mi música')
  for (let i = 0; i < 10; i++) {
    archivo(`Rock/tema ${i}.mp3`, 6e6)
    archivo(`Golpes/golpe ${i}.wav`, 2e5)
    archivo(`Sample Packs/kick ${i}.wav`, 2e5)
    archivo(`Mezcla/tema ${i}.mp3`, 6e6); archivo(`Mezcla/corto ${i}.mp3`, 1e5)
  }
  archivo('Golpes/Loops/uno.wav', 2e5)
  archivo('Fiestas/noche 1.mp3', 100e6); archivo('Fiestas/noche 2.mp3', 120e6)
})
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('las carpetas dudosas', () => {
  it('muchos archivos cortos parecen samples y los larguísimos, sets; con temas comunes mezclados no se duda', async () => {
    const { dudas, suggestions } = await analyzeFolder(musica)
    expect(dudas.map((d) => [d.rel, d.kind, d.porque])).toEqual([['Fiestas', 'sets', 'largos'], ['Golpes', 'produccion', 'cortos']])
    expect(suggestions.find((s) => s.rel === 'Golpes')?.kind).toBe('musica') // lo que ya usan otros no cambia
  })
  it('al empezar quedan en lo que parecen, y lo que se reconoció por el nombre queda igual', async () => {
    const a = await analyzeFolder(musica)
    expect(Object.fromEntries(reglasDe(a).map((r) => [r.rel, r.kind]))).toEqual({ Fiestas: 'sets', Golpes: 'produccion', 'Golpes/Loops': 'produccion', Mezcla: 'musica', Rock: 'musica', 'Sample Packs': 'produccion' })
    expect(conDudas(a).filter((x) => x.duda).map((x) => x.rel)).toEqual(['Fiestas', 'Golpes'])
  })
  it('si la carpeta elegida se llama «Samples», entera es dudosa: no se toma por Música', async () => {
    const samples = path.join(dir, 'Samples')
    fs.cpSync(path.join(musica, 'Rock'), path.join(samples, 'Rock'), { recursive: true })
    const a = await analyzeFolder(samples)
    expect(a.dudas.map((d) => [d.rel, d.kind, d.porque])).toEqual([['', 'produccion', 'nombre']])
    expect(reglasDe(a)).toEqual([{ rel: '', kind: 'produccion' }, { rel: 'Rock', kind: 'produccion' }])
  })
})

describe('las que se podían escapar', () => {
  let raiz: string
  const poner = (rel: string, bytes: number) => { const p = path.join(raiz, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); const f = fs.openSync(p, 'w'); fs.ftruncateSync(f, bytes); fs.closeSync(f) }
  const varios = (n: number, rel: (i: number) => string, bytes: number) => { for (let i = 0; i < n; i++) poner(rel(i), bytes) }
  const mirar = async () => { const a = (await analyzeFolder(raiz)) as unknown as FolderAnalysis; return { a, reglas: Object.fromEntries(reglasDe(a).map((r) => [r.rel, r.kind])) } }
  beforeEach(() => { raiz = fs.mkdtempSync(path.join(dir, 'caso-')) })

  it('un pack con algunos loops largos no pasa por Música sin decirlo', async () => {
    varios(100, (i) => `Titan Vol 1/k${i}.wav`, 2e5); varios(5, (i) => `Titan Vol 1/melodia ${i}.wav`, 6e6); varios(9, (i) => `Rock/${i}.mp3`, 6e6)
    const { a, reglas } = await mirar()
    expect(a.dudas.map((d) => [d.rel, d.kind])).toEqual([['Titan Vol 1', 'produccion']])
    expect(reglas).toEqual({ Rock: 'musica', 'Titan Vol 1': 'produccion' })
  })
  it('miles de golpes en un rincón no hacen samples a toda tu música', async () => {
    varios(600, (i) => `Kontakt/g${i}.wav`, 2e5); varios(10, (i) => `Rock/${i}.mp3`, 6e6)
    const { reglas } = await mirar()
    expect(reglas).toEqual({ Kontakt: 'produccion', Rock: 'musica' })
  })
  it('la carpeta elegida se llama «Demos» y tiene golpes adentro: si es música, por los golpes se pregunta y siguen protegidos', async () => {
    raiz = path.join(raiz, 'Demos')
    varios(10, (i) => `Golpes/${i}.wav`, 2e5); varios(10, (i) => `Temas/${i}.mp3`, 6e6); poner('Loops/uno.wav', 2e5)
    const { a, reglas } = await mirar(), lib = new Library(path.join(raiz, '..', 'x.db'), null)
    try {
      expect(a.dudas.map((d) => [d.rel, d.porque])).toEqual([['', 'nombre']])
      const id = (await lib.addRoot(raiz, Object.entries(reglas).map(([rel, kind]) => ({ rel, kind })))).id
      recienAgregada(lib, id, a.dudas)
      for (const r of ['Golpes/1.wav', 'Temas/1.mp3', 'Loops/uno.wav']) lib.db.prepare("INSERT INTO files (root_id, rel_path, kind, size, mtime, ext) VALUES (?, ?, 'proyectos', 1, 1, 'mp3')").run(id, r)
      contestarDuda(lib, id, '', 'musica')
      expect(lib.db.prepare('SELECT rel_path AS r, kind AS k FROM files ORDER BY rel_path').all().map((x) => Object.values(x as object))).toEqual([['Golpes/1.wav', 'produccion'], ['Loops/uno.wav', 'produccion'], ['Temas/1.mp3', 'musica']])
      expect(carpetasRecien(lib)!.dudas.map((d) => [d.rel, d.porque])).toEqual([['Golpes', 'cortos']])
      contestarDuda(lib, id, 'Golpes', 'musica')
      expect(carpetasRecien(lib)!.dudas).toEqual([])
    } finally { lib.close() }
  })
  it('ajustar una carpeta que ya estaba no trae cambiadas las que son Música; al agregar una nueva, sí se avisa', async () => {
    varios(10, (i) => `Interludios/${i}.mp3`, 2e5)
    const { a } = await mirar(), lib = new Library(path.join(raiz, 'x.db'), null)
    try {
      expect(dudasAlMirar(lib, raiz, a.dudas)).toEqual(a.dudas); expect(a.dudas).not.toEqual([])
      await lib.addRoot(raiz, [{ rel: 'Interludios', kind: 'musica' }])
      expect(dudasAlMirar(lib, raiz, a.dudas)).toEqual([])
      const deAfuera = [{ ...a.dudas[0], rel: `${path.basename(raiz)}/Interludios` }, { ...a.dudas[0], rel: `${path.basename(raiz)} dos/Golpes` }]
      expect(dudasAlMirar(lib, path.dirname(raiz), deAfuera)).toEqual([deAfuera[1]]) // la que ya estaba queda adentro de la nueva
    } finally { lib.close() }
    expect(fs.readFileSync('apps/paila/electron/ipc/library.ts', 'utf8')).toContain('dudas: dudasAlMirar(lib, p, res.dudas)')
  })
})

describe('«Empezar no cambia ningún archivo tuyo»', () => {
  const huella = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(d, e.name), s = fs.statSync(p)
    return [`${p} ${s.size} ${s.mtimeMs}`, ...(e.isDirectory() ? huella(p) : [createHash('sha1').update(fs.readFileSync(p)).digest('hex')])]
  })
  it('mirar, agregar la carpeta y escanear dejan todo igual: contenido, fechas y carpetas', async () => {
    const mia = path.join(dir, 'Rock solo'), tema = path.join(mia, 'Rock', 'tema.mp3')
    fs.mkdirSync(path.dirname(tema), { recursive: true })
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-metadata', 'artist=Marga Luz', tema])
    fs.writeFileSync(path.join(mia, 'Rock', 'roto.mp3'), 'no es un mp3')
    const antes = huella(mia), lib = new Library(path.join(dir, 'empezar.db'), findFfprobe())
    try {
      const a = (await analyzeFolder(mia)) as unknown as FolderAnalysis
      recienAgregada(lib, (await lib.addRoot(mia, reglasDe(a))).id, a.dudas)
      await lib.scan(2)
      expect(lib.trackCount()).toBe(2)
    } finally { lib.close() }
    expect(huella(mia)).toEqual(antes)
  })
})

describe('lo que muestra el Inicio la primera vez', () => {
  let lib: Library, a: FolderAnalysis, id: number, vuelta = 0
  const tipos = () => Object.fromEntries((lib.db.prepare('SELECT rel_path, kind FROM files').all() as { rel_path: string; kind: string }[]).map((f) => [f.rel_path, f.kind]))
  beforeEach(async () => {
    lib = new Library(path.join(dir, `base ${vuelta++}.db`), null)
    a = (await analyzeFolder(musica)) as unknown as FolderAnalysis
    id = (await lib.addRoot(musica, reglasDe(a))).id
    recienAgregada(lib, id, a.dudas)
    const poner = lib.db.prepare("INSERT INTO files (root_id, rel_path, kind, size, mtime, ext) VALUES (?, ?, 'musica', 1, 1, 'mp3')")
    for (const r of ['Rock/a.mp3', 'Golpes/a.wav', 'Golpes/b.wav', 'Golpes/Loops/uno.wav', 'Fiestas/a.mp3']) poner.run(id, r)
    lib.reclassify(id)
  })
  afterEach(() => lib.close())

  it('cuánto hay de cada tipo y qué quedó en duda, con sus temas', () => {
    const r = carpetasRecien(lib)!
    expect(r.tipos).toEqual([{ kind: 'produccion', temas: 3 }, expect.objectContaining({ temas: 1 }), expect.objectContaining({ temas: 1 })])
    expect(r.dudas.map((d) => [d.nombre, d.kind, d.temas])).toEqual([['Fiestas', 'sets', 1], ['Golpes', 'produccion', 3]])
  })
  it('decir «es música» cambia esa carpeta y no desprotege los loops de adentro', () => {
    contestarDuda(lib, id, 'Golpes', 'musica')
    expect(tipos()).toEqual({ 'Rock/a.mp3': 'musica', 'Golpes/a.wav': 'musica', 'Golpes/b.wav': 'musica', 'Golpes/Loops/uno.wav': 'produccion', 'Fiestas/a.mp3': 'sets' })
    expect(carpetasRecien(lib)!.dudas.map((d) => d.rel)).toEqual(['Fiestas'])
  })
  it('contestarla dos veces (doble clic) no rompe nada, y «está bien así» la deja como estaba', () => {
    contestarDuda(lib, id, 'Golpes', 'produccion'); contestarDuda(lib, id, 'Golpes', 'musica')
    expect(tipos()['Golpes/a.wav']).toBe('produccion')
  })
  it('mientras PAILA mira las carpetas no se cambia: los temas quedarían con lo de antes', () => {
    lib.status = { ...lib.status, running: true, job: 'scan' }
    expect(() => contestarDuda(lib, id, 'Golpes', 'musica')).toThrow()
  })
  it('si ya eligió qué es en Configuración, no se le pregunta de nuevo', () => {
    lib.setRule(id, 'Golpes', 'musica')
    expect(carpetasRecien(lib)!.dudas.map((d) => d.rel)).toEqual(['Fiestas'])
  })
  it('«Listo» lo saca y no queda nada guardado; con dos carpetas se suman las dudas de las dos', () => {
    recienAgregada(lib, 99, [{ ...a.dudas[0], rel: 'otra' }])
    expect(JSON.parse(leerAjuste(lib.db, 'carpetas_recien')!).dudas).toHaveLength(3)
    recienVisto(lib)
    expect(carpetasRecien(lib)).toBeNull()
  })
})
