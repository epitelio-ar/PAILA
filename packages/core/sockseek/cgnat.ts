// NAPIA: ¿la empresa de internet comparte la conexión con otros clientes (CGNAT)? Entonces la dirección de afuera del router de
// la casa no es de internet sino del rango compartido 100.64.0.0/10 (RFC 6598), y ningún reenvío ni UPnP en ese router puede
// abrir el puerto: el que tendría que abrirlo es el aparato de la empresa. Pasa mucho con fibra y redes móviles (13/12: el
// router de la PC del autor tiene la WAN en 100.68.x.x).
// Se sabe de dos formas, sin mandarle nada a nadie salvo al propio servidor de Soulseek:
// - lo que dice el router (UPnP o NAT-PMP/PCP: la IP de afuera; router.ts) en 100.64.0.0/10;
// - si el router no contesta: los primeros saltos hacia el servidor de Soulseek (tracert/traceroute, 3 saltos): el segundo o el
//   tercero en 100.64.0.0/10 (el primero es el router de la casa).
// Con eso NAPIA no gasta tiempo pidiéndole al router que abra el puerto en cada conexión: se recuerda por red (la puerta de
// enlace) durante RECORDAR_MS, y se olvida antes si la prueba desde afuera da abierto (`Compartida`).
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { SERVIDOR_SOULSEEK } from './router'

/** ¿La dirección es del rango compartido por las empresas de internet (100.64.0.0/10)? */
export function enRangoCompartido(ip: string | null | undefined): boolean {
  const p = (ip ?? '').split('.').map(Number)
  return p.length === 4 && p[0] === 100 && p[1] >= 64 && p[1] <= 127
}

/** Las direcciones de cada salto de tracert -d (Windows) o traceroute -n (Mac, Linux); null: el salto no contestó. */
export function parseSaltos(texto: string): (string | null)[] {
  const saltos: (string | null)[] = []
  for (const linea of texto.split(/\r?\n/)) {
    const m = linea.match(/^\s*(\d+)\s+(.*)$/)
    if (!m || Number(m[1]) !== saltos.length + 1) continue
    saltos.push(m[2].match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/)?.[1] ?? null)
  }
  return saltos
}

/** Los saltos dicen que la conexión es compartida: el segundo o el tercero en 100.64.0.0/10. */
export const compartidaPorSaltos = (saltos: (string | null)[]) => saltos.slice(1, 3).some(enRangoCompartido)

/** Los primeros saltos hacia el servidor de Soulseek (null si no se pudo: sin el programa, o tardó más de `ms`). */
export function saltosHastaSoulseek(max = 3, ms = 20_000): Promise<(string | null)[] | null> {
  const win = process.platform === 'win32'
  const [cmd, args] = win ? ['tracert', ['-d', '-h', String(max), '-w', '700', SERVIDOR_SOULSEEK.host]] : ['traceroute', ['-n', '-m', String(max), '-q', '1', '-w', '1', SERVIDOR_SOULSEEK.host]]
  return new Promise((ok) => {
    let out = ''
    let p: ReturnType<typeof spawn>
    try { p = spawn(cmd, args, { windowsHide: true }) } catch { ok(null); return }
    const t = setTimeout(() => { p.kill(); ok(null) }, ms)
    p.stdout?.setEncoding('latin1').on('data', (d: string) => { out += d })
    p.on('error', () => { clearTimeout(t); ok(null) })
    p.on('close', () => { clearTimeout(t); const s = parseSaltos(out); ok(s.length ? s : null) })
  })
}

/** Cuánto se recuerda que la conexión es compartida antes de volver a mirar (la empresa puede dar una IP pública). */
export const RECORDAR_MS = 7 * 24 * 3_600_000

/** Lo que se recuerda, por red (la puerta de enlace), en un archivo de los datos de NAPIA. */
export class Compartida {
  constructor(private archivo: string, private ahora = () => Date.now()) {}
  private leer(): { gateway: string; at: number } | null {
    try { const j = JSON.parse(fs.readFileSync(this.archivo, 'utf8')) as { gateway?: unknown; at?: unknown }; return typeof j.gateway === 'string' && typeof j.at === 'number' ? { gateway: j.gateway, at: j.at } : null } catch { return null }
  }
  /** ¿Ya se sabe que en esta red (la de esa puerta de enlace) la conexión es compartida? */
  sabida(gateway: string | null): boolean {
    const r = this.leer()
    return !!gateway && !!r && r.gateway === gateway && this.ahora() - r.at < RECORDAR_MS
  }
  anotar(gateway: string | null) { if (gateway) try { fs.writeFileSync(this.archivo, JSON.stringify({ gateway, at: this.ahora() })) } catch { /* sin permiso: se vuelve a mirar */ } }
  olvidar() { try { fs.rmSync(this.archivo, { force: true }) } catch { /* nada */ } }
}
