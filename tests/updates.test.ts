// Actualizaciones (Fase H): latest.yml, comparar versiones y bajar el instalador verificado, contra un servidor de prueba
// local (como el de GitHub Releases: latest.yml + el instalador al lado). Nunca toca GitHub.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import { enPocas, novedades } from '@paila/shared/novedades'
import { MAX_REINTENTOS, checkForUpdate, compareVersions, downloadUpdate, novedadDeVersion, parseLatestYml, tocaBuscar, urlsNovedades } from '@paila/core/updates'

const installer = crypto.randomBytes(300_000)
const sha = crypto.createHash('sha512').update(installer).digest('base64')
const yml = (v: string, file = `PAILA-instalador-${v}.exe`, h = sha) => `version: ${v}\nfiles:\n  - url: ${file}\n    sha512: ${h}\n    size: ${installer.length}\npath: ${file}\nsha512: ${h}\nreleaseDate: '2026-11-01T10:00:00.000Z'\n`
let files: Record<string, Buffer | string> = {}
let server: http.Server
let feed = ''
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-upd-'))

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const name = decodeURIComponent((req.url ?? '').split('/').pop() ?? '')
    const body = files[name]
    if (body == null) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'content-length': Buffer.byteLength(body) }); res.end(body)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  feed = `http://127.0.0.1:${(server.address() as AddressInfo).port}/releases/latest/download/`
})
afterAll(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

describe('cuándo busca sola', () => {
  it('una vez al abrir, y nada más si salió bien (nada periódico)', () => {
    expect(tocaBuscar('quieta', 0)).toBe(true)
    expect(tocaBuscar('quieta', 1)).toBe(false)
    expect(tocaBuscar('hay', 1)).toBe(false)
  })
  it('si falló (sin internet), reintenta como mucho dos veces', () => {
    expect(MAX_REINTENTOS).toBe(2)
    expect(tocaBuscar('error', 1)).toBe(true)
    expect(tocaBuscar('error', 2)).toBe(true)
    expect(tocaBuscar('error', 3)).toBe(false)
  })
  it('con una versión bajándose o lista, no busca', () => {
    for (const p of ['bajando', 'lista', 'buscando']) expect(tocaBuscar(p, 1)).toBe(false)
  })
})

describe('versiones', () => {
  it('compara números y prereleases', () => {
    expect(compareVersions('0.2.0', '0.1.9')).toBeGreaterThan(0)
    expect(compareVersions('0.10.0', '0.9.0')).toBeGreaterThan(0)
    expect(compareVersions('v1.0.0', '1.0.0')).toBe(0)
    expect(compareVersions('1.0.0-beta.2', '1.0.0')).toBeLessThan(0)
    expect(compareVersions('1.0.0-beta.10', '1.0.0-beta.2')).toBeGreaterThan(0)
  })

  it('lee latest.yml y rechaza rutas que salen de la carpeta', () => {
    expect(parseLatestYml(yml('0.2.0'))).toMatchObject({ version: '0.2.0', file: 'PAILA-instalador-0.2.0.exe', sha512: sha, size: installer.length })
    expect(parseLatestYml(yml('0.2.0', '../otro.exe'))).toBeNull()
    expect(parseLatestYml(yml('0.2.0', 'https://otro.sitio/x.exe'))).toBeNull()
    expect(parseLatestYml('version: 0.2.0\n')).toBeNull()
  })
})

describe('servidor de prueba', () => {
  it('sin ninguna versión publicada (404) no hay nada y no es un error', async () => {
    files = {}
    expect(await checkForUpdate(feed, '0.1.0')).toBeNull()
  })

  it('avisa solo si es más nueva y no es la que se pidió saltear', async () => {
    files = { 'latest.yml': yml('0.2.0') }
    expect((await checkForUpdate(feed, '0.1.0'))?.version).toBe('0.2.0')
    expect(await checkForUpdate(feed, '0.2.0')).toBeNull()
    expect(await checkForUpdate(feed, '0.3.0')).toBeNull()
    expect(await checkForUpdate(feed, '0.1.0', { skip: '0.2.0' })).toBeNull()
  })

  it('baja el instalador, verifica la huella y no lo vuelve a bajar', async () => {
    files = { 'latest.yml': yml('0.2.0'), 'PAILA-instalador-0.2.0.exe': installer }
    const info = (await checkForUpdate(feed, '0.1.0'))!
    const seen: number[] = []
    const p = await downloadUpdate(feed, info, tmp, { onProgress: (d) => seen.push(d) })
    expect(fs.readFileSync(p).equals(installer)).toBe(true)
    expect(seen.at(-1)).toBe(installer.length)
    delete files['PAILA-instalador-0.2.0.exe']
    expect(await downloadUpdate(feed, info, tmp)).toBe(p)
  })

  it('si el archivo no es el publicado (huella distinta) lo borra y no deja nada', async () => {
    const dir = path.join(tmp, 'malo')
    files = { 'latest.yml': yml('0.3.0'), 'PAILA-instalador-0.3.0.exe': Buffer.concat([installer, Buffer.from('x')]) }
    const info = (await checkForUpdate(feed, '0.1.0'))!
    await expect(downloadUpdate(feed, info, dir)).rejects.toThrow(/huella no coincide/)
    expect(fs.readdirSync(dir)).toEqual([])
  })
})

describe('después de firmar', () => {
  it('latest.yml queda con la huella y el tamaño del instalador firmado', async () => {
    const { rewriteLatestYml } = await import('@paila/core/updates')
    const signed = Buffer.concat([installer, Buffer.from('firma')])
    const h = crypto.createHash('sha512').update(signed).digest('base64')
    const info = parseLatestYml(rewriteLatestYml(yml('0.2.0'), h, signed.length))!
    expect(info).toMatchObject({ sha512: h, size: signed.length, version: '0.2.0' })
    expect(rewriteLatestYml(yml('0.2.0'), h, signed.length).split(h).length - 1).toBe(2)
  })
})

describe('el aviso de versión nueva: qué trae y un solo botón (el autor, 09/12)', () => {
  const MD = '# Novedades\n\n## 1.0.8 · 10/12/2026: Menos pasos\n- **Un solo botón** para actualizar.\n- El aviso dice qué trae.\n\n## 1.0.7 · 09/12/2026: La anterior\n- Otra cosa.\n'
  it('las novedades de la versión nueva se leen de GitHub (el archivo de esa versión y, si no está, el último), o al lado de latest.yml en las pruebas', () => {
    expect(urlsNovedades('https://github.com/epitelio-ar/PAILA/releases/latest/download', '1.0.8', 'es')).toEqual([
      'https://raw.githubusercontent.com/epitelio-ar/PAILA/v1.0.8/docs/NOVEDADES.md',
      'https://raw.githubusercontent.com/epitelio-ar/PAILA/HEAD/docs/NOVEDADES.md',
    ])
    expect(urlsNovedades('https://github.com/epitelio-ar/PAILA/releases/latest/download', '1.0.8', 'en')[0]).toMatch(/v1\.0\.8\/docs\/NOVEDADES\.en\.md$/)
    expect(urlsNovedades('http://127.0.0.1:9000/', '1.0.8', 'es')).toEqual(['http://127.0.0.1:9000/NOVEDADES.md'])
  })
  it('trae la entrada de ESA versión (no la de la instalada); si no se puede leer, null y el aviso sale igual', async () => {
    const pedidos: string[] = []
    const sirve = (ok: (u: string) => boolean) => (async (u: string) => { pedidos.push(u); return ok(u) ? new Response(MD) : new Response('no', { status: 404 }) }) as unknown as typeof fetch
    const feed = 'https://github.com/epitelio-ar/PAILA/releases/latest/download'
    const n = await novedadDeVersion(feed, '1.0.8', 'es', { fetch: sirve(() => true) })
    expect(n).toMatchObject({ version: '1.0.8', titulo: 'Menos pasos' })
    expect(n!.renglones.map((r) => r.texto)).toEqual(['**Un solo botón** para actualizar.', 'El aviso dice qué trae.'])
    // el archivo de esa versión todavía no está: se usa el último
    pedidos.length = 0
    expect((await novedadDeVersion(feed, '1.0.8', 'es', { fetch: sirve((u) => u.includes('/HEAD/')) }))?.version).toBe('1.0.8')
    expect(pedidos).toHaveLength(2)
    // sin entrada para esa versión, sin internet o con error: null, nunca una excepción
    expect(await novedadDeVersion(feed, '1.0.9', 'es', { fetch: sirve(() => true) })).toBeNull()
    expect(await novedadDeVersion(feed, '1.0.8', 'es', { fetch: sirve(() => false) })).toBeNull()
    expect(await novedadDeVersion(feed, '1.0.8', 'es', { fetch: (async () => { throw new Error('sin internet') }) as unknown as typeof fetch })).toBeNull()
  })
  it('un pedido solo baja e instala; el aviso tiene un botón (no «Actualizar» y después «Instalar ahora») y muestra lo que trae', () => {
    const main = fs.readFileSync('apps/paila/electron/updates.ts', 'utf8')
    const core = fs.readFileSync('packages/core/actualizador.ts', 'utf8')
    expect(main).toContain("pedido('updates:actualizar', () => act.actualizar())")
    expect(core).toContain("const actualizar = async () => { const s = st.phase === 'lista' ? st : await download(); return s.phase === 'lista' ? instalarAhora() : s }")
    expect(core).toContain('novedadDeVersion(d.feed, nueva.version, d.idioma(), f)')
    const ui = fs.readFileSync('apps/paila/ui/src/UpdateNotice.tsx', 'utf8')
    const hay = ui.slice(ui.indexOf("{st.phase === 'hay' && (<>"), ui.indexOf("{st.phase === 'bajando'"))
    expect(hay).toContain('window.paila.updatesActualizar()')
    expect(hay).not.toContain('updatesDownload')
    expect(hay).toContain('<CuerpoNovedad n={nov} />')
    expect(ui).toContain("actualizar: { es: 'Descargar e instalar', en: 'Download and install' }")
    expect(ui).not.toContain("updatesInstall('al-cerrar')")
  })
  it('el aviso flotante dice en pocas palabras qué trae: el título de la versión, en tres renglones como mucho', () => {
    const de = (titulo: string) => enPocas({ version: '1.3.0', fecha: '', titulo, renglones: [] })
    expect(de('menú nuevo, tus discos y artistas a mano, y Duplicados más cuidadoso')).toEqual(['Menú nuevo', 'Tus discos y artistas a mano', 'Duplicados más cuidadoso'])
    expect(de('a new menu, your albums and artists at hand, and more careful Duplicates')).toEqual(['A new menu', 'Your albums and artists at hand', 'More careful Duplicates'])
    expect(de('PAILA llega a Mac y la onda suena al arrastrarla')).toEqual(['PAILA llega a Mac y la onda suena al arrastrarla'])
    expect(de('')).toEqual([])
    for (const f of ['docs/NOVEDADES.md', 'docs/NOVEDADES.en.md']) {
      const ultima = novedades(fs.readFileSync(f, 'utf8'))[0]
      expect(enPocas(ultima).length, `${f}: la ${ultima.version} necesita un título para el aviso`).toBeGreaterThan(0)
      for (const r of enPocas(ultima)) expect(r.length, `${f}: «${r}» es largo para un renglón del aviso`).toBeLessThanOrEqual(60)
    }
  })
  it('Configuración muestra la versión nueva, no la instalada', () => {
    expect(fs.readFileSync('apps/paila/ui/src/SettingsShare.tsx', 'utf8')).toContain('<VersionNueva st={st} setSt={setSt} />')
  })
})
