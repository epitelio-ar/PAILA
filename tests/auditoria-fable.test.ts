// Auditoría de uso del 09/12/2026 (docs/pruebas/auditoria-fable-2026-12-09.md): un test por cada cosa que confundía o andaba
// mal al recorrer PAILA con la biblioteca del autor. Lo que es lógica se prueba corriéndola; lo que es una conexión de la
// pantalla (un botón con su acción), leyendo el archivo, como tests/tocable.test.ts.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { conNotaDesde, libraryStats, queryTracks, type TableQuery } from '@paila/shared/tableview'
import type { FilaRevision, PendingChange, RevisionOrdenar, Track } from '@paila/shared/types'
import { idsDeOrdenar, vistosDeOrdenar } from '../apps/paila/ui/src/ordenarAplicar'
import { reglaArmada } from '../apps/paila/ui/src/ordenarRegla'
import { yaSumado } from '../apps/paila/ui/src/organizarSumado'
import { ocultosTildados, tildadosPrimero } from '../apps/paila/ui/src/ListaLarga'
import { tildesQueQuedan } from '../apps/paila/ui/src/tildesQueQuedan'
import { espacioEsDelControl } from '@paila/shared/teclas'
import { colaDelPedido } from '../apps/paila/ui/src/playerprefs'
import { pedirTapas, pestanaDe, tomarPestana } from '../apps/paila/ui/src/albumsPestana'
import { openDb } from '@paila/core/db'
import { Changes } from '@paila/core/changes'
import { porQueNoSeEscribe } from '@paila/core/no-se-escribe'
import os from 'node:os'
import path from 'node:path'

const src = (f: string) => fs.readFileSync(`apps/paila/ui/src/${f}`, 'utf8')

const tema = (id: number, extra: Partial<Track> = {}) =>
  ({ id, title: `Tema ${id}`, artist: 'Sumo', album: 'Llegando los monos', genre: 'Rock', year: '1986', rel: `Sumo/Tema ${id}.mp3`, kind: 'musica', grade: 'A', size: 1000, ext: 'mp3', flags: '', ...extra }) as unknown as Track

describe('lo que desapareció del disco no cuenta en cómo está tu música', () => {
  // En la biblioteca del autor, 105 temas de una carpeta que ya no existe sumaban al total del Inicio (3.162 contra 3.057 de
  // Estadísticas), a la cera, a «Calidad baja» y a los GB de la barra de abajo (70 GB contra 67,4 de Espacio).
  const temas = [tema(1), tema(2, { grade: 'F' }), tema(3, { grade: 'F', missing: '2026-11-01', size: 5000 }), tema(4, { grade: 'D', missing: '2026-11-01', flags: 'upscaled,silence_start', ext: 'wma' })]
  const s = libraryStats(temas)
  it('el total, las notas y el tamaño salen de lo que está', () => {
    expect(s.music.total).toBe(2)
    expect(s.music.byGrade).toEqual({ A: 1, F: 1 })
    expect(s.music.size).toBe(2000)
    expect(s.counts.musica.bytes).toBe(2000)
    expect(s.counts.todo.bytes).toBe(2000)
  })
  it('la tabla los sigue listando (marcados), pero el número de la colección es el de los que están: el mismo en Tu música, Inicio y Estadísticas', () => {
    // 3.150 en Tu música contra 3.045 en Inicio y Estadísticas, con los mismos 56,8 GB (recorrido del 11/12)
    expect(s.counts.musica).toEqual({ n: 2, bytes: 2000, faltan: 2 })
    expect(s.counts.todo).toEqual({ n: 2, bytes: 2000, faltan: 2 })
    expect(s.counts.musica.n).toBe(s.music.total)
    expect(src('Biblioteca.tsx')).toContain('cuenta.faltan ? T.yDesaparecidos(cuenta.faltan)')
  })
  it('cuentan solo como «Desaparecidos»: no como mala calidad, inflados, silencios ni formatos raros', () => {
    expect(s.music.problems.missing).toEqual({ count: 2, bytes: 6000 })
    expect(s.music.problems.low.count).toBe(1)
    expect(s.music.problems.upscaled.count).toBe(0)
    expect(s.music.problems.silence.count).toBe(0)
    expect(s.music.problems.rekordbox.count).toBe(0)
    expect(conNotaDesde(s, 'C').music.problems.low.count).toBe(1)
  })
  it('y el filtro de la tabla muestra los mismos que cuenta la tarjeta', () => {
    const q = (problem: TableQuery['problem'], desde?: TableQuery['desde']) => queryTracks(temas, { kind: 'todo', problem, query: '', plIds: null, sort: { key: 'order', dir: 1 }, desde }, false).map((t) => t.id)
    expect(q('low')).toEqual([2])
    expect(q('low', 'C')).toEqual([2])
    expect(q('missing')).toEqual([3, 4])
  })
})

