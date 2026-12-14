// NAPIA y el router: abrir el puerto de sockseek con UPnP (un router de mentira que habla SOAP), NAT-PMP o PCP, confirmarlo,
// renovarlo y cerrarlo; los casos raros (solo permanentes, otra compu con el mismo puerto, router sin UPnP, doble NAT), la
// prueba de puerto de Soulseek y la conexión compartida por la empresa de internet (CGNAT, que NAPIA recuerda para no insistir).
// Sin red de verdad: todo pasa por un `Red` falso (y PCP, una vez, por UDP contra un router simulado en esta compu).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { compartidaPorSaltos, enRangoCompartido, parseSaltos } from '@paila/core/sockseek/cgnat'
import { puertoDe } from '../apps/napia/electron/puerto'
import {
  abrirPuerto, datosDeRed, hayConexion, isPrivateIp, natpmpMapRequest, parseDefaultGateway, parseDescription, parseNatpmp, parsePcp, parsePortTest, pcpMapRequest, redReal,
  parseSoap, probarDesdeAfuera, soapEnvelope, ssdpLocation, vigiaConexion, type Red,
} from '@paila/core/sockseek/router'

const DESC = `<?xml version="1.0"?><root xmlns="urn:schemas-upnp-org:device-1-0"><device><friendlyName>Router de la casa</friendlyName>
<deviceList><device><deviceList><device><serviceList>
<service><serviceType>urn:schemas-upnp-org:service:WANPPPConnection:1</serviceType><controlURL>/ctl/PPP</controlURL></service>
<service><serviceType>urn:schemas-upnp-org:service:WANIPConnection:1</serviceType><controlURL>/ctl/IP</controlURL></service>
</serviceList></device></deviceList></device></deviceList></device></root>`

interface Entry { client: string; port: number; lease: number; desc: string }

/** Lo que contesta un router con PCP a un pedido MAP (RFC 6887): el mismo nonce, el puerto dado y la IP de afuera. */
function respuestaPcp(msg: Buffer, result: number, otroPuerto?: number, llamadas?: string[]) {
  const r = Buffer.alloc(60)
  r[0] = 2; r[1] = 0x81; r[3] = result
  const vida = msg.readUInt32BE(4)
  r.writeUInt32BE(result === 0 ? vida : 0, 4); r.writeUInt32BE(1234, 8)
  msg.copy(r, 24, 24, 42) // nonce, protocolo, puerto de adentro
  r.writeUInt16BE(otroPuerto ?? msg.readUInt16BE(42), 42)
  r.writeUInt16BE(0xffff, 54); Buffer.from([200, 61, 165, 58]).copy(r, 56)
  llamadas?.push(`PCP:${vida}`)
  return r
}

