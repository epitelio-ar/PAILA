// NAPIA, la carpeta entera de un disco de punta a punta (E177, 22/12), con un sockseek contado a mano que avisa EN LA FORMA REAL
// (tests/napia-disco-ayuda.ts: todos los archivos pedidos juntos al empezar, con la tapa y el .cue; el avance por peso; un aviso por
// archivo al terminar): lo que mostraría la pantalla en cada momento (en curso, bajados sin revisar, llegaron), que los números de
// avance no retroceden nunca, el disco con dos mezclas del mismo título, cuando sockseek cambia de persona, el tema que bajó y no
// se reconoció, y que la etapa queda en el registro de bajadas. Sin reloj ni red. Lo de cada aviso suelto: tests/napia-disco-avance.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { TemaVivo } from '@paila/core/sockseek/disco-avance'
import { bajarCarpetaEntera, bajarCarpetasDeLista, discosDeLista, listaDeDisco } from '@paila/core/sockseek/disco-correr'
import { armarEnlace } from '@paila/core/sockseek/enlace-armar'
import { rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { RegistroFlujo, type Paso } from '@paila/core/sockseek/registro-flujo'
import { enCarpeta } from '../apps/napia/electron/corriendo'
import { contar, haciendo, type Haciendo } from '../apps/napia/ui/src/grupos'
import { estadoBajada } from '../apps/napia/ui/src/secciones'
import type { FaseCarpeta, IntentoCarpeta, TandaEstado, TemaDisco } from '@paila/shared/napia'
import { Carpeta, ev, tema } from './napia-disco-ayuda'

const TITULOS = ['Fuegos de octubre', 'Preso en mi ciudad', 'Música para pastillas', 'Semen-up', 'Divina TV Führer', 'Motor psico', 'Ji ji ji', 'Canción para naufragios', 'Ya nadie va a escuchar tu remera']
const OKTUBRE = TITULOS.map((t, i) => `${String(i + 1).padStart(2, '0')} - ${t}.flac`)
const edicion = (artista: string, titulo: string, temas: number) => ({ artista, titulo, edicion: { fuente: 'musicbrainz' as const, id: 'o-1', artista, titulo, anio: '1986', pais: 'AR', formato: 'CD', temas, tipo: 'Album' } })

/** Lo que mostraría la pantalla en un momento: la fase, las cifras de Bajando y los «x de y» de avance (la pastilla de arriba y lo que lee PAILA). */
interface Foto { hace: Record<Haciendo, number>; fase: FaseCarpeta | null | undefined; curso: number; revisar: number; listo: number; espera: number; hechos: number; sinRevisar: number; paila: number; filas: string[] }

interface Opciones {
  artista?: string; disco?: string; temas?: TemaDisco[]
  /** Los archivos de audio de la carpeta, como se llaman en la compu del otro (con su subcarpeta si la tienen). */
  archivos?: string[]
  trucho?: RegExp; registro?: RegistroFlujo; pasos?: number
  /** Un archivo que se corta por la mitad y se le pide de nuevo a la misma persona. */
  tropieza?: string
  /** Un archivo que le falla a la primera persona: sockseek deja esa carpeta y baja la de otra. */
  falla?: string
  /** Con qué nombre queda el archivo acá (null: sockseek dijo que bajó pero el archivo no está). */
  guardar?: (f: string) => string | null
}

async function bajarContado(o: Opciones = {}) {
  const artista = o.artista ?? 'Los Redondos', titulo = o.disco ?? 'Oktubre', audio = o.archivos ?? OKTUBRE, pasos = o.pasos ?? 100
  const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-bajada-'))
  const temas = o.temas ?? TITULOS.map((t, i) => tema(i + 1, t))
  const lista = listaDeDisco(edicion(artista, titulo, temas.length), temas)
  const fotos: Foto[] = [], cambios: IntentoCarpeta[] = []
  let ver: (() => TemaVivo[]) | null = null, ultimo: IntentoCarpeta = { llegaron: 0, truchos: 0, de: 0 }, veces = 0
  const foto = () => {
    const s = enCarpeta({ id: 't', nombre: lista.name, folder: 'X:/o', log: [], temas: lista.tracks, llegaron: ultimo.temas, vivos: ver?.() ?? [] })
    const c = contar(s.tracks), barra = estadoBajada({ items: [] } as unknown as TandaEstado, s)
    fotos.push({ hace: haciendo(s.tracks), fase: ultimo.fase, curso: c.curso, revisar: c.revisar, listo: c.listo, espera: c.espera, hechos: barra?.tipo === 'bajando' ? barra.llegaron : -1, sinRevisar: barra?.tipo === 'bajando' ? barra.sinRevisar ?? 0 : -1,
      paila: armarEnlace(s, { carpeta: null, fin: null, enEspera: 0, falta: null, hora: 1 }).bajados, filas: s.tracks.map((t) => `${t.title}: ${t.faltaRevisar ? 'sin revisar' : t.state}${t.detail ? ` (${t.detail})` : ''}`) })
  }
  const intento = await bajarCarpetaEntera(lista, {
    datos, carpeta: path.join(datos, 'salida'),
    correr: (csv, trabajo, _indice, avance) => {
      const c = new Carpeta(artista)
      if (o.registro) c.p.registro = o.registro.aviso
      const dir = path.join(trabajo, path.basename(csv, '.csv'))
      const paso = (f: () => void) => { f(); avance?.(c.p); foto() }
      const done = (async () => {
        await null // como el de verdad: el primer aviso llega después de que disco-correr enchufó su lector de la carpeta
        paso(() => c.p.stdout(ev('search_start', { artist: artista, album: titulo })))
        for (const usuario of o.falla ? ['ana', 'beto'] : ['ana']) {
          c.usuario = usuario
          // el peso de cada uno, distinto (el avance se reconoce por el peso); la tapa y el .cue van en el mismo pedido
          const de = [...audio, 'cover.jpg', `${titulo}.cue`].map((f, i): [string, number] => [f, 1000 * (i + 1) + (usuario === 'beto' ? 7 : 0)])
          paso(() => c.pide(...de))
          let fallo = false
          for (const [f, size] of de) {
            if (usuario === 'ana' && f === o.falla) { paso(() => c.llega(size, 40)); paso(() => c.falla(f)); fallo = true; break }
            for (let p = 1; p <= pasos; p++) {
              paso(() => c.llega(size, (100 * p) / pasos))
              if (f === o.tropieza && p === Math.round(pasos * 0.6)) paso(() => c.pide([f, size]))
            }
            const local = o.guardar ? o.guardar(f) : f
            if (local) { fs.mkdirSync(path.dirname(path.join(dir, local)), { recursive: true }); fs.writeFileSync(path.join(dir, local), `audio de ${f}`) }
            paso(() => c.termina(f))
          }
          if (!fallo) break
        }
        await new Promise((r) => setTimeout(r, 0))
        return { cancelled: false }
      })()
      return { done, cancel: async () => {}, progress: c.p }
    },
    revisar: async (f) => { foto(); return { motivo: o.trucho?.test(f) ? 'inflado' : null } },
    onCambio: (i) => { ultimo = i; cambios.push(i); veces++ },
    enVivo: (f) => { ver = f },
    registro: o.registro ? (que, d) => o.registro!.napia(que, d) : undefined,
  })
  foto()
  const fases = cambios.map((i) => i.fase)
  return { datos, intento, fotos, cambios, fases, veces, lista, bajando: fases.filter((f): f is FaseCarpeta & { tipo: 'bajando' } => f?.tipo === 'bajando') }
}
const noBaja = (xs: number[]) => xs.every((x, i) => i === 0 || x >= xs[i - 1])
const borrar = (...dirs: string[]) => { for (const x of dirs) fs.rmSync(x, { recursive: true, force: true }) }

describe('una carpeta que baja de a un archivo: lo que se ve en cada momento', () => {
  it('pedidos todos juntos, esperan en la cola; después se ven llegar de a uno: «en curso», «bajados sin revisar» y «llegaron» recién al revisarlos', async () => {
    const { intento, fotos, fases, datos } = await bajarContado({ trucho: /Semen-up/ })
    // mientras se busca, los nueve se buscan; antes del primer byte, los nueve esperan en la cola (la tapa y el .cue no cuentan): hasta el
    // 23/12 todo eso decía «0 en curso» (E208)
    expect(fotos.find((f) => f.fase?.tipo === 'buscando')).toMatchObject({ curso: 9, hace: { buscando: 9 }, espera: 0 })
    expect(fases).toContainEqual({ tipo: 'enCola', cola: null, archivos: 9 })
    expect(fotos.find((f) => f.fase?.tipo === 'enCola')).toMatchObject({ curso: 9, hace: { cola: 9, bajando: 0 }, revisar: 0, listo: 0, espera: 0 })
    const bajando = fotos.filter((f) => f.fase?.tipo === 'bajando')
    // mientras baja: nunca «llegó» ninguno (falta revisarlos), llega de a uno, los demás esperan en la cola y lo bajado crece de a uno
    expect(bajando.every((f) => f.listo === 0 && f.hace.bajando <= 1 && f.espera === 0 && (f.curso > 0 || f.revisar === 9))).toBe(true)
    expect([...new Set(bajando.map((f) => f.revisar))]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(bajando.some((f) => f.hace.bajando === 1 && f.revisar === 4 && f.hace.cola === 4)).toBe(true)
    expect(bajando.every((f) => f.curso + f.revisar + f.espera === 9)).toBe(true)
    // ya bajada: se revisan de a uno; lo que pasa la revisión recién ahí cuenta como llegado
    const revisando = fotos.filter((f) => f.fase?.tipo === 'revisando')
    expect(revisando.map((f) => f.fase)).toContainEqual({ tipo: 'revisando', va: 1, de: 9 })
    expect(revisando.map((f) => f.fase)).toContainEqual({ tipo: 'revisando', va: 9, de: 9 })
    expect([...new Set(revisando.map((f) => f.listo))]).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(revisando.every((f) => f.hace.revisando <= 1 && f.curso === f.hace.revisando)).toBe(true)
    expect(revisando.filter((f) => f.hace.revisando === 1).length).toBeGreaterThanOrEqual(9)
    // el trucho no «llegó»: vuelve a esperar (se busca suelto después)
    expect(fotos.at(-1)).toMatchObject({ fase: undefined, curso: 0, revisar: 0, listo: 8, espera: 1 })
    expect(intento).toMatchObject({ llegaron: 8, truchos: 1, de: 9 })
    expect(intento.temas).not.toContain('los redondos|semen-up')
    borrar(datos)
  })

  it('los «x de y» de avance (la barra lateral, lo que lee PAILA) no cuentan lo bajado sin revisar y no retroceden aunque salga un trucho', async () => {
    const { fotos, datos } = await bajarContado({ trucho: /Semen-up|Ji ji ji/, pasos: 10 })
    // mientras baja, «hechos» queda en 0 y lo bajado se dice aparte; antes subía a 9 y con cada trucho bajaba uno
    const bajando = fotos.filter((f) => f.fase?.tipo === 'bajando')
    expect(bajando.every((f) => f.hechos === 0 && f.paila === 0)).toBe(true)
    expect(bajando.every((f) => f.sinRevisar === f.revisar)).toBe(true)
    expect(Math.max(...bajando.map((f) => f.sinRevisar))).toBe(9)
    expect(noBaja(fotos.map((f) => f.hechos))).toBe(true)
    expect(noBaja(fotos.map((f) => f.paila))).toBe(true)
    expect(fotos.at(-1)).toMatchObject({ hechos: 7, paila: 7, sinRevisar: 0, listo: 7 })
    borrar(datos)
  })

  it('el porcentaje es del disco entero: no retrocede nunca y termina en 100, aunque un archivo se corte y se pida de nuevo', async () => {
    for (const tropieza of [undefined, OKTUBRE[3]]) {
      const { bajando: b, fases, datos } = await bajarContado({ tropieza })
      const pct = b.map((f) => f.porcentaje), va = b.map((f) => f.va!)
      expect(noBaja(pct)).toBe(true)
      expect(noBaja(va)).toBe(true)
      expect(pct.at(-1)).toBe(100)
      expect(b.every((f) => f.de === 9)).toBe(true)
      expect([...new Set(va)]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
      // antes iba de 0 a 100 y volvía, una vez por archivo; ahora pasa una sola vez por cada número
      expect(new Set(pct).size).toBeGreaterThan(90)
      // y no vuelve a «buscando» ni a «en la cola» una vez que empezó a llegar
      const tipos = fases.map((f) => f?.tipo), desde = tipos.indexOf('bajando')
      expect(tipos.slice(desde).filter((t) => t === 'buscando' || t === 'enCola' || t === 'turno')).toEqual([])
      borrar(datos)
    }
  })

  it('cuántas veces cambia lo que se guarda de la tanda: unas pocas por archivo (antes, una por cada punto de cada archivo)', async () => {
    const { veces, datos } = await bajarContado()
    // 9 archivos de 100 avisos cada uno: antes eran más de 900 cambios; ahora, los 100 puntos del disco, cada archivo y cada revisión
    expect(veces).toBeLessThan(160)
    borrar(datos)
  })

  it('un disco de una lista común (no se sabe cuántos archivos tiene la carpeta): dice por qué archivo va, sin inventar un porcentaje del disco', async () => {
    const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-bajada-'))
    const tracks = TITULOS.slice(0, 4).map((t) => ({ artist: 'Los Redondos', title: t, album: 'Oktubre', duration: null }))
    const fases: (FaseCarpeta | null | undefined)[] = []
    const r = await bajarCarpetasDeLista({ name: 'Mi lista', source: 'x', skipped: [], tracks }, discosDeLista(tracks, 3), {
      datos, carpeta: path.join(datos, 'salida'),
      correr: (csv, trabajo, _i, avance) => {
        const c = new Carpeta(), dir = path.join(trabajo, path.basename(csv, '.csv')), de = OKTUBRE.slice(0, 4).map((f, i): [string, number] => [f.replace('.flac', '.mp3'), 50 + i])
        const done = (async () => {
          await null
          fs.mkdirSync(dir, { recursive: true })
          c.pide(...de); avance?.(c.p)
          for (const [f, size] of de) { c.llega(size, 50); avance?.(c.p); c.llega(size, 100); fs.writeFileSync(path.join(dir, f), 'x'); c.termina(f); avance?.(c.p) }
          return { cancelled: false }
        })()
        return { done, cancel: async () => {}, progress: c.p }
      },
      onCambio: (i) => fases.push(i.fase),
    })
    expect(r).toMatchObject({ llegaron: 4, truchos: 0, de: 4 })
    const b = fases.filter((f): f is FaseCarpeta & { tipo: 'bajando' } => f?.tipo === 'bajando')
    expect(b.every((f) => f.de === null)).toBe(true)
    expect([...new Set(b.map((f) => f.va))]).toEqual([1, 2, 3, 4, 5])
    borrar(datos)
  })
})

describe('lo que la forma real de los avisos rompía', () => {
  it('un disco con dos mezclas del mismo título (estéreo y mono, en subcarpetas): baja entero, llega al 100 % y cada tema se queda con un archivo', async () => {
    const titulos = ['Taxman', 'Eleanor Rigby', 'Yellow Submarine']
    const temas = [...titulos, ...titulos].map((t, i) => tema(i + 1, t, 'The Beatles'))
    const archivos = ['Stereo', 'Mono'].flatMap((d) => titulos.map((t, i) => `${d}/0${i + 1} - ${t}.flac`))
    const { intento, bajando, fotos, datos } = await bajarContado({ artista: 'The Beatles', disco: 'Revolver', temas, archivos, pasos: 10 })
    // antes los seis archivos eran tres renglones (el mono pisaba al estéreo): quedaba en «archivo 4 de 6 · 50 %» con todo bajado
    expect([...new Set(bajando.map((f) => f.va))]).toEqual([1, 2, 3, 4, 5, 6])
    expect(bajando.every((f) => f.de === 6)).toBe(true)
    expect(bajando.at(-1)).toMatchObject({ porcentaje: 100, va: 6 })
    expect(Math.max(...fotos.map((f) => f.revisar))).toBe(6)
    expect(intento).toMatchObject({ llegaron: 6, truchos: 0, de: 6 })
    // los dos «Taxman» llegaron: cada uno cuenta, y los dos archivos están en la carpeta de la lista (ninguno pisó al otro)
    expect(intento.temas?.filter((k) => k === 'the beatles|taxman')).toHaveLength(2)
    expect(fotos.at(-1)).toMatchObject({ listo: 6, espera: 0, hechos: 6 })
    expect(fs.readdirSync(path.join(datos, 'salida')).filter((f) => /taxman/i.test(f))).toHaveLength(2)
    borrar(datos)
  })

  it('de dos temas con el mismo título llegó uno solo (el otro era trucho): uno dice «llegó» y el otro lo avisa, no los dos «llegó»', async () => {
    const temas = ['Taxman', 'Taxman'].map((t, i) => tema(i + 1, t, 'The Beatles'))
    const { intento, fotos, datos } = await bajarContado({ artista: 'The Beatles', disco: 'Revolver', temas, archivos: ['Stereo/01 - Taxman.flac', 'Mono/01 - Taxman.flac'], trucho: /Mono/, pasos: 4 })
    expect(intento).toMatchObject({ llegaron: 1, truchos: 1, de: 2 })
    // mientras se revisa el segundo: el primero ya llegó, el segundo sigue «sin revisar»
    // revisado el primero (trucho), el segundo sigue «sin revisar»; al final uno solo «llegó» (antes, los dos)
    expect(fotos.map((f) => f.filas.join(' | '))).toContain('Taxman: espera (La copia que vino con la carpeta era trucha: se busca suelto después.) | Taxman: sin revisar')
    expect(fotos.at(-1)).toMatchObject({ filas: ['Taxman: bajado', 'Taxman: espera'], listo: 1, espera: 1, hechos: 1, paila: 1 })
    // con el trucho ya revisado y la etapa todavía viva, la fila lo dice (después la lista lo busca suelto)
    const conTrucho = enCarpeta({ id: 't', nombre: 'Revolver', folder: 'X:/r', log: [], temas, llegaron: intento.temas, vivos: [{ clave: 'the beatles|taxman', estado: 'trucho' }] })
    expect(conTrucho.tracks.map((t) => [t.state, /trucha/.test(t.detail ?? '')])).toEqual([['bajado', false], ['espera', true]])
    expect(conTrucho.counts).toMatchObject({ bajado: 1, espera: 1 })
    expect(armarEnlace(conTrucho, { carpeta: null, fin: null, enEspera: 0, falta: null, hora: 1 })).toMatchObject({ bajados: 1, hechos: 1, ultimos: [{ title: 'Taxman', estado: 'llego' }] })
    borrar(datos)
  })

  it('a la primera persona se le corta un archivo y sockseek baja la carpeta de otra: «archivo 1 de 9» de nuevo (no «de 18»), y lo dice', async () => {
    const registro: [string, Record<string, unknown> | undefined][] = []
    const datos0 = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-bajada-reg-'))
    const reg = new RegistroFlujo(datos0, 'Carpeta entera - cambio')
    const { intento, bajando, fases, fotos, datos } = await bajarContado({ falla: OKTUBRE[2], pasos: 10, registro: reg })
    for (const l of fs.readFileSync(reg.archivo, 'utf8').split('\n').filter(Boolean)) { const p = JSON.parse(l) as Paso; registro.push([p.que, p as never]) }
    expect(bajando.every((f) => f.de === 9)).toBe(true) // nunca 18: los archivos de la carpeta que dejó no cuentan
    expect(Math.max(...fotos.map((f) => f.curso + f.revisar))).toBeLessThanOrEqual(9)
    // con la primera persona llegó a ir por el archivo 3; con la otra vuelve a empezar, en la cola, y se avisa que es otra persona
    const cambio = fases.findIndex((f) => (f?.tipo === 'enCola' || f?.tipo === 'bajando') && f.otra)
    expect(fases.slice(0, cambio).filter((f) => f?.tipo === 'bajando').at(-1)).toMatchObject({ va: 3, de: 9 })
    expect(fases[cambio]).toEqual({ tipo: 'enCola', cola: null, archivos: 9, otra: 'persona' })
    const otra = bajando.filter((f) => f.otra)
    expect(noBaja(otra.map((f) => f.porcentaje))).toBe(true)
    expect([...new Set(otra.map((f) => f.va))]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(otra.at(-1)).toMatchObject({ porcentaje: 100 })
    expect(intento).toMatchObject({ llegaron: 9, truchos: 0, de: 9 })
    expect(registro.filter(([q]) => q === 'carpetaOtra')).toHaveLength(1)
    borrar(datos, datos0)
  })

  it('un tema que se vio «bajado, falta revisar» y al final no se reconoce entre los archivos: no vuelve a «por bajar» callado, lo dice', async () => {
    // sockseek dijo que «07 - Ji ji ji.flac» bajó, pero ese archivo no quedó en la carpeta
    const { intento, fotos, cambios, datos } = await bajarContado({ guardar: (f) => (/Ji ji ji/.test(f) ? null : f), pasos: 4 })
    expect(intento).toMatchObject({ llegaron: 8, truchos: 0, de: 9, sinReconocer: 1 })
    expect(Math.max(...fotos.map((f) => f.revisar))).toBe(9) // mientras bajaba se vio como los demás
    const revisando = fotos.filter((f) => f.fase?.tipo === 'revisando')
    expect(revisando.every((f) => f.filas[6] === 'Ji ji ji: espera (Bajó con la carpeta, pero no se pudo reconocer cuál de los archivos era este tema: se busca suelto después.)')).toBe(true)
    expect(revisando.every((f) => f.revisar + f.curso + f.listo === 8)).toBe(true)
    expect(cambios.at(-1)?.sinReconocer).toBe(1)
    borrar(datos)
  })
})

describe('la etapa de la carpeta queda en el registro de bajadas', () => {
  it('cada archivo con lo mismo que un tema suelto (a quién se le pidió, el primer byte, cómo terminó), más las fases y la revisión', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-bajada-reg-'))
    const registro = new RegistroFlujo(dir, 'Carpeta entera - Los Redondos - Oktubre')
    const { datos } = await bajarContado({ trucho: /Semen-up/, registro })
    const pasos = fs.readFileSync(registro.archivo, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Paso)
    const de = (que: string) => pasos.filter((p) => p.que === que)
    expect(pasos[0]).toMatchObject({ que: 'empieza', lista: 'Carpeta entera - Los Redondos - Oktubre' })
    expect(de('carpeta')).toEqual([expect.objectContaining({ disco: 'Los Redondos - Oktubre', temas: 9, cantidad: 9, otroNombre: false })])
    expect(de('busca')).toEqual([expect.objectContaining({ tema: 'Los Redondos - Oktubre (disco entero)' })])
    // de cada archivo (los 9 temas, la tapa y el .cue): elige, primer byte y termina
    expect(de('elige')).toHaveLength(11)
    expect(de('elige')[0]).toMatchObject({ tema: 'Los Redondos - Fuegos de octubre', de: 'ana', archivo: '@@ana\\Musica\\Los Redondos - Disco\\01 - Fuegos de octubre.flac', bytes: 1000 })
    expect(de('primerByte')).toHaveLength(11)
    expect(de('termina').filter((p) => p.como === 'Succeeded')).toHaveLength(11)
    // las fases, una vez cada una (no un renglón por punto de avance)
    expect(de('carpetaFase').map((p) => p.fase)).toEqual(['buscando', 'enCola', 'bajando', 'revisando'])
    expect(de('carpetaTema')).toHaveLength(9)
    expect(de('carpetaTema').find((p) => p.como === 'trucho')).toMatchObject({ tema: 'Los Redondos - Semen-up', motivo: 'inflado' })
    expect(de('carpetaTema').filter((p) => p.como === 'llego')).toHaveLength(8)
    expect(de('carpetaFin')).toEqual([expect.objectContaining({ como: 'llego', llegaron: 8, truchos: 1, de: 9, archivos: 9, emparejados: 9, sinTema: [] })])
    expect(pasos.every((p) => typeof p.t === 'number')).toBe(true)
    // el registro no crece con el avance: unos pocos renglones por archivo
    expect(pasos.length).toBeLessThan(70)
    expect(fs.existsSync(rutasTrabajo(datos, 'Los Redondos - Oktubre - carpeta entera').carpeta)).toBe(false)
    borrar(dir, datos)
  })

  it('si nadie la tiene, también queda anotado cómo terminó', async () => {
    const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-bajada-'))
    const notas: [string, Record<string, unknown> | undefined][] = []
    const lista = listaDeDisco(edicion('Los Redondos', 'Oktubre', 1), [tema(1, 'Ji ji ji')])
    await bajarCarpetaEntera(lista, { datos, carpeta: path.join(datos, 'salida'), correr: () => ({ done: Promise.resolve({ cancelled: false }), cancel: async () => {} }), registro: (q, d) => notas.push([q, d]) })
    expect(notas.filter(([q]) => q === 'carpetaFin').map(([, d]) => d?.como)).toEqual(['vacia', 'vacia']) // con el nombre oficial y con «LosRedondos»
    expect(notas.filter(([q]) => q === 'carpeta').map(([, d]) => d?.otroNombre)).toEqual([false, true])
    borrar(datos)
  })
})
