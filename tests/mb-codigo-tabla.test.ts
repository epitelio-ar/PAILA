// Ningún tema queda peor con código de grabación que sin código (revisión del 26/12): la misma tabla de casos, corrida de las
// dos formas. El código dice QUÉ GRABACIÓN es; no dice de qué disco ni de qué año es el tema original, y no reemplaza a lo que ya
// salía bien por el sonido y por el nombre (core/mb-codigo.ts). Con respuestas inventadas de MusicBrainz; sin red ni música de nadie.
import { describe, expect, it } from 'vitest'
import { MusicBrainz } from '@paila/core/musicbrainz'
import { deMusicBrainz } from '@paila/core/revision-internet'
import { leerNota } from '@paila/core/changes-nota'
import { genreReport } from '@paila/core/genres-find'
import { cleanedRows } from '@paila/core/official-filas'
import { recKey } from '@paila/core/official-findings'
import { OnlineCache } from '@paila/core/online/http'
import { baseConDiscos, res } from './motor-base'

const base = baseConDiscos(1) // «Artista 1» - «Tema 1-1», «Tema 1-2», «Tema 1-3», de 200 s, en «Disco 1», sin año ni pista
const COD = 'ARF411800001'
type Rec = Record<string, unknown>
const disco = (titulo: string, fecha: string, extra: Rec = {}): Rec => ({ id: `rel-${titulo}`, title: titulo, date: fecha, status: 'Official', 'release-group': { id: `g-${titulo}`, 'primary-type': 'Album' }, media: [{ position: 1, 'track-offset': 0, track: [{ number: '1' }] }], ...extra })
const recopilacion = (titulo: string, fecha: string) => disco(titulo, fecha, { 'release-group': { id: `g-${titulo}`, 'primary-type': 'Album', 'secondary-types': ['Compilation'] } })
const grab = (id: string, title: string, fecha: string, releases: Rec[], extra: Rec = {}): Rec => ({ id, title, score: 100, length: 200_000, 'first-release-date': fecha, 'artist-credit': [{ name: 'Artista 1', artist: { name: 'Artista 1' } }], releases, tags: [{ name: 'rock', count: 2 }], ...extra })

interface Caso {
  que: string
  /** cómo está el tema 1 antes de buscar */ tema?: { title?: string; album?: string | null; year?: string | null }
  /** lo que MusicBrainz tiene con el código del archivo */ delCodigo: Rec[]
  /** lo que MusicBrainz trae por el nombre con que se pregunta */ porNombre: (titulo: string) => Rec[]
  /** el sonido (AcoustID) reconoce estas grabaciones */ sonido?: Rec[]
  /** lo que va tildado, con y sin código: «campo=valor» */ tildado: string[]
  /** lo que va sin tildar sin código; y, si sin código no había nada, lo que el código ofrece sin tildar */ sinTildar: string[]; sinTildarConCodigo?: string[]
  /** el código y la otra fuente no dicen la misma versión: con código queda lo mismo que sin código, pero nada tildado, y se dice esto */ desacuerdo?: string
}
const vivo = { 'release-group': { id: 'g-vivo', 'primary-type': 'Album', 'secondary-types': ['Live'] } }
const simple = { 'release-group': { id: 'g-simple', 'primary-type': 'Single' } }

