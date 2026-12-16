// NAPIA en cada tamaño de ventana, buscando recuadros recortados (el autor, 15/12, con la 1.1.6: «napia sigue masomenos eh, se
// recortan recuadros»). Abre la NAPIA compilada con el sockseek de mentira y una carpeta de datos propia, y en cada tamaño (de la
// ventana más chica que deja NAPIA a una pantalla grande, pasando por la notebook) recorre las secciones: Buscar, Bajando antes de
// arrancar, mientras prueba la carpeta entera de un disco, mientras baja, al terminar, Historial, Compartir y Ajustes. En cada
// pantalla mide lo que se sale de su recuadro (napia-recortes-medir.ts) y
// saca una captura. Baja a D:\PAILA-trabajo\napia-recortes-… (o PAILA_TRABAJO), nunca a la Música; al terminar lo borra.
//   node scripts/run-ts.mjs scripts/napia-recortes.ts [--tamanos 760x560,1093x574] [--capturas <carpeta>]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { abrirApp, type App } from './conducir'
import { MEDIR_RECORTES, type Recorte } from './napia-recortes-medir'

const args = process.argv.slice(2)
const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : null)
/** La ventana más chica que deja NAPIA (main.ts: minWidth 760, minHeight 560), la notebook (1366×768 al 125 %), una común y una grande. */
const TAMANOS = (opt('--tamanos') ?? '760x560,1093x574,1366x768,1600x1000').split(',')
const CARPETA = opt('--capturas') ?? path.join('docs', 'pruebas', `napia-recortes-${new Date().toISOString().slice(0, 10)}`)
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

const raiz = process.env.PAILA_TRABAJO ?? 'D:\\PAILA-trabajo'
const base = path.join(raiz, `napia-recortes-${Date.now().toString(36)}`)
if (/^f:\\(música|soulseek)/i.test(base)) throw new Error(`No se baja a ${base}`)
const LAB = process.env.PAILA_CORPUS || 'C:\\PAILA-laboratorio'
const L = (f: string) => path.join(LAB, f)
// los temas: uno trucho con una segunda fuente, uno que nadie tiene y nombres largos (los que más se cortan)
const FUENTES: Record<string, [string, string][]> = {
  'Yo Ya Sé': [['ana', L('NO_VOCALS_130BPM_CMajor_DEM4_charly_garc_a___yo_ya_s___official_visualizer_.mp3')], ['beto', L('DISCO CUMPLE/Variete/VARIETE/The Police - Roxanne.flac')]],
  'Big In Japan': [['carlos', L('DISCO CUMPLE/DISCOROCK/DISCOROCK 2/11. Alphaville - Big In Japan.flac')]],
  'Hold the Line': [['dani', L('Musica para acomodar/09 - Hold the Line.flac')]],
  'El tío Alberto en el Día de la Bicicleta (Remasterizado 2020, versión extendida)': [['eli', L('Clics modernos/09. Ojos de video tape.flac')]],
}
const LISTA = ['Charly García - Yo Ya Sé', 'Alphaville - Big In Japan', 'Toto - Hold the Line',
  'Indio Solari y los Fundamentalistas del Aire Acondicionado - El tío Alberto en el Día de la Bicicleta (Remasterizado 2020, versión extendida)',
  'Nadie Lo Tiene - Tema Inexistente']
const DISCO = { name: 'Los Redondos - Oktubre', source: 'Un disco', skipped: [], tracks: [{ artist: 'Los Redondos', title: 'Fuegos de octubre', album: 'Oktubre', duration: null }, { artist: 'Los Redondos', title: 'Ji ji ji', album: 'Oktubre', duration: null }],
  disco: { artista: 'Los Redondos', titulo: 'Oktubre', edicion: { fuente: 'musicbrainz', id: 'mb-x', artista: 'Los Redondos', titulo: 'Oktubre', anio: '1986', pais: 'AR', formato: 'CD', temas: 2, tipo: 'Album' } } }
Object.assign(process.env, { NAPIA_SOCKSEEK_FALSO: path.resolve('tests/fixtures/sockseek-falso.mjs'), FALSO_FUENTES: JSON.stringify(FUENTES), FALSO_PAUSA: '2500' })

