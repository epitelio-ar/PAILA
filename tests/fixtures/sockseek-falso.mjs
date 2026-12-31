// sockseek de mentira para los tests de NAPIA: imita su salida (--progress-json por stdout, el registro por stderr y el
// _index.csv) sin entrar a Soulseek ni bajar nada. Lee el CSV que arma NAPIA y "baja" cada tema escribiendo un archivo chico.
// Temas especiales: título con "Inexistente" → nadie lo tiene; con "Falla" → no respondieron. FALSO_LENTO=1 tarda y deja un
// proceso nieto (su pid en FALSO_PID) para probar que cancelar no deja nada colgado. FALSO_SIN_CUENTA=1 imita la cuenta vacía.
// FALSO_PUERTO_CERRADO=1: encuentra todo pero no se puede conectar con nadie (el puerto cerrado).
// Para ver la pantalla: FALSO_PAUSA=<ms> tarda eso en cada tema; FALSO_NO_ENCUENTRA=<expresión> nadie tiene los que la cumplen
// (por ejemplo "feat|Remaster": así "buscar de otra forma", sin eso, los encuentra).
// La calidad real: FALSO_FUENTES=<json> da, por título, los usuarios que lo comparten y el archivo de audio de cada uno
// ({"Tema": [["ana", "C:/x/inflado.mp3"], ["beto", "C:/x/bueno.mp3"]]}): "baja" del primero que no esté en --banned-users
// (copiando ese archivo, con su extensión); si están todos vetados, nadie lo tiene. Un tercer dato "lenta" (["ana", "C:/x.mp3", "lenta"]):
// ese usuario manda de a un byte cada 200 ms y nunca termina (para probar el corte de fuentes lentas, core/sockseek/lentitud.ts).
// Un tercer dato "como:<nombre>": el archivo de ese usuario se llama así, como en Soulseek ("como:A - Tema (Acapella).mp3").
// Un tercer dato "titulo": ese usuario solo aparece buscando sin artista (la vuelta «solo el título»). Con una condición preferida
// "format=mp3" en el renglón de la lista, se elige primero un usuario con ese formato (como sockseek: la preferida del renglón gana).
// Un disco (una fila sin título: la carpeta entera de una persona): FALSO_DISCOS=<json> da, por disco, los archivos de la carpeta de
// alguien ({"Love and Sex": ["C:/x/01 - Uno.flac", …]}): se copian a <destino>/<lista>/<Artista - Disco>/. Sin el disco, nadie lo tiene.
// La carpeta se cuenta como el sockseek de verdad (v3.1.0, RunAlbumDownloads): un download_start por archivo, TODOS JUNTOS al
// empezar (la tapa y el .cue también), con la ruta entera en la compu del otro y el artista y el título sacados del nombre del
// archivo (sin el número de pista); después llegan de a uno (esperan en la cola del otro), con un download_progress cada
// FALSO_PROGRESO_CADA=<ms> como mucho EN TOTAL (500 si no se dice; trae jobId y el tamaño, no el nombre), y un track_state por
// archivo al terminar, con `filename`. FALSO_DISCO_PASOS=<n> y FALSO_PAUSA_PASO=<ms>: cada archivo tarda n pausas; FALSO_DISCO_COLA=<ms>:
// lo que esperan todos en la cola del otro antes del primer byte. Los archivos
// en subcarpetas («Mono/01 - X.flac», «Stereo/01 - X.flac») conservan su subcarpeta. FALSO_DISCO_FALLA=<expresión>: con la primera
// persona («ana») ese archivo falla; sockseek deja esa carpeta (sin avisar de los demás) y baja la de otra persona («beto»); lo que ya había
// bajado entero de la que dejó pasa a <destino>/failed/<lista>/, como el de verdad (--incomplete-album-action, de fábrica «move»).
// FALSO_DISCO_SOLA=1: no hay otra persona. FALSO_DISCO_TRABA=<expresión>: ese archivo llega hasta la mitad y no se mueve más.
// FALSO_JOBS=<n>: baja n temas a la vez, como el sockseek de verdad (sin esto, de a uno). El índice se escribe tema por tema.
// Con --input-type list (la lista continua, core/sockseek/entrada.ts): cada renglón es un CSV entre comillas y, si hay, sus usuarios
// vetados ("banned-users=ana,beto"), solo para ese CSV; lo de cada CSV queda en <destino>/<lista>/<nombre del CSV>/, como en sockseek.
// Un tercer dato "tortuga": manda de a poquito 5 segundos y termina.
// Un tercer dato "muda": ese usuario empieza a mandar y después no manda nada más (no contesta). FALSO_ARGS=<archivo>: anota los
// argumentos de cada corrida (un renglón JSON por corrida).
// Los datos de cada resultado (sockseek 3.1.0-napia.3, core/sockseek/anuncio.ts y fama.ts): con --user-notes <archivo> se lee ese
// archivo en cada búsqueda, como el de verdad: «!ana» no se usa, «-ana» va después de los demás y «+ana» primero; «!ana<tab>x\\A - Tema.mp3» es ese archivo de ana, que no se usa.
// FALSO_ANUNCIO=<json> da lo que anuncia cada usuario de su archivo ({"ana": {"bitRate": 320, "length": 30}}): sale en download_start.
// Como la 3.1.0-napia.5: download_start trae los primeros 20 resultados (`candidates`, en el orden en que se eligen, con lo que
// anuncia cada uno), «~ana» en las notas va después de los demás (antes de los «-»), y un tercer dato "noConecta": con ese
// usuario no se puede conectar (download_start y enseguida download_failed, y se prueba con el siguiente).
// Búsquedas que no llegan enteras (3.1.0-napia.10): título con "Incompleta" → SearchIncomplete (se perdieron respuestas); con
// "Cortada" → mientras busca, Soulseek corta la conexión ("Kicked from server") y vuelve vacía (NoSearchResults). Con
// FALSO_INCOMPLETA=<archivo con un número>, solo esas veces (cada búsqueda así resta una); después, como cualquier tema.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const csvPath = args[0]
const out = args.includes('-o') ? args[args.indexOf('-o') + 1] : process.cwd()
const ev = (type, data) => process.stdout.write(JSON.stringify({ type, timestamp: new Date().toISOString(), data }) + '\n')
const log = (s) => process.stderr.write(s + '\n')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** ¿Esta búsqueda «Incompleta» o «Cortada» todavía falla? (FALSO_INCOMPLETA: cuántas veces más; sin eso, siempre) */
function quedaIncompleta() {
  const f = process.env.FALSO_INCOMPLETA
  if (!f) return true
  const n = Number(fs.readFileSync(f, 'utf8').trim() || 0)
  if (n <= 0) return false
  fs.writeFileSync(f, String(n - 1)); return true
}