describe('Ordenar: el botón «Aplicar N cambios» aplica esos N', () => {
  // Con volumen parejo, recortes o copias mejores esperando en la barra de arriba, «Aplicar 35 cambios» aplicaba todo (835): el
  // botón contaba lo de Ordenar y mandaba aplicar la lista entera.
  const fila = (id: number, on = true, error?: string): FilaRevision => ({ clave: `k${id}`, id, fileId: Math.abs(id), rel: 'x.mp3', campo: 'title', antes: 'a', despues: 'b', on, ...(error ? { error } : {}) })
  const rev = { grupos: { rep: [fila(-3), fila(-4, false)], nom: [fila(10), fila(11, true, 'cambió')], net: [fila(12)], tap: [], mov: [fila(-7)] } } as unknown as RevisionOrdenar
  it('manda solo lo tildado y sin error de sus grupos (lo mismo que cuenta el botón)', () => {
    expect(idsDeOrdenar(rev).sort((a, b) => a - b)).toEqual([-7, -3, 10, 12])
    // y cada uno va como se mostró (con su huella): core/lista-vista.ts saltea el que cambió por atrás
    expect(vistosDeOrdenar(rev).map((v) => v.id).sort((a, b) => a - b)).toEqual([-7, -3, 10, 12])
  })
  it('la pantalla aplica con esos renglones, y con «Borrar definitivo» pregunta antes', () => {
    const s = src('Ordenar.tsx')
    // apretado de verdad, con y sin la casilla: tests/ordenar-aplicar.test.tsx
    expect(s).toContain('onApply(...pedidoDeOrdenar(rev, borrar))')
    expect(s).toMatch(/<ConfirmarBoton deshacer="borrado"[^>]*onSi=\{\(\) => void aplicar\(\)\}/)
    expect(src('App.tsx')).toMatch(/const aplicar = \(vistos: Visto\[\], o\?: ApplyOptions\) => asResult\(\(\) => window\.paila\.applyChanges\(vistos, o\)\)[\s\S]*<Ordenar onApply=\{aplicar\}/)
  })
})

describe('Ordenar: la pregunta de las carpetas respeta la carpeta que ya tenés', () => {
  // La opción marcada «Así está hoy» (dice "casi nada cambia de lugar") salía siempre con la carpeta «Biblioteca»: a quien tenía
  // su música en «Artista/2000 - Disco/» directo en su carpeta, o adentro de una con otro nombre, le proponía mudar todo.
  const tildes = { numero: false, anio: true }
  it('usa la carpeta principal de la forma detectada (o ninguna, si la música está directo en la raíz)', () => {
    expect(reglaArmada('discos', tildes, { rule: '%artista%/%año% - %album%/%titulo%', dest: '' })).toEqual({ rule: '%artista%/%año% - %album%/%titulo%', dest: '' })
    expect(reglaArmada('discos', tildes, { rule: '%artista%/%año% - %album%/%titulo%', dest: 'Mis discos' }).dest).toBe('Mis discos')
    expect(reglaArmada('artistas', { numero: true, anio: true }, { rule: '%artista%/%año% - %album%/%titulo%', dest: 'Mis discos' })).toEqual({ rule: '%artista%/%n% - %titulo%', dest: 'Mis discos' })
  })
  it('al volver por «Cambiar», elegir una tarjeta no pisa lo que armaste (carpeta y «dejar los nombres como están»)', () => {
    const mia = { rule: '%genero%/%artista%/%titulo%', dest: 'Para pasar', soloCarpetas: true }
    expect(reglaArmada('discos', tildes, mia)).toMatchObject({ dest: 'Para pasar', soloCarpetas: true })
  })
  it('sin nada elegido ni detectado, la de fábrica: «Biblioteca»', () => {
    expect(reglaArmada('discos', tildes, null)).toEqual({ rule: '%artista%/%año% - %album%/%titulo%', dest: 'Biblioteca' })
  })
  it('la pantalla arma las tarjetas con esa regla y, si ya habías elegido, deja volver sin cambiar nada', () => {
    expect(src('OrdenarCarpetas.tsx')).toMatch(/const o = reglaArmada\(k, tildes, regla\)/)
    expect(src('Ordenar.tsx')).toMatch(/onVolver=\{rev\.carpetas !== null \? \(\) => setFase\('revision'\) : undefined\}/)
  })
})

