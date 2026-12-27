// «El mismo archivo» (core/mismo-archivo.ts) se decide por el archivo en el disco y no por el texto de la ruta: mayúsculas, acentos
// guardados de otra forma, enlaces de carpeta y enlaces duros. Dos archivos distintos nunca se toman por iguales, y cuando el disco
// no da un número confiable (discos de red) la respuesta es «no se sabe», que para quien pregunta es no mover nada.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Library } from '@paila/core/library'
import { mismoArchivo, temaDeEsteArchivo } from '@paila/core/mismo-archivo'
import { Replacer } from '@paila/core/replace'

let dir: string
const D = (...p: string[]) => path.join(dir, ...p)
const escribir = (p: string, texto: string) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, texto) }
type Visto = { dev: bigint; ino: bigint; size: bigint; mtimeNs: bigint }
/** Lo que el disco dice de cada archivo, cambiado por `como`: para armar discos que acá no hay. */
const disfrazar = (como: (p: string, s: Visto) => Partial<Visto>) => {
  const real = fs.statSync
  vi.spyOn(fs, 'statSync').mockImplementation(((p: fs.PathLike, o?: fs.StatSyncOptions) => {
    const s = real(p, o) as fs.Stats | fs.BigIntStats | undefined
    if (!o?.bigint || !s) return s
    const v = { dev: s.dev, ino: s.ino, size: s.size, mtimeNs: (s as fs.BigIntStats).mtimeNs } as Visto
    return { ...v, ...como(String(p), v) }
  }) as typeof fs.statSync)
}
/** Como un disco que no da número de archivo (algunos de red): 0 para todos. */
const sinNumero = () => disfrazar(() => ({ ino: 0n }))
/** Como la música en un disco y lo de `carpeta` en otro (exFAT y NTFS, la PC del autor): otro número de disco. */
const enOtroDisco = (carpeta: string, mas: Partial<Visto> = {}) => disfrazar((p, s) => (path.resolve(p).startsWith(carpeta) ? { dev: s.dev + 1n, ...mas } : {}))

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-mismo-'))
  escribir(D('M', 'Rock', 'Tema.mp3'), 'uno')
  escribir(D('M', 'Rock', 'Otro.mp3'), 'dos')
  fs.symlinkSync(D('M', 'Rock'), D('Atajo'), 'junction') // un enlace de carpeta (en Windows no pide permisos)
  fs.linkSync(D('M', 'Rock', 'Tema.mp3'), D('enlace duro.mp3'))
})
afterEach(() => vi.restoreAllMocks())
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('el mismo archivo, por el disco y no por la ruta', () => {
  it('la misma ruta, por un enlace de carpeta o por un enlace duro: es el mismo', () => {
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('M', 'Rock', 'Tema.mp3'))).toBe('si')
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('Atajo', 'Tema.mp3'))).toBe('si')
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('enlace duro.mp3'))).toBe('si')
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('M', 'Rock', '..', 'Rock', 'Tema.mp3'))).toBe('si')
  })

  it('con otras mayúsculas es el mismo solo si el disco lo abre así', () => {
    const otra = D('M', 'ROCK', 'TEMA.MP3')
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), otra)).toBe(fs.existsSync(otra) ? 'si' : 'no')
  })

  it('el acento guardado de la otra forma: el mismo si el disco lo toma por el mismo nombre, y si no, dos archivos distintos', () => {
    const nfc = D('M', 'Música'.normalize('NFC'), 'a.mp3'), nfd = D('M', 'Música'.normalize('NFD'), 'a.mp3')
    escribir(nfc, 'igual')
    if (fs.existsSync(nfd)) { expect(mismoArchivo(nfc, nfd)).toBe('si'); return } // Mac: un solo archivo
    escribir(nfd, 'igual') // Windows: son dos, aunque se lean igual y pesen lo mismo
    const t = new Date('2026-01-01T00:00:00Z')
    fs.utimesSync(nfc, t, t); fs.utimesSync(nfd, t, t)
    expect(mismoArchivo(nfc, nfd)).toBe('no')
  })

  it('dos archivos distintos nunca son el mismo, aunque pesen y daten igual; uno que no está, tampoco', () => {
    escribir(D('copia', 'Tema.mp3'), 'uno')
    const st = fs.statSync(D('M', 'Rock', 'Tema.mp3'))
    fs.utimesSync(D('copia', 'Tema.mp3'), st.atime, st.mtime)
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('copia', 'Tema.mp3'))).toBe('no')
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('M', 'Rock', 'Otro.mp3'))).toBe('no')
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('no', 'está.mp3'))).toBe('no')
  })

  it('sin número confiable: la ruta real decide el sí, el tamaño o la fecha el no, y lo demás no se sabe', () => {
    sinNumero()
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('Atajo', 'Tema.mp3'))).toBe('si') // la misma ruta real
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('copia', 'Tema.mp3'))).toBe('no-se') // pesan y datan igual
    escribir(D('copia', 'Más largo.mp3'), 'uno y algo más')
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('copia', 'Más largo.mp3'))).toBe('no')
    const viejo = new Date('2020-01-01T00:00:00Z')
    escribir(D('copia', 'De otro día.mp3'), 'uno'); fs.utimesSync(D('copia', 'De otro día.mp3'), viejo, viejo)
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('copia', 'De otro día.mp3'))).toBe('no')
  })
})

