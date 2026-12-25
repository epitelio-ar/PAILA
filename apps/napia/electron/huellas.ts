// NAPIA: lo que necesita la comparación por el sonido (core/sockseek/huella.ts). La huella de tu copia sale de la base de
// PAILA, abierta solo para leer; para los temas que no tenés se le pregunta a AcoustID con la clave de fábrica de PAILA (la
// misma del instalador, claves.local.json). Sin base o sin clave, no se compara y todo sigue como antes.
// Desde el 1/1/2027 AcoustID pide también la clave personal de cada uno (core/online/acoustid.ts). NAPIA usa sola las claves que
// PAILA ya tiene en su base (el autor, 14/12: «el recuadro es raro e incómodo ahí»), si se pueden abrir; si no, la que cargues en
// Ajustes › Avanzado (ui/src/ClaveAcoustid.tsx: un renglón, nunca un recuadro en la pantalla principal), cifrada con la cuenta del
// sistema (core/datos/cofre.ts) en napia.json. Sin ninguna, desde esa fecha no se le pregunta y se sigue como sin clave (D209b).
// El valor de una clave nunca se muestra ni se anota, y nunca se escribe sin cifrar: si el sistema no deja cifrar, vale hasta
// cerrar NAPIA y la pantalla lo dice (`sinGuardar`; E153, 22/12).
// Las claves se abren después de «ready»: antes, Electron contesta que no se puede cifrar y abrir falla (probado el 22/12: la
// clave personal se veía como si no estuviera durante toda la sesión).
import { app, safeStorage, shell } from 'electron'
import { appDataDe } from '@paila/shared/appdata'
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import { pailaDbCandidates } from '@paila/core/sockseek/paila'
import { AcoustId } from '@paila/core/online/sources'
import { DONDE_CLAVE_USUARIO, claveParaBuscar, faltaClaveUsuario } from '@paila/core/online/acoustid'
import { abrir, abrirGuardado, guardarSellado, type LugarSellado } from '@paila/core/datos/cofre'
import { leerAjuste } from '@paila/core/datos/ajustes'
import type { Db } from '@paila/core/db'
import type { EstadoClaveAcoustid } from '@paila/shared/napia'
import type { Ajustes } from './ajustes'
import { pedido } from './pedidos'
import { preguntar, type RespuestaAcoustid } from '@paila/core/sockseek/huella'
import { agente } from '@paila/core/online/agente'

declare const __NAPIA_ACOUSTID__: string | undefined
const CLAVE = typeof __NAPIA_ACOUSTID__ !== 'undefined' ? __NAPIA_ACOUSTID__ : undefined

let db: DatabaseSync | null | undefined
function base(): DatabaseSync | null {
  if (db !== undefined) return db
  const f = pailaDbCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, process.env.PAILA_USER_DATA).find((x) => fs.existsSync(x))
  try { db = f ? new DatabaseSync(f, { readOnly: true }) : null } catch { db = null }
  return db
}
app.once('will-quit', () => { try { db?.close() } catch { /* ya cerrada */ } })

/** La huella de un tema de PAILA (comprimida), o null. */
export function huellaTuya(id: number): string | null {
  try { return (base()?.prepare('SELECT chromaprint FROM analysis WHERE file_id = ?').get(id) as { chromaprint: string | null } | undefined)?.chromaprint ?? null } catch { return null }
}

/** La clave personal de AcoustID, ya abierta (null: no hay). La abre `registerClaveAcoustid` al arrancar. */
let usuario: string | null = null
/** La clave personal vale solo en memoria: no se pudo cifrar, así que no está en napia.json. */
let sinGuardar = false
/** Las claves de AcoustID que PAILA ya tiene (su base, solo lectura; las mismas claves que usa ella). null: no hay o no se pudieron abrir. */
let dePaila: { app: string | null; usuario: string | null } = { app: null, usuario: null }
async function clavesDePaila(): Promise<typeof dePaila> {
  const db = base()
  if (!db) return { app: null, usuario: null }
  const una = async (k: string) => { try { return (await abrir(safeStorage, leerAjuste(db as unknown as Db, k))).valor } catch { return null } }
  return { app: await una('claves.acoustid'), usuario: await una('claves.acoustid.usuario') }
}
/** La clave de aplicación: la que trae NAPIA o, si no, la propia de PAILA; la personal: la tuya en NAPIA o la de PAILA. */
const appKey = () => CLAVE ?? dePaila.app
const userKey = () => usuario ?? dePaila.usuario
let listo: Promise<void> = Promise.resolve()

