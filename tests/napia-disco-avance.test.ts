// NAPIA, la carpeta entera de un disco mientras baja (E177; el autor, 22/12: «cuando baja de álbum completo o carpeta completa
// parece como si estuviera frenado»; 27 FLAC en 5 minutos con la pantalla clavada en «0 en curso · 26 por bajar · 0 llegaron»).
// Acá, lo que se saca de los avisos de sockseek, en la forma en que los manda de verdad (v3.1.0: un download_start por archivo,
// todos juntos al empezar, con la ruta en la compu del otro y el título sacado del nombre del archivo; el avance, por tamaño; un
// track_state por archivo): cada archivo es un renglón propio aunque dos se llamen igual, qué tema de la lista es cada uno, por
// qué archivo va y cuánto del disco entero. Una bajada de punta a punta: tests/napia-disco-bajada.test.ts; la pantalla:
// tests/napia-disco-pantalla.test.tsx; NAPIA con el sockseek de mentira: tests/napia-disco-app.test.ts.
import { describe, expect, it } from 'vitest'
import { Progress } from '@paila/core/sockseek/progress'
import { ArchivosCarpeta } from '@paila/core/sockseek/progress-carpeta'
import { archivosDeCarpeta, avanceDeDisco, temasVivos } from '@paila/core/sockseek/disco-avance'
import { faseDeCorrida } from '@paila/core/sockseek/disco-correr'
import { enCarpeta } from '../apps/napia/electron/corriendo'
import { Carpeta, ev, tema } from './napia-disco-ayuda'

