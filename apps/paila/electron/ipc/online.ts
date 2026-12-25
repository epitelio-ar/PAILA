// IPC de la Fase C: claves de los servicios de internet (Discogs, AcoustID y AudD; cifradas por Windows, nunca vuelven a la interfaz),
// prueba de cada clave, la búsqueda de nombres oficiales (proceso largo) y el diccionario de artistas.
// La clave de aplicación de PAILA puede venir incluida al armar el instalador (claves.local.json, que no se sube al repo).
import fs from 'node:fs'
import path from 'node:path'
import { app, dialog, safeStorage, shell } from 'electron'
import { pedido } from '../pedidos'
import type { DictImport, DiscogsKeyInput, KeyService, KeyStatus, KeyTest, NamesStatus, OnlineKeysStatus, PaginaDiscogs, SitioServicio } from '@paila/shared/types'
import { ArtistDict } from '@paila/core/artistdict'
import { cleanedRows, fuentesActivas, OfficialSearch, type OnlineKeys } from '@paila/core/official-run'
import type { NameRow } from '@paila/core/official-findings'
import { estadoNombres, PorMarca } from '@paila/core/estado-nombres'
import { marcaBase } from '@paila/core/marca-base'
import { Hilo } from '@paila/core/hilo'
import type { EstadoNombresJob, FilasNombresJob } from '@paila/core/tidyserver'
import { reglasGuardadas } from '@paila/core/tidy-reglas'
import { AcoustId, Discogs, paginaDiscogs, type DiscogsKey } from '@paila/core/online/sources'
import { DONDE_CLAVE_USUARIO, claveParaBuscar, faltaClaveUsuario } from '@paila/core/online/acoustid'
import { AudD, audioClip } from '@paila/core/online/audd'
import { aPanel } from '@paila/core/online/avance'
import type { TidyRule } from '@paila/shared/tidy-profiles'
import type { Ctx } from '../context'
import { servicios } from './albums'
import { avisarClaves } from '../chequeo'
import { cant, idioma, plural, textos } from '@paila/shared/idioma'
import { borrarAjuste } from '@paila/core/datos/ajustes'
import { agente } from '@paila/core/online/agente'
import { abrirGuardado, cifraAlArrancar, guardarSellado, type LugarSellado } from '@paila/core/datos/cofre'

// lo que se ve: avisos de las claves, el nombre de la tarea y los títulos de las ventanas de archivos. El nombre del archivo
// que se exporta ("diccionario-de-artistas.json") queda igual: lo crea PAILA.
const T = textos({
  claveAudd: { es: 'Esa no parece una clave de AudD (letras y números, sin espacios)', en: 'That does not look like an AudD key (letters and numbers, no spaces)' },
  claveAcoustid: { es: 'Esa no parece una clave de aplicación de AcoustID (son unas 10 letras y números)', en: 'That does not look like an AcoustID application key (it is about 10 letters and numbers)' },
  claveAcoustidUsuario: { es: 'Esa no parece tu clave personal de AcoustID (son unas 10 letras y números; está en acoustid.org/api-key)', en: 'That does not look like your personal AcoustID key (it is about 10 letters and numbers; it is at acoustid.org/api-key)' },
  sinClaveApp: { es: 'Para probar tu clave personal hace falta también la clave de aplicación de AcoustID', en: 'To test your personal key the AcoustID application key is needed too' },
  revisar: { es: 'Revisá la clave: tiene que ser letras y números, sin espacios', en: 'Check the key: it has to be letters and numbers, no spaces' },
  sinClave: { es: (s: string) => `No hay clave de ${s}`, en: (s: string) => `There is no ${s} key` },
  funciona: { es: 'Funciona', en: 'It works' },
  sinInternet: { es: 'No hay conexión a internet (o el servicio no responde)', en: 'There is no internet connection (or the service is not answering)' },
  buscando: { es: 'Buscando nombres oficiales', en: 'Searching for official names' },
  aviso: { es: 'aviso', en: 'warning' },
  hechas: {
    es: (n: number, found: number) => `${plural(n, 'Se hizo', 'Se hicieron')} ${cant(n, 'búsqueda', 'búsquedas')}; ${cant(found, 'tema', 'temas')} con resultados, para revisar en Nombres y tags (nivel Oficial)`,
    en: (n: number, found: number) => `${cant(n, 'search was', 'searches were')} made; ${cant(found, 'track', 'tracks')} with results, to review in Names and tags (Official level)`,
  },
  exportarTitulo: { es: 'Exportar el diccionario de artistas', en: 'Export the artist dictionary' },
  importarTitulo: { es: 'Importar un diccionario de artistas', en: 'Import an artist dictionary' },
  filtro: { es: 'Diccionario de PAILA', en: 'PAILA dictionary' },
  exportados: { es: (n: number, f: string) => `${plural(n, 'Se exportó', 'Se exportaron')} ${cant(n, 'nombre', 'nombres')} a ${f}`, en: (n: number, f: string) => `${cant(n, 'name was', 'names were')} exported to ${f}` },
})

