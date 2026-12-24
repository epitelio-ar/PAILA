// `npm run velocidad`: el banco de velocidad (auditoría del 13/12). Cronometra los caminos de todos los días con la app COMPILADA,
// una copia de la base y Música-copia, y dice, por etapa, tiempo, CPU (de la PC y de PAILA) y disco: abrir hasta ver el Inicio; lo
// que PAILA hace sola al abrir; escanear y analizar N temas nuevos (por fase, y el desglose de a un tema con scripts/velocidad.ts);
// la grilla de unos temas; armar Ordenar; proponer, ver y aplicar 500 cambios de nombre en Música-copia y deshacerlos; las pantallas
// pesadas; cerrar y volver a abrir; y lo de NAPIA que no baja nada (scripts/velocidad-napia.ts). Deja resultado.json y resumen.md en
// <trabajo>/velocidad/<fecha>, comparado con la corrida anterior. Al final saca los temas nuevos y deja Música-copia como el original.
// Toma el aviso de Música-copia y, para medir de verdad, espera la PC quieta y toma el aviso de medición. Antes: `npm run build`.
//
//   npm run velocidad                                    la corrida entera (con la PC quieta; unos 30 a 40 min)
//   npm run velocidad -- --prueba --temas 5 --aplicar 20 --grilla 1 --aperturas 1   para ver que anda (los números no valen)
//   opciones: --temas 50 --aplicar 500 --grilla 10 --pantallas library,sonido,ordenar,dups --aperturas 3 --calidad-napia 20
//             --sin-desglose --sin-napia --etiqueta <texto> --salida <carpeta> --contra <resultado.json anterior>
import { execFileSync, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { findFfprobe } from '@paila/core/probe'
import { abrirApp, type App } from './conducir'
import { rutaApp } from './app-ruta.mjs'
import { cargaCpu, carpetaTrabajo, leerAvisos, pesados, procesosAhora, tomarCopia, tomarMedicion, tomarTurnoAjeno } from './turnos.mjs'
import { Medidor } from './velocidad-medidor'
import { SUB, controlarBase, copiarNuevos, cuantas, diferencias, listar, musicaDeLaBase, prepararBase, restaurarCopia, sacarNuevos } from './velocidad-copia'
import { abrirPantalla, anotado, duracionFases, esperarCalma, instalar, largo, porTrabajo, quieta } from './velocidad-app'
import { medirNapia } from './velocidad-napia'
import { resumen, trabasDelLog, type Resultado } from './velocidad-resumen'

const arg = (k: string, d: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const hay = (k: string) => process.argv.includes(k)
const N = Number(arg('--temas', '50')), APLICAR = Number(arg('--aplicar', '500')), GRILLA = Number(arg('--grilla', '10'))
const PANTALLAS = arg('--pantallas', 'library,sonido,ordenar,dups').split(',').filter(Boolean), APERTURAS = Number(arg('--aperturas', '3'))
const CALIDAD = Number(arg('--calidad-napia', '20')), PRUEBA = hay('--prueba')
/** La regla para los cambios de nombre: la de la Biblioteca, pero con el artista también en el nombre del archivo (casi todos cambian). */
const REGLA = { rule: '%artista%/%año% - %album%/%artista% - %titulo%', dest: 'Biblioteca' } // idioma-ok: una regla, no un texto
const PUERTO = 9351, PUERTO_NAPIA = 9352
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')

const real = path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'PAILA', 'paila.db')
const copia = path.join(carpetaTrabajo(), 'Música-copia')
const ahora = new Date(), sello = `${ahora.toISOString().slice(0, 10)}_${String(ahora.getHours()).padStart(2, '0')}-${String(ahora.getMinutes()).padStart(2, '0')}`
const salida = path.resolve(arg('--salida', path.join(carpetaTrabajo(), 'velocidad', `${sello}${PRUEBA ? '-prueba' : ''}`)))
fs.mkdirSync(salida, { recursive: true })
const log = (m: string) => { console.log(m); fs.appendFileSync(path.join(salida, 'bitacora.txt'), `${m}\n`) }
const letra = (p: string) => path.parse(path.resolve(p)).root.slice(0, 2).toUpperCase()

/** Para medir de verdad: nada pesado andando (de PAILA ni del otro proyecto) y la CPU tranquila. Espera hasta 2 horas. */
async function esperarPcQuieta() {
  for (let i = 0; ; i++) {
    const { esperar } = pesados(procesosAhora(), new Set([process.pid, process.ppid]))
    const avisos = leerAvisos().activos.filter((a) => a.tipo !== 'copia').map((a) => a.texto)
    const carga = await cargaCpu(3000)
    if (!esperar.length && !avisos.length && carga < 25) return
    if (i % 4 === 0) log(`Espero la PC quieta: CPU ${carga} %${[...esperar, ...avisos].length ? ` · ${[...esperar, ...avisos].join(' · ')}` : ''}`)
    if (i > 240) throw new Error('La PC no se quedó quieta en 2 horas')
    await espera(30_000)
  }
}

/** Cuánto tardó cada tema nuevo en el análisis (lo anota PAILA en la base: `ms`). */
function msDelAnalisis(dbFile: string) {
  const db = new DatabaseSync(dbFile, { readOnly: true })
  try {
    const ms = (db.prepare('SELECT a.ms FROM analysis a JOIN files f ON f.id = a.file_id WHERE f.rel_path LIKE ? AND a.ms IS NOT NULL').all(`${SUB}%`) as { ms: number }[]).map((r) => r.ms).sort((a, b) => a - b)
    return { temas: ms.length, msMediana: ms.length ? ms[Math.floor(ms.length / 2)] : null, msTotal: ms.reduce((a, b) => a + b, 0) }
  } finally { db.close() }
}
const idsNuevos = (dbFile: string) => { const db = new DatabaseSync(dbFile, { readOnly: true }); try { return (db.prepare('SELECT id FROM files WHERE rel_path LIKE ? ORDER BY rel_path').all(`${SUB}%`) as { id: number }[]).map((r) => r.id) } finally { db.close() } }
const rutasDe = (dbFile: string, ids: number[]) => { const db = new DatabaseSync(dbFile, { readOnly: true }); try { const q = db.prepare('SELECT rel_path AS r FROM files WHERE id = ?'); return new Map(ids.map((i) => [i, (q.get(i) as { r: string } | undefined)?.r ?? null])) } finally { db.close() } }

async function main() {
  if (!fs.existsSync(real)) throw new Error('No hay base de PAILA en esta PC')
  rutaApp() // la app armada (npm run build)
  const original = musicaDeLaBase(real)
  if (!fs.existsSync(copia) || !fs.existsSync(original)) throw new Error(`Falta ${fs.existsSync(copia) ? original : copia}`)
  const soltar: (() => void)[] = [await tomarCopia(copia, { que: 'banco de velocidad (temas nuevos, aplicar y deshacer)', horas: 2 })]
  if (!PRUEBA) { await esperarPcQuieta(); soltar.push(await tomarMedicion('banco de velocidad'), tomarTurnoAjeno('banco de velocidad de PAILA')) }
  process.env.PAILA_MEDICION = '1'
  process.env.PAILA_MEDICION_PID = String(process.pid) // scripts/velocidad.ts (el desglose) usa este mismo aviso
  const m = new Medidor([letra(copia), letra(os.tmpdir())], log)
  const r: Resultado = {
    etiqueta: arg('--etiqueta', PRUEBA ? 'prueba' : 'sin etiqueta'), fecha: ahora.toISOString(), prueba: PRUEBA, avisos: [],
    commit: (() => { try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim() } catch { return '?' } })(),
    pc: { cpu: os.cpus()[0].model.trim(), hilos: os.availableParallelism(), memoriaGB: Math.round(os.totalmem() / 1e9) },
    opciones: { temas: N, aplicar: APLICAR, grilla: GRILLA, pantallas: PANTALLAS.join('+'), aperturas: APERTURAS }, etapas: [],
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-velocidad-'))
  process.env.NAPIA_USER_DATA = path.join(tmp, 'napia-vacia') // PAILA no ve ninguna NAPIA (ni su carpeta de descargas)
  fs.mkdirSync(process.env.NAPIA_USER_DATA, { recursive: true })
  const st: { app: App | null } = { app: null }
  const pid = () => st.app?.pid ?? null
  const app = () => st.app!
  m.arrancar()
  try {
    log(`Banco de velocidad · ${r.pc.cpu} · ${r.pc.hilos} hilos · salida ${salida}${PRUEBA ? ' · DE PRUEBA' : ''}`)
    await m.etapa('Preparar: Música-copia igual al original', async () => {
      const d = diferencias(listar(original), listar(copia))
      if (cuantas(d)) { r.avisos.push(`Música-copia no estaba igual al original (${cuantas(d)} diferencias): se volvió al original antes de empezar.`); restaurarCopia(original, copia, log) }
      return cuantas(d)
    })
    const datos = path.join(tmp, 'datos')
    const dbFile = await m.etapa('Preparar: copia de la base', async () => { const f = prepararBase(real, datos, copia); controlarBase(f, copia); return f })

    const abrir = async () => {
      const t0 = Date.now()
      st.app = await abrirApp(datos, { puerto: PUERTO, log: path.join(salida, 'app.log') })
      await instalar(app())
      const q = await quieta(app(), 1500, 60_000)
      return { ms: q.vista - t0, quietaMs: q.listo - t0, tope: q.tope, t0 }
    }
    // abrir: hasta que el Inicio muestra algo (sin la ruedita); lo que sigue moviéndose después (el escaneo al abrir, los
    // números del Inicio) va en la etapa siguiente
    const primera = await m.etapa('Abrir PAILA hasta ver el Inicio (en frío)', abrir, { pid, tiempo: (x) => x.ms, extra: ({ t0: _t0, ...x }) => x })
    let t = Date.now()
    await m.etapa('Al abrir: escaneo sin cambios y lo que PAILA hace sola', () => esperarCalma(app(), { antes: 8000, log }), { pid })
    {
      const s = await app().js<{ startedAt: number | null; finishedAt: number | null; job: string | null }>('window.paila.getState().then((x) => x.scan)')
      m.etapas.at(-1)!.extra = { ...porTrabajo((await anotado(app())).fases, primera.t0, Date.now()), ultimoTrabajo: s.job, ultimoS: s.startedAt && s.finishedAt ? Math.round((s.finishedAt - s.startedAt) / 100) / 10 : null }
    }

    const nuevos = await m.etapa('Copiar los temas nuevos a Música-copia', async () => copiarNuevos(dbFile, copia, N), { extra: (x) => ({ temas: x.length, mb: Math.round(x.reduce((a, y) => a + y.mb, 0)) }) })
    t = Date.now()
    await m.etapa('Escanear y analizar los temas nuevos', async () => {
      const no = await app().js<string | null>('window.paila.scanStart()')
      if (no) throw new Error(no)
      return esperarCalma(app(), { antes: 3000, tope: 3 * 3600_000, log })
    }, { pid })
    const t1 = Date.now(), fases = (await anotado(app())).fases
    r.fases = duracionFases(fases, t, t1).map((f) => ({ job: f.job, fase: f.fase, s: f.s, temas: f.temas, cpu: m.cpuEntre(f.desde, f.desde + f.s * 1000) }))
    m.etapas.at(-1)!.extra = { ...porTrabajo(fases, t, t1), temas: nuevos.length }
    r.analisisPorTema = msDelAnalisis(dbFile)

    if (!hay('--sin-desglose')) {
      await m.etapa('Desglose del análisis, de a un tema', async () => {
        const j = path.join(tmp, 'desglose.json')
        const p = spawnSync(process.execPath, ['scripts/run-ts.mjs', 'scripts/velocidad.ts', '--carpeta', path.join(copia, SUB), '--partes', 'etapas', '--salida', j, '--etiqueta', r.etiqueta, ...(PRUEBA ? ['--prueba'] : [])], { stdio: 'inherit', env: process.env, timeout: 3 * 3600_000 })
        if (p.status !== 0 || !fs.existsSync(j)) throw new Error(`velocidad.ts terminó con ${p.status}`)
        r.desglose = (JSON.parse(fs.readFileSync(j, 'utf8')) as { etapas: { promedioPorTema: Record<string, number> } }).etapas.promedioPorTema
      }).catch((e) => r.avisos.push(`Desglose: ${(e as Error).message}`))
    }

    if (GRILLA > 0) {
      await m.etapa('Grilla y cues de temas nuevos', async () => {
        const ids = idsNuevos(dbFile).slice(0, GRILLA)
        const nombre = 'Prueba de velocidad (grilla)'
        const arbol = await app().js<unknown>(`window.paila.createPlaylist(${JSON.stringify(nombre)}, 'list', null)`)
        const buscar = (xs: unknown): number | null => { for (const x of (Array.isArray(xs) ? xs : []) as { id: number; name: string; children?: unknown }[]) { if (x.name === nombre) return x.id; const h = buscar(x.children); if (h) return h } return null }
        const lista = buscar(arbol)
        if (!lista) throw new Error('No se creó la playlist de la grilla')
        await app().js(`window.paila.addToPlaylist(${lista}, ${JSON.stringify(ids)})`)
        const motor = await app().js<{ gpu: string | null; beatThis: boolean; missing: string | null }>('window.paila.gridEngine(false)')
        const { ms } = await largo(app(), 'grilla', `window.paila.gridRun(${lista}, true, false)`, '() => null')
        await app().js(`window.paila.deletePlaylist(${lista})`)
        return { temas: ids.length, ms, motor: motor.beatThis ? (motor.gpu ? `placa de video (${motor.gpu})` : 'procesador') : `sin Beat This (${motor.missing ?? '?'})`, sPorTema: Math.round(ms / 100 / Math.max(1, ids.length)) / 10 }
      }, { pid, extra: (x) => x }).catch((e) => r.avisos.push(`Grilla: ${(e as Error).message}`))
    }

    await m.etapa('Armar Ordenar', () => largo(app(), 'ordenar', 'window.paila.armarRevision()', '(x) => ({ grupos: Object.fromEntries(Object.entries(x.grupos).map(([k, v]) => [k, v.length])), decidir: x.decidir.length, listos: x.listos })'),
      { pid, tiempo: (x) => x.ms, extra: (x) => x.r as Record<string, unknown> })

    if (APLICAR > 0) await aplicarYDeshacer(m, r, dbFile, app, pid)

    for (const clave of PANTALLAS) {
      for (const vez of [1, 2]) {
        try {
          const p = await m.etapa(`Pantalla ${clave}${vez === 2 ? ' (otra vez)' : ''}`, () => abrirPantalla(app(), clave), { pid, tiempo: (x) => x.ms, extra: (x) => x })
          ;(r.pantallas ??= []).push({ clave, vez, ms: p.ms, vistaMs: p.vistaMs, tope: p.tope })
          await abrirPantalla(app(), 'home')
        } catch (e) { r.avisos.push(`Pantalla ${clave}: ${(e as Error).message}`) }
      }
    }

    // cerrar con PAILA quieta (si no, el cierre espera lo que está haciendo y la próxima apertura lo retoma)
    await esperarCalma(app(), { antes: 3000, log }).catch((e) => r.avisos.push(`Antes de cerrar: ${(e as Error).message}`))
    await m.etapa('Cerrar PAILA', () => app().cerrar(), { pid })
    st.app = null
    if (APERTURAS > 0) {
      await m.etapa('Abrir PAILA de nuevo (mediana)', async () => {
        const ms: number[] = []
        for (let i = 0; i < APERTURAS; i++) { ms.push((await abrir()).ms); await esperarCalma(app(), { antes: 8000 }); await app().cerrar(); st.app = null }
        return { ms: [...ms].sort((a, b) => a - b)[Math.floor(ms.length / 2)], veces: ms }
      }, { tiempo: (x) => x.ms, extra: (x) => x })
    }

    if (!hay('--sin-napia')) {
      r.napia = await medirNapia(m, { dbFile, nuevos: nuevos.map((x) => x.destino), ffmpeg, ffprobe: findFfprobe()!, puerto: PUERTO_NAPIA, calidad: CALIDAD, log,
        historial: path.join(process.env.APPDATA ?? '', 'NAPIA', 'historial.json') })
    }
  } catch (e) {
    r.avisos.push(`Se cortó: ${(e as Error).message}`)
    log(`ERROR: ${(e as Error).stack ?? e}`)
    process.exitCode = 1
  } finally {
    if (st.app) { const a = st.app; await a.cerrar().catch(() => a.matar()) }
    await dejarComoEstaba(m, r, original).catch((e) => { r.avisos.push(`NO SE PUDO DEJAR Música-copia COMO ESTABA: ${(e as Error).message}`); process.exitCode = 1 })
    m.parar()
    r.etapas = m.etapas
    escribir(r, letra(copia), letra(os.tmpdir()))
    for (const s of soltar.reverse()) s()
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
}

/** Propone N cambios de nombre (mover con otra regla), mira la vista previa, aplica solo esos y los deshace desde el Historial. */
async function aplicarYDeshacer(m: Medidor, r: Resultado, dbFile: string, app: () => App, pid: () => number | null) {
  const propuestos = await m.etapa('Proponer cambios de nombre', () => largo<[number, number, string, string][]>(app(), 'mover', `window.paila.sumarMover(${JSON.stringify(REGLA)}, false)`, "(l) => l.filter((c) => c.field === 'mover').map((c) => [c.id, c.fileId, c.rel, c.huella])"),
    { pid, tiempo: (x) => x.ms, extra: (x) => ({ propuestos: x.r.length }) })
  const fuera = propuestos.r.filter(([, , rel]) => !rel.startsWith(SUB)).sort((a, b) => a[1] - b[1])
  const paso = Math.max(1, Math.floor(fuera.length / APLICAR))
  const elegidos = fuera.filter((_, i) => i % paso === 0).slice(0, APLICAR)
  if (elegidos.length < APLICAR) r.avisos.push(`La regla propuso ${fuera.length} cambios de nombre: se aplicaron ${elegidos.length}, no ${APLICAR}.`)
  const antes = rutasDe(dbFile, elegidos.map((x) => x[1]))
  await m.etapa('Vista previa de lo que se va a aplicar', () => largo<number>(app(), 'lista', 'window.paila.pendingChanges()', '(l) => l.length'), { pid, tiempo: (x) => x.ms, extra: (x) => ({ renglones: x.r }) })
  const desde = new Date().toISOString()
  await m.etapa('Aplicar los cambios de nombre', () => largo(app(), 'aplicar', `window.paila.applyChanges(${JSON.stringify(elegidos.map(([id, fileId, rel, huella]) => ({ id, fileId, rel, huella })))}, {})`, '(a) => ({ aplicados: a.applied, fallaron: a.failed.length, errores: a.failed.slice(0, 5).map((f) => f.error) })'),
    { pid, tiempo: (x) => x.ms, extra: (x) => ({ pedidos: elegidos.length, ...(x.r as object) }) })
  await m.etapa('Deshacer desde el Historial', async () => {
    let ms = 0, vueltas = 0
    for (; vueltas < 5; vueltas++) {
      const mias = (await app().js<{ kind: string; id: number; at: string; undone: boolean; canUndo: boolean }[]>('window.paila.history()')).filter((e) => e.at >= desde && !e.undone && e.canUndo).sort((a, b) => a.at.localeCompare(b.at))
      if (!mias.length) break
      ms += (await largo(app(), `deshacer${vueltas}`, `window.paila.historyUndoCadena(${JSON.stringify(mias[0].kind)}, ${mias[0].id})`, '() => null')).ms
    }
    return { ms, vueltas }
  }, { pid, tiempo: (x) => x.ms, extra: (x) => x })
  const despues = rutasDe(dbFile, [...antes.keys()])
  const movidos = [...antes].filter(([id, rel]) => despues.get(id) !== rel).length
  if (movidos) r.avisos.push(`Después de deshacer, ${movidos} temas no volvieron a su lugar según la base.`)
}

/** Saca los temas nuevos y compara Música-copia con el original; si algo quedó distinto, la vuelve al original. */
async function dejarComoEstaba(m: Medidor, r: Resultado, original: string) {
  await m.etapa('Dejar Música-copia como el original', async () => {
    sacarNuevos(copia)
    let d = diferencias(listar(original), listar(copia))
    if (cuantas(d)) {
      log(`Música-copia quedó con ${cuantas(d)} diferencias (por ejemplo: ${[...d.faltan, ...d.sobran, ...d.cambiaron, ...d.carpetasSobran].slice(0, 6).join(' · ')}): la vuelvo al original.`)
      r.avisos.push(`Al terminar, Música-copia tenía ${cuantas(d)} diferencias con el original (lo que dejó el aplicar y deshacer en _PAILA y carpetas): se volvió al original con robocopy.`)
      restaurarCopia(original, copia, log)
      d = diferencias(listar(original), listar(copia))
      if (cuantas(d)) throw new Error(`después de robocopy siguen ${cuantas(d)} diferencias`)
    }
    return 0
  })
}

function escribir(r: Resultado, musica: string, sistema: string) {
  try { r.trabas = trabasDelLog(fs.readFileSync(path.join(salida, 'app.log'), 'utf8')) } catch { /* sin registro de la app */ }
  fs.writeFileSync(path.join(salida, 'resultado.json'), JSON.stringify(r, null, 1))
  // la anterior: la pedida, o la última de la misma carpeta (las de prueba solo contra otras de prueba)
  const contra = arg('--contra', '')
  let anterior: Resultado | null = null
  try {
    const f = contra || fs.readdirSync(path.dirname(salida)).filter((d) => d < path.basename(salida) && d.endsWith('-prueba') === PRUEBA).sort().reverse()
      .map((d) => path.join(path.dirname(salida), d, 'resultado.json')).find((x) => fs.existsSync(x))
    if (f) anterior = JSON.parse(fs.readFileSync(f, 'utf8'))
  } catch { /* sin anterior */ }
  fs.writeFileSync(path.join(salida, 'resumen.md'), resumen(r, { musica, sistema }, anterior))
  log(`\nListo: ${path.join(salida, 'resumen.md')}`)
}

main().catch((e) => { console.error(e); process.exitCode = 1 })
