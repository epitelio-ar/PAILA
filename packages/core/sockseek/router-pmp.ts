// NAPIA: abrir el puerto con NAT-PMP (RFC 6886) o PCP (RFC 6887), los dos por UDP al puerto 5351 de la puerta de enlace, para
// los routers sin UPnP. Lo usa router.ts (abrirPuerto) después de probar UPnP. Sin librería: los pedidos son de pocos bytes.
// - NAT-PMP: routers Apple (AirPort, Time Capsule) y los que tienen miniupnpd con NAT-PMP prendido (OpenWrt, pfSense, DD-WRT,
//   Tomato y muchos de proveedores basados en Linux; en esos suele venir junto con UPnP).
// - PCP (13/12): el que reemplazó a NAT-PMP. miniupnpd 2.x lo trae (OpenWrt, pfSense, OPNsense), los AirPort nuevos y algunas
//   empresas de internet para su CGNAT. Se prueba si NAT-PMP no contestó o contestó «esa versión no» (RFC 6887, sección 9).
//   El mapeo lleva un nonce de 12 bytes al azar: el mismo para renovarlo y para borrarlo (vida 0) al terminar.
import crypto from 'node:crypto'
import { textos } from '@paila/shared/idioma'
import { isPrivateIp, type Apertura, type Red } from './router'

const T = textos({
  noDejo: { es: (por: string) => `El router no dejó abrir el puerto (${por}).`, en: (por: string) => `The router wouldn't open the port (${por}).` },
  natpmp: { es: (code: string) => `NAT-PMP, código ${code}`, en: (code: string) => `NAT-PMP, code ${code}` },
  pcp: { es: (code: string) => `PCP, código ${code}`, en: (code: string) => `PCP, code ${code}` },
  sinRespuesta: { es: 'sin respuesta', en: 'no answer' },
  otroPuerto: {
    es: (otro: number | undefined, port: number) => `El router ofreció otro puerto (${otro}) en vez del ${port}: el ${port} ya lo usa otra cosa.`,
    en: (otro: number | undefined, port: number) => `The router offered another port (${otro}) instead of ${port}: ${port} is already used by something else.`,
  },
})

// NAT-PMP (RFC 6886): pedidos y respuestas de 12 y 16 bytes
export function natpmpMapRequest(internalPort: number, externalPort: number, lifetime: number): Buffer {
  const b = Buffer.alloc(12)
  b.writeUInt8(0, 0); b.writeUInt8(2, 1) // versión 0, mapear TCP
  b.writeUInt16BE(internalPort, 4); b.writeUInt16BE(externalPort, 6); b.writeUInt32BE(lifetime, 8)
  return b
}
export function parseNatpmp(buf: Buffer): { op: number; result: number; externalIp?: string; internalPort?: number; externalPort?: number; lifetime?: number } | null {
  if (buf.length < 8 || buf[0] !== 0 || buf[1] < 128) return null
  const op = buf[1] - 128, result = buf.readUInt16BE(2)
  if (op === 0 && buf.length >= 12) return { op, result, externalIp: [...buf.subarray(8, 12)].join('.') }
  if (op === 2 && buf.length >= 16) return { op, result, internalPort: buf.readUInt16BE(8), externalPort: buf.readUInt16BE(10), lifetime: buf.readUInt32BE(12) }
  return { op, result }
}

