// El criterio de «este archivo es ese tema» (core/mismo-tema.ts), a secas y sin disco: qué evidencia alcanza, cuál no, y que ante
// dos candidatos no se elige ninguno. Con audio y con el escaneo de verdad, tests/mismo-tema.test.ts. También el paso del escaneo
// que no lee nada (core/scan-reconectar.ts): quién se muda con quién, incluidos los lugares intercambiados.
import { describe, expect, it } from 'vitest'
import { ponerIdioma } from '@paila/shared/idioma'
import { confirmaNombre, porNombre, porSonido, porVersion, puedeSonarIgual, unicos } from '@paila/core/mismo-tema'
import { mudarPorVersion, reconectarAlLeer, type Encontrado, type Fila } from '@paila/core/scan-reconectar'
import { openDb, transaction } from '@paila/core/db'
import { ANALYSIS_VERSION } from '@paila/core/queue'

const A = <M extends object>(rel: string, size = 100, mtime = 1000, mas: M = {} as M) => ({ rootId: 1, rel, size, mtime, ...mas })
const F = <M extends object>(id: number, rel: string, size = 100, mtime = 1000, mas: M = {} as M) => ({ id, ...A(rel, size, mtime), ...mas })
const pares = <X extends { rel: string }, Y extends { id: number }>(m: Map<X, Y>) => Object.fromEntries([...m].map(([a, f]) => [a.rel, f.id]))

describe('VERSIÓN: mismo tamaño y misma fecha', () => {
  it('uno para uno, es ese; la fecha con decimales de una base vieja es la misma fecha', () => {
    const r = porVersion([F(1, 'a/uno.mp3', 100, 1000.4), F(2, 'a/dos.mp3', 100, 2000)], [A('b/x.mp3', 100, 1000), A('b/y.mp3', 100, 2000)])
    expect(pares(r.pares)).toEqual({ 'b/x.mp3': 1, 'b/y.mp3': 2 })
    expect(r.disputadas.size).toBe(0)
  })
  it('mismo tamaño y otra fecha, o misma fecha y otro tamaño: no', () => {
    expect(pares(porVersion([F(1, 'a.mp3', 100, 1000)], [A('x.mp3', 100, 1002), A('y.mp3', 101, 1000)]).pares)).toEqual({})
  })
  it('dos iguales de cada lado (duplicados exactos): desempata la misma carpeta, después el mismo nombre; si no, ninguno y quedan en duda', () => {
    const faltas = [F(1, 'Uno/tema.mp3'), F(2, 'Dos/tema.mp3')]
    expect(pares(porVersion(faltas, [A('Uno/a.mp3'), A('Dos/b.mp3')]).pares)).toEqual({ 'Uno/a.mp3': 1, 'Dos/b.mp3': 2 })
    expect(pares(porVersion([F(1, 'Uno/a.mp3'), F(2, 'Dos/b.mp3')], [A('X/b.mp3'), A('Y/a.mp3')]).pares)).toEqual({ 'X/b.mp3': 2, 'Y/a.mp3': 1 })
    const duda = porVersion(faltas, [A('Juntos/x.mp3'), A('Juntos/y.mp3')])
    expect(pares(duda.pares)).toEqual({})
    expect([...duda.disputadas].map((f) => f.id)).toEqual([1, 2])
  })
  it('un tema y dos copias iguales: ninguna (no depende del orden)', () => {
    for (const cs of [[A('a/x.mp3'), A('b/y.mp3')], [A('b/y.mp3'), A('a/x.mp3')]]) expect(pares(porVersion([F(1, 'c/tema.mp3')], cs).pares)).toEqual({})
  })
})