declare const __PAILA_CLAVES__: { acoustid?: string } | undefined
/** Claves que vienen con PAILA (solo en el instalador armado con claves.local.json). La de Discogs ya no: cada uno pone la suya (condiciones de uso, 13/12). */
const BUILT_IN = typeof __PAILA_CLAVES__ !== 'undefined' && __PAILA_CLAVES__ ? __PAILA_CLAVES__ : {}

/** Los sitios que la pantalla puede pedir abrir: solo estos, nunca una dirección que venga de la pantalla. */
const SITIOS: Record<SitioServicio, string> = { acoustidClave: DONDE_CLAVE_USUARIO, discogsClave: 'https://www.discogs.com/settings/developers', discogs: 'https://www.discogs.com' }

const K = { discogs: 'claves.discogs', acoustid: 'claves.acoustid', acoustidUser: 'claves.acoustid.usuario', audd: 'claves.audd', test: (s: KeyService) => `claves.prueba.${s}`, deezer: 'online.deezer', auddOn: 'online.audd' }

export function registerOnline(c: Ctx) {
  const ua = agente('PAILA', app.getVersion())
  const dict = new ArtistDict(c.lib.db)

  // ---- claves: cifradas con la cuenta del sistema (safeStorage, con las funciones nuevas: core/datos/cofre.ts). Se abren una vez
  // al arrancar y quedan en memoria: las pantallas y las tareas las piden sin esperar. `c.clavesListas` dice cuándo terminó.
  // Nunca se escriben sin cifrar (E153, 22/12): si el sistema no deja cifrar, la clave no va a la base (ni a sus respaldos), vale
  // hasta cerrar PAILA y la pantalla lo dice (`secure` en false). Una que quedó sin cifrar de antes se saca de la base al abrirla.
  const abiertas = new Map<string, string | null>()
  /** Las claves que en esta sesión valen solo en memoria: no se pudieron cifrar. */
  const soloMemoria = new Set<string>()
  let cifra = false
  const SERVICIOS = ['discogs', 'acoustid', 'acoustidUser', 'audd'] as const
  const lugar = (k: string): LugarSellado => ({ leer: () => c.setting(k), guardar: (s) => c.setSetting(k, s), sacar: () => borrarAjuste(c.lib.db, k) })
  const cargar = async () => {
    cifra = await cifraAlArrancar(safeStorage, SERVICIOS.map((s) => c.setting(K[s]))) // en Mac, sin claves no toca el Llavero
    for (const s of SERVICIOS) {
      // lo que cambió de llave se vuelve a guardar; lo que estaba sin cifrar y no se puede cifrar sale de la base (cofre.ts)
      // de a una: si una no se pudo leer o abrir, las demás se cargan igual
      try {
        const r = await abrirGuardado(safeStorage, lugar(K[s]))
        abiertas.set(K[s], r.valor)
        if (r.soloMemoria) soloMemoria.add(K[s])
      } catch { abiertas.set(K[s], null) }
    }
  }
  const listo = cargar().catch(() => { /* sin claves: como si no hubiera ninguna */ })
  c.clavesListas = listo
  const guardar = async (k: string, v: string) => {
    // sin cifrado no se guarda nada, y tampoco queda la de antes
    if (await guardarSellado(safeStorage, lugar(k), v)) soloMemoria.delete(k); else soloMemoria.add(k)
    abiertas.set(k, v)
  }
  const open = (k: string): string | null => abiertas.get(k) ?? null
  const own = {
    discogs: (): DiscogsKey | null => { const v = open(K.discogs); try { return v ? JSON.parse(v) as DiscogsKey : null } catch { return null } },
    acoustid: (): string | null => open(K.acoustid),
    acoustidUser: (): string | null => open(K.acoustidUser),
    audd: (): string | null => open(K.audd),
  }
  const useAudd = () => c.setting(K.auddOn) === '1'
  const appAcoustid = () => own.acoustid() ?? BUILT_IN.acoustid ?? null
  const keys = (): OnlineKeys => ({
    discogs: own.discogs(), // solo la de cada uno: el secreto de la aplicación no se reparte (condiciones de Discogs)
    // con la personal si está; sin ella, AcoustID deja de contestar el 1/1/2027 y desde ahí no se le pregunta (core/online/acoustid.ts)
    acoustid: claveParaBuscar(appAcoustid(), own.acoustidUser()),
    audd: useAudd() ? own.audd() : null, // AudD: solo con la clave de cada uno y si lo prendió
  })
  const lastTest = (s: KeyService): KeyTest | null => { try { const v = c.setting(K.test(s)); return v ? JSON.parse(v) as KeyTest : null } catch { return null } }
  const useDeezer = () => c.setting(K.deezer) !== '0'
  // la pantalla Discos (electron/ipc/albums.ts) usa las mismas claves y la misma preferencia de Deezer
  c.onlineKeys = keys
  c.useDeezer = useDeezer
  const status = (): OnlineKeysStatus => {
    const d = own.discogs()
    const discogs: KeyStatus = { own: !!d, ...(d ? { kind: 'token' in d ? 'token' as const : 'app' as const } : {}), builtIn: false, test: lastTest('discogs') }
    const acoustid: KeyStatus = { own: !!own.acoustid(), builtIn: !!BUILT_IN.acoustid, test: lastTest('acoustid') }
    const acoustidUser: KeyStatus = { own: !!own.acoustidUser(), builtIn: false, test: lastTest('acoustidUser') }
    const audd: KeyStatus = { own: !!own.audd(), builtIn: false, test: lastTest('audd') }
    return { discogs, acoustid, acoustidUser, acoustidFalta: faltaClaveUsuario(appAcoustid(), own.acoustidUser()), audd, deezer: useDeezer(), auddOn: useAudd(), secure: cifra && !soloMemoria.size }
  }
  const clearTest = (s: KeyService) => borrarAjuste(c.lib.db, K.test(s))

  pedido('online:keys', async () => { await listo; return status() })
  pedido('online:setKey', async (_e, s: KeyService, v: DiscogsKeyInput | string | null) => {
    await listo
    clearTest(s)
    if (v == null) { borrarAjuste(c.lib.db, K[s]); abiertas.set(K[s], null); soloMemoria.delete(K[s]); return status() }
    if (s === 'acoustid' || s === 'acoustidUser' || s === 'audd') {
      const k = String(v).trim()
      if (!/^[\w-]{6,64}$/.test(k)) throw new Error(s === 'audd' ? T.claveAudd : s === 'acoustidUser' ? T.claveAcoustidUsuario : T.claveAcoustid)
      await guardar(K[s], k)
    } else {
      const d = v as DiscogsKeyInput
      const clean = 'token' in d ? { token: d.token.trim() } : { key: d.key.trim(), secret: d.secret.trim() }
      if (Object.values(clean).some((x) => !/^[\w-]{6,80}$/.test(x))) throw new Error(T.revisar)
      await guardar(K.discogs, JSON.stringify(clean))
    }
    return status()
  })
  const probar = async (s: KeyService): Promise<KeyTest> => {
    await listo
    const k = keys()
    let r: KeyTest
    try {
      if (s === 'discogs') { if (!k.discogs) throw new Error(T.sinClave('Discogs')); await new Discogs(k.discogs, ua, undefined, 0).test() }
      else if (s === 'acoustid') { if (!k.acoustid) throw new Error(T.sinClave('AcoustID')); await new AcoustId(k.acoustid, ua, undefined, 0).test() }
      else if (s === 'acoustidUser') {
        const app = appAcoustid(), usuario = own.acoustidUser()
        if (!usuario) throw new Error(T.sinClave('AcoustID')); if (!app) throw new Error(T.sinClaveApp)
        await new AcoustId({ app, usuario }, ua, undefined, 0).test()
      }
      else { const t = own.audd(); if (!t) throw new Error(T.sinClave('AudD')); await new AudD(t, ua, undefined, 0).test() }
      r = { ok: true, msg: T.funciona, at: new Date().toISOString() }
    } catch (e) {
      const m = (e as Error).message
      r = { ok: false, msg: /fetch failed|ENOTFOUND|ECONN|network/i.test(m) ? T.sinInternet : m, at: new Date().toISOString() }
    }
    c.setSetting(K.test(s), JSON.stringify(r))
    return r
  }
  // para el Chequeo: si hay clave (propia o de PAILA) y cómo salió, nunca su valor
  c.probarClave = async (s) => {
    await listo
    if (!keys()[s]) return { hay: false }
    const r = await probar(s)
    return { hay: true, ok: r.ok, sinInternet: !r.ok && r.msg === T.sinInternet, msg: r.msg }
  }
  pedido('online:testKey', (_e, s: KeyService) => probar(s))
  pedido('online:abrirSitio', (_e, sitio: SitioServicio) => { if (Object.hasOwn(SITIOS, sitio)) void shell.openExternal(SITIOS[sitio]) })
  pedido('online:abrirDiscogs', (_e, p: PaginaDiscogs) => { const u = paginaDiscogs(p); if (u) void shell.openExternal(u) })
  pedido('online:setDeezer', (_e, on: boolean) => { c.setSetting(K.deezer, on ? '1' : '0'); return status() })
  pedido('online:setAudd', (_e, on: boolean) => { c.setSetting(K.auddOn, on ? '1' : '0'); return status() })

  // ---- nombres oficiales ----
  const clip = async (id: number, duration: number | null) => { const f = c.lib.trackPath(id); return f ? audioClip(c.ffmpeg, f, duration) : null }
  const search = new OfficialSearch(c.lib.db, { ua, keys, useDeezer, clip })
  // los temas como los deja el asistente (con las reglas elegidas); se guardan un minuto: armarlos lleva unos segundos
  let rowsMemo: { at: number; rows: NameRow[] } | null = null
  // las reglas que eligió (si nunca eligió, las de fábrica): antes, sin elegir, se contaba con Oficial (08/12)
  const savedRules = (): TidyRule[] => reglasGuardadas((k) => c.setting(k))
  // armarlos lleva unos segundos (2,4 s con los 3.000 temas del autor): se arman en el hilo de Arreglar nombres, y si falla, acá
  const hiloFilas = new Hilo<FilasNombresJob, NameRow[]>(path.join(__dirname, 'tidy-worker.js'), false)
  const rows = async (): Promise<NameRow[]> => {
    if (rowsMemo && Date.now() - rowsMemo.at <= 60_000) return rowsMemo.rows
    const rules = savedRules()
    let r: NameRow[] | null = null
    try { r = await hiloFilas.correr({ file: path.join(c.userData, 'paila.db'), idioma: idioma(), filasNombres: true, rules }) } catch { /* acá, como antes */ }
    rowsMemo = { at: Date.now(), rows: r ?? cleanedRows(c.lib.db, rules) }
    return rowsMemo.rows
  }
  // la franja (cuánto falta de cada fuente, cuánto tarda y de qué depende, cuántas propuestas): se calcula en el hilo de Arreglar nombres
  // y la ventana recibe al instante lo último calculado; si la base cambió, lo nuevo llega por 'names:estado' (core/estado-nombres.ts).
  // Antes se calculaba acá y, mientras buscaba, trababa la ventana de 1 a 3,5 s varias veces por minuto (tropiezos del 14/12).
  const hiloEstado = new Hilo<EstadoNombresJob, NamesStatus>(path.join(__dirname, 'tidy-worker.js'), false)
  const activas = () => fuentesActivas(keys(), useDeezer())
  const estado = new PorMarca<NamesStatus>(
    () => `${marcaBase(c.lib.db)}|${savedRules().join()}|${JSON.stringify(activas())}`,
    async () => {
      const rules = savedRules(), a = activas()
      try { const r = await hiloEstado.correr({ file: path.join(c.userData, 'paila.db'), idioma: idioma(), estadoNombres: true, rules, activas: a }); if (r) return r } catch { /* el hilo falló: acá, como antes */ }
      return estadoNombres(c.lib.db, rules, a)
    },
    (st) => c.send('names:estado', st))
  pedido('names:status', async (): Promise<NamesStatus> => { await listo; return estado.pedir() })
  // MusicBrainz permite un pedido por segundo en total y Discogs 60 por minuto: con otra búsqueda que los usa, espera en fila
  const correr = (retry: boolean) => c.jobs.run('names', T.buscando,
    async (h) => {
      if (retry) search.cache.forgetErrors()
      rowsMemo = null
      const r = await search.run(await rows(), (p) => h.update(aPanel(p)), h.cancelled)
      const stopped = Object.entries(r.bySource).filter(([, v]) => v?.stopped).map(([, v]) => v!.stopped!)
      if (stopped.length) h.update({ problems: stopped.map((m) => ({ name: T.aviso, error: m })) })
      avisarClaves(c, r.bySource)
      return r
    },
    (r) => T.hechas(r.done, r.found), servicios('names', c))
  pedido('names:run', (_e, retry: boolean) => correr(retry))
  c.internet = { ...c.internet, nombres: () => correr(false) }

  // ---- diccionario de artistas ----
  pedido('dict:list', () => dict.list())
  pedido('dict:set', (_e, from: string, to: string) => { dict.set(from, to, 'a mano'); return dict.list() })
  pedido('dict:remove', (_e, from: string) => { dict.remove(from); return dict.list() })
  pedido('dict:export', async () => {
    const r = await dialog.showSaveDialog(c.win()!, { title: T.exportarTitulo, defaultPath: 'diccionario-de-artistas.json', filters: [{ name: T.filtro, extensions: ['json'] }] })
    if (r.canceled || !r.filePath) return null
    fs.writeFileSync(r.filePath, dict.export(), 'utf8')
    return T.exportados(dict.list().length, r.filePath)
  })
  pedido('dict:import', async (): Promise<DictImport | null> => {
    const r = await dialog.showOpenDialog(c.win()!, { title: T.importarTitulo, properties: ['openFile'], filters: [{ name: T.filtro, extensions: ['json'] }] })
    if (r.canceled || !r.filePaths[0]) return null
    return dict.import(fs.readFileSync(r.filePaths[0], 'utf8'))
  })
}
