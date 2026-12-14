// NAPIA: lo que necesita la comparación por el sonido (core/sockseek/huella.ts). La huella de tu copia sale de la base de
// PAILA, abierta solo para leer; para los temas que no tenés se le pregunta a AcoustID con la clave de fábrica de PAILA (la
// misma del instalador, claves.local.json). Sin base o sin clave, no se compara y todo sigue como antes.
// Desde el 1/1/2027 AcoustID pide también la clave personal de cada uno (core/online/acoustid.ts): se carga en el paso 2
// («Comparar por el sonido», ui/src/ClaveAcoustid.tsx), cifrada con la cuenta del sistema (core/datos/cofre.ts) en napia.json.
// Sin ella, desde esa fecha no se le pregunta y se sigue como sin clave (pendiente D209b, 14/12/2026).
import { app, safeStorage, shell } from 'electron'
import { appDataDe } from '@paila/shared/appdata'
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import { pailaDbCandidates } from '@paila/core/sockseek/paila'
import { AcoustId } from '@paila/core/online/sources'
import { DONDE_CLAVE_USUARIO, claveParaBuscar, faltaClaveUsuario } from '@paila/core/online/acoustid'
import { abrir, sellar } from '@paila/core/datos/cofre'
import type { EstadoClaveAcoustid } from '@paila/shared/napia'
import { pedido } from './pedidos'
import { esElPedido } from '@paila/core/sockseek/huella'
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
let listo: Promise<void> = Promise.resolve()

let ac: { clave: string | null; cliente: AcoustId | null } | undefined
/** ¿AcoustID dice que el audio es ese tema? null: sin clave, sin internet o no lo conoce. */
export async function reconocer(huella: string, duracion: number, fila: { artist: string; title: string }): Promise<boolean | null> {
  await listo
  // NAPIA abierta desde antes del 1/1/2027: desde ahí, sin la personal, no se pregunta (claveParaBuscar da null)
  const k = claveParaBuscar(CLAVE, usuario)
  const marca = k ? JSON.stringify(k) : null
  if (ac?.clave !== marca) ac = { clave: marca, cliente: k ? new AcoustId(k, agente('NAPIA', app.getVersion())) : null }
  if (!ac.cliente) return null
  return esElPedido(await ac.cliente.lookup(huella, duracion), fila.artist, fila.title)
}

type Guardado = Record<string, unknown> & { acoustidUsuario?: string }
/** El campo de la clave personal de AcoustID: guardar, sacar, probar y abrir la página donde se saca (gratis). */
export function registerClaveAcoustid({ load, save }: { load: () => Guardado; save: (s: Guardado) => void }) {
  listo = (async () => {
    try {
      const r = await abrir(safeStorage, load().acoustidUsuario)
      usuario = r.valor
      if (r.guardarDeNuevo) save({ ...load(), acoustidUsuario: r.guardarDeNuevo })
    } catch { usuario = null }
  })()
  const estado = async (): Promise<EstadoClaveAcoustid> => { await listo; return { hayDeFabrica: !!CLAVE, propia: !!usuario, falta: faltaClaveUsuario(CLAVE, usuario) } }
  pedido('napia:claveAcoustid', estado)
  pedido('napia:ponerClaveAcoustid', async (_e, v: string | null): Promise<EstadoClaveAcoustid & { ok?: boolean; error?: 'formato' | 'noAcepta' | 'sinInternet' }> => {
    await listo
    if (v == null) { const s = load(); delete s.acoustidUsuario; save(s); usuario = null; return estado() }
    const k = String(v).trim()
    if (!/^[\w-]{6,64}$/.test(k)) return { ...(await estado()), ok: false, error: 'formato' }
    // se prueba antes de guardar: si AcoustID no la acepta, no se guarda (sin internet, se guarda igual y se avisa)
    let error: 'noAcepta' | 'sinInternet' | undefined
    if (CLAVE) {
      try { await new AcoustId({ app: CLAVE, usuario: k }, agente('NAPIA', app.getVersion()), undefined, 0).test() }
      catch (e) { error = /fetch failed|ENOTFOUND|ECONN|network|timeout/i.test((e as Error).message) ? 'sinInternet' : 'noAcepta' }
    }
    if (error === 'noAcepta') return { ...(await estado()), ok: false, error }
    save({ ...load(), acoustidUsuario: await sellar(safeStorage, k) })
    usuario = k
    return { ...(await estado()), ok: true, ...(error ? { error } : {}) }
  })
  pedido('napia:abrirPaginaAcoustid', () => { void shell.openExternal(DONDE_CLAVE_USUARIO) })
}