const hallados: { tamano: string; pantalla: string; recortes: Recorte[] }[] = []
async function mirar(app: App, tamano: string, pantalla: string) {
  await espera(500)
  const r = await app.js<Recorte[]>(MEDIR_RECORTES)
  hallados.push({ tamano, pantalla, recortes: r })
  console.log(`${tamano} · ${pantalla}: ${r.length ? `${r.length} recortados` : 'nada recortado'}`)
  for (const x of r.slice(0, 8)) console.log(`   - ${x.que}: «${x.texto}» (${x.como})`)
  // la pantalla entera, de a una ventana (hasta 5 partes): lo de abajo también se mira
  const alto = await app.js<{ total: number; ventana: number }>("(() => { const m = document.querySelector('.napia-main'); return { total: m.scrollHeight, ventana: m.clientHeight } })()")
  const partes = Math.min(5, Math.ceil(alto.total / Math.max(1, alto.ventana - 40)))
  for (let i = 0; i < partes; i++) {
    await app.js(`document.querySelector('.napia-main').scrollTo({ top: ${i * (alto.ventana - 40)} }); 0`)
    await espera(250)
    await app.captura(path.join(CARPETA, `${tamano}-${pantalla}${partes > 1 ? `-${i + 1}` : ''}.png`))
  }
  await app.js("document.querySelector('.napia-main').scrollTo({ top: 0 }); 0")
}
const ir = (app: App, seccion: RegExp) => app.js(`[...document.querySelectorAll('.napia-menu button, nav button')].find((b) => ${seccion}.test(b.textContent ?? ''))?.click(); 0`)

fs.mkdirSync(CARPETA, { recursive: true })
try {
  for (const tamano of TAMANOS) {
    const datos = path.join(base, tamano, 'datos'), destino = path.join(base, tamano, 'NAPIA')
    fs.mkdirSync(datos, { recursive: true })
    fs.writeFileSync(path.join(datos, 'napia.json'), JSON.stringify({ destino, destinoConfirmado: true, options: { calidad: 'buena', saltearTenes: false } }))
    const app = await abrirApp(datos, { napia: true, tamano, log: path.join(os.tmpdir(), `napia-recortes-${tamano}.log`) })
    try {
      await app.js("document.head.insertAdjacentHTML('beforeend','<style>*{animation:none!important;transition:none!important}</style>'); 0")
      await mirar(app, tamano, '1-buscar')
      // con resultados de verdad (Deezer, como cuando buscás): las tapas y los renglones de discos y temas
      await app.escribir('.napia-main input[type=search]', 'Indio Solari y los Fundamentalistas del Aire Acondicionado')
      await espera(6000)
      await mirar(app, tamano, '1-buscar-resultados')
      await app.js(`(async () => { const l = await window.napia.parseText(${JSON.stringify(LISTA.join('\n'))}, 'Prueba de recuadros con un nombre de lista bastante largo'); await window.napia.sumarATanda(${JSON.stringify(DISCO)}); await window.napia.sumarATanda(l); return 1 })()`)
      await ir(app, /^\s*(Bajando|Downloading)/)
      await mirar(app, tamano, '2-bajando-antes')
      await app.js('window.napia.start()')
      await espera(1200)
      await ir(app, /^\s*(Bajando|Downloading)/)
      await mirar(app, tamano, '3-carpeta-entera')
      for (let i = 0; i < 40; i++) { const s = await app.js<{ counts: { bajado: number }; running: boolean; listName: string | null }>('window.napia.status()'); if (s.running && s.listName?.startsWith('Prueba') && s.counts.bajado >= 1) break; await espera(1000) }
      await mirar(app, tamano, '4-bajando')
      for (let i = 0; i < 120; i++) { const t = await app.js<{ items: { estado: string }[] }>('window.napia.tanda()'); if (t.items.every((x) => x.estado !== 'espera' && x.estado !== 'bajando')) break; await espera(1000) }
      await espera(1500)
      await mirar(app, tamano, '5-termino')
      await ir(app, /^\s*(Historial|History)/)
      await app.js(`[...document.querySelectorAll('button.link, .tanda-cab, summary')].slice(0, 2).forEach((b) => b.click()); 0`)
      await mirar(app, tamano, '6-historial')
      // la ventana «Buscar de otra forma» (formas concretas para cada tema que no llegó)
      if (await app.js<boolean>(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Buscar de otra forma/.test(x.textContent ?? '')); b?.click(); return !!b })()`)) {
        await espera(1500)
        await mirar(app, tamano, '6b-otra-forma')
        await app.tecla('Escape')
      }
      await ir(app, /^\s*(Compartir|Share)/)
      await mirar(app, tamano, '7-compartir')
      await ir(app, /^\s*(Ajustes|Settings)/)
      await mirar(app, tamano, '8-ajustes')
    } finally { await app.cerrar() }
  }
} finally { fs.rmSync(base, { recursive: true, force: true }) }
fs.writeFileSync(path.join(CARPETA, 'recortes.json'), JSON.stringify(hallados, null, 1))
const total = hallados.reduce((s, h) => s + h.recortes.length, 0)
console.log(total ? `\n${total} recortados en total: ${path.join(CARPETA, 'recortes.json')}` : '\nNada recortado en ningún tamaño.')
process.exitCode = total ? 1 : 0