let ac: { clave: string | null; cliente: AcoustId | null } | undefined
/** ¿AcoustID dice que el audio es ese tema? null: sin clave, sin internet o no lo conoce. `anotar` recibe lo que contestó (va a los apuntes: ipc.ts). */
export async function reconocer(huella: string, duracion: number, fila: { artist: string; title: string }, anotar?: (r: RespuestaAcoustid) => void): Promise<boolean | null> {
  await listo
  // NAPIA abierta desde antes del 1/1/2027: desde ahí, sin la personal, no se pregunta (claveParaBuscar da null)
  const k = claveParaBuscar(appKey(), userKey())
  const marca = k ? JSON.stringify(k) : null
  if (ac?.clave !== marca) ac = { clave: marca, cliente: k ? new AcoustId(k, agente('NAPIA', app.getVersion())) : null }
  if (!ac.cliente) return null
  const cliente = ac.cliente
  return preguntar(() => cliente.lookup(huella, duracion), fila, anotar)
}

type Guardado = { acoustidUsuario?: string | null }
/** El campo de la clave personal de AcoustID: guardar, sacar, probar y abrir la página donde se saca (gratis). */
export function registerClaveAcoustid({ load, cambiar }: Ajustes): { releer: () => void } {
  const lugar: LugarSellado = { leer: () => (load() as Guardado).acoustidUsuario, guardar: (s) => cambiar({ acoustidUsuario: s }), sacar: () => cambiar({ acoustidUsuario: null }) }
  // después de «ready»: antes, safeStorage no abre nada (registerClaveAcoustid corre antes: main.ts)
  const abrirla = async () => {
    // lo que estaba sin cifrar y no se puede cifrar sale de napia.json y vale por esta vez (cofre.ts)
    try { const r = await abrirGuardado(safeStorage, lugar); usuario = r.valor; sinGuardar = r.soloMemoria } catch { usuario = null }
    dePaila = await clavesDePaila().catch(() => ({ app: null, usuario: null }))
  }
  listo = app.whenReady().then(abrirla)
  const estado = async (): Promise<EstadoClaveAcoustid> => { await listo; return { hayDeFabrica: !!appKey(), propia: !!usuario, dePaila: !!dePaila.usuario, falta: faltaClaveUsuario(appKey(), userKey()), ...(usuario && sinGuardar ? { sinGuardar: true } : {}) } }
  pedido('napia:claveAcoustid', estado)
  pedido('napia:ponerClaveAcoustid', async (_e, v: string | null): Promise<EstadoClaveAcoustid & { ok?: boolean; error?: 'formato' | 'noAcepta' | 'sinInternet' }> => {
    await listo
    if (v == null) { lugar.sacar(); usuario = null; sinGuardar = false; return estado() }
    const k = String(v).trim()
    if (!/^[\w-]{6,64}$/.test(k)) return { ...(await estado()), ok: false, error: 'formato' }
    // se prueba antes de guardar: si AcoustID no la acepta, no se guarda (sin internet, se guarda igual y se avisa)
    let error: 'noAcepta' | 'sinInternet' | undefined
    const ak = appKey()
    if (ak) {
      try { await new AcoustId({ app: ak, usuario: k }, agente('NAPIA', app.getVersion()), undefined, 0).test() }
      catch (e) { error = /fetch failed|ENOTFOUND|ECONN|network|timeout/i.test((e as Error).message) ? 'sinInternet' : 'noAcepta' }
    }
    if (error === 'noAcepta') return { ...(await estado()), ok: false, error }
    // sin cifrado no se guarda nada, y tampoco queda la de antes (volvería sola al abrir NAPIA de nuevo)
    sinGuardar = !(await guardarSellado(safeStorage, lugar, k))
    usuario = k
    return { ...(await estado()), ok: true, ...(error ? { error } : {}) }
  })
  pedido('napia:abrirPaginaAcoustid', () => { void shell.openExternal(DONDE_CLAVE_USUARIO) })
  return { releer: () => { listo = listo.then(abrirla) } } // los ajustes estaban tomados al abrir y recién ahora se leyeron
}
