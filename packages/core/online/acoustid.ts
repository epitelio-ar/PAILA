// AcoustID: reconoce un tema por su huella acústica (se manda la huella y la duración, nunca el audio ni rutas). Máximo 3
// pedidos por segundo. Vivía en online/sources.ts; pasó a su archivo el 13/12/2026 (sources.ts lo sigue ofreciendo).
// Desde el 1/1/2027 AcoustID exige, además de la clave de la aplicación, la clave personal de quien usa el programa (si falta,
// contesta el error 21, «user_key_required»). Las dos van en cabeceras (`Acoustid-App-Key`, `Acoustid-User-Key`), como
// recomienda su página: en la dirección quedan en registros. La personal es gratis: cada uno la copia de
// https://acoustid.org/api-key y la pega en Configuración (https://acoustid.org/webservice, consultado el 13/12/2026).
import { ERR, KeyError, Polite, type FetchFn, realFetch } from './http'
import { plainPunct, type RecHit } from './hits'
import { textos } from '@paila/shared/idioma'

/** Desde cuándo AcoustID pide la clave personal en cada búsqueda. */
export const FECHA_CLAVE_USUARIO = Date.parse('2027-01-01T00:00:00Z')
/** Dónde saca cada uno su clave personal (gratis, con su cuenta de AcoustID). */
export const DONDE_CLAVE_USUARIO = 'https://acoustid.org/api-key'

/**
 * ¿Falta la clave personal? `'ya'`: es 2027 o después y no está (AcoustID no contesta: no se le pregunta); `'pronto'`: todavía
 * no hace falta, pero va a hacer falta (para avisar antes); null: está, o no hay clave de aplicación (no se usa AcoustID).
 */
export function faltaClaveUsuario(app: string | null | undefined, usuario: string | null | undefined, ahora = Date.now()): 'ya' | 'pronto' | null {
  if (!app || usuario) return null
  return ahora >= FECHA_CLAVE_USUARIO ? 'ya' : 'pronto'
}

/** La clave de aplicación sola (como antes) o con la personal del usuario. */
export type ClaveAcoustid = string | { app: string; usuario?: string | null }
/**
 * La clave para buscar: con la personal si está; sin ella, solo antes de 2027 (después AcoustID no contesta y no tiene sentido
 * preguntarle: queda como si no hubiera clave, y las pantallas avisan qué falta).
 */
export function claveParaBuscar(app: string | null | undefined, usuario: string | null | undefined, ahora = Date.now()): ClaveAcoustid | null {
  if (!app || faltaClaveUsuario(app, usuario, ahora) === 'ya') return null
  return usuario ? { app, usuario } : app
}

const T = textos({
  faltaUsuario: {
    es: 'AcoustID ahora pide también tu clave personal (gratis): cargala en Configuración → Servicios de internet',
    en: 'AcoustID now also asks for your personal key (free): add it in Settings → Internet services',
  },
  usuarioMala: { es: 'AcoustID no aceptó tu clave personal: revisala en Configuración', en: 'AcoustID did not accept your personal key: check it in Settings' },
})

/** AcoustID contestó que falta la clave personal (error 21). Corta la fuente como una clave mala, con un mensaje que dice qué hacer. */
export class FaltaClaveUsuario extends KeyError { constructor() { super(T.faltaUsuario) } }

interface AcRecording { id?: string; title?: string; duration?: number; artists?: { name: string; joinphrase?: string }[]; releasegroups?: { title?: string; type?: string; secondarytypes?: string[] }[] }
const disco = (gs: AcRecording['releasegroups']): { release?: string } => {
  const g = (gs ?? []).find((x) => x.title && !(x.secondarytypes ?? []).length) ?? (gs ?? []).find((x) => x.title)
  return g?.title ? { release: plainPunct(g.title) } : {}
}
/** Un resultado de AcoustID: qué tan parecida es la huella (0 a 1) y las grabaciones de MusicBrainz que tienen esa huella. */
export interface AcoustHit { score: number; recordings: RecHit[] }
const enc = encodeURIComponent

export class AcoustId {
  readonly http: Polite
  private app: string
  private usuario: string | null
  constructor(clave: ClaveAcoustid, ua: string, fetchFn: FetchFn = realFetch, gapMs?: number) {
    this.app = typeof clave === 'string' ? clave : clave.app
    this.usuario = typeof clave === 'string' ? null : clave.usuario ?? null
    this.http = new Polite('AcoustID', gapMs, fetchFn, ua)
  }

  async lookup(fingerprint: string, duration: number): Promise<AcoustHit[]> {
    const body = `client=${enc(this.app)}&duration=${Math.round(duration)}&meta=recordings+releasegroups+compress&format=json&fingerprint=${enc(fingerprint)}`
    const j = await this.call<{ results?: { score: number; recordings?: AcRecording[] }[] }>('https://api.acoustid.org/v2/lookup', body)
    return (j.results ?? []).map((r) => ({
      score: r.score,
      recordings: (r.recordings ?? []).filter((x) => x.title && x.artists?.length).map((x) => ({
        source: 'acoustid', ...(x.id ? { id: x.id } : {}), title: plainPunct(x.title!), length: x.duration ?? null,
        credit: x.artists!.map((a) => ({ name: plainPunct(a.name), join: a.joinphrase ?? '' })),
        odd: (x.releasegroups ?? []).length > 0 && (x.releasegroups ?? []).every((g) => (g.secondarytypes ?? []).some((s) => ['Live', 'Compilation', 'Karaoke'].includes(s))),
        // el disco donde salió (el de verdad antes que un compilado): Track ID lo propone con una instrumental o acapella oficial
        ...disco(x.releasegroups),
      })),
    }))
  }

  /** ¿Anda la clave? (busca un tema por su número de AcoustID; con clave mala responde "invalid API key"). */
  async test(): Promise<void> {
    await this.call('https://api.acoustid.org/v2/lookup', `client=${enc(this.app)}&trackid=9ff43b6a-4f16-427c-93c2-92307ca505e0&format=json`)
  }

  /** Las claves van en cabeceras (y la de aplicación también en el cuerpo, como siempre). AcoustID contesta los errores en JSON (con código 400): se leen igual. */
  private async call<T>(url: string, body: string): Promise<T> {
    const h: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded', 'Acoustid-App-Key': this.app }
    if (this.usuario) h['Acoustid-User-Key'] = this.usuario
    const res = await this.http.get(url, h, { method: 'POST', body })
    let j: { status?: string; error?: { code?: number; message?: string } }
    try { j = (await res.json()) as typeof j } catch { throw new Error(ERR.respondio('AcoustID', res.status)) }
    if (j.status === 'ok') return j as T
    const msg = j.error?.message ?? ''
    if (j.error?.code === 21 || /user[_ ]key[_ ]required/i.test(msg)) throw new FaltaClaveUsuario()
    if (/user (api )?key/i.test(msg)) throw new KeyError(T.usuarioMala)
    if (j.error?.code === 4 || /api key/i.test(msg)) throw new KeyError(ERR.claveApp('AcoustID'))
    throw new Error(`AcoustID: ${msg || ERR.soloRespondio(res.status)}`)
  }
}