// PCP (RFC 6887): el pedido MAP (24 bytes de encabezado + 36 del MAP) y su respuesta. Las direcciones van en 16 bytes (una IPv4
// como «::ffff:a.b.c.d»). `nonce`: 12 bytes al azar que identifican el mapeo (el mismo para renovarlo y para borrarlo).
const ipv4En16 = (ip: string) => { const b = Buffer.alloc(16); b.writeUInt16BE(0xffff, 10); ip.split('.').forEach((x, i) => { b[12 + i] = Number(x) & 255 }); return b }
export function pcpMapRequest(nonce: Buffer, clientIp: string, internalPort: number, externalPort: number, lifetime: number): Buffer {
  const b = Buffer.alloc(60)
  b.writeUInt8(2, 0); b.writeUInt8(1, 1) // versión 2, pedido MAP
  b.writeUInt32BE(lifetime, 4)
  ipv4En16(clientIp).copy(b, 8)
  nonce.copy(b, 24, 0, 12)
  b.writeUInt8(6, 36) // TCP
  b.writeUInt16BE(internalPort, 40); b.writeUInt16BE(externalPort, 42)
  ipv4En16('0.0.0.0').copy(b, 44) // la IP de afuera: la que tenga
  return b
}
/** La respuesta a un MAP: el resultado (0 = bien), cuánto dura, el puerto y la IP de afuera. null: no es una respuesta MAP a ese nonce. */
export function parsePcp(buf: Buffer, nonce?: Buffer): { result: number; lifetime: number; internalPort?: number; externalPort?: number; externalIp?: string } | null {
  if (buf.length < 24 || buf[0] !== 2 || buf[1] !== (0x80 | 1)) return null
  const result = buf[3], lifetime = buf.readUInt32BE(4)
  if (buf.length < 60) return { result, lifetime }
  if (nonce && !buf.subarray(24, 36).equals(nonce.subarray(0, 12))) return null
  const ip = buf.subarray(44, 60)
  return { result, lifetime, internalPort: buf.readUInt16BE(40), externalPort: buf.readUInt16BE(42), externalIp: ip.readUInt16BE(10) === 0xffff ? [...ip.subarray(12, 16)].join('.') : undefined }
}

/** NAT-PMP y, si no, PCP hacia la puerta de enlace `gw`. null: ninguno de los dos contestó. */
export async function abrirPor5351(red: Red, gw: string, port: number, lease: number): Promise<Apertura | null> {
  const ask = async (msg: Buffer) => {
    for (const ms of [250, 500, 1000]) { const r = await red.udp(gw, 5351, msg, ms); if (r) return parseNatpmp(r) }
    return null
  }
  const ext = await ask(Buffer.from([0, 0]))
  if (ext && ext.result === 0) {
    const map = (l: number) => ask(natpmpMapRequest(port, port, l))
    const r = await map(lease)
    if (!r || r.result !== 0) return { ok: false, motivo: 'rechazado', detalle: T.noDejo(T.natpmp(String(r?.result ?? T.sinRespuesta))), router: null }
    if (r.externalPort !== port) {
      await map(0)
      return { ok: false, motivo: 'ocupado', detalle: T.otroPuerto(r.externalPort, port), router: null }
    }
    return {
      ok: true,
      mapeo: { via: 'natpmp', port, router: null, externalIp: ext.externalIp ?? null, dobleNat: !!ext.externalIp && isPrivateIp(ext.externalIp), confirmado: true, lease: r.lifetime ?? lease },
      renovar: async () => (await map(lease))?.result === 0,
      cerrar: async () => { await map(0) },
    }
  }
  // PCP: si NAT-PMP no contestó (o contestó que esa versión no)
  const me = await red.localIpFor(gw)
  if (me) {
    const nonce = crypto.randomBytes(12)
    const map = async (l: number) => {
      for (const ms of [250, 500, 1000]) { const r = await red.udp(gw, 5351, pcpMapRequest(nonce, me, port, port, l), ms); if (r) return parsePcp(r, nonce) }
      return null
    }
    const r = await map(lease)
    if (r && r.result !== 0) return { ok: false, motivo: 'rechazado', detalle: T.noDejo(T.pcp(String(r.result))), router: null }
    if (r) {
      if (r.externalPort !== port) {
        await map(0)
        return { ok: false, motivo: 'ocupado', detalle: T.otroPuerto(r.externalPort, port), router: null }
      }
      return {
        ok: true,
        mapeo: { via: 'pcp', port, router: null, externalIp: r.externalIp ?? null, dobleNat: !!r.externalIp && isPrivateIp(r.externalIp), confirmado: true, lease: r.lifetime || lease },
        renovar: async () => (await map(lease))?.result === 0,
        cerrar: async () => { await map(0) },
      }
    }
  }
  return null
}