describe('Organizar carpetas: «Ya está en lo que vas a aplicar» mira adónde va cada tema', () => {
  // Sumabas con una regla, cambiabas la regla (o venías de Ordenar, que usa la suya): en una biblioteca sin ordenar se mueven los
  // mismos N temas con cualquier regla, la pantalla decía «ya está» sobre la vista previa nueva y Aplicar movía con la vieja.
  const enLista = (fileId: number, after: string, error?: string) => ({ id: -fileId, fileId, rel: 'x', field: 'mover', before: 'x', after, ...(error ? { error } : {}) }) as PendingChange
  const lista = [enLista(1, 'Biblioteca/Sumo/Uno.mp3'), enLista(2, 'Biblioteca/Sumo/Dos.mp3'), { id: 9, fileId: 1, rel: 'x', field: 'title', before: 'a', after: 'b' } as PendingChange]
  it('los mismos temas a los mismos lugares: ya está', () => {
    expect(yaSumado(lista, [{ fileId: 2, to: 'Biblioteca/Sumo/Dos.mp3' }, { fileId: 1, to: 'Biblioteca/Sumo/Uno.mp3' }])).toBe(true)
  })
  it('la misma cantidad a otros lugares (otra regla): no está, se ofrece sumar', () => {
    expect(yaSumado(lista, [{ fileId: 1, to: 'Rock/Sumo/Uno.mp3' }, { fileId: 2, to: 'Rock/Sumo/Dos.mp3' }])).toBe(false)
  })
  it('otros temas, más, menos o ninguno: no está', () => {
    expect(yaSumado(lista, [{ fileId: 1, to: 'Biblioteca/Sumo/Uno.mp3' }, { fileId: 3, to: 'Biblioteca/Sumo/Dos.mp3' }])).toBe(false)
    expect(yaSumado(lista, [{ fileId: 1, to: 'Biblioteca/Sumo/Uno.mp3' }])).toBe(false)
    expect(yaSumado(lista, [])).toBe(false)
    expect(yaSumado([enLista(1, 'Biblioteca/Sumo/Uno.mp3', 'chocó')], [{ fileId: 1, to: 'Biblioteca/Sumo/Uno.mp3' }])).toBe(false)
  })
  it('la pantalla decide con eso', () => {
    expect(src('Organize.tsx')).toContain('const enLista = moverEnLista(pending, paraSumar)')
  })
})