const original = grab('orig', 'Tema 1-1', '1989-05-01', [disco('El original', '1989-05-01')])
const remaster = grab('rem', 'Tema 1-1', '2023-02-03', [disco('El original (2023 Remaster)', '2023-02-03')], { disambiguation: '2023 remaster' })
const CASOS: Caso[] = [
  { que: 'código bueno, de la misma grabación que encuentra el nombre', tema: { album: null }, delCodigo: [original], porNombre: () => [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [] },
  { que: 'código de una remasterización aparte: el año y el disco siguen siendo los originales', tema: { album: null }, delCodigo: [remaster], porNombre: () => [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [] },
  { que: 'código de una recopilación sin marcar', tema: { album: null }, delCodigo: [grab('comp', 'Tema 1-1', '2023-02-03', [disco('Lo mejor', '2023-02-03')])], porNombre: () => [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [] },
  { que: 'código de una recopilación marcada: no se pierde el disco bueno', tema: { album: null }, delCodigo: [grab('comp', 'Tema 1-1', '2023-02-03', [recopilacion('Grandes éxitos', '2023-02-03')])], porNombre: () => [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [] },
  { que: 'un tema que ya dice 2023 sigue recibiendo la corrección a 1989 (D137)', tema: { album: 'El original (2023 Remaster)', year: '2023' }, delCodigo: [remaster], porNombre: () => [original],
    tildado: ['genre=Rock'], sinTildar: ['year=1989'] },
  { que: '«Tema 1-1» con el código de «Tema 1-2» (la pista de al lado): queda lo del nombre, sin tildar', tema: { album: null }, delCodigo: [grab('otra', 'Tema 1-2', '2001-01-01', [disco('Otro disco', '2001-01-01')])], porNombre: (t) => (t === 'Tema 1-1' ? [original] : []),
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice «Tema 1-2» y por el nombre se encontró «Tema 1-1»' },
  { que: '«Tema 1-1» con el código de «Tema 1-1 (Live)»: queda lo del nombre, sin tildar', tema: { album: null }, delCodigo: [grab('vivo', 'Tema 1-1 (Live)', '1995-01-01', [disco('En vivo en Obras', '1995-01-01')])], porNombre: (t) => (t === 'Tema 1-1' ? [original] : []),
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice en vivo y por el nombre se encontró de estudio' },
  { que: '«Part 1» con el código de «Part 2»', tema: { title: 'Suite, Part 1', album: null }, delCodigo: [grab('p2', 'Suite, Part 2', '2001-01-01', [disco('Otro disco', '2001-01-01')])], porNombre: (t) => (t === 'Suite, Part 1' ? [grab('p1', t, '1989-05-01', [disco('El original', '1989-05-01')])] : []),
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice «Suite, Part 2» y por el nombre se encontró «Suite, Part 1»' },
  { que: '«Ya» con el código de «No»', tema: { title: 'Ya', album: null }, delCodigo: [grab('no', 'No', '2001-01-01', [disco('Otro disco', '2001-01-01')])], porNombre: (t) => (t === 'Ya' ? [grab('ya', t, '1989-05-01', [disco('El original', '1989-05-01')])] : []),
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice «No» y por el nombre se encontró «Ya»' },
  { que: 'por el sonido, con el código de una remasterización', tema: { album: null }, delCodigo: [remaster], porNombre: () => [], sonido: [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [] },
  // solo el código: el disco y el año son los de esa grabación sola, que puede ser una reedición o una recopilación sin marcar
  { que: 'solo el código lo encuentra: se ofrece, sin tildar nada', tema: { album: null }, delCodigo: [grab('comp', 'Tema 1-1', '2005-01-01', [disco('Lo mejor', '2005-01-01')])], porNombre: () => [],
    tildado: [], sinTildar: [], sinTildarConCodigo: ['album=Lo mejor', 'genre=Rock', 'track=1', 'year=2005'] },
  { que: 'el sonido trae el simple de 1989 y el código una recopilación sin marcar de 2005: no gana la de 2005', tema: { album: null }, delCodigo: [grab('comp', 'Tema 1-1', '2005-01-01', [disco('Lo mejor', '2005-01-01')])], porNombre: () => [], sonido: [grab('s', 'Tema 1-1', '1989-05-01', [disco('Tema 1-1', '1989-05-01', simple)])],
    tildado: ['album=Tema 1-1', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [] },
  // una edición de la lista corta («single edit») confirma; una aclaración con algo más («… from "Otro disco"») no: sin tildar y dicho
  { que: 'código con la aclaración «single edit»', tema: { album: null }, delCodigo: [{ ...original, id: 'se', disambiguation: 'single edit' }], porNombre: () => [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [] },
  { que: 'código con una aclaración que nombra un disco («album version from "Live Through This"»)', tema: { album: null }, delCodigo: [{ ...original, id: 'av', disambiguation: 'album version from "Live Through This"' }], porNombre: () => [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice «Tema 1-1 (album version from "Live Through This")» y por el nombre se encontró «Tema 1-1»' },
  // «dub» sí es otra versión, pero si el nombre trae esa misma grabación queda igual que sin código
  { que: 'código de un dub que el nombre también encuentra', tema: { album: null }, delCodigo: [{ ...original, disambiguation: 'dub' }], porNombre: () => [{ ...original, disambiguation: 'dub' }],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [] },
  // el sonido y el código no dicen la misma versión: queda lo del sonido, nada tildado, y se dice
  { que: 'sonido en vivo (aclarado) y código de estudio', tema: { album: null }, delCodigo: [original], porNombre: () => [], sonido: [grab('v', 'Tema 1-1', '1995-03-04', [disco('Una noche', '1995-03-04')], { disambiguation: 'live, 1995-03-04' })],
    tildado: ['album=Una noche', 'genre=Rock', 'track=1', 'year=1995'], sinTildar: [], desacuerdo: 'El código dice de estudio y el sonido dice en vivo' },
  { que: 'sonido de un disco en vivo (por el tipo de disco) y código de estudio', tema: { album: null }, delCodigo: [original], porNombre: () => [], sonido: [grab('v', 'Tema 1-1', '1995-03-04', [disco('Una noche', '1995-03-04', vivo)])],
    tildado: ['genre=Rock'], sinTildar: ['year=1995'], desacuerdo: 'El código dice de estudio y el sonido dice en vivo' },
  { que: 'sonido «Tema 1-1 (Live)» y código de estudio', tema: { album: null }, delCodigo: [original], porNombre: () => [], sonido: [grab('v', 'Tema 1-1 (Live)', '1995-03-04', [disco('Una noche', '1995-03-04')])],
    tildado: [], sinTildar: ['album=Una noche', 'genre=Rock', 'track=1', 'year=1995'], desacuerdo: 'El código dice de estudio y el sonido dice en vivo' },
  { que: 'sonido «Tema 1-1 (Fulano Remix)» y código del original', tema: { album: null }, delCodigo: [original], porNombre: () => [], sonido: [grab('r', 'Tema 1-1 (Fulano Remix)', '2001-01-01', [disco('Remixes', '2001-01-01')])],
    tildado: [], sinTildar: ['genre=Rock', 'year=2001'], desacuerdo: 'El código dice de estudio y el sonido dice remix' },
  { que: 'sonido estéreo y código mono', tema: { album: null }, delCodigo: [{ ...original, id: 'm', disambiguation: 'mono' }], porNombre: () => [], sonido: [{ ...original, id: 'e', disambiguation: 'stereo' }],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice mono y el sonido dice estéreo' },
  { que: 'sonido mono y código estéreo', tema: { album: null }, delCodigo: [{ ...original, id: 'e', disambiguation: 'stereo' }], porNombre: () => [], sonido: [{ ...original, id: 'm', disambiguation: 'original mono mix' }],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice estéreo y el sonido dice mono' },
  { que: 'sonido de estudio y código en vivo: no se pierde el disco bueno, pero no va tildado', tema: { album: null }, delCodigo: [grab('v', 'Tema 1-1', '1995-03-04', [disco('Una noche', '1995-03-04', vivo)], { disambiguation: 'live' })], porNombre: () => [], sonido: [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice en vivo y el sonido dice de estudio' },
  { que: 'por el nombre solo aparece la de estudio y el código dice en vivo', tema: { album: null }, delCodigo: [grab('v', 'Tema 1-1', '1995-03-04', [disco('Una noche', '1995-03-04', vivo)], { disambiguation: 'live' })], porNombre: () => [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice en vivo y por el nombre se encontró de estudio' },
  // EL CRITERIO (mb-codigo.ts, conElCodigo): el sonido trae «Tema 1-1» de estudio y el código apunta a OTRA grabación. Ninguno tiene arreglo propio
  { que: 'sonido de estudio y código de «Tema 1-1 (Live)»', tema: { album: null }, delCodigo: [grab('x', 'Tema 1-1 (Live)', '1995-01-01', [disco('Una noche', '1995-01-01')])], porNombre: () => [], sonido: [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice en vivo y el sonido dice de estudio' },
  { que: 'sonido de estudio y código de «Tema 1-1 - Live»', tema: { album: null }, delCodigo: [grab('x', 'Tema 1-1 - Live', '1995-01-01', [disco('Una noche', '1995-01-01')])], porNombre: () => [], sonido: [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice en vivo y el sonido dice de estudio' },
  { que: 'sonido de estudio y código de «Tema 1-1-Live»', tema: { album: null }, delCodigo: [grab('x', 'Tema 1-1-Live', '1995-01-01', [disco('Una noche', '1995-01-01')])], porNombre: () => [], sonido: [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice «Tema 1-1-Live» y el sonido dice «Tema 1-1»' },
  { que: 'sonido de estudio y código de «Tema 1-1 (Fulano Remix)»', tema: { album: null }, delCodigo: [grab('x', 'Tema 1-1 (Fulano Remix)', '2001-01-01', [disco('Remixes', '2001-01-01')])], porNombre: () => [], sonido: [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice remix y el sonido dice de estudio' },
  { que: 'sonido de estudio y código de «Tema 1-1 (Live Forever Mix)»', tema: { album: null }, delCodigo: [grab('x', 'Tema 1-1 (Live Forever Mix)', '2001-01-01', [disco('Remixes', '2001-01-01')])], porNombre: () => [], sonido: [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice en vivo y el sonido dice de estudio' },
  { que: 'sonido de estudio y código con la aclaración «BBC session»', tema: { album: null }, delCodigo: [grab('x', 'Tema 1-1', '1990-01-01', [disco('En la radio', '1990-01-01')], { disambiguation: 'BBC session' })], porNombre: () => [], sonido: [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice «Tema 1-1 (BBC session)» y el sonido dice «Tema 1-1»' },
  { que: 'sonido de estudio y código con la aclaración «take 2»', tema: { album: null }, delCodigo: [grab('x', 'Tema 1-1', '1989-05-01', [disco('Las tomas', '2010-01-01')], { disambiguation: 'take 2' })], porNombre: () => [], sonido: [original],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice «Tema 1-1 (take 2)» y el sonido dice «Tema 1-1»' },
  { que: 'el sonido trae la de estudio y la del vivo, y el código es la del vivo: no lleva lo tildado hacia otra versión', tema: { album: null }, delCodigo: [grab('v', 'Tema 1-1', '1995-03-04', [disco('Una noche', '1995-03-04', vivo)], { disambiguation: 'live' })], porNombre: () => [], sonido: [original, grab('v', 'Tema 1-1', '1995-03-04', [disco('Una noche', '1995-03-04', vivo)], { disambiguation: 'live' })],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [], desacuerdo: 'El código dice en vivo y el sonido dice de estudio' },
  { que: 'el sonido trae la de estudio y la del vivo, y el código es la de estudio: la misma grabación, tildado', tema: { album: null }, delCodigo: [original], porNombre: () => [], sonido: [original, grab('v', 'Tema 1-1', '1995-03-04', [disco('Una noche', '1995-03-04', vivo)], { disambiguation: 'live' })],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [] },
  // el código está en mono y en estéreo, y el sonido dice cuál: queda como sin código
  { que: 'código en mono y en estéreo, y el sonido dice estéreo', tema: { album: null }, delCodigo: [{ ...original, id: 'm', disambiguation: 'mono' }, { ...original, id: 'e', disambiguation: 'stereo' }], porNombre: () => [], sonido: [{ ...original, id: 'e', disambiguation: 'stereo' }],
    tildado: ['album=El original', 'genre=Rock', 'track=1', 'year=1989'], sinTildar: [] },
  { que: 'solo una parecida por el código: se ofrece, sin tildar nada', tema: { album: null }, delCodigo: [grab('otra', 'Tema 1-2', '2001-01-01', [disco('Otro disco', '2001-01-01')])], porNombre: () => [],
    tildado: [], sinTildar: [], sinTildarConCodigo: ['album=Otro disco', 'genre=Rock', 'track=1', 'year=2001'] },
]

async function correr(c: Caso, conCodigo: boolean) {
  const db = base.db
  db.prepare('DELETE FROM files WHERE id != 1').run()
  if (c.tema) for (const [k, v] of Object.entries(c.tema)) db.prepare(`UPDATE files SET ${k} = ? WHERE id = 1`).run(v)
  if (conCodigo) db.prepare('INSERT INTO file_isrc (file_id, size, mtime, isrc) VALUES (1, 1000, 1, ?)').run(COD)
  const pedidos: string[] = []
  const fetchFn = async (url: string) => {
    const u = decodeURIComponent(url); pedidos.push(u)
    if (u.includes('isrc:(')) return res(200, { count: c.delCodigo.length, recordings: c.delCodigo.map((r) => ({ ...r, isrcs: [COD] })) })
    if (u.includes('rid:(')) return res(200, { recordings: c.sonido ?? [] })
    const m = u.match(/recording:"([^"]*)"/)
    return res(200, { recordings: m ? c.porNombre(m[1]) : [] })
  }
  const mb = new MusicBrainz(db, 't', fetchFn as never, 0)
  if (c.sonido) mb.sonidoDe = async () => c.sonido!.map((r) => String(r.id))
  await mb.run(() => {}, () => false)
  const r = deMusicBrainz(mb.proposals().filter((p) => p.fileId === 1))
  const lista = (xs: { field: string; value: string | null }[]) => xs.map((x) => `${x.field}=${x.value}`).sort()
  const p = mb.proposals().find((x) => x.fileId === 1)
  // lo propuesto, sin el tilde ni la nota: los datos elegidos y cada campo con su valor
  const crudo = p && { album: p.album, year: p.year, releaseId: p.releaseId, anioOriginal: p.anioOriginal, discos: p.discos, pistas: p.pistas, mbid: p.mbid, campos: p.fills.map((f) => `${f.field}=${f.value}`).sort() }
  return { crudo, tildado: lista(r.seguros), sinTildar: lista(r.dudosos), pedidos: pedidos.length, confianza: p?.confidence, nota: [...r.seguros, ...r.dudosos].map((x) => leerNota(JSON.stringify(x.nota ?? null))?.texto).find(Boolean) }
}

describe('Con código y sin código: ningún tema queda peor', () => {
  // LA PRUEBA GENERAL: lo que se propone con código es idéntico, campo por campo, a lo que se propone sin código. Solo pueden
  // cambiar el tilde (de puesto a sacado, nunca al revés) y la nota. Lo único que el código agrega es ofrecer SIN tildar un tema
  // del que sin código no había nada.
  for (const c of CASOS) {
    it(c.que, async () => {
      const sin = await correr(c, false)
      expect({ tildado: sin.tildado, sinTildar: sin.sinTildar }).toEqual({ tildado: [...c.tildado].sort(), sinTildar: [...c.sinTildar].sort() })
      for (const t of ['mb_lookup', 'online_cache']) base.db.prepare(`DELETE FROM ${t}`).run()
      const con = await correr(c, true)
      for (const x of con.tildado) expect(sin.tildado).toContain(x)
      if (!sin.crudo) return expect({ tildado: con.tildado, sinTildar: con.sinTildar }).toEqual({ tildado: [], sinTildar: [...(c.sinTildarConCodigo ?? [])].sort() })
      expect(con.crudo).toEqual(sin.crudo)
      expect(con.tildado).toEqual(c.desacuerdo ? [] : sin.tildado)
      if (c.desacuerdo) { expect(con.nota).toBe(c.desacuerdo); expect(con.confianza).toBe('media') }
    })
  }

  it('lo que cuesta: un pedido más a MusicBrainz por tanda (hasta 25 códigos), ninguno más por tema', async () => {
    const c = CASOS[1]
    expect((await correr(c, true)).pedidos).toBe(2) // el de los códigos de la tanda y el del nombre
  })

  it('la nota no dice que el disco salió de todas las grabaciones cuando salió solo de la del código', async () => {
    const solo = await correr(CASOS.find((c) => c.que.startsWith('solo el código'))!, true)
    expect(solo.nota).toBe('Solo por el código de grabación del archivo')
    expect(solo.confianza).toBe('media')
  })

  it('y cuando el código coincide con lo que encontró el nombre, dice eso', async () => {
    expect((await correr(CASOS[0], true)).nota).toBe('Por el nombre; el código de grabación lo confirma')
  })

  it('lo que solo se llama parecido no dice «confianza alta», aunque el disco lo comparta la carpeta', async () => {
    expect((await correr(CASOS.at(-1)!, true)).confianza).toBe('media')
  })
})

describe('Con código y sin código, en una carpeta de varios temas: el código de un tema no cambia lo que se les propone a los otros', () => {
  const reed = (n: number) => disco('Reedición', '2009-01-01', { media: [{ position: 1, 'track-offset': n - 1, track: [{ number: String(n) }] }] })
  const delNombre = (t: string): Rec[] => [grab(`n-${t}`, t, '2009-01-01', [reed(Number(t.slice(-1)))])]
  const otroDisco = (id: string, title: string, extra: Rec = {}) => grab(id, title, '1989-05-01', [disco('El original', '1989-05-01'), disco('Verano 99', '1999-01-01')], extra)
  /** Los tres temas de la carpeta, sin disco; el tema 1 con código (o no). Devuelve lo propuesto a cada uno. */
  async function carpeta(delCodigo: Rec[], porNombre: (t: string) => Rec[], conCodigo: boolean, conDisco = false) {
    const db = base.db
    for (const t of ['mb_lookup', 'online_cache', 'file_isrc']) db.prepare(`DELETE FROM ${t}`).run()
    if (!conDisco) db.prepare('UPDATE files SET album = NULL').run()
    if (conCodigo) db.prepare('INSERT INTO file_isrc (file_id, size, mtime, isrc) VALUES (1, 1000, 1, ?)').run(COD)
    const fetchFn = async (url: string) => {
      const u = decodeURIComponent(url)
      if (u.includes('isrc:(')) return res(200, { count: delCodigo.length, recordings: delCodigo.map((r) => ({ ...r, isrcs: [COD] })) })
      const m = u.match(/recording:"([^"]*)"/)
      return res(200, { recordings: m ? porNombre(m[1]) : [] })
    }
    const mb = new MusicBrainz(db, 't', fetchFn as never, 0)
    await mb.run(() => {}, () => false)
    return [1, 2, 3].map((id) => {
      const p = mb.proposals().find((x) => x.fileId === id)
      const r = deMusicBrainz(p ? [p] : [])
      const lista = (xs: { field: string; value: string | null }[]) => xs.map((x) => `${x.field}=${x.value}`).sort()
      return { crudo: p && { album: p.album, year: p.year, releaseId: p.releaseId, anioOriginal: p.anioOriginal, discos: p.discos, pistas: p.pistas, carpeta: p.carpeta, confianza: p.confidence, campos: p.fills.map((f) => `${f.field}=${f.value}`).sort() }, tildado: lista(r.seguros), sinTildar: lista(r.dudosos) }
    })
  }

  // Un tema que SOLO encontró el código no puede cambiarles nada a sus vecinos de disco, ni siquiera el tilde (revisión del 26/12:
  // el año del vecino pasaba de 2008 sin tildar a 2009 tildado). Los vecinos: original 2008 en un disco de 2009, que ya dice su tag.
  const enDisco = (primero: string, t: string, extra: Rec = {}) => grab(`g-${t}-${primero}`, t, `${primero}-01-01`, [disco('Disco 1', '2009-01-01', { media: [{ position: 1, 'track-offset': Number(t.slice(-1)) - 1, track: [{ number: t.slice(-1) }] }] })], extra)
  const vecinos = (t: string) => (t === 'Tema 1-1' ? [] : [enDisco('2008', t)])
  for (const [que, delCodigo] of [
    ['con un año original cercano (2007)', [enDisco('2007', 'Tema 1-1')]],
    ['con un año original mucho más viejo (1989)', [enDisco('1989', 'Tema 1-1')]],
    ['por una grabación parecida, de 2007', [enDisco('2007', 'Tema 1-1 (Demo)')]],
  ] as const) it(`el año: un tema que solo encontró el código, ${que}, no les cambia nada a sus vecinos de disco`, async () => {
    const sin = await carpeta([], vecinos, false, true)
    expect(sin[0].crudo).toBeUndefined()
    expect(sin[1].sinTildar).toContain('year=2008')
    const con = await carpeta([...delCodigo], vecinos, true, true)
    expect(con[0].crudo?.campos.length).toBeGreaterThan(0) // el suyo se ofrece…
    expect(con[0].tildado).toEqual([]) // …sin tildar
    expect(con.slice(1)).toEqual(sin.slice(1)) // los vecinos, idénticos campo por campo, tilde incluido
  })

  it('el género: un tema que solo encontró el código no cambia la sugerencia de Géneros de otro tema del disco', async () => {
    // el vecino tiene dos estilos empatados en Discogs: desempata lo que dijo internet de los demás temas (genres-find.ts, prior)
    const generos = () => {
      new OnlineCache(base.db).put('discogs', recKey('Artista 1', 'Tema 1-2'), 'ok', [{ credit: [{ name: 'Artista 1' }], styles: ['House', 'Techno'], genres: ['Electronic'] }])
      return genreReport(base.db, cleanedRows(base.db)).proposals.filter((p) => p.fileId !== 1).sort((a, b) => a.fileId - b.fileId)
    }
    await carpeta([], vecinos, false, true)
    const sin = generos()
    expect(sin.find((p) => p.title === 'Tema 1-2')?.genre).toBe('House')
    await carpeta([enDisco('2007', 'Tema 1-1', { tags: [{ name: 'techno', count: 5 }] })], vecinos, true, true)
    expect(generos()).toEqual(sin)
  })

  it('el código confirma con otra grabación, que está en otros discos: los tres temas quedan idénticos, con el disco que ya salía', async () => {
    const sin = await carpeta([], delNombre, false)
    expect(sin.map((x) => x.crudo?.album)).toEqual(['Reedición', 'Reedición', 'Reedición'])
    expect(sin[0].tildado).toContain('album=Reedición')
    const con = await carpeta([otroDisco('c', 'Tema 1-1')], delNombre, true)
    expect(con).toEqual(sin) // ni «Verano 99» ni «El original» 1989: el código no elige el disco, ni el suyo ni el de la carpeta
  })

  it('el código no coincide: los otros dos idénticos; el suyo, los mismos datos sin tildar', async () => {
    const sin = await carpeta([], delNombre, false)
    const con = await carpeta([otroDisco('c', 'Tema 1-1', { disambiguation: 'live' })], delNombre, true)
    expect(con.slice(1)).toEqual(sin.slice(1))
    expect(con[0].crudo).toEqual({ ...sin[0].crudo, confianza: 'media' }) // lo que no va tildado no dice «alta»
    expect({ tildado: con[0].tildado, sinTildar: con[0].sinTildar }).toEqual({ tildado: [], sinTildar: [...sin[0].tildado, ...sin[0].sinTildar].sort() })
  })

  it('solo el código encuentra su tema: se ofrece sin tildar, y los otros dos quedan idénticos (no elige el disco de la carpeta)', async () => {
    const sinEl1 = (t: string) => (t === 'Tema 1-1' ? [] : delNombre(t))
    const sin = await carpeta([], sinEl1, false)
    expect(sin[0].crudo).toBeUndefined()
    const con = await carpeta([otroDisco('c', 'Tema 1-1')], sinEl1, true)
    expect(con.slice(1)).toEqual(sin.slice(1))
    expect(con[0].tildado).toEqual([])
    expect(con[0].sinTildar.length).toBeGreaterThan(0)
  })
})
