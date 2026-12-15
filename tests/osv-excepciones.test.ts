// Excepciones de la revisión de dependencias (osv-scanner.toml, la usa .github/workflows/check.yml): cada una con motivo y
// vencimiento, y solo para algo que se usa al programar o armar. Si una excepción tapara un paquete que viaja con la app (lo
// que no es "dev" en package-lock.json, o lo que la interfaz mete adentro al armarse: BUNDLED_ROOTS de scripts/licencias.ts),
// la revisión dejaría pasar un aviso de seguridad de lo que reciben las personas.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { packages } from '../scripts/licencias'

type Excepcion = { id: string; hasta: string; motivo: string }

function excepciones(): Excepcion[] {
  const texto = fs.readFileSync('osv-scanner.toml', 'utf8')
  return texto.split(/^\[\[IgnoredVulns\]\]\s*$/m).slice(1).map((bloque) => ({
    id: /^id\s*=\s*"([^"]+)"/m.exec(bloque)?.[1] ?? '',
    hasta: /^ignoreUntil\s*=\s*(\S+)/m.exec(bloque)?.[1] ?? '',
    motivo: /^reason\s*=\s*"([^"]*)"/m.exec(bloque)?.[1] ?? '',
  }))
}

// lo que viaja: lo de arriba de node_modules según licencias.ts, y lo anidado adentro de algo que viaja o que no es "dev"
const viajan = new Set(packages().filter((p) => !p.dev).map((p) => p.name))
const deArriba = (ruta: string) => /^node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(ruta)?.[1] ?? ''
const paquetes = Object.entries((JSON.parse(fs.readFileSync('package-lock.json', 'utf8')) as {
  packages: Record<string, { version?: string; dev?: boolean }>
}).packages)
  .filter(([ruta]) => ruta.includes('node_modules/'))
  .map(([ruta, p]) => ({
    nombre: ruta.slice(ruta.lastIndexOf('node_modules/') + 'node_modules/'.length), version: p.version,
    dev: p.dev === true && !viajan.has(deArriba(ruta)),
  }))

describe('excepciones de la revisión de dependencias', () => {
  const lista = excepciones()

  it('cada una tiene aviso, vencimiento y motivo que empieza por «paquete versión:»', () => {
    for (const e of lista) {
      expect(e.id, JSON.stringify(e)).toMatch(/^(GHSA|CVE)-/)
      expect(e.hasta, e.id).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(e.motivo, e.id).toMatch(/^[@\w./-]+ \d[\w.-]*: \S/)
    }
  })

  it('solo tapan paquetes de programar o armar: ninguno viaja con la app', () => {
    for (const e of lista) {
      const [, nombre, version] = /^([@\w./-]+) (\d[\w.-]*):/.exec(e.motivo) ?? []
      const esos = paquetes.filter((p) => p.nombre === nombre)
      expect(esos.length, `${e.id}: ${nombre} no está en package-lock.json (la excepción sobra: borrarla)`).toBeGreaterThan(0)
      expect(esos.some((p) => p.version === version), `${e.id}: ya no hay ${nombre} ${version} (revisar si sobra)`).toBe(true)
      expect(esos.filter((p) => !p.dev).map((p) => `${p.nombre} ${p.version}`), `${e.id}: ${nombre} viaja con la app`).toEqual([])
    }
  })

  it('el vencimiento no pasa de tres meses desde hoy (se vuelve a mirar)', () => {
    const tope = Date.now() + 92 * 24 * 3600_000
    for (const e of lista) expect(Date.parse(e.hasta), e.id).toBeLessThanOrEqual(tope)
  })
})