describe('cada archivo de la carpeta es un renglón propio', () => {
  it('dos archivos con el mismo título no se pisan («Mono\\01 - X» y «Stereo\\01 - X»; «01 - X» y «14 - X»): el avance llega al final', () => {
    const c = new Carpeta('The Beatles')
    // sockseek saca el título del nombre del archivo, sin el número: los cuatro son «Taxman» o «Eleanor Rigby»
    c.pide(['Mono/01 - Taxman.flac', 301], ['Stereo/01 - Taxman.flac', 302], ['02 - Eleanor Rigby.flac', 303], ['14 - Eleanor Rigby.flac', 304], ['cover.jpg', 50])
    expect(c.p.tracks.map((t) => t.title)).toEqual(['Taxman', 'Taxman', 'Eleanor Rigby', 'Eleanor Rigby', 'cover'])
    expect(c.archivos()).toHaveLength(4)
    expect(avanceDeDisco(c.archivos(), 4)).toMatchObject({ pedidos: 4, va: 1, de: 4, porcentaje: 0, empezo: false })
    for (const [f, size] of [['Mono/01 - Taxman.flac', 301], ['Stereo/01 - Taxman.flac', 302], ['02 - Eleanor Rigby.flac', 303]] as const) { c.llega(size, 100); c.termina(f) }
    // antes el segundo «Taxman» pisaba al primero: quedaba en «archivo 3 de 4 · 50 %» con todo bajado
    expect(avanceDeDisco(c.archivos(), 4)).toMatchObject({ va: 4, de: 4, porcentaje: 74 }) // 906 de 1.210 bytes
    c.llega(304, 100); c.termina('14 - Eleanor Rigby.flac')
    expect(avanceDeDisco(c.archivos(), 4)).toMatchObject({ va: 4, de: 4, porcentaje: 100, aLaVez: 0 })
    expect(c.archivos().map((a) => a.estado)).toEqual(['bajado', 'bajado', 'bajado', 'bajado'])
  })

  it('el aviso del final se reconoce por la ruta; si no la trae tal cual, por el nombre del archivo, y si no trae nada, por el título', () => {
    const c = new Carpeta()
    c.pide(['01 - Fuegos de octubre.flac', 100], ['02 - Ji ji ji.flac', 200], ['03 - Ji ji ji.flac', 300])
    // un archivo al que sockseek no le pudo sacar título del nombre («04.flac») igual es un archivo de la carpeta
    c.p.stdout(ev('download_start', { artist: 'Los Redondos', title: '', username: 'ana', filename: c.ruta('04.flac'), size: 400, extension: 'flac' }))
    expect(c.archivos().map((a) => a.nombre.split('/').pop())).toEqual(['01 - Fuegos de octubre.flac', '02 - Ji ji ji.flac', '03 - Ji ji ji.flac', '04.flac'])
    // con la ruta de la compu de acá (otra carpeta, el mismo nombre de archivo)
    c.p.stdout(ev('track_state', { artist: 'Los Redondos', title: 'Ji ji ji', filename: 'C:\\trabajo\\Oktubre\\03 - Ji ji ji.flac', terminalOutcome: 'Succeeded' }))
    expect(c.p.tracks.map((t) => t.state)).toEqual(['bajando', 'bajando', 'bajado', 'bajando'])
    // sin ruta (el que falla): el de ese título que todavía no terminó
    c.p.stdout(ev('track_state', { artist: 'Los Redondos', title: 'Ji ji ji', terminalOutcome: 'Failed', failureReason: 'AllDownloadsFailed' }))
    expect(c.p.tracks.map((t) => t.state)).toEqual(['bajando', 'fallo', 'bajado', 'bajando'])
    expect(c.p.tracks).toHaveLength(4) // ningún aviso inventó un renglón
  })

  it('si sockseek deja la carpeta de una persona y baja la de otra, cuentan solo los archivos de la nueva («archivo 1 de 3», no «de 6»)', () => {
    const c = new Carpeta()
    const tres: [string, number][] = [['01 - Fuegos de octubre.flac', 100], ['02 - Preso en mi ciudad.flac', 200], ['03 - Ji ji ji.flac', 300]]
    c.pide(...tres)
    c.llega(100, 100); c.termina('01 - Fuegos de octubre.flac'); c.llega(200, 40); c.falla('02 - Preso en mi ciudad.flac')
    expect(avanceDeDisco(c.archivos(), 3)).toMatchObject({ va: 2, de: 3 })
    // de los otros de esa carpeta sockseek no avisa nada; pide todo de nuevo a otra persona
    c.usuario = 'beto'
    c.pide(...tres.map(([f, s]): [string, number] => [f, s + 1]))
    expect(c.p.carpeta).toMatchObject({ carpetas: 2, cambio: 'persona' })
    expect(c.p.tracks.map((t) => t.fuente)).toEqual(['beto', 'beto', 'beto'])
    expect(avanceDeDisco(c.archivos(), 3)).toMatchObject({ pedidos: 3, va: 1, de: 3, porcentaje: 0, empezo: false })
    expect(temasVivos([tema(1, 'Fuegos de octubre')], c.archivos(), 'Los Redondos').map((x) => x.estado)).toEqual(['cola']) // el que había bajado de la primera ya no cuenta
    c.llega(101, 100); c.termina('01 - Fuegos de octubre.flac')
    expect(avanceDeDisco(c.archivos(), 3)).toMatchObject({ va: 2, de: 3, porcentaje: 16 }) // 101 de 603 bytes
  })

  it('la tapa o el .cue que fallan no son un cambio de carpeta: lo ya bajado sigue contando', () => {
    const c = new Carpeta()
    c.pide(['01 - Fuegos de octubre.flac', 100], ['02 - Preso en mi ciudad.flac', 200], ['cover.jpg', 50], ['Oktubre.cue', 51])
    c.llega(100, 100); c.termina('01 - Fuegos de octubre.flac'); c.falla('cover.jpg'); c.falla('Oktubre.cue')
    // aparece un archivo más de la misma carpeta: antes esto borraba lo bajado, volvía a 0 % y decía «sigue con otra persona»
    c.pide(['03 - Ji ji ji.flac', 300])
    expect(c.p.carpeta).toMatchObject({ carpetas: 1, cambio: null })
    expect(c.archivos().map((a) => a.estado)).toEqual(['bajado', 'cola', 'cola'])
    expect(avanceDeDisco(c.archivos(), 3)).toMatchObject({ va: 2, de: 3, porcentaje: 16 })
    // en cambio, un archivo de audio que falla y después un pedido nuevo sí es otra carpeta
    c.falla('02 - Preso en mi ciudad.flac'); c.pide(['04 - Motor psico.flac', 400])
    expect(c.p.carpeta).toMatchObject({ carpetas: 2, cambio: 'carpeta' })
    expect(c.archivos().map((a) => a.nombre.split('/').pop())).toEqual(['04 - Motor psico.flac'])
  })

  it('otra carpeta de la misma persona es otra carpeta («archivo 1 de 3», no «2 de 6»); las subcarpetas del mismo disco, no', () => {
    const c = new Carpeta()
    const tres = (f: (x: string) => string, mas = 0): [string, number][] => ['01 - Fuegos de octubre.flac', '02 - Preso en mi ciudad.flac', '03 - Ji ji ji.flac'].map((x, i) => [f(x), 100 * (i + 1) + mas])
    // el mismo disco en dos subcarpetas (CD1 y CD2, o Mono y Stereo), pedido todo junto: una sola carpeta, también si después llega un rezagado
    c.pide(...tres((x) => `CD1/${x}`), ...tres((x) => `CD2/${x}`, 5))
    c.llega(100, 100); c.termina('CD1/01 - Fuegos de octubre.flac'); c.llega(200, 30)
    c.pide(['CD2/04 - Motor psico.flac', 999], ['Artwork/back.jpg', 998])
    expect(c.p.carpeta).toMatchObject({ carpetas: 1, cambio: null })
    expect(avanceDeDisco(c.archivos(), 7)).toMatchObject({ pedidos: 7, va: 2, de: 7 })
    // se corta (sockseek no avisa de ninguno) y la MISMA persona tiene el disco en otra carpeta, al lado de la primera
    c.disco = 'Oktubre [FLAC]'
    c.pide(...tres((x) => x, 7))
    expect(c.p.carpeta).toMatchObject({ carpetas: 2, cambio: 'carpeta' })
    expect(c.p.tracks.every((t) => t.fuente === 'ana' && /Oktubre \[FLAC\]/.test(t.archivo ?? ''))).toBe(true)
    expect(avanceDeDisco(c.archivos(), 3)).toMatchObject({ pedidos: 3, va: 1, de: 3, porcentaje: 0, empezo: false })
    c.llega(107, 100); c.termina('01 - Fuegos de octubre.flac')
    expect(avanceDeDisco(c.archivos(), 3)).toMatchObject({ va: 2, de: 3 })
    // y de otra persona: se sabe que es otra
    c.usuario = 'beto'; c.falla('02 - Preso en mi ciudad.flac')
    c.pide(...tres((x) => x, 9))
    expect(c.p.carpeta).toMatchObject({ carpetas: 3, cambio: 'persona' })
  })

  it('una lista común no cambia: ahí cada tema se sigue reconociendo por artista y título', () => {
    const p = new Progress([{ artist: 'A', title: 'T' }])
    p.stdout(ev('download_start', { artist: 'A', title: 'T', username: 'ana', filename: 'x\\uno.mp3', size: 10 }))
    p.stdout(ev('download_start', { artist: 'A', title: 'T', username: 'beto', filename: 'y\\otro.mp3', size: 11 }))
    expect(p.tracks).toHaveLength(1)
    expect(p.tracks[0]).toMatchObject({ fuente: 'beto', archivo: 'y\\otro.mp3' })
  })
})