describe('NOMBRE: mismo nombre y tamaño, y además la misma duración y los mismos tags', () => {
  const guardado = { duration: 200, artist: 'La Renga', title: 'El final es en donde partí', album: null }
  it('el nombre y el tamaño solos dan un candidato; lo confirma lo leído', () => {
    expect(pares(porNombre([F(1, 'Rock/Tema.MP3', 100, 1)], [A('Otro disco/tema.mp3', 100, 999)]))).toEqual({ 'Otro disco/tema.mp3': 1 })
    expect(confirmaNombre(guardado, { duration: 200.02, artist: 'La Renga', title: 'El final es en donde partí' })).toBe(true)
  })
  it('otra duración, otro tag o sin poder leerlo: no', () => {
    expect(confirmaNombre(guardado, { duration: 201, artist: 'La Renga', title: 'El final es en donde partí' })).toBe(false)
    expect(confirmaNombre(guardado, { duration: 200, artist: 'La Renga', title: 'Otro' })).toBe(false)
    expect(confirmaNombre(guardado, { duration: null, artist: 'La Renga', title: 'El final es en donde partí' })).toBe(false)
    expect(confirmaNombre({ ...guardado, duration: null }, { ...guardado, duration: null })).toBe(false)
  })
  it('dos «Track 01» que pesan igual: ninguno', () => {
    expect(pares(porNombre([F(1, 'CD1/Track 01.wav'), F(2, 'CD2/Track 01.wav')], [A('X/Track 01.wav', 100, 5)]))).toEqual({})
  })
})

describe('SONIDO: el mismo audio, bit a bit', () => {
  it('solo se decodifica si un desaparecido con huella dura lo mismo', () => {
    const faltas = [F(1, 'a.mp3', 100, 1, { duration: 200, md5: 'aaa' }), F(2, 'b.mp3', 100, 1, { duration: 300, md5: null })]
    expect([200.04, 200.06, 300, null].map((d) => puedeSonarIgual(faltas, d))).toEqual([true, false, false, false])
  })
  it('la misma huella y la misma duración: es ese, aunque cambien nombre, tamaño y fecha; otra huella, no', () => {
    const faltas = [F(1, 'a.mp3', 100, 1, { duration: 200, md5: 'aaa' }), F(2, 'b.mp3', 100, 1, { duration: 200, md5: 'bbb' })]
    const r = porSonido(faltas, [A('x.mp3', 555, 9, { md5: 'bbb', duration: 200 }), A('y.mp3', 100, 1, { md5: 'ccc', duration: 200 }), A('z.mp3', 100, 1, { md5: null, duration: 200 })])
    expect(pares(r)).toEqual({ 'x.mp3': 2 })
  })
  it('dos desaparecidos con el mismo sonido y dos archivos: ninguno, salvo que los separe la versión o el nombre', () => {
    const faltas = [F(1, 'Uno/a.mp3', 100, 1, { duration: 200, md5: 'aaa' }), F(2, 'Dos/b.mp3', 100, 2, { duration: 200, md5: 'aaa' })]
    expect(pares(porSonido(faltas, [A('x.mp3', 100, 7, { md5: 'aaa', duration: 200 }), A('y.mp3', 100, 8, { md5: 'aaa', duration: 200 })]))).toEqual({})
    expect(pares(porSonido(faltas, [A('J/b.mp3', 100, 7, { md5: 'aaa', duration: 200 }), A('J/a.mp3', 100, 8, { md5: 'aaa', duration: 200 })]))).toEqual({ 'J/b.mp3': 2, 'J/a.mp3': 1 })
  })
})

describe('de a pares sin duda', () => {
  it('`unicos` no empareja nada que tenga dos de algún lado, ni lo que no tiene llave', () => {
    const k = (x: { k: string | null }) => x.k
    const r = unicos([{ k: 'a', id: 1 }, { k: 'b', id: 2 }, { k: 'b', id: 3 }, { k: null, id: 4 }], [{ k: 'a', rel: 'x' }, { k: 'b', rel: 'y' }, { k: null, rel: 'z' }], k, k)
    expect(pares(r)).toEqual({ x: 1 })
  })
})