log('[cli] Starting CLI session in local mode')
if (process.env.FALSO_SIN_CUENTA) { log('[error] [cli] Soulseek login failed: Missing Soulseek username and password. Provide --user and --pass, or configure username/password.'); process.exit(1) }

const cells = (line) => { const r = []; let c = '', q = false; for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"' && line[i + 1] === '"') { c += '"'; i++ } else if (ch === '"') q = false; else c += ch } else if (ch === '"') q = true; else if (ch === ',') { r.push(c); c = '' } else c += ch } r.push(c); return r }
if (process.env.FALSO_ARGS) fs.appendFileSync(process.env.FALSO_ARGS, JSON.stringify(args) + '\n')
const leerCsv = (f, extra) => fs.readFileSync(f, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map(cells).map(([artist, title, album, length]) => ({ artist, title, album, length, ...extra }))
const esLista = args.includes('--input-type') && args[args.indexOf('--input-type') + 1] === 'list'
const fuentes = process.env.FALSO_FUENTES ? JSON.parse(process.env.FALSO_FUENTES) : null
const rows = !esLista ? leerCsv(csvPath, {}) : fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).filter((l) => l.trim()).flatMap((l) => {
  // derecho a un archivo («bajar lo ya mirado»): como sockseek, sin artista y con el nombre del archivo; de ese usuario, si lo tiene
  const slsk = /^"slsk:\/\/([^/]+)\/(.+)"$/.exec(l.trim())
  if (slsk) {
    const fija = Object.values(fuentes ?? {}).flat().find(([u, f]) => u === slsk[1] && path.basename(f) === path.basename(slsk[2])) ?? null
    return [{ artist: '', title: path.basename(slsk[2], path.extname(slsk[2])), album: '', length: '', fija, pedido: slsk[2].replace(/\//g, '\\') }]
  }
  const [, f, cond, pref] = l.match(/^"([^"]+)"(?:\s+"([^"]*)")?(?:\s+"([^"]*)")?/)
  const ban = /banned-users=([^;]*)/.exec(cond ?? '')?.[1]?.split(',').filter(Boolean) ?? []
  const formato = /format=([^;]*)/.exec(pref ?? '')?.[1]?.split(',') ?? null
  return leerCsv(f, { ban, formato, sub: path.basename(f, path.extname(f)) })
})
const name = path.basename(csvPath, path.extname(csvPath))
const dir = path.join(out, name)
fs.mkdirSync(dir, { recursive: true })
// como sockseek: el índice en <destino>/<lista>/_index.csv, o donde diga --index-path
const vetados = args.includes('--banned-users') ? args[args.indexOf('--banned-users') + 1].split(',') : []
const anuncios = process.env.FALSO_ANUNCIO ? JSON.parse(process.env.FALSO_ANUNCIO) : {}
const notasEn = args.includes('--user-notes') ? args[args.indexOf('--user-notes') + 1] : null
const notas = () => { try { return new Map(fs.readFileSync(notasEn, 'utf8').split(/\r?\n/).filter((l) => l.length > 1).map((l) => [l.slice(1), l[0]])) } catch { return new Map() } }
const indexFile = args.includes('--index-path') ? args[args.indexOf('--index-path') + 1] : path.join(dir, '_index.csv')
fs.mkdirSync(path.dirname(indexFile), { recursive: true })
const before = fs.existsSync(indexFile) ? fs.readFileSync(indexFile, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map(cells) : []
// lo ya bajado, con dónde quedó (NAPIA lo mueve a la carpeta de la lista y corrige el índice)
const done = new Map(before.filter((r) => r[6] === '1' || r[6] === '3').map((r) => [`${r[1]}|${r[3]}`, r[0]]))
// como sockseek: lo de corridas anteriores sigue en el índice (un tema que se vuelve a anotar, cambia)
const index = [...before]

if (process.env.FALSO_LENTO) {
  const nieto = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' })
  fs.writeFileSync(process.env.FALSO_PID, String(nieto.pid))
}
ev('track_list', { total: rows.length, tracks: rows.map((r, index) => ({ index, artist: r.artist, title: r.title, lifecycleState: 'Pending' })) })
let ok = 0, failed = 0
const cell = (v) => (/[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))
// como sockseek: el índice se reescribe cada vez que un tema termina (si lo cortan, queda lo que ya terminó)
const anotar = (fila) => {
  const i = index.findIndex((r) => r[1] === fila[1] && r[3] === fila[3])
  if (i >= 0) index.splice(i, 1)
  index.push(fila)
  fs.writeFileSync(indexFile, ['filepath,artist,album,title,length,tracktype,state,failurereason', ...index.map((r) => r.map(cell).join(','))].join('\n') + '\n')
}

async function disco(r) {
  const archivos = (process.env.FALSO_DISCOS ? JSON.parse(process.env.FALSO_DISCOS) : {})[r.album]
  ev('search_start', { artist: r.artist, album: r.album })
  if (process.env.FALSO_PAUSA) await sleep(Number(process.env.FALSO_PAUSA))
  if (!archivos) { ev('track_state', { artist: r.artist, album: r.album, lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: 'NoSearchResults' }); failed++; return }
  const carpeta = path.join(dir, `${r.artist} - ${r.album}`)
  fs.mkdirSync(carpeta, { recursive: true })
  const pasos = Number(process.env.FALSO_DISCO_PASOS) || 1, cada = Number(process.env.FALSO_PROGRESO_CADA ?? 500)
  const traba = process.env.FALSO_DISCO_TRABA ? new RegExp(process.env.FALSO_DISCO_TRABA, 'i') : null
  const falla = process.env.FALSO_DISCO_FALLA ? new RegExp(process.env.FALSO_DISCO_FALLA, 'i') : null
  // la carpeta de cada uno: lo que tienen en común las rutas es la carpeta del disco; lo demás, sus subcarpetas
  const partes = archivos.map((a) => path.dirname(path.resolve(a)).split(path.sep))
  const comun = partes.reduce((c, x) => c.slice(0, c.findIndex((y, i) => y !== x[i]) < 0 ? c.length : c.findIndex((y, i) => y !== x[i])))
  const titulo = (a) => path.basename(a, path.extname(a)).replace(/^\s*\d{1,3}[\s.\-_)]+/, '').trim()
  let ultimo = 0
  let completa = false
  for (const usuario of process.env.FALSO_DISCO_SOLA ? ['ana'] : ['ana', 'beto']) {
    // el tamaño lleva su número para ser único (el avance se reconoce por el tamaño)
    const de = archivos.map((a, i) => {
      const rel = path.relative(comun.join(path.sep), path.resolve(a)), t = titulo(a), k = t.indexOf(' - ')
      return { a, rel, size: fs.statSync(a).size + 1000 + i, job: `${usuario}-${i}`, artist: k > 0 ? t.slice(0, k) : r.artist, title: k > 0 ? t.slice(k + 3) : t,
        filename: `@@${usuario}\\Musica\\${r.artist} - ${r.album}\\${rel.split(path.sep).join('\\')}`, ext: path.extname(a).slice(1) }
    })
    for (const x of de) ev('download_start', { artist: x.artist, title: x.title, username: usuario, filename: x.filename, size: x.size, extension: x.ext })
    if (process.env.FALSO_DISCO_COLA) await sleep(Number(process.env.FALSO_DISCO_COLA))
    let fallo = false
    for (const x of de) {
      if (usuario === 'ana' && falla?.test(x.rel)) {
        ev('download_failed', { artist: x.artist, title: x.title, username: usuario, filename: x.filename, error: 'Soulseek.TransferException', message: 'cortado' })
        ev('track_state', { artist: x.artist, title: x.title, lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: 'AllDownloadsFailed' })
        fallo = true; break // de los demás de esta carpeta no avisa: se cancelan con ella
      }
      if (traba?.test(x.rel)) {
        ev('download_progress', { jobId: x.job, bytesTransferred: Math.round(x.size / 2), totalBytes: x.size, percent: 50 })
        fs.writeFileSync(path.join(carpeta, path.basename(x.rel)) + '.incomplete', 'medio')
        for (;;) await sleep(1000)
      }
      for (let p = 1; p <= pasos; p++) {
        if (process.env.FALSO_PAUSA_PASO) await sleep(Number(process.env.FALSO_PAUSA_PASO))
        if (Date.now() - ultimo < cada) continue
        ultimo = Date.now()
        ev('download_progress', { jobId: x.job, bytesTransferred: Math.round((x.size * p) / pasos), totalBytes: x.size, percent: Math.round((1000 * p) / pasos) / 10 })
      }
      const destino = path.join(carpeta, x.rel)
      fs.mkdirSync(path.dirname(destino), { recursive: true })
      fs.copyFileSync(x.a, destino)
      ev('track_state', { artist: x.artist, title: x.title, filename: x.filename, lifecycleState: 'Terminal', terminalOutcome: 'Succeeded', downloadPath: destino, extension: x.ext })
    }
    if (!fallo) { completa = true; break }
    const apartada = path.join(out, 'failed', name)
    fs.mkdirSync(apartada, { recursive: true })
    fs.renameSync(carpeta, path.join(apartada, path.basename(carpeta)))
    fs.mkdirSync(carpeta, { recursive: true })
  }
  if (!completa) { ev('track_state', { artist: r.artist, album: r.album, lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: 'AllDownloadsFailed' }); failed++; return }
  ev('track_state', { artist: r.artist, album: r.album, lifecycleState: 'Terminal', terminalOutcome: 'Succeeded', downloadPath: carpeta }); ok++
}

async function uno(r) {
  if (!r.title) return disco(r)
  // la fuente: el primer usuario que lo tiene y no está vetado (con FALSO_FUENTES)
  // "titulo": ese usuario solo aparece si se busca sin artista; con un formato preferido en el renglón, primero los de ese formato
  const nota = notasEn ? notas() : new Map(), puesto = (u) => ({ '+': 0, '~': 1.5, '-': 2 })[nota.get(u)] ?? 1
  // el archivo de cada usuario se llama como en download_start: «x\\<Artista - Tema>.<ext>» (o el de «como:»)
  const suArchivo = ([, f, q]) => `x\\${(typeof q === 'string' && q.startsWith('como:') ? q.slice(5) : `${r.artist} - ${r.title}${path.extname(f)}`).replace(/[<>:"/\\|?*]/g, '_')}`
  const esTrucho = (u) => (fuentes?.[r.title] ?? []).some((f) => f[0] === u && nota.get(`${u}\t${suArchivo(f)}`) === '!')
  const posibles = (fuentes?.[r.title] ?? []).filter(([u, , q]) => !vetados.includes(u) && !(r.ban ?? []).includes(u) && nota.get(u) !== '!' && !esTrucho(u) && (q !== 'titulo' || !r.artist))
    .map((f, i) => [f, i]).sort((a, b) => puesto(a[0][0]) - puesto(b[0][0]) || a[1] - b[1]).map(([f]) => f)
  // en el orden en que se eligen: con un formato preferido en el renglón, primero los de ese formato
  const orden = r.fija !== undefined ? (r.fija ? [r.fija] : []) : r.formato ? [...posibles.filter(([, f]) => r.formato.includes(path.extname(f).slice(1))), ...posibles.filter(([, f]) => !r.formato.includes(path.extname(f).slice(1)))] : posibles
  // derecho a un archivo: el nombre que se avisa es el que se pidió, entero, como el de verdad
  const loAvisa = (f) => r.pedido ?? suArchivo(f)
  const candidates = orden.slice(0, 20).map((f) => ({ username: f[0], filename: loAvisa(f), size: fs.statSync(f[1]).size, extension: path.extname(f[1]).slice(1), ...(anuncios[f[0]] ?? {}) }))
  // los que no conectan (van primero en el orden): se prueban después de buscar, y se sigue con el siguiente
  let k = 0
  while (k < orden.length && orden[k][2] === 'noConecta') k++
  const sinConectar = k > 0 && k === orden.length
  const fuente = orden[k] ?? null
  const ext = fuente ? path.extname(fuente[1]).slice(1) : 'mp3'
  // como sockseek: sin los caracteres que Windows no deja en un nombre ("Quevedo: Bzrp…")
  const como = typeof fuente?.[2] === 'string' && fuente[2].startsWith('como:') ? fuente[2].slice(5) : null
  const sub = r.sub ? path.join(dir, r.sub) : dir
  fs.mkdirSync(sub, { recursive: true })
  const file = path.join(sub, (como ?? `${r.artist} - ${r.title}.${ext}`).replace(/[<>:"/\\|?*]/g, '_'))
  if (done.has(`${r.artist}|${r.title}`)) {
    const antes = done.get(`${r.artist}|${r.title}`) || file
    ev('track_state', { artist: r.artist, title: r.title, lifecycleState: 'Terminal', terminalOutcome: 'Skipped', skipReason: 'AlreadyExists', downloadPath: antes })
    anotar([antes.replace(/\\/g, "/"), r.artist, r.album, r.title, r.length || -1, 0, 3, 0]); ok++; return
  }
  ev('search_start', { artist: r.artist, title: r.title })
  log(`[007] SongJob: searching: ${r.artist} - ${r.title}`)
  if (process.env.FALSO_PAUSA) await sleep(Number(process.env.FALSO_PAUSA))
  for (let j = 0; j < k; j++) {
    const [u, f] = orden[j]
    ev('download_start', { artist: r.artist, title: r.title, username: u, filename: suArchivo(orden[j]), size: fs.statSync(f).size, extension: path.extname(f).slice(1), ...(anuncios[u] ?? {}), ...(j === 0 ? { candidates } : {}) })
    ev('download_failed', { artist: r.artist, title: r.title, username: u, filename: suArchivo(orden[j]), attempt: 1, maxAttempts: 1, error: 'Soulseek.ConnectionException', message: `Failed to establish a direct or indirect transfer connection to ${u}` })
  }
  if (sinConectar) {
    ev('track_state', { artist: r.artist, title: r.title, lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: 'AllDownloadsFailed' })
    anotar(['', r.artist, r.album, r.title, r.length || -1, 0, 2, 4]); failed++; return
  }
  if (/Incompleta|Cortada/.test(r.title) && quedaIncompleta()) {
    if (/Cortada/.test(r.title)) log('[error] [cli] Kicked from server')
    await sleep(50)
    const motivo = /Cortada/.test(r.title) ? 'NoSearchResults' : 'SearchIncomplete'
    ev('track_state', { artist: r.artist, title: r.title, lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: motivo })
    anotar(['', r.artist, r.album, r.title, r.length || -1, 0, 2, motivo === 'SearchIncomplete' ? 11 : 9]); failed++; return
  }
  if (/Inexistente/.test(r.title) || ((fuentes?.[r.title] || r.fija !== undefined) && !fuente) || (process.env.FALSO_NO_ENCUENTRA && new RegExp(process.env.FALSO_NO_ENCUENTRA, 'i').test(`${r.artist} - ${r.title}`))) {
    ev('track_state', { artist: r.artist, title: r.title, lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: 'NoSearchResults' })
    anotar(['', r.artist, r.album, r.title, r.length || -1, 0, 2, 9]); failed++; return
  }
  if (process.env.FALSO_PUERTO_CERRADO) {
    // como en una PC real el 21/10: encuentra, pero no se puede conectar con ninguno de los que lo tienen
    for (const u of ['ana', 'beto', 'caro']) log(`[warn] [003] Failed to establish a direct or indirect message connection to ${u} (190.1.2.3:2234)`)
    ev('track_state', { artist: r.artist, title: r.title, lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: 'AllDownloadsFailed' })
    anotar(['', r.artist, r.album, r.title, r.length || -1, 0, 2, 4]); failed++; return
  }
  // con FALSO_FUENTES, lo que pesa el archivo de ese usuario (así la muestra y la lentitud ven tamaños de verdad); el número de
  // renglón lo hace único (el avance de sockseek se reconoce por el tamaño)
  const size = (fuente ? fs.statSync(fuente[1]).size : 1000) + r.title.length + 7 * rows.indexOf(r)
  ev('download_start', { artist: r.artist, title: r.title, username: fuente?.[0] ?? 'alguien', filename: r.pedido ?? `x\\${path.basename(file)}`, size, extension: ext, ...(anuncios[fuente?.[0]] ?? {}), ...(fuentes && k === 0 && candidates.length ? { candidates } : {}) })
  log('[warn] Failed to establish connection to peer pepito: Connection refused')
  ev('download_progress', { jobId: 'j', bytesTransferred: size / 2, totalBytes: size, percent: 50 })
  // como sockseek: lo que va bajando, a medias (con FALSO_FUENTES, la primera mitad del archivo de ese usuario: core/sockseek/muestra.ts)
  if (fuente) { const b = fs.readFileSync(fuente[1]); fs.writeFileSync(file + '.incomplete', b.subarray(0, Math.floor(b.length / 2))) } else fs.writeFileSync(file + '.incomplete', 'medio')
  if (fuente?.[2] === 'lenta') {
    // un usuario lentísimo: un byte cada 200 ms, nunca termina (hasta que lo corten)
    for (let b = size / 2; ; b++) { await sleep(200); ev('download_progress', { jobId: 'j', bytesTransferred: b, totalBytes: size, percent: Math.round((b / size) * 1000) / 10 }) }
  }
  // un usuario lento que sí termina: de a poco, durante 5 segundos
  if (fuente?.[2] === 'tortuga') for (let k = 0; k < 25; k++) { await sleep(200); ev('download_progress', { jobId: 'j', bytesTransferred: Math.floor(size * (0.5 + k / 5000)), totalBytes: size, percent: 50 }) }
  // un usuario que no contesta más: ni un byte, nunca termina (hasta que lo corten)
  if (fuente?.[2] === 'muda') for (;;) await sleep(1000)
  if (process.env.FALSO_LENTO) await sleep(30000)
  if (/Falla/.test(r.title)) {
    ev('track_state', { artist: r.artist, title: r.title, lifecycleState: 'Terminal', terminalOutcome: 'Failed', failureReason: 'AllDownloadsFailed' })
    anotar(['', r.artist, r.album, r.title, r.length || -1, 0, 2, 4]); failed++; return
  }
  // una bajada de verdad nunca tarda cero: sin esto el principio y el final llegaban juntos, NAPIA medía 0 ms y no anotaba la velocidad
  // de ese usuario (así fallaba a veces tests/napia-fama-punta.test.ts, 25/12/2026)
  await sleep(40)
  if (fuente) { fs.rmSync(file + '.incomplete'); fs.copyFileSync(fuente[1], file) } else fs.renameSync(file + '.incomplete', file)
  ev('track_state', { artist: r.artist, title: r.title, lifecycleState: 'Terminal', terminalOutcome: 'Succeeded', downloadPath: file, extension: ext, bitRate: 320 })
  anotar([file.replace(/\\/g, "/"), r.artist, r.album, r.title, r.length || -1, 0, 1, 0]); ok++
}

// de a uno, o de a FALSO_JOBS a la vez
const cola = [...rows]
await Promise.all(Array.from({ length: Math.max(1, Number(process.env.FALSO_JOBS) || 1) }, async () => { while (cola.length) await uno(cola.shift()) }))
if (!index.length) fs.writeFileSync(indexFile, 'filepath,artist,album,title,length,tracktype,state,failurereason\n')
log(`[cli] Completed: ${ok} succeeded, ${failed} failed.`)
process.exit(failed ? 1 : 0)