describe('qué tema de la lista es cada archivo de la carpeta', () => {
  const oficial = [tema(1, 'Fuegos de octubre'), tema(2, 'Preso en mi ciudad'), tema(3, 'Música para pastillas'), tema(4, 'Semen-up'), tema(5, 'Ji ji ji')]
  const nombres = ['01 - Fuegos de octubre.flac', '02 - Preso en mi ciudad.flac', '03 - Música para pastillas.flac', '04 - Semen-up.flac', '05 - Ji ji ji.flac']

  it('con número de pista y la carpeta del otro adelante; en el orden de la lista aunque lleguen en otro orden', () => {
    const c = new Carpeta()
    c.pide(...nombres.map((f, i): [string, number] => [f, 100 * (i + 1)]))
    // la otra persona manda primero el 5, después el 4: el 5 ya bajó, el 4 está llegando, los demás esperan en su cola
    c.llega(500, 100); c.termina(nombres[4]); c.llega(400, 30)
    expect(c.archivos().map((a) => a.estado)).toEqual(['cola', 'cola', 'cola', 'bajando', 'bajado'])
    const v = temasVivos(oficial, c.archivos(), 'Los Redondos', 'Oktubre')
    expect(v.map((x) => [x.clave, x.estado])).toEqual([['los redondos|fuegos de octubre', 'cola'], ['los redondos|preso en mi ciudad', 'cola'], ['los redondos|música para pastillas', 'cola'], ['los redondos|semen-up', 'bajando'], ['los redondos|ji ji ji', 'faltaRevisar']])
    expect(v[3].archivo).toMatchObject({ percent: 30, bytes: 120, total: 400, fuente: 'ana' })
  })

  it('nombres con el artista y el disco adelante, «1-05», y el invitado que unos escriben y otros no', () => {
    const c = new Carpeta()
    const fs3: [string, number][] = [['Los Redondos - Oktubre - 01 - Fuegos de octubre.mp3', 100], ['1-02 Preso en mi ciudad.mp3', 101], ['05. Ji ji ji (feat. Alguien).mp3', 102]]
    c.pide(...fs3)
    for (const [f, s] of fs3) { c.llega(s, 100); c.termina(f) }
    expect(temasVivos(oficial, c.archivos(), 'Los Redondos', 'Oktubre').map((x) => x.clave)).toEqual(['los redondos|fuegos de octubre', 'los redondos|preso en mi ciudad', 'los redondos|ji ji ji'])
  })

  it('títulos repetidos: la versión «(Mono)» no le saca el lugar a la otra, y dos temas con el mismo título se llevan un archivo cada uno', () => {
    const disco = [tema(1, 'Taxman'), tema(2, 'Eleanor Rigby'), tema(3, 'Taxman (Mono)'), tema(4, 'Eleanor Rigby')].map((t) => ({ ...t, artist: 'The Beatles' }))
    const c = new Carpeta('The Beatles')
    c.pide(['01 - Taxman.flac', 302], ['02 - Eleanor Rigby.flac', 303], ['15 - Taxman (Mono).flac', 301], ['16 - Eleanor Rigby (Mono).flac', 304])
    // llega primero la mono: si se emparejara solo con lo que ya llegó, se quedaría con el lugar de «Taxman»
    c.llega(301, 100); c.termina('15 - Taxman (Mono).flac'); c.llega(303, 100); c.termina('02 - Eleanor Rigby.flac'); c.llega(304, 50)
    const v = temasVivos(disco, c.archivos(), 'The Beatles', 'Revolver')
    // «Taxman» espera (su archivo está en la cola); «Taxman (Mono)» ya bajó; los dos «Eleanor Rigby»: uno bajó y el otro está llegando
    expect(v.map((x) => [x.clave, x.estado])).toEqual([['the beatles|taxman', 'cola'], ['the beatles|eleanor rigby', 'faltaRevisar'], ['the beatles|taxman (mono)', 'faltaRevisar'], ['the beatles|eleanor rigby', 'bajando']])
    // en las filas de la pantalla, cada «Eleanor Rigby» se queda con el suyo, en el orden de la lista
    const s = enCarpeta({ id: 't', nombre: 'Revolver', folder: 'X:/r', log: [], temas: disco, vivos: v })
    expect(s.tracks.map((t) => `${t.title}: ${t.state}${t.faltaRevisar ? ' sin revisar' : ''}`)).toEqual(['Taxman: bajando', 'Eleanor Rigby: bajado sin revisar', 'Taxman (Mono): bajado sin revisar', 'Eleanor Rigby: bajando'])
  })

  it('lo que sobra no rompe nada: la tapa, el .cue y un bonus que no está en la lista', () => {
    const c = new Carpeta()
    const todo: [string, number][] = [['cover.jpg', 900], ['Oktubre.cue', 901], ['99 - Bonus en vivo.flac', 902], [nombres[0], 903]]
    c.pide(...todo)
    for (const [f, s] of todo) { c.llega(s, 100); c.termina(f) }
    // la tapa y el .cue no son archivos de audio: no cuentan para el avance ni son ningún tema
    expect(c.archivos().map((a) => a.nombre.split('/').pop())).toEqual(['99 - Bonus en vivo.flac', '01 - Fuegos de octubre.flac'])
    expect(temasVivos(oficial, c.archivos(), 'Los Redondos', 'Oktubre')).toEqual([expect.objectContaining({ clave: 'los redondos|fuegos de octubre', estado: 'faltaRevisar' })])
    expect(temasVivos(oficial, [], 'Los Redondos')).toEqual([])
    expect(temasVivos([], c.archivos(), 'Los Redondos')).toEqual([])
  })

  it('si sockseek no mandara el nombre del archivo, vale el título con que lo cuenta (y un aviso anterior al pedido no es otra carpeta)', () => {
    const p = new Progress([])
    p.carpeta = new ArchivosCarpeta()
    p.stdout(ev('track_state', { artist: 'Los Redondos', title: 'Ji ji ji', activityPhase: 'Searching' }))
    for (const size of [77, 78]) p.stdout(ev('download_start', { artist: 'Los Redondos', title: 'Ji ji ji', username: 'ana', size, extension: 'flac' })) // pedido dos veces
    p.stdout(ev('download_progress', { bytesTransferred: 7, totalBytes: 78, percent: 9 }))
    expect(p.tracks).toHaveLength(1)
    expect(p.carpeta.carpetas).toBe(1)
    expect(temasVivos(oficial, archivosDeCarpeta(p.tracks), 'Los Redondos').map((x) => [x.clave, x.estado])).toEqual([['los redondos|ji ji ji', 'bajando']])
  })
})