describe('listas largas con casillas: lo tildado que no se ve, se dice y se puede ver', () => {
  // Espacio → «Lo que no es música» tildaba toda la basura (lo más chico) y mostraba solo los 400 archivos más grandes: el botón
  // mandaba a la papelera cientos de archivos que no estaban en pantalla. Lo mismo, con más de 400 filas, en Completar desde
  // internet, Géneros y Carpetas → Playlists («… y N más. Aplicá estos y volvé a entrar», pero entraban igual).
  const archivos = [{ rel: 'video.mp4', kind: 'video', size: 900 }, { rel: 'Thumbs.db', kind: 'basura', size: 1 }, { rel: 'disco.zip', kind: 'zip', size: 500 }, { rel: 'info.nfo', kind: 'basura', size: 2 }]
  it('lo que entra tildado va primero, en el orden de siempre', () => {
    expect(tildadosPrimero(archivos, (f) => f.kind === 'basura').map((f) => f.rel)).toEqual(['Thumbs.db', 'info.nfo', 'video.mp4', 'disco.zip'])
  })
  it('cuenta lo tildado que queda después del tope', () => {
    const tildado = (f: { kind: string }) => f.kind === 'basura'
    expect(ocultosTildados(archivos, 1, tildado)).toBe(2)
    expect(ocultosTildados(tildadosPrimero(archivos, tildado), 2, tildado)).toBe(0)
    expect(ocultosTildados(archivos, 10, tildado)).toBe(0)
  })
  it('las cuatro pantallas usan el «Ver más» con esa cuenta, sin el tope fijo de 400', () => {
    for (const f of ['Space.tsx', 'DiscoAnioPista.tsx', 'Genres.tsx', 'FolderPlaylists.tsx']) {
      expect(src(f), f).toMatch(/<Mas total=\{[^}]+\} tildados=\{ocultosTildados\(/)
      expect(src(f), f).not.toMatch(/\.slice\(0, 400\)\.map\(\(([pf])\) =>/)
    }
    expect(src('Space.tsx')).toMatch(/tildadosPrimero\(\[\.\.\.\(junk\?\.files \?\? \[\]\)\]\.sort/)
  })
})

describe('lo que se muestra de una cosa no se queda con lo de la anterior', () => {
  it('playlist inteligente: al pasar a otra, las cajas de reglas son las de esa (antes se guardaban las de la anterior en la nueva)', () => {
    // las cajas usan defaultValue: sin `key`, React reusa las de la playlist anterior y onBlur guarda ese texto en la que abriste
    expect(src('PaginaPlaylist.tsx')).toMatch(/defaultValue=\{r\.text \?\? ''\}/)
    expect(src('Biblioteca.tsx')).toMatch(/<PaginaPlaylist key=\{node\.id[ }]/)
  })
  it('Tracklist: al elegir otro set, ▶ carga el audio de ese set (antes sonaba el anterior)', () => {
    const s = src('Tracklist.tsx')
    expect(s).toMatch(/stop\(\); soltarAudio\(audio\.current\); if \(id != null\)/)
    expect(s).toMatch(/a\.removeAttribute\('src'\); a\.load\(\)/)
    expect(s).toMatch(/if \(!a\.getAttribute\('src'\)\) a\.src = await window\.paila\.audioUrl\(id\)/)
  })
})

describe('las pantallas se enteran de lo que pasa en la barra de arriba', () => {
  it('«Descartar todo» y «Sacarlos» avisan a las pantallas que proponen (Arreglar nombres quedaba en «0 cambios», Ordenar con la lista vieja)', () => {
    const h = fs.readFileSync('apps/paila/ui/src/hooks/useChanges.ts', 'utf8')
    expect(h).toMatch(/const descartar = useCallback\(async \(vistos: Visto\[\]\) => \{\n\s+const r = await window\.paila\.discardChanges\(vistos\)\n\s+setPending\(r\.pendientes\); window\.dispatchEvent\(new Event\(CAMBIOS\)\)/)
    expect(src('App.tsx')).toMatch(/onDiscard=\{descartar\}/)
  })
  it('la Papelera y el Historial abiertos se ponen al día cuando se aplica o se deshace algo', () => {
    expect(src('Cleanup.tsx')).toMatch(/useAlCambiarCambios\(\(\) => \{ void load\(\) \}\)/)
    expect(src('History.tsx')).toMatch(/useAlCambiarCambios\(\(\) => \{ void load\(\) \}\)/)
  })
  it('deshacer un reemplazo desde la Papelera avisa cuánto ocupa ahora (barra lateral e Inicio)', () => {
    expect(src('Cleanup.tsx')).toMatch(/setRes\(\{ hechos: ok === 1[^\n]+\n\s+onChanged\(\); await load\(\); papeleraCambio\(\)/)
  })
})

describe('Papelera: lo que parece tocable hace algo', () => {
  it('«… y N más» de una tanda es un botón que muestra el resto (era un renglón con la manito que no hacía nada)', () => {
    const s = src('Cleanup.tsx')
    expect(s).not.toMatch(/className="muted small box-row"/)
    expect(s).toMatch(/<button className="link small" onClick=\{\(\) => setAbiertas\(/)
    expect(s).toMatch(/slice\(0, abiertas\.has\(b\.batchId\) \? TOPE_TANDA : 8\)/)
  })
  it('si no se puede leer la papelera, lo dice', () => {
    expect(src('Cleanup.tsx')).toMatch(/setBackups\(await window\.paila\.backupsTrashed\(\)\)\s*\n\s*\} catch \(e\) \{ setMsg\(clean\(e\)\) \}/)
  })
})

describe('Duplicados → Versiones: «es la misma» queda en su grupo', () => {
  it('lo tildado se guarda por archivo, en la base, no por su lugar en la lista (al recargar se corría al grupo siguiente)', () => {
    const s = src('Duplicates.tsx')
    // nada de lo elegido vive en la pantalla: sale de la base (tests/repetidos-dicho.test.ts) y cada clic se guarda ahí
    expect(s).toMatch(/eleccionDe\(groups \?\? \[\]\)/)
    expect(s).toMatch(/window\.paila\.repetidosDecir\(cosas\)/)
    expect(s).not.toMatch(/setKeep|setSkip|setSobran/)
    // la cuenta se mudó a duplicadosElegir.ts (`planDeDuplicados`), para poder probarla sin dibujar la pantalla
    expect(fs.readFileSync('apps/paila/ui/src/duplicadosElegir.ts', 'utf8')).toMatch(/for \(const v of g\.van\)/)
    expect(s).not.toMatch(/sobran\.get\(i\)|t\.set\(i, sobranAlElegir/)
    expect(s).toMatch(/sobran\.get\(claveGrupo\(g\)\)/)
  })
})

describe('Ordenar → Para decidir: «Quedarme con este» dice qué pasa con el otro', () => {
  it('las cartas y el botón avisan que el otro va a la papelera', async () => {
    const { T } = await import('../apps/paila/ui/src/OrdenarGrupos.textos')
    for (const t of [T.quedarmeTip, T.choqueDice, T.paresDice]) expect(String(t)).toMatch(/papelera|trash/)
    // los tres botones «Quedarme con este» llevan la ayuda: dos fijos (el choque) y el de la carta de repetidos, que con tres o más archivos dice «los demás»
    expect(String(T.quedarmeVarios)).toMatch(/papelera|trash/)
    expect(src('OrdenarDecidir.tsx').match(/title=\{T\.quedarmeTip\}/g)).toHaveLength(2)
    expect(src('OrdenarDecidir.tsx').match(/title=\{c\.items\.length > 2 \? T\.quedarmeVarios : T\.quedarmeTip\}/g)).toHaveLength(1)
  })
  it('en un choque sin saber con cuál choca, no se ofrece quedarse con uno (no habría a quién sacar)', () => {
    expect(src('OrdenarDecidir.tsx')).toMatch(/<Tema rel=\{c\.rel\} id=\{c\.fileId\} onPlay=\{onPlay\}>\{c\.conId != null && <Boton/)
  })
})

describe('Arreglar nombres: lo que destildaste sigue destildado', () => {
  // Destildabas «Sacar el número de adelante», sumabas lo demás, y la pantalla (que se vuelve a mirar sola cuando cambia la lista de
  // arriba) te lo volvía a tildar; y el «Listo: N cambios» se borraba en el acto.
  it('al volver a mirar: lo destildado queda así, lo que seguía tildado también, y lo nuevo entra tildado', () => {
    expect([...tildesQueQuedan(['a', 'b', 'c'], null, new Set())]).toEqual(['a', 'b', 'c']) // la primera vez, todo
    expect([...tildesQueQuedan(['a', 'b', 'c'], new Set(['a', 'b']), new Set(['a']))]).toEqual(['a', 'c'])
    expect([...tildesQueQuedan(['b'], new Set(['a', 'b']), new Set(['a']))]).toEqual([])
  })
  it('la pantalla lo usa para los pasos y los sets, y la vuelta sola no borra el mensaje', () => {
    const s = src('Tidy.tsx')
    expect(s).toMatch(/setPicked\(tildesQueQuedan\(pasos, visto\.current\?\.pasos \?\? null, tildes\.current\.picked\)\)/)
    expect(s).toMatch(/setSetsPicked\(tildesQueQuedan\(sets,/)
    expect(s).toMatch(/useAlCambiarCambios\(\(\) => \{ if \(r\) void analyze\(r\.rules, true\) \}\)/)
    expect(s).toMatch(/setBusy\(true\); if \(!callado\) setMsg\(null\)/)
  })
})

describe('la barra espaciadora: del control al que llegaste con Tab, o del reproductor', () => {
  const el = (css: string[], conTeclado: boolean) => ({ tagName: 'X', matches: (q: string) => (q === ':focus-visible' ? conTeclado : q.split(',').some((p) => css.includes(p.trim()))) }) as unknown as Element
  it('con el foco puesto por el teclado en un botón, una casilla o un renglón que se abre: es del control', () => {
    expect(espacioEsDelControl(el(['button'], true))).toBe(true)
    expect(espacioEsDelControl(el(['input[type=checkbox]'], true))).toBe(true)
    expect(espacioEsDelControl(el(['[role=button]'], true))).toBe(true)
  })
  it('después de un clic del mouse en un botón, o en la tabla de temas: play/pausa, como siempre', () => {
    expect(espacioEsDelControl(el(['button'], false))).toBe(false)
    expect(espacioEsDelControl(el(['div'], true))).toBe(false) // la tabla (un div con foco) no se queda con el Espacio
    expect(espacioEsDelControl(null)).toBe(false)
  })
  it('el reproductor pregunta antes de quedarse con la tecla', () => {
    expect(src('playerTeclas.ts')).toMatch(/if \(e\.code === 'Space' && !ctrl && !e\.altKey\) \{ if \(espacioEsDelControl\(e\.target\)\) return; act\(/)
  })
})

describe('editar a mano un tag de un archivo al que no se le escriben', () => {
  it('se dice por qué, en vez de volver el campo a lo de antes sin avisar', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-aud-'))
    const db = openDb(path.join(dir, 'paila.db'))
    try {
      db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
      const id = Number(db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, title) VALUES (1, 'bajado.webm', 1, 1, 'musica', 'webm', 'Viejo')").run().lastInsertRowid)
      const ch = new Changes(db, () => null, 'ffmpeg')
      expect(ch.stage([id], 'title', 'Nuevo', 'mano')).toMatchObject({ staged: 0, skipped: 1 })
      expect(porQueNoSeEscribe(db, () => null, id, 'title')).toMatch(/\.webm/)
      expect(porQueNoSeEscribe(db, () => null, id, 'filename')).toBeNull() // cambiarle el nombre al archivo sí se puede
    } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }) }
    expect(fs.readFileSync('apps/paila/electron/ipc/tags.ts', 'utf8')).toMatch(/if \(!r\.staged && !r\.held && r\.skipped\) \{ const no = ids\.map\(\(id\) => porQueNoSeEscribe\(lib\.db, .+\.find\(Boolean\); if \(no\) throw new Error\(no\) \}/)
    expect(fs.readFileSync('apps/paila/ui/src/hooks/useChanges.ts', 'utf8')).toMatch(/try \{ setPending\(await window\.paila\.stageChange\(ids, field, value\)\) \} catch \(e\) \{ toast\(/)
  })
})

describe('«Escuchar» una playlist o un disco suena la lista entera', () => {
  // Con «Seguir con: Solo este tema» sonaba un tema y paraba (con «El disco», el disco del primer tema), y el reproductor decía
  // «desde la playlist X».
  const segun = async () => [7] // lo que daría «Seguir con: Solo este tema»
  it('el pedido de escuchar todo no depende de «Seguir con»; tocar un tema de la tabla, sí', async () => {
    expect(await colaDelPedido({ kind: 'play', id: 7, ids: [7, 8, 9], at: 1, todo: true }, segun)).toEqual([7, 8, 9])
    expect(await colaDelPedido({ kind: 'play', id: 7, ids: [7, 8, 9], at: 1 }, segun)).toEqual([7])
    expect(await colaDelPedido({ kind: 'play', id: 7, at: 1, todo: true }, segun)).toEqual([7])
  })
  it('los tres «Escuchar» lo piden así, y una playlist vacía lo dice en vez de no hacer nada', () => {
    const s = src('App.tsx')
    expect((s + src('hooks/useReproducir.ts')).match(/at: Date\.now\(\), todo: true \}\)/g)).toHaveLength(3)
    expect(s.match(/else toast\(T\.playlistVacia\(/g)).toHaveLength(1)
    // el del Inicio y el de la playlist abierta son la misma función, no dos copias
    expect(s).toMatch(/onPlayPlaylist=\{playPlaylist\}\s+onPlayAlbum/)
    expect(s).toContain('onPlay={playId} onPlayPlaylist={playPlaylist}')
    expect(src('Biblioteca.tsx')).toContain('onPlay={() => onPlayPlaylist(node.id)}')
    expect(src('Player.tsx')).toMatch(/await colaDelPedido\(request, \(\) => itemsFor\(readFollow\(\), request\.id, request\.ids \?\? \[\]\)\)/)
  })
})

describe('Sonido → lo que llegó', () => {
  it('«Pasar a tu Música» muestra qué pasó (cuántos entraron y cuáles no), igual que en la Bandeja', () => {
    const s = src('Sonido.tsx')
    expect(s).toMatch(/<InboxAddModal [^\n]*onDone=\{hecho\} \/>/)
    expect(s).toMatch(/const hecho = \(x: ResultadoTanda\) => \{ setVentana\(null\); setRes\(x\); void cargar\(\) \}/)
    expect(s).toMatch(/\{res && <Resultado r=\{res\} onCerrar=\{\(\) => setRes\(null\)\} \/>\}/)
  })
  it('«N no sirvieron o hay que mirarlos» cuenta todos, no los 12 que se muestran', () => {
    const ipc = fs.readFileSync('apps/paila/electron/ipc/sonido.ts', 'utf8')
    expect(ipc).toMatch(/otros: otros\.slice\(0, 12\)\.map\(llegada\), otrosN: otros\.length,/)
    // cada decisión con su número, el de la Bandeja (shared/llegadas.ts); el total, si no vienen
    expect(src('Sonido.tsx')).toMatch(/<summary>\{\[l\.noSirven && T\.noSirven\(l\.noSirven\), .*T\.otros\(l\.otrosN\)\}<\/summary>/)
  })
})

describe('ventanas que no se quedan con lo viejo', () => {
  it('Reemplazar: si el archivo elegido no se pudo comparar, queda el botón para elegir otro', () => {
    expect(src('Replace.tsx')).toMatch(/\{\(!file \|\| \(!!err && !cmp\)\) && !busy && <Boton onClick=\{\(\) => pick\(\)\}>\{file \? T\.otro : T\.elegir\}<\/Boton>\}/)
  })
  it('Traer una lista: soltar otra lista con la vista previa abierta muestra la nueva (mostraba la primera)', () => {
    expect(src('Requests.tsx')).toMatch(/useEffect\(\(\) => \{ setItems\(data\.items\) \}, \[data\.items\]\)/)
  })
})

describe('«Tapas» del Inicio abre la pestaña de las tapas', () => {
  it('la pestaña pedida se toma una sola vez; el resto abre como siempre', () => {
    expect(tomarPestana()).toBeNull()
    expect(pestanaDe('tapas')).toBe('tapas')
    expect(pestanaDe('covers')).toBe('tapas') // el cartelito «Buscando tapas»
    expect(pestanaDe('carpetas')).toBeNull()
    pedirTapas()
    expect(tomarPestana()).toBe('tapas')
    expect(tomarPestana()).toBeNull()
  })
  it('el Inicio la pide y la pantalla la toma al abrir', () => {
    expect(src('Estado.tsx')).toMatch(/const ir = \(r: Renglon\) => \{ if \(pestanaDe\(r\.clave\) === 'tapas'\) pedirTapas\(\); onGo\(r\.page\) \}/)
    expect(src('Estado.tsx')).not.toMatch(/onGo\((r|sig)\.page\)\}/)
    expect(src('Albums.tsx')).toMatch(/useState<Tab>\(\(\) => tomarPestana\(\) \?\? 'tapas'\)/)
  })
})