describe('el paso del escaneo que no lee nada (mudarPorVersion)', () => {
  const fila = (id: number, rel: string, size = 100, mtime = 1000): Fila => ({ id, root_id: 1, rel_path: rel, size, mtime, duration: null, missing_at: null })
  const E = (rel: string, size = 100, mtime = 1000, f?: Fila): Encontrado => ({ rootId: 1, rel, abs: rel, size, mtime, kind: 'musica', fila: f })
  const mud = (r: ReturnType<typeof mudarPorVersion>) => Object.fromEntries(r.mudanzas.map((m) => [m.fila.id, m.a.rel]))

  it('dos temas que intercambian el lugar: cada fila sigue a su archivo y no queda nada para leer', () => {
    const a = fila(1, 'A.mp3', 100, 1000), b = fila(2, 'B.mp3', 100, 2000)
    const todo = [E('A.mp3', 100, 2000, a), E('B.mp3', 100, 1000, b)]
    expect(mud(mudarPorVersion([], todo))).toEqual({ 1: 'B.mp3', 2: 'A.mp3' })
    expect(todo).toEqual([])
  })
  it('un archivo que pisó a otro (el pisado ya no existe): nadie se muda a un lugar que otra fila sigue ocupando', () => {
    const a = fila(1, 'A.mp3', 100, 1000), b = fila(2, 'B.mp3', 100, 2000)
    const todo = [E('A.mp3', 100, 2000, a)] // en el lugar de A está ahora el archivo de B; B.mp3 ya no está
    expect(mud(mudarPorVersion([b], todo))).toEqual({})
    expect(todo).toHaveLength(1)
  })
  it('A se fue a un lugar nuevo y B tomó el lugar de A: los dos se mudan; lo que cambió sin ser de nadie se lee como siempre', () => {
    const a = fila(1, 'A.mp3', 100, 1000), b = fila(2, 'B.mp3', 100, 2000), c = fila(3, 'C.mp3', 100, 3000)
    const todo = [E('A.mp3', 100, 2000, a), E('Nuevo/A2.mp3', 100, 1000), E('C.mp3', 140, 3500, c)]
    expect(mud(mudarPorVersion([b], todo))).toEqual({ 1: 'Nuevo/A2.mp3', 2: 'A.mp3' })
    expect(todo.map((t) => [t.rel, t.fila?.id])).toEqual([['C.mp3', 3]])
  })
  // Una fila cuyo lugar sigue ocupado solo se muda si OTRA fila viene a ocupar ese lugar (un intercambio o una rueda). Si lo que hay
  // ahí no es de nadie (se editó, o es otro archivo), se queda: la copia de respaldo con la misma fecha no se lleva la historia.
  it('se hace una copia (misma fecha) y después se edita el original: la fila se queda en su lugar y la copia entra como nueva', () => {
    const a = fila(1, 'tema.mp3', 100, 1000)
    const todo = [E('tema.mp3', 140, 5000, a), E('tema - copia.mp3', 100, 1000)]
    const r = mudarPorVersion([], todo)
    expect(mud(r)).toEqual({})
    expect(todo.map((t) => [t.rel, t.fila?.id])).toEqual([['tema.mp3', 1], ['tema - copia.mp3', undefined]])
    expect(r.porNombre.size).toBe(0)
  })
  it('una carpeta entera respaldada adentro de la música y los originales editados: ninguna fila se va al respaldo', () => {
    const filas = [1, 2, 3, 4, 5].map((i) => fila(i, `Disco/0${i}.mp3`, 100 + i, 1000 + i))
    const todo = [...filas.map((f, i) => E(f.rel_path, 200 + i, 9000 + i, f)), ...filas.map((f) => E(f.rel_path.replace('Disco/', 'Disco - respaldo/'), f.size, f.mtime))]
    expect(mud(mudarPorVersion([], todo))).toEqual({})
    expect(todo.filter((t) => t.fila).map((t) => t.rel)).toEqual(filas.map((f) => f.rel_path))
  })
  it('una versión mejor toma el nombre y la vieja se guarda en otra carpeta: la fila se queda con el nombre', () => {
    const a = fila(1, 'tema.mp3', 100, 1000)
    const todo = [E('tema.mp3', 300, 7000, a), E('Viejos/tema.mp3', 100, 1000)]
    expect(mud(mudarPorVersion([], todo))).toEqual({})
  })
  it('en un pack, dos con el mismo tamaño y fecha: se rehace uno en su lugar y se copia el hermano: nadie se cruza', () => {
    const bajo = fila(1, 'Pack/bajo.wav', 100, 1000), bombo = fila(2, 'Pack/bombo.wav', 100, 1000)
    const todo = [E('Pack/bajo.wav', 100, 4000, bajo), E('Otra/bombo.wav', 100, 1000)]
    expect(mud(mudarPorVersion([], todo))).toEqual({})
    void bombo
  })
  it('una rueda de tres sigue andando, y con un cuarto que solo se editó en su lugar, ese se queda', () => {
    const a = fila(1, 'A.mp3', 100, 1000), b = fila(2, 'B.mp3', 100, 2000), c = fila(3, 'C.mp3', 100, 3000), d = fila(4, 'D.mp3', 100, 4000)
    const todo = [E('A.mp3', 100, 3000, a), E('B.mp3', 100, 1000, b), E('C.mp3', 100, 2000, c), E('D.mp3', 150, 9000, d), E('copia de D.mp3', 100, 4000)]
    expect(mud(mudarPorVersion([], todo))).toEqual({ 1: 'B.mp3', 2: 'C.mp3', 3: 'A.mp3' })
    expect(todo.map((t) => [t.rel, t.fila?.id])).toEqual([['D.mp3', 4], ['copia de D.mp3', undefined]])
  })
  it('un lugar que es de una fila de la papelera no entra en ninguna mudanza', () => {
    const todo = [{ ...E('Viejo.mp3', 100, 1000), ocupada: true }]
    const r = mudarPorVersion([fila(1, 'A.mp3', 100, 1000), fila(2, 'viejo.mp3', 100, 5)], todo)
    expect(mud(r)).toEqual({})
    expect(r.porNombre.size).toBe(0)
  })
})