describe('por qué archivo va y cuánto del disco entero', () => {
  it('por bytes (sockseek dice el peso de todos al empezar); el archivo que llega cuenta por su parte', () => {
    const c = new Carpeta()
    c.pide(['01 - a.flac', 200], ['02 - b.flac', 700], ['03 - c.flac', 100])
    c.llega(200, 100); c.termina('01 - a.flac'); c.llega(700, 50)
    expect(avanceDeDisco(c.archivos(), 3)).toEqual({ pedidos: 3, va: 2, de: 3, porcentaje: 55, aLaVez: 1, empezo: true }) // 200 + 350 de 1000
  })
  it('por cantidad si falta el peso de alguno o todavía no los nombró a todos', () => {
    const c = new Carpeta()
    c.pide(['01 - a.flac', 100], ['02 - b.flac', 800])
    c.llega(100, 100); c.termina('01 - a.flac'); c.llega(800, 50)
    expect(avanceDeDisco(c.archivos(), 4)).toEqual({ pedidos: 2, va: 2, de: 4, porcentaje: 37, aLaVez: 1, empezo: true }) // 1,5 de 4
  })
  it('llega a 100 recién cuando bajaron todos; con más archivos de audio que temas en la lista, cuentan los que hay', () => {
    const c = new Carpeta()
    c.pide(['01 - a.flac', 100], ['02 - b.flac', 101], ['03 - bonus.flac', 102])
    c.llega(100, 100); c.termina('01 - a.flac'); c.llega(101, 100); c.termina('02 - b.flac'); c.llega(102, 99.9)
    expect(avanceDeDisco(c.archivos(), 2)).toMatchObject({ va: 3, de: 3, porcentaje: 99 })
    c.termina('03 - bonus.flac')
    expect(avanceDeDisco(c.archivos(), 2)).toMatchObject({ va: 3, de: 3, porcentaje: 100, aLaVez: 0 })
  })
  it('sin saber cuántos archivos tiene la carpeta no se inventa un total; y sin nada llegado, todavía no empezó', () => {
    const c = new Carpeta()
    expect(avanceDeDisco(c.archivos(), 5)).toMatchObject({ empezo: false, porcentaje: 0 })
    c.pide(['01 - a.flac', 100])
    expect(avanceDeDisco(c.archivos(), null)).toEqual({ pedidos: 1, va: 1, de: null, porcentaje: null, aLaVez: 0, empezo: false }) // en la cola: no llegó ni un byte
    c.llega(100, 40)
    expect(avanceDeDisco(c.archivos(), null)).toEqual({ pedidos: 1, va: 1, de: null, porcentaje: null, aLaVez: 1, empezo: true })
  })
  it('la fase: mientras todos esperan dice cuántos pidió; una vez que empezó a llegar no vuelve a «en la cola» entre un archivo y el siguiente', () => {
    const c = new Carpeta()
    c.pide(['01 - a.flac', 100], ['02 - b.flac', 100 + 1], ['03 - c.flac', 100 + 2], ['cover.jpg', 9])
    expect(faseDeCorrida(c.p, 'Los Redondos', false, 3)).toEqual({ tipo: 'enCola', cola: null, archivos: 3 })
    c.llega(100, 100); c.termina('01 - a.flac')
    // terminó el primero y el segundo todavía no empezó a llegar: sigue «bajando», por el archivo 2
    expect(faseDeCorrida(c.p, 'Los Redondos', false, 3)).toEqual({ tipo: 'bajando', archivos: 0, porcentaje: 33, va: 2, de: 3 })
    // un disco de una lista común se pide «3 o más»: no se sabe el total, el porcentaje es solo del archivo que llega
    c.llega(101, 40)
    expect(faseDeCorrida(c.p, 'Los Redondos', false, '3+')).toEqual({ tipo: 'bajando', archivos: 1, porcentaje: 40, va: 2, de: null })
  })
})
