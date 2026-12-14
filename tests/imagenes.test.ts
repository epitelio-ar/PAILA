// Las imágenes de la caja de búsqueda (core/online/imagenes.ts) y la muestra de 30 segundos (el reproductor de Deezer), con internet y reloj simulados:
// se bajan una sola vez y después salen del disco; la carpeta tiene tope y al pasarse se borra lo que hace más que no se usa;
// sin internet no se rompe nada (no hay imagen) y se vuelve a intentar más tarde; solo se le pide a los servidores permitidos
// y solo se guarda lo que es una imagen de verdad.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CacheImagenes, permitida, responder, tipoDeImagen } from '@paila/core/online/imagenes'
import type { FetchFn } from '@paila/core/online/http'
import { dirImagen, esEnlaceDeDeezer, widgetDeezer } from '@paila/shared/buscar'

const carpetas: string[] = []
const carpeta = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-img-')); carpetas.push(d); return d }
afterEach(() => { for (const d of carpetas.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

/** Un JPG de mentira de ese tamaño (empieza como un JPG de verdad). */
const jpg = (bytes: number, relleno = 1) => { const b = Buffer.alloc(bytes, relleno); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; return b }
const ok = (b: Buffer) => ({ ok: true, status: 200, json: async () => ({}), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer })
/** Internet simulado: cuenta los pedidos; `caido` hace que falle como sin conexión. */
function internet(cuerpo: (url: string) => Buffer = () => jpg(1000)) {
  const estado = { pedidos: [] as string[], caido: false }
  const fetchFn: FetchFn = async (url) => {
    estado.pedidos.push(url)
    if (estado.caido) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })
    return ok(cuerpo(url))
  }
  return { estado, fetchFn }
}
const U = (n: number | string) => `https://cdn-images.dzcdn.net/images/cover/${n}/250x250-000000-80-0-0.jpg`

describe('la carpeta de imágenes', () => {
  it('la primera vez la baja; después sale del disco, sin internet', async () => {
    const { estado, fetchFn } = internet()
    const dir = carpeta(), c = new CacheImagenes(dir, { fetchFn, gapMs: 0 })
    const a = await c.traer(U(1))
    expect(a?.tipo).toBe('image/jpeg')
    expect(a?.bytes.length).toBe(1000)
    estado.caido = true
    expect((await c.traer(U(1)))?.bytes.length).toBe(1000)
    // otra vez que se abre el programa: sigue ahí
    expect((await new CacheImagenes(dir, { fetchFn, gapMs: 0 }).traer(U(1)))?.bytes.length).toBe(1000)
    expect(estado.pedidos).toEqual([U(1)])
  })
  it('dos pedidos de la misma imagen a la vez son uno solo', async () => {
    const { estado, fetchFn } = internet()
    const c = new CacheImagenes(carpeta(), { fetchFn, gapMs: 0 })
    const [a, b] = await Promise.all([c.traer(U(1)), c.traer(U(1))])
    expect(a?.bytes.length).toBe(1000)
    expect(b?.bytes.length).toBe(1000)
    expect(estado.pedidos.length).toBe(1)
  })
  it('tiene tope: al pasarse se borra lo que hace más que no se usa, y lo recién visto queda', async () => {
    const { estado, fetchFn } = internet()
    let reloj = 1_700_000_000_000
    const dir = carpeta(), c = new CacheImagenes(dir, { fetchFn, gapMs: 0, tope: 5000, ahora: () => reloj })
    for (let i = 1; i <= 5; i++) { reloj += 60_000; await c.traer(U(i)) } // 5.000 bytes: justo en el tope
    expect(fs.readdirSync(dir).length).toBe(5)
    reloj += 60_000; await c.traer(U(1)) // la 1 se volvió a mirar: ya no es la más vieja
    reloj += 60_000; await c.traer(U(6)) // se pasa: se achica al 80 % (4.000)
    expect(c.ocupa()).toBeLessThanOrEqual(4000)
    expect(fs.readdirSync(dir).reduce((s, f) => s + fs.statSync(path.join(dir, f)).size, 0)).toBe(c.ocupa())
    const antes = estado.pedidos.length
    estado.caido = true
    expect(await c.traer(U(1))).not.toBeNull() // la que se miró hace poco sigue
    expect(await c.traer(U(6))).not.toBeNull() // y la nueva
    expect(await c.traer(U(2))).toBeNull() // las más viejas se fueron (y sin internet no vuelven)
    expect(await c.traer(U(3))).toBeNull()
    expect(estado.pedidos.length).toBe(antes + 2)
  })
  it('nunca borra lo que no guardó ella', async () => {
    const { fetchFn } = internet()
    const dir = carpeta()
    fs.writeFileSync(path.join(dir, 'otra-cosa.txt'), Buffer.alloc(9000))
    const c = new CacheImagenes(dir, { fetchFn, gapMs: 0, tope: 1500 })
    await c.traer(U(1)); await c.traer(U(2)); await c.traer(U(3))
    expect(fs.existsSync(path.join(dir, 'otra-cosa.txt'))).toBe(true)
    expect(c.ocupa()).toBeLessThanOrEqual(1500)
  })
  it('sin internet no se rompe: no hay imagen, no queda nada a medias y más tarde se vuelve a intentar', async () => {
    const { estado, fetchFn } = internet()
    let reloj = 1_700_000_000_000
    const dir = carpeta(), c = new CacheImagenes(dir, { fetchFn, gapMs: 0, ahora: () => reloj })
    estado.caido = true
    expect(await c.traer(U(1))).toBeNull()
    expect(fs.existsSync(dir) ? fs.readdirSync(dir) : []).toEqual([])
    // enseguida no insiste (cada renglón de la pantalla la pide de nuevo)
    expect(await c.traer(U(1))).toBeNull()
    expect(estado.pedidos.length).toBe(1)
    // volvió internet y pasó un rato
    estado.caido = false; reloj += 31_000
    expect((await c.traer(U(1)))?.bytes.length).toBe(1000)
  })
  it('solo los servidores permitidos, y solo imágenes de verdad', async () => {
    const { estado, fetchFn } = internet((url) => (url.includes('html') ? Buffer.from('<html>no soy una imagen</html>') : jpg(500)))
    const dir = carpeta(), c = new CacheImagenes(dir, { fetchFn, gapMs: 0 })
    for (const u of ['https://ejemplo.com/a.jpg', 'http://cdn-images.dzcdn.net/a.jpg', 'https://dzcdn.net.ejemplo.com/a.jpg', `https://usuario${'@'}cdn-images.dzcdn.net/a.jpg`, 'file:///C:/Windows/win.ini', 'no es una dirección', '']) {
      expect(permitida(u), u).toBe(false)
      expect(await c.traer(u), u).toBeNull()
    }
    expect(estado.pedidos).toEqual([])
    expect(permitida(U(1)) && permitida('https://e-cdns-images.dzcdn.net/x.jpg')).toBe(true)
    expect(await c.traer('https://cdn-images.dzcdn.net/html')).toBeNull()
    expect(fs.existsSync(dir) ? fs.readdirSync(dir) : []).toEqual([])
    expect(tipoDeImagen(jpg(10))).toBe('image/jpeg')
    expect(tipoDeImagen(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png')
    expect(tipoDeImagen(Buffer.from('GIF89a'))).toBeNull()
  })
})

describe('lo que la pantalla le pide al programa', () => {
  it('una imagen, por el protocolo del programa; la muestra de 30 s ya no (suena en el reproductor de Deezer); lo demás, 404', async () => {
    const { fetchFn } = internet(() => jpg(700))
    const c = new CacheImagenes(carpeta(), { fetchFn, gapMs: 0 })
    const i = await responder(dirImagen('napia', U(9)), c)
    expect([i.status, i.headers.get('content-type'), (await i.arrayBuffer()).byteLength]).toEqual([200, 'image/jpeg', 700])
    for (const u of ['napia://escucha/3135556', dirImagen('napia', 'https://ejemplo.com/a.jpg'), 'napia://otra/cosa']) expect((await responder(u, c)).status, u).toBe(404)
  })
  it('la muestra es el reproductor de Deezer (su widget), y solo los enlaces de Deezer salen al navegador', () => {
    expect(widgetDeezer('3135556')).toBe('https://widget.deezer.com/widget/auto/track/3135556?tracklist=false')
    expect(widgetDeezer('../x')).not.toContain('../')
    expect(esEnlaceDeDeezer('https://www.deezer.com/track/3135556')).toBe(true)
    expect(esEnlaceDeDeezer('https://deezer.page.link/abc')).toBe(true)
    expect(esEnlaceDeDeezer('https://deezer.com.malo.ejemplo/x')).toBe(false)
    expect(esEnlaceDeDeezer('file:///C:/x')).toBe(false)
    for (const app of ['paila', 'napia']) expect(fs.readFileSync(path.join(__dirname, '..', 'apps', app, 'ui', 'index.html'), 'utf8')).toContain('frame-src https://widget.deezer.com')
  })
})