describe('con muchos desaparecidos, mirar cada archivo leído no los recorre a todos', () => {
  it('20.000 desaparecidos con huella y 3.000 archivos nuevos: la cuenta no pasa de unos segundos (antes, 20 ms por archivo: un minuto)', () => {
    const db = openDb(':memory:')
    db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
    db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
    transaction(db, () => {
      const f = db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, duration, missing_at) VALUES (?, 1, ?, ?, 5, 'musica', 'mp3', ?, 'x')")
      const a = db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade, audio_md5, audio_size, audio_mtime) VALUES (?, ?, ?, 5, 'x', 'A', ?, ?, 5)")
      for (let i = 1; i <= 20000; i++) { f.run(i, `v/${i}.mp3`, 1000 + i, 100 + i); a.run(i, ANALYSIS_VERSION, 1000 + i, `md5-${i}`, 1000 + i) }
    })
    const anotados: (number | null)[] = []
    const alLeer = reconectarAlLeer({ db, porNombre: new Map(), anotar: (_t, _m, _e, id) => { anotados.push(id) }, dejar: () => {}, hilos: 1, cancel: () => false })
    const desde = performance.now()
    // ninguno dura lo que un desaparecido (medio segundo corrido): se anotan como nuevos al toque, sin esperar a comparar el sonido
    for (let i = 1; i <= 3000; i++) alLeer.mirar({ rootId: 1, rel: `n/${i}.mp3`, abs: '', size: 5, mtime: 9, kind: 'musica' }, { duration: 100.5 + i }, null)
    const ms = performance.now() - desde
    expect(anotados).toHaveLength(3000)
    expect(ms).toBeLessThan(5000)
    db.close()
  })
})

describe('lo que la ficha de un desaparecido promete', () => {
  it('no dice que al escanear se reconoce solo: se reconoce si se puede comprobar que es el mismo archivo', async () => {
    const { T } = await import('../apps/paila/ui/src/Detail.textos')
    for (const i of ['es', 'en'] as const) {
      ponerIdioma(i)
      try {
        expect(T.desaparecido).not.toMatch(/lo reconoce solo|on its own/)
        expect(T.desaparecido).toMatch(/comprobar que es el mismo archivo|check it's the same file/)
      } finally { ponerIdioma('es') }
    }
  })
})
