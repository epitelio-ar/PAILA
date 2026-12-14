// NAPIA: pedirle al router que abra el puerto (core/sockseek/router.ts: UPnP, NAT-PMP o PCP) junto con los datos de la red de la
// casa, y darse cuenta de cuando no se puede porque la empresa de internet comparte la conexión con otros clientes (CGNAT,
// core/sockseek/cgnat.ts): en ese caso se recuerda para esa red y no se le vuelve a pedir nada al router en cada conexión.
// Con NAPIA_RED_FALSA, lo inventado (firewall-sistema.ts): las pantallas de prueba no le hablan a ningún router.
import path from 'node:path'
import { abrirPuerto, datosDeRed, type Apertura } from '@paila/core/sockseek/router'
import { Compartida, compartidaPorSaltos, enRangoCompartido, saltosHastaSoulseek } from '@paila/core/sockseek/cgnat'
import { redFalsa, routerFalso } from '@paila/core/sockseek/firewall-sistema'
import type { PuertoInfo } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'

const T = textos({
  compartida: {
    es: 'tu empresa de internet comparte tu conexión con otros clientes (CGNAT): el puerto no se puede abrir desde tu router',
    en: 'your internet provider shares your connection with other customers (CGNAT): the port cannot be opened from your router',
  },
})

/** Lo que contestó el router, como lo ve la pantalla. */
export const routerInfo = (a: Apertura): PuertoInfo['router'] => (a.ok
  ? { ok: true, via: a.mapeo.via, nombre: a.mapeo.router, confirmado: a.mapeo.confirmado, dobleNat: a.mapeo.dobleNat, externalIp: a.mapeo.externalIp }
  : { ok: false, motivo: a.motivo, detalle: a.detalle, nombre: a.router })

/** Lo que toca la red (se cambia en los tests). */
const RED = { abrirPuerto, datosDeRed, saltos: () => saltosHastaSoulseek(), falso: routerFalso, ahora: () => Date.now() }

/** `alAfuera`: a quién más le importa lo que dio la prueba desde afuera (las fuentes: fuentes.ts, `verPuerto`). */
export function puertoDe(datos: string, red0: Partial<typeof RED> = {}, alAfuera?: (r: 'abierto' | 'cerrado') => void) {
  const x = { ...RED, ...red0 }
  const recuerdo = new Compartida(path.join(datos, 'conexion-compartida.json'), x.ahora)
  return {
    /**
     * Abre `port` por `lease` segundos (lo cierra quien lo pidió) y dice si la conexión es compartida. Si ya se sabe que en esta
     * red lo es, no le pide nada al router. Si el router no contesta, mira los primeros saltos hacia el servidor de Soulseek.
     */
    async abrir(port: number, lease: number): Promise<{ a: Apertura; red: { gateway: string | null; ipLocal: string | null }; compartida: boolean }> {
      const red = await x.datosDeRed()
      const falso = x.falso()
      if (falso) return { a: falso, red, compartida: !!redFalsa()?.compartida }
      if (recuerdo.sabida(red.gateway)) return { a: { ok: false, motivo: 'sinRouter', detalle: T.compartida, router: null }, red, compartida: true }
      const a = await x.abrirPuerto(port, { lease })
      const compartida = a.ok ? enRangoCompartido(a.mapeo.externalIp) : a.motivo === 'sinRouter' && compartidaPorSaltos((await x.saltos()) ?? [])
      if (compartida) recuerdo.anotar(red.gateway)
      return { a: compartida && !a.ok ? { ...a, detalle: T.compartida } : a, red, compartida }
    },
    /** La prueba desde afuera dio abierto: algo cambió (una IP pública), se vuelve a probar el router la próxima vez. */
    afuera(r: 'abierto' | 'cerrado') { if (r === 'abierto') recuerdo.olvidar(); alAfuera?.(r) },
  }
}