describe('dos discos distintos', () => {
  it('una copia exacta en otro disco (pesa y data igual) es otro archivo: tiene otro número', () => {
    enOtroDisco(D('copia'))
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('copia', 'Tema.mp3'))).toBe('no')
  })

  it('con el mismo número en discos que figuran distintos (el mismo disco por dos caminos) y todo igual, no se sabe; si pesa distinto, es otro', () => {
    const num = fs.statSync(D('M', 'Rock', 'Tema.mp3'), { bigint: true }).ino
    enOtroDisco(D('copia'), { ino: num })
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('copia', 'Tema.mp3'))).toBe('no-se')
    expect(mismoArchivo(D('M', 'Rock', 'Tema.mp3'), D('copia', 'Más largo.mp3'))).toBe('no')
  })
})

describe('el tema de tu música que es este archivo', () => {
  let lib: Library, id: number, otro: number
  const rootPath = (rid: number) => lib.roots().find((r) => r.id === rid && r.available)?.path ?? null
  const fila = (rel: string) => {
    const st = fs.statSync(D('M', ...rel.split('/')))
    return Number(lib.db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext) VALUES (1, ?, ?, ?, 'musica', 'mp3')").run(rel, st.size, Math.round(st.mtimeMs)).lastInsertRowid)
  }
  beforeAll(async () => {
    lib = new Library(D('paila.db'), null)
    await lib.addRoot(D('M'), [{ rel: '', kind: 'musica' }])
    id = fila('Rock/Tema.mp3'); otro = fila('Rock/Otro.mp3')
  })
  afterAll(() => lib.close())

  it('lo encuentra por su lugar, también por un enlace de carpeta y con la ruta escrita de otra forma', () => {
    for (const raiz of [rootPath, null]) { // sin `raiz`, donde la base vio la carpeta la última vez
      expect(temaDeEsteArchivo(lib.db, D('M', 'Rock', 'Tema.mp3'), { raiz })).toEqual({ id, rel: 'Rock/Tema.mp3', seguro: true })
      expect(temaDeEsteArchivo(lib.db, D('Atajo', 'Tema.mp3'), { raiz })?.id).toBe(id)
      expect(temaDeEsteArchivo(lib.db, D('Atajo', 'Otro.mp3'), { raiz })?.id).toBe(otro)
    }
    if (fs.existsSync(D('M', 'ROCK', 'TEMA.MP3'))) expect(temaDeEsteArchivo(lib.db, D('m', 'ROCK', 'TEMA.MP3'), { raiz: rootPath })?.id).toBe(id)
  })

  it('un enlace duro afuera de tu música: solo a fondo, que es como se mira antes de revisar o de mover', () => {
    expect(temaDeEsteArchivo(lib.db, D('enlace duro.mp3'), { raiz: rootPath })).toBeNull()
    expect(temaDeEsteArchivo(lib.db, D('enlace duro.mp3'), { raiz: rootPath, aFondo: true })?.id).toBe(id)
  })

  it('la fecha de la base no decide: tras escribir un tag queda sin redondear, y el enlace duro se encuentra igual', () => {
    lib.db.prepare('UPDATE files SET mtime = mtime + 0.8147 WHERE id = ?').run(id) // como la deja core/changes-file.ts en NTFS
    expect(temaDeEsteArchivo(lib.db, D('enlace duro.mp3'), { raiz: rootPath, aFondo: true })?.id).toBe(id)
    expect(temaDeEsteArchivo(lib.db, D('Atajo', 'Tema.mp3'), { raiz: rootPath })?.id).toBe(id)
  })

  it('la carpeta o el archivo con otras mayúsculas y acentos que en la base (Á/á, Ñ/ñ), aunque otro programa lo haya cambiado', () => {
    escribir(D('M', 'Álbum', 'Ñandú.mp3'), 'tres')
    if (!fs.existsSync(D('M', 'álbum', 'ñandú.MP3'))) return // un disco que distingue mayúsculas: son otros archivos
    // la base lo vio como «álbum/ñandú.MP3», con otro tamaño y otra fecha: lo renombraron a mano y otro programa lo reescribió
    const viejo = Number(lib.db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext) VALUES (1, ?, 999, 1.5, 'musica', 'mp3')").run('álbum/ñandú.MP3'.normalize('NFC')).lastInsertRowid)
    expect(temaDeEsteArchivo(lib.db, D('M', 'Álbum', 'Ñandú.mp3'), { raiz: rootPath })).toEqual({ id: viejo, rel: 'álbum/ñandú.MP3'.normalize('NFC'), seguro: true })
    lib.db.prepare('DELETE FROM files WHERE id = ?').run(viejo) // el índice se entera solo: la base cambió
    expect(temaDeEsteArchivo(lib.db, D('M', 'Álbum', 'Ñandú.mp3'), { raiz: rootPath, aFondo: true })).toBeNull()
  })

  it('si no se puede comprobar en el disco, no dice que es tuyo: dice que no es seguro', () => {
    sinNumero()
    expect(temaDeEsteArchivo(lib.db, D('copia', 'Tema.mp3'), { raiz: rootPath, aFondo: true })).toEqual({ id, rel: 'Rock/Tema.mp3', seguro: false })
    expect(temaDeEsteArchivo(lib.db, D('Atajo', 'Tema.mp3'), { raiz: rootPath, aFondo: true })).toMatchObject({ id, seguro: true }) // la ruta real sí alcanza
  })

  it('una copia en otro lado no es tu tema, ni un archivo nuevo adentro de tu música que todavía no tiene fila', () => {
    expect(temaDeEsteArchivo(lib.db, D('copia', 'Tema.mp3'), { raiz: rootPath, aFondo: true })).toBeNull()
    escribir(D('M', 'NAPIA', 'recién bajado.mp3'), 'nuevo')
    expect(temaDeEsteArchivo(lib.db, D('M', 'NAPIA', 'recién bajado.mp3'), { raiz: rootPath, aFondo: true })).toBeNull()
  })

  it('lo de la papelera y lo de un disco desconectado no cuentan; lo que figura desaparecido y está ahí, sí', () => {
    lib.db.prepare('UPDATE files SET missing_at = ? WHERE id = ?').run('2026-12-01', id)
    expect(temaDeEsteArchivo(lib.db, D('M', 'Rock', 'Tema.mp3'), { raiz: rootPath })?.id).toBe(id)
    lib.db.prepare('UPDATE files SET missing_at = NULL, trashed_at = ? WHERE id = ?').run('2026-12-01', id)
    expect(temaDeEsteArchivo(lib.db, D('M', 'Rock', 'Tema.mp3'), { raiz: rootPath, aFondo: true })).toBeNull()
    lib.db.prepare('UPDATE files SET trashed_at = NULL WHERE id = ?').run(id)
    expect(temaDeEsteArchivo(lib.db, D('M', 'Rock', 'Tema.mp3'), { raiz: () => null, aFondo: true })).toBeNull()
  })

  it('barrera 3: el reemplazo se niega si el nuevo y el viejo son el mismo archivo, llegue por donde llegue, y no mueve nada', async () => {
    const replacer = new Replacer(lib.db, rootPath, 'no-se-usa', 'no-se-usa')
    const o = { keepTags: true, keepCover: true, sameName: true }
    for (const nuevo of [D('M', 'Rock', 'Tema.mp3'), D('Atajo', 'Tema.mp3'), D('enlace duro.mp3')]) {
      await expect(replacer.replace(id, nuevo, o)).rejects.toThrow(/no se reemplaza por sí mismo/)
    }
    // sin número confiable y sin poder distinguirlos: tampoco se toca
    sinNumero()
    await expect(replacer.replace(id, D('copia', 'Tema.mp3'), o)).rejects.toThrow(/por las dudas, no se tocó nada/)
    vi.restoreAllMocks()
    expect(fs.readFileSync(D('M', 'Rock', 'Tema.mp3'), 'utf8')).toBe('uno')
    expect(fs.existsSync(D('M', '_PAILA'))).toBe(false) // ni un instante en la papelera
    expect(lib.db.prepare('SELECT COUNT(*) AS n FROM op_journal').get()).toEqual({ n: 0 })
    expect(lib.db.prepare('SELECT COUNT(*) AS n FROM replacements').get()).toEqual({ n: 0 })
  })
})