/** Un router con UPnP: guarda los mapeos y contesta como uno de verdad (errores SOAP con código). */
function routerFalso(o: { externalIp?: string; soloPermanentes?: boolean; mapeos?: Map<number, Entry>; sinUpnp?: boolean; natpmp?: boolean; pcp?: boolean | { result?: number; otroPuerto?: number }; trabado?: boolean } = {}) {
  const mapeos = o.mapeos ?? new Map<number, Entry>()
  const llamadas: string[] = []
  const fault = (code: number, text: string) => ({ ok: false, text: `<s:Envelope><s:Body><s:Fault><detail><UPnPError><errorCode>${code}</errorCode><errorDescription>${text}</errorDescription></UPnPError></detail></s:Fault></s:Body></s:Envelope>` })
  const ok = (action: string, vals: Record<string, string | number> = {}) => ({ ok: true, text: `<s:Envelope><s:Body><u:${action}Response>${Object.entries(vals).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</u:${action}Response></s:Body></s:Envelope>` })
  const val = (body: string, k: string) => body.match(new RegExp(`<${k}>([^<]*)</${k}>`))?.[1] ?? ''
  const red: Red = {
    async ssdp() { return o.sinUpnp ? [{ text: 'HTTP/1.1 200 OK\r\nST: upnp:rootdevice\r\nLOCATION: http://192.168.18.4:1448/\r\n\r\n', from: '192.168.18.4' }] : [{ text: 'HTTP/1.1 200 OK\r\nST: urn:schemas-upnp-org:device:InternetGatewayDevice:1\r\nLocation: http://192.168.18.1:37215/desc.xml\r\n\r\n', from: '192.168.18.1' }] },
    async http(url, init) {
      if (url === 'http://192.168.18.4:1448/') return { ok: true, text: '<root><device><friendlyName>Tele</friendlyName></device></root>' }
      if (url === 'http://192.168.18.1:37215/desc.xml') return { ok: true, text: DESC }
      if (url.startsWith('https://www.slsknet.org/porttest.php')) return { ok: true, text: '<font face="fixedsys">IP: 200.61.165.58 Port: 2416/tcp OPEN.' }
      const action = init?.headers?.SOAPAction?.match(/#(\w+)"/)?.[1] ?? ''
      llamadas.push(`${url.endsWith('PPP') ? 'PPP' : 'IP'}:${action}`)
      if (url.endsWith('PPP')) return fault(401, 'Invalid Action')
      const body = init?.body ?? ''
      const port = Number(val(body, 'NewExternalPort'))
      switch (action) {
        case 'GetExternalIPAddress': return ok(action, { NewExternalIPAddress: o.externalIp ?? '200.61.165.58' })
        case 'GetSpecificPortMappingEntry': {
          const e = mapeos.get(port)
          return e ? ok(action, { NewInternalPort: e.port, NewInternalClient: e.client, NewEnabled: 1, NewPortMappingDescription: e.desc, NewLeaseDuration: e.lease }) : fault(714, 'NoSuchEntryInArray')
        }
        case 'AddPortMapping': {
          const lease = Number(val(body, 'NewLeaseDuration'))
          if (o.soloPermanentes && lease !== 0) return fault(725, 'OnlyPermanentLeasesSupported')
          const e = mapeos.get(port), client = val(body, 'NewInternalClient')
          if (e && e.client !== client) return fault(718, 'ConflictInMappingEntry')
          mapeos.set(port, { client, port: Number(val(body, 'NewInternalPort')), lease, desc: val(body, 'NewPortMappingDescription') })
          return ok(action)
        }
        case 'DeletePortMapping': mapeos.delete(port); return ok(action)
        default: return fault(401, 'Invalid Action')
      }
    },
    async udp(host, port, msg) {
      if (host !== '192.168.18.1' || port !== 5351) return null
      if (o.pcp) {
        const c = typeof o.pcp === 'object' ? o.pcp : {}
        // un router solo con PCP: a NAT-PMP le contesta «esa versión no» (RFC 6887, sección 9)
        if (msg[0] === 0) return Buffer.from([0, 128 + msg[1], 0, 1, 0, 0, 0, 0])
        return respuestaPcp(msg, c.result ?? 0, c.otroPuerto, llamadas)
      }
      if (!o.natpmp) return null
      if (msg.length === 2) return Buffer.from([0, 128, 0, 0, 0, 0, 0, 1, 200, 61, 165, 58])
      const r = Buffer.alloc(16)
      r[0] = 0; r[1] = 130; r.writeUInt16BE(0, 2); r.writeUInt16BE(msg.readUInt16BE(4), 8); r.writeUInt16BE(msg.readUInt16BE(6), 10); r.writeUInt32BE(msg.readUInt32BE(8), 12)
      llamadas.push(`NATPMP:${msg.readUInt32BE(8)}`)
      return r
    },
    async localIpFor() { return '192.168.18.6' },
    defaultGateway() { return '192.168.18.1' },
    async tcp(host, port) { llamadas.push(`TCP:${host}:${port}`); return !o.trabado },
  }
  return { red, mapeos, llamadas }
}

describe('UPnP: abrir, confirmar, renovar y cerrar', () => {
  it('abre el puerto hacia esta compu (salteando el servicio PPP que no anda), lo confirma y lo cierra', async () => {
    const { red, mapeos, llamadas } = routerFalso()
    const a = await abrirPuerto(2416, { red })
    expect(a.ok && a.mapeo).toEqual({ via: 'upnp', port: 2416, router: 'Router de la casa', externalIp: '200.61.165.58', dobleNat: false, confirmado: true, lease: 3600 })
    expect(mapeos.get(2416)).toEqual({ client: '192.168.18.6', port: 2416, lease: 3600, desc: 'NAPIA (sockseek)' })
    if (!a.ok) throw new Error('no abrió')
    expect(await a.renovar()).toBe(true)
    await a.cerrar()
    expect(mapeos.has(2416)).toBe(false)
    expect(llamadas.filter((l) => l.startsWith('PPP'))).toEqual([]) // el IP va primero aunque esté segundo
  })

  it('router que solo acepta mapeos permanentes (725): lo abre sin vencimiento y lo borra al terminar', async () => {
    const { red, mapeos } = routerFalso({ soloPermanentes: true })
    const a = await abrirPuerto(2416, { red })
    expect(a.ok && a.mapeo.lease).toBe(0)
    if (a.ok) await a.cerrar()
    expect(mapeos.size).toBe(0)
  })

  it('el puerto ya va a otra compu de la casa: no lo pisa y lo dice', async () => {
    const { red, mapeos } = routerFalso({ mapeos: new Map([[2416, { client: '192.168.18.9', port: 2416, lease: 0, desc: 'otra' }]]) })
    const a = await abrirPuerto(2416, { red })
    expect(a).toMatchObject({ ok: false, motivo: 'ocupado' })
    expect(!a.ok && a.detalle).toMatch(/192\.168\.18\.9/)
    expect(mapeos.get(2416)?.client).toBe('192.168.18.9')
  })

  it('ya estaba abierto para siempre hacia esta compu (lo abrió la persona): al terminar se deja como estaba', async () => {
    const { red, mapeos } = routerFalso({ mapeos: new Map([[2416, { client: '192.168.18.6', port: 2416, lease: 0, desc: 'a mano' }]]) })
    const a = await abrirPuerto(2416, { red })
    if (!a.ok) throw new Error('no abrió')
    await a.cerrar()
    expect(mapeos.has(2416)).toBe(true)
  })

  it('doble NAT: el router dice una IP de afuera privada (hay otro router o la empresa delante)', async () => {
    const { red } = routerFalso({ externalIp: '100.72.10.5' })
    const a = await abrirPuerto(2416, { red })
    expect(a.ok && a.mapeo.dobleNat).toBe(true)
    expect(['10.0.0.1', '172.20.1.1', '192.168.0.1', '100.64.0.1', '200.61.165.58'].map(isPrivateIp)).toEqual([true, true, true, true, false])
  })
})

describe('sin UPnP', () => {
  it('con NAT-PMP: pide el mapeo a la puerta de enlace y lo borra con vida 0', async () => {
    const { red, llamadas } = routerFalso({ sinUpnp: true, natpmp: true })
    const a = await abrirPuerto(2416, { red, lease: 600 })
    expect(a.ok && a.mapeo).toMatchObject({ via: 'natpmp', port: 2416, externalIp: '200.61.165.58', confirmado: true, lease: 600 })
    if (a.ok) await a.cerrar()
    expect(llamadas).toEqual(['NATPMP:600', 'NATPMP:0'])
  })
  it('con PCP (un router que no habla NAT-PMP): pide el MAP con el mismo nonce, lo renueva y lo borra con vida 0', async () => {
    const { red, llamadas } = routerFalso({ sinUpnp: true, pcp: true })
    const a = await abrirPuerto(2416, { red, lease: 600 })
    expect(a.ok && a.mapeo).toMatchObject({ via: 'pcp', port: 2416, externalIp: '200.61.165.58', dobleNat: false, confirmado: true, lease: 600 })
    if (!a.ok) throw new Error('no abrió')
    expect(await a.renovar()).toBe(true)
    await a.cerrar()
    expect(llamadas).toEqual(['PCP:600', 'PCP:600', 'PCP:0'])
  })
  it('con PCP: si el router no deja o da otro puerto, se dice y no queda nada abierto', async () => {
    const no = routerFalso({ sinUpnp: true, pcp: { result: 2 } })
    expect(await abrirPuerto(2416, { red: no.red })).toMatchObject({ ok: false, motivo: 'rechazado' })
    const otro = routerFalso({ sinUpnp: true, pcp: { otroPuerto: 40000 } })
    expect(await abrirPuerto(2416, { red: otro.red })).toMatchObject({ ok: false, motivo: 'ocupado' })
    expect(otro.llamadas).toEqual(['PCP:3600', 'PCP:0'])
  })
  it('PCP de punta a punta por UDP de verdad, contra un router simulado en esta compu', async () => {
    const dgram = await import('node:dgram')
    const sim = dgram.createSocket('udp4'), recibidos: Buffer[] = []
    sim.on('message', (m, r) => { recibidos.push(m); sim.send(respuestaPcp(m, 0), r.port, r.address) })
    await new Promise<void>((ok) => sim.bind(0, '127.0.0.1', () => ok()))
    const simPort = sim.address().port
    try {
      // la red de verdad, pero el router está en 127.0.0.1 y su puerto 5351 es el del simulador; sin UPnP ni NAT-PMP
      const red: Red = { ...redReal, async ssdp() { return [] }, defaultGateway: () => '127.0.0.1', async localIpFor() { return '127.0.0.1' },
        udp: (h, p, m, ms) => (m[0] === 2 ? redReal.udp(h, p === 5351 ? simPort : p, m, ms) : Promise.resolve(null)) }
      const a = await abrirPuerto(2416, { red, lease: 120 })
      expect(a.ok && a.mapeo).toMatchObject({ via: 'pcp', port: 2416, lease: 120 })
      if (a.ok) await a.cerrar()
      expect(recibidos.map((m) => m.readUInt32BE(4))).toEqual([120, 0])
      expect(recibidos[0].subarray(24, 36).equals(recibidos[1].subarray(24, 36))).toBe(true)
    } finally { sim.close() }
  })
  it('como un router real el 21/10 (solo contestan la tele y el Roku): "sinRouter", con la puerta de enlace para abrirlo a mano', async () => {
    const { red } = routerFalso({ sinUpnp: true })
    expect(await abrirPuerto(2416, { red })).toMatchObject({ ok: false, motivo: 'sinRouter' })
    expect(await datosDeRed(red)).toEqual({ gateway: '192.168.18.1', ipLocal: '192.168.18.6' })
  })
})

describe('el router trabado', () => {
  it('hayConexion prueba abrir una conexión al servidor de Soulseek: con el router trabado, no', async () => {
    const bien = routerFalso(), trabado = routerFalso({ trabado: true })
    expect(await hayConexion(bien.red)).toBe(true)
    expect(bien.llamadas).toEqual(['TCP:server.slsknet.org:2242'])
    expect(await hayConexion(trabado.red)).toBe(false)
  })
})

describe('piezas', () => {
  it('SSDP, la descripción del router y SOAP', () => {
    expect(ssdpLocation('HTTP/1.1 200 OK\r\nCACHE-CONTROL: max-age=120\r\nLOCATION: http://192.168.1.1:5000/rootDesc.xml\r\n')).toBe('http://192.168.1.1:5000/rootDesc.xml')
    const d = parseDescription(DESC, 'http://192.168.18.1:37215/desc.xml')
    expect(d.name).toBe('Router de la casa')
    expect(d.services.map((s) => s.controlUrl)).toEqual(['http://192.168.18.1:37215/ctl/IP', 'http://192.168.18.1:37215/ctl/PPP'])
    expect(parseDescription(DESC.replace('<device>', '<URLBase>http://10.0.0.1:80/</URLBase><device>'), 'http://x/').services[0].controlUrl).toBe('http://10.0.0.1/ctl/IP')
    expect(soapEnvelope('urn:x:WANIPConnection:1', 'AddPortMapping', { NewPortMappingDescription: 'NAPIA <sockseek>' })).toContain('<NewPortMappingDescription>NAPIA &lt;sockseek&gt;</NewPortMappingDescription>')
    expect(parseSoap('<s:Envelope><s:Body><u:GetExternalIPAddressResponse><NewExternalIPAddress> 1.2.3.4 </NewExternalIPAddress></u:GetExternalIPAddressResponse></s:Body></s:Envelope>', true)).toEqual({ ok: true, values: { NewExternalIPAddress: '1.2.3.4' } })
    expect(parseSoap('<s:Fault><UPnPError><errorCode>718</errorCode><errorDescription>ConflictInMappingEntry</errorDescription></UPnPError></s:Fault>', false)).toEqual({ ok: false, code: 718, text: 'ConflictInMappingEntry' })
  })
  it('PCP: el pedido MAP de 60 bytes y su respuesta', () => {
    const nonce = Buffer.from('000102030405060708090a0b', 'hex')
    const m = pcpMapRequest(nonce, '192.168.18.6', 2416, 2416, 3600)
    expect(m.length).toBe(60)
    expect([...m.subarray(0, 8)]).toEqual([2, 1, 0, 0, 0, 0, 14, 16])
    expect([...m.subarray(8, 24)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 255, 192, 168, 18, 6])
    expect(m[36]).toBe(6)
    expect(m.readUInt16BE(40)).toBe(2416)
    expect(parsePcp(respuestaPcp(m, 0), nonce)).toEqual({ result: 0, lifetime: 3600, internalPort: 2416, externalPort: 2416, externalIp: '200.61.165.58' })
    // la respuesta a otro pedido (otro nonce) no es la nuestra; una respuesta de NAT-PMP tampoco
    expect(parsePcp(respuestaPcp(m, 0), Buffer.alloc(12))).toBeNull()
    expect(parsePcp(Buffer.from([0, 128, 0, 1, 0, 0, 0, 0]))).toBeNull()
  })
  it('NAT-PMP: el pedido de 12 bytes y las respuestas', () => {
    expect([...natpmpMapRequest(2416, 2416, 3600)]).toEqual([0, 2, 0, 0, 9, 112, 9, 112, 0, 0, 14, 16])
    expect(parseNatpmp(Buffer.from([0, 128, 0, 0, 0, 0, 0, 1, 200, 61, 165, 58]))).toEqual({ op: 0, result: 0, externalIp: '200.61.165.58' })
    expect(parseNatpmp(Buffer.from([0, 2]))).toBeNull()
  })
  it('la puerta de enlace en Windows (la de menor métrica), Linux y Mac', () => {
    const win = 'Destino de red        Máscara de red   Puerta de enlace   Interfaz  Métrica\r\n          0.0.0.0          0.0.0.0     192.168.18.1     192.168.18.6     35\r\n          0.0.0.0          0.0.0.0      10.0.0.1         10.0.0.7     20\r\n'
    expect(parseDefaultGateway(win)).toBe('10.0.0.1')
    expect(parseDefaultGateway('default via 192.168.0.1 dev wlan0 proto dhcp metric 600')).toBe('192.168.0.1')
    expect(parseDefaultGateway('   route to: default\ndestination: default\n    gateway: 192.168.1.254\n')).toBe('192.168.1.254')
    expect(parseDefaultGateway('')).toBeNull()
  })
  it('la prueba de puerto de Soulseek (texto real del 21/10) y la falsa', async () => {
    expect(parsePortTest('<font face="fixedsys">IP: 200.61.165.58 Port: 2416/tcp CLOSED. Your router and/or Soulseek client needs to be configured correctly.', 2416)).toBe('cerrado')
    expect(parsePortTest('IP: 1.2.3.4 Port: 2416/tcp OPEN.', 2416)).toBe('abierto')
    expect(parsePortTest('IP: 1.2.3.4 Port: 2417/tcp OPEN.', 2416)).toBeNull()
    expect(await probarDesdeAfuera(2416, routerFalso().red)).toBe('abierto')
  })
})

describe('vigiaConexion: el router trabado mientras sockseek trabaja', () => {
  it('dos pruebas seguidas sin conexión lo marcan trabado; la primera que anda lo destraba (no queda trabado toda la lista)', () => {
    const v = vigiaConexion()
    expect(v.anotar(false)).toBe(null)
    expect(v.anotar(true)).toBe(null) // una sola falla no alcanza
    expect(v.anotar(false)).toBe(null)
    expect(v.anotar(false)).toBe('trabado')
    expect(v.anotar(false)).toBe(null) // ya avisó
    expect(v.trabado()).toBe(true)
    expect(v.anotar(true)).toBe('volvio')
    expect(v.trabado()).toBe(false)
    expect(v.anotar(true)).toBe(null)
  })
})

describe('la conexión compartida por la empresa de internet (CGNAT)', () => {
  // tracert de esta PC el 13/12 (router Huawei de IPLAN, la WAN en 100.68.x.x); las direcciones, cambiadas
  const TRACERT = '\r\nTraza a server.slsknet.org [208.76.170.59]\r\nsobre un máximo de 3 saltos:\r\n\r\n  1     1 ms     1 ms     1 ms  192.168.18.1 \r\n  2     7 ms     9 ms     9 ms  100.68.1.1 \r\n  3    16 ms    14 ms    14 ms  10.246.2.2 \r\n\r\nTraza completa.\r\n'
  const TRACEROUTE = 'traceroute to server.slsknet.org (208.76.170.59), 3 hops max, 52 byte packets\n 1  192.168.1.1  2.1 ms\n 2  *\n 3  181.30.1.1  11.0 ms\n'
  it('el rango compartido y los saltos de tracert (Windows) y traceroute (Mac)', () => {
    expect(['100.64.0.1', '100.68.65.205', '100.127.255.1', '100.63.0.1', '100.128.0.1', '10.0.0.1', '200.61.165.58'].map(enRangoCompartido)).toEqual([true, true, true, false, false, false, false])
    expect(parseSaltos(TRACERT)).toEqual(['192.168.18.1', '100.68.1.1', '10.246.2.2'])
    expect(parseSaltos(TRACEROUTE)).toEqual(['192.168.1.1', null, '181.30.1.1'])
    expect(compartidaPorSaltos(parseSaltos(TRACERT))).toBe(true)
    expect(compartidaPorSaltos(parseSaltos(TRACEROUTE))).toBe(false)
    // el router de la casa con 100.64/10 adentro (raro) no cuenta: solo los saltos de después
    expect(compartidaPorSaltos(['100.64.0.1', '200.1.1.1'])).toBe(false)
    expect(compartidaPorSaltos(['192.168.0.1', '192.168.1.1', '100.70.0.1'])).toBe(true) // dos routers en casa y después la empresa
  })

  describe('NAPIA no insiste con el router', () => {
    let dir: string
    beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-cgnat-')) })
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))
    const datosDeRed = async () => ({ gateway: '192.168.18.1', ipLocal: '192.168.18.6' })

    it('el router no contesta y los saltos dicen compartida: se dice honesto y, en esa red, no se le vuelve a pedir nada por 7 días', async () => {
      let ahora = Date.parse('2026-12-13T12:00:00Z'), pedidos = 0, saltos = 0
      const deps = { datosDeRed, falso: () => undefined, ahora: () => ahora,
        abrirPuerto: async () => { pedidos++; return { ok: false as const, motivo: 'sinRouter' as const, detalle: 'no contestó', router: null } },
        saltos: async () => { saltos++; return parseSaltos(TRACERT) } }
      const p = puertoDe(dir, deps)
      const uno = await p.abrir(2416, 3600)
      expect(uno.compartida).toBe(true)
      expect(uno.a.ok || uno.a.detalle).toMatch(/comparte/)
      expect((await p.abrir(2416, 3600)).compartida).toBe(true)
      expect([pedidos, saltos]).toEqual([1, 1]) // la segunda conexión no gastó tiempo
      // otra red (otra puerta de enlace): se mira de nuevo
      const otra = puertoDe(dir, { ...deps, datosDeRed: async () => ({ gateway: '10.0.0.1', ipLocal: '10.0.0.5' }) })
      await otra.abrir(2416, 3600)
      expect(pedidos).toBe(2)
      // a los 7 días, se vuelve a probar el router (la empresa pudo dar una IP pública)
      ahora += 7 * 24 * 3_600_000 + 1
      await p.abrir(2416, 3600)
      expect(pedidos).toBe(3)
    })

    it('si la prueba desde afuera da abierto, se olvida; y una IP de afuera en 100.64/10 dicha por el router también cuenta', async () => {
      let pedidos = 0
      const p = puertoDe(dir, { datosDeRed, falso: () => undefined, saltos: async () => null,
        abrirPuerto: async () => { pedidos++; return { ok: true as const, mapeo: { via: 'upnp' as const, port: 2416, router: 'R', externalIp: '100.68.65.205', dobleNat: true, confirmado: true, lease: 3600 }, renovar: async () => true, cerrar: async () => {} } } })
      expect((await p.abrir(2416, 3600)).compartida).toBe(true)
      await p.abrir(2416, 3600)
      expect(pedidos).toBe(1)
      p.afuera('abierto')
      await p.abrir(2416, 3600)
      expect(pedidos).toBe(2)
    })

    it('un router que no contesta sin conexión compartida (o sin tracert): sigue probando en cada conexión, como siempre', async () => {
      let pedidos = 0
      const p = puertoDe(dir, { datosDeRed, falso: () => undefined, saltos: async () => null,
        abrirPuerto: async () => { pedidos++; return { ok: false as const, motivo: 'sinRouter' as const, detalle: 'no contestó', router: null } } })
      expect((await p.abrir(2416, 3600)).compartida).toBe(false)
      await p.abrir(2416, 3600)
      expect(pedidos).toBe(2)
    })
  })
})
