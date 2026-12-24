// Nuestra copia de sockseek manda (13/12/2026, apps/napia/sockseek-freno/ACTUALIZAR.md): se arma sobre un commit exacto de
// sockseek y de Soulseek.NET, revisado con su huella, y el resultado tiene una sola versión. Acá se revisa que todos los
// lugares que la nombran digan lo mismo: los dos scripts que la arman, el instructivo, el aviso y la lista de opciones.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
// @ts-expect-error el script es .mjs sin tipos
import { SOCKSEEK_FIJADO, VERSION_SOCKSEEK } from '../scripts/preparar-instalador.mjs'

const raiz = path.join(__dirname, '..')
const leer = (...p: string[]) => fs.readFileSync(path.join(raiz, ...p), 'utf8')
const freno = (f: string) => leer('apps', 'napia', 'sockseek-freno', f)
type Pieza = { repo: string; etiqueta: string; commit: string; sha256: string }
const piezas: Pieza[] = [SOCKSEEK_FIJADO.sockseek, SOCKSEEK_FIJADO.soulseekNet]

describe('sockseek fijado', () => {
  it('cada pieza tiene un commit entero y una huella SHA-256', () => {
    for (const p of piezas) {
      expect(p.commit).toMatch(/^[0-9a-f]{40}$/)
      expect(p.sha256).toMatch(/^[0-9a-f]{64}$/)
    }
  })

  it('armar.ps1 y armar.sh bajan esos commits, revisan esas huellas y aplican los tres parches, y los tres están', () => {
    for (const f of ['armar.ps1', 'armar.sh']) {
      const t = freno(f)
      for (const p of piezas) {
        expect(t, `${f}: ${p.repo}`).toMatch(new RegExp(`${p.repo.replace('.', '\\.')}'? '?${p.commit}'? '?${p.sha256}`))
      }
      expect(t, f).not.toMatch(/refs\/tags/)
      for (const parche of ['freno.patch', 'conexion.patch', 'compartir.patch', 'clave.patch', 'elegir.patch', 'busquedas.patch', 'ritmo.patch', 'compartir-fuera.patch', 'cuenta.patch']) {
        expect(t, f).toContain(parche)
        expect(fs.existsSync(path.join(process.cwd(), 'apps', 'napia', 'sockseek-freno', parche)), parche).toBe(true)
      }
      expect(t, f).toContain(`VersionSuffix=${VERSION_SOCKSEEK.split('-')[1]}`)
    }
  })

  it('el sockseek guardado en GitHub se vuelve a armar cuando cambia cualquier parche (15/12: la clave no contaba busquedas.patch ni ritmo.patch)', () => {
    for (const [wf, armar] of [['version.yml', 'armar.ps1'], ['mac.yml', 'armar.sh']]) {
      const claves = leer('.github', 'workflows', wf).match(/key: sockseek-[^\n]*/g) ?? []
      expect(claves.length, wf).toBe(2)
      for (const k of claves) expect(k, wf).toContain(`hashFiles('apps/napia/sockseek-freno/*.patch', 'apps/napia/sockseek-freno/${armar}')`)
    }
  })

  it('el instructivo, el aviso y la lista de opciones dicen la misma versión y los mismos commits', () => {
    const instructivo = freno('ACTUALIZAR.md'), aviso = leer('apps', 'napia', 'recursos', 'sockseek', 'AVISO.txt')
    for (const p of piezas) {
      expect(instructivo).toContain(`\`${p.etiqueta}\` | \`${p.commit}\` | \`${p.sha256}\``)
      expect(aviso).toContain(p.commit)
    }
    expect(instructivo).toContain(VERSION_SOCKSEEK)
    expect(aviso).toContain(`versión ${VERSION_SOCKSEEK}`)
    expect(leer('tests', 'fixtures', 'sockseek-opciones.txt').split('\n')[0]).toContain(VERSION_SOCKSEEK)
  })

  it('la versión fijada es de NAPIA y entiende todo lo que NAPIA le pasa', () => {
    expect(VERSION_SOCKSEEK).toMatch(/^3\.1\.0-napia\.\d+$/)
    expect(leer('tests', 'fixtures', 'sockseek-opciones.txt').split('\n')).toContain('--workflow-id')
  })
})

describe('la conexión única, solo con nuestro sockseek', () => {
  it('desde 3.1.0-napia.6 (con la clave de la sesión); con uno más viejo, el oficial o la beta, NAPIA abre uno por corrida', async () => {
    const { aceptaConexion } = await import('@paila/core/sockseek/config')
    expect(aceptaConexion(VERSION_SOCKSEEK)).toBe(true)
    expect(aceptaConexion('3.1.0-napia.6')).toBe(true)
    expect(aceptaConexion('3.1.1-napia.1')).toBe(true)
    // la 4 y la 5 tienen modo servidor pero sin clave: NAPIA no lo prende (revisión de código del 13/12, M1)
    for (const v of ['3.1.0-napia.5', '3.1.0-napia.4', '3.1.0-napia.3', '3.1.0', '4.0.0-beta.7-napia.1', '', null]) expect(aceptaConexion(v), String(v)).toBe(false)
  })
})
