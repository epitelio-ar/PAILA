// Auditoría de uso del 09/12/2026, segunda parte (la primera: tests/auditoria-fable.test.ts; el informe:
// docs/pruebas/auditoria-fable-2026-12-09.md). Un test por cada cosa que confundía o andaba mal.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SOLAPAS } from '../apps/paila/ui/src/marco'

const src = (f: string) => fs.readFileSync(`apps/paila/ui/src/${f}`, 'utf8')

describe('campos y botones que hacen lo que parece', () => {
  it('Rangos de BPM: en las palabras de un estilo se puede escribir una coma o un espacio (el campo se rearmaba en cada tecla)', () => {
    const s = src('BpmRanges.tsx')
    expect(s).not.toMatch(/<input value=\{s\.words\.join\(', '\)\}/)
    expect(s).toMatch(/<input value=\{txt\} onChange=\{\(e\) => \{ setTxt\(e\.target\.value\); onChange\(palabrasDe\(e\.target\.value\)\) \}\}/)
  })
  it('Programas de DJ: «Crear una playlist» avisa donde se ve y no crea otra igual en cada clic', () => {
    expect(src('Rekordbox.tsx')).toMatch(/toast\(T\.listoPlaylist\(k\)\)/)
    expect(fs.readFileSync('apps/paila/electron/ipc/dj.ts', 'utf8')).toMatch(/playlists\.ponerEn\(T\.revisarCompat\(/)
  })
})

describe('textos chicos que quedaban mal', () => {
  it('con una sola: «falta 1 búsqueda» (decía «faltan 1 búsquedas»)', () => {
    // desde el 13/12 (D189) ninguna de las tres dice «faltan N búsquedas» en un renglón suelto: si vuelve, con el singular
    for (const f of ['DiscoAnioPista.tsx', 'Genres.tsx', 'OfficialNames.tsx']) if (/`faltan \$\{k\} búsquedas`/.test(src(f))) expect(src(f), f).toMatch(/k === '1' \? 'falta 1 búsqueda' : `faltan \$\{k\} búsquedas`/)
  })
  it('Organizar carpetas: el resumen concuerda con 1 («1 tema se mueve»)', () => {
    expect(src('Organize.tsx')).toMatch(/a === '1' \? 'tema se mueve' : 'temas se mueven'/)
    expect(src('Organize.tsx')).toMatch(/a === '1' \? 'tema cambia' : 'temas cambian'/)
  })
  it('Espacio: la unidad del avance sale en el idioma elegido', () => {
    expect(src('Space.tsx')).not.toMatch(/unit="archivos"/)
  })
  it('Silencios: 239,6 segundos son «4:00», no «3:60»', () => {
    const m = src('Silencios.tsx').match(/const mmss = (\(x: number\) => \{[^\n]+\}) \/\//)!
    const mmss = new Function(`return ${m[1].replace('(x: number)', '(x)')}`)() as (x: number) => string
    expect(mmss(239.6)).toBe('4:00')
    expect(mmss(59.4)).toBe('0:59')
    expect(mmss(125)).toBe('2:05')
  })
})

describe('todo proceso largo que se puede cortar tiene su Cancelar', () => {
  // el proceso principal ya aceptaba cancelarlos (jobs:cancel); faltaba el botón en la pantalla
  const casos: [string, string][] = [['Tracklist.tsx', 'tracklist'], ['Comprimidos.tsx', 'comprimidos'], ['Comprimidos.tsx', 'comprimidos-sacar'], ['Servidor.tsx', 'carry-server'], ['SepararVoz.tsx', 'separar-modelo']]
  it.each(casos)('%s: el trabajo «%s»', (archivo, trabajo) => {
    expect(src(archivo)).toContain(`<CancelarTrabajo job={`)
    expect(src(archivo)).toContain(`tipo="${trabajo}" />`)
  })
  it('el botón pide cancelar ese trabajo y se apaga mientras corta', () => {
    expect(src('jobs.tsx')).toMatch(/disabled=\{job\.cancelling\} onClick=\{\(\) => void window\.paila\.cancelJob\(tipo\)\}/)
  })
})

describe('segunda pasada (09/12, tarde)', () => {
  it('«Volver» de la ficha y de Escuchando lleva a la pantalla de antes: pasar de una a la otra no la pisa (iba y venía entre las dos)', async () => {
    const { antesDe } = await import('../apps/paila/ui/src/nav')
    let antes = antesDe('home', 'library', 'escuchando') // de Tu música a Escuchando
    expect(antes).toBe('library')
    antes = antesDe(antes, 'escuchando', 'ficha') // de ahí a la ficha del tema
    expect(antes).toBe('library')
    antes = antesDe(antes, 'ficha', 'escuchando') // y de vuelta
    expect(antes).toBe('library')
    expect(antesDe(antes, 'escuchando', 'tidy')).toBe('library') // ir a otra pantalla no cambia adónde vuelve la próxima vez…
    expect(antesDe('library', 'tidy', 'ficha')).toBe('tidy') // …hasta que entrás de nuevo desde otro lado
    expect(src('App.tsx')).toContain('setBefore(antesDe(before, page, p))')
  })
  it('«Buscar mejor copia con NAPIA»: si ninguno se puede buscar lo dice (el botón no hacía nada a la vista)', async () => {
    const { avisoMejorar } = await import('../apps/paila/ui/src/napiaMejorar')
    expect(avisoMejorar(0)).toMatch(/Ninguno de estos temas se puede buscar/)
    expect(avisoMejorar(3)).toBeNull()
    for (const f of ['Detail.tsx', 'BarraTemas.tsx']) expect(src(f)).not.toContain('window.paila.mejorarConNapia')
  })
  it('Ctrl+K encuentra «Tu música» (no estaba en ninguna lista del menú)', () => {
    expect(src('comandos.ts')).toMatch(/SOLAPAS\.filter\(\(x\) => x\.id === 'musica'[^\n]*label: x\.label[^\n]*onPage\(paginaDe\(x\.id\)\)/)
    expect(SOLAPAS.find((x) => x.id === 'musica')!.label).toBe('Tu música')
  })
  it('Mudanza: cerrar «Elegir otra carpeta» sin elegir deja la que ya había encontrado', () => {
    expect(src('Mudanza.tsx')).toMatch(/if \(e\) x\[rootId\] = e; else if \(antes && antes !== 'buscando'\) x\[rootId\] = antes; else delete x\[rootId\]/)
  })
  it('agregar a una playlist: «Se agregó 1 tema», y si ya estaban todos lo dice en vez de «Se agregaron 0 temas»', () => {
    const s = src('hooks/usePlaylists.ts')
    expect(s).toContain("${n === 1 ? 'Se agregó' : 'Se agregaron'}")
    expect(s).toContain('No se agregó nada a')
  })
})

describe('lo destildado sigue destildado al salir y volver', () => {
  it('Silencios: lo que destildaste no vuelve tildado al reabrir la pantalla ni al volver a buscar', () => {
    const s = src('Silencios.tsx')
    expect(s).toMatch(/^const fuera = new Set<number>\(\)$/m)
    expect(s).toContain('.filter((id) => !fuera.has(id))')
    expect(s).toContain('if (chosen.has(i.fileId)) fuera.delete(i.fileId); else fuera.add(i.fileId)')
  })
  it('Tapas: los discos destildados quedan así', () => {
    const s = src('AlbumsCovers.tsx')
    expect(s).toContain('useState<Set<string>>(() => new Set(saltadas))')
    expect(s).toContain('saltadas.clear(); for (const k of skip) saltadas.add(k)')
  })
})

describe('pedidos de afuera y filtros que no quedan pegados', () => {
  it('una lista soltada se abre una vez: volver a la pantalla no reabre la misma vista previa', async () => {
    const { pedidoNuevo } = await import('../apps/paila/ui/src/pedidoNuevo')
    expect(pedidoNuevo('lista', 100)).toBe(true)
    expect(pedidoNuevo('lista', 100)).toBe(false) // la misma, al volver a la pantalla
    expect(pedidoNuevo('lista', 101)).toBe(true) // otra lista soltada después
    expect(pedidoNuevo('rastro', 100)).toBe(true) // cada tipo de pedido lleva su cuenta
    expect(pedidoNuevo('lista', null)).toBe(false)
    expect(src('Requests.tsx')).toContain("if (openPath && pedidoNuevo('lista', openPath.at))")
    expect(src('TraerRekordbox.tsx')).toContain("if (openXml && pedidoNuevo('xml', openXml.at))")
    expect(src('RastroBajadas.tsx')).toContain("if (!pedido || !pedidoNuevo('rastro', pedido.at)) return")
  })
  it('un filtro que se quedó sin nada se saca solo (Traer una lista y Discos completos)', () => {
    expect(src('Requests.tsx')).toContain('useEffect(() => { if (filter && !counts[filter]) setFilter(null) }, [counts, filter])')
    expect(src('AlbumsComplete.tsx')).toContain("if (sum && filter !== 'todos' && !counts[filter]) setFilter('todos')")
  })
  it('Tapas: solo las tarjetas con tapa nueva para poner se tildan y tienen manito (una ya puesta salía tildada)', () => {
    const s = src('AlbumsCovers.tsx')
    expect(s).toContain('const nueva = esNueva(p)')
    expect(s).toContain('export const esNueva = (p: CoverProposal): boolean => !!p.proposed && !p.puesta && (!p.staged || !!p.sinElegir)')
    expect(s).toContain("style={nueva ? undefined : { cursor: 'default' }}")
    expect(s).toMatch(/\{nueva\n\s+\? <div className="small muted">\n\s+<input type="checkbox"/)
  })
})

describe('playlists, tabla y teclado', () => {
  it('↑/↓ en una playlist ordenada por una columna: la tabla vuelve al orden de la playlist, para que el cambio se vea', () => {
    const s = src('Biblioteca.tsx')
    expect(s).toMatch(/moveInPlaylist\(node\.id, selected, plIds\.indexOf\(selected\) \+ dir\); await enOrden\(node\.id\)/)
    expect(s).toContain("const enOrden = async (id: number) => { setPlIds(await window.paila.playlistTracks(id)); setSort({ key: 'order', dir: 1 }) }")
  })
  it('crear una carpeta de playlists no abre una tabla vacía', () => {
    const s = src('App.tsx')
    expect(s).toContain("if (mia && mia.kind !== 'folder' && parentId == null) openPlaylist(mia.id)")
    expect(s).toContain('onCreate={crearPlaylist}') // desde la pantalla Playlists, adentro de una carpeta, se queda ahí
  })
  it('la pantalla Playlists dice cómo agregar temas de verdad (pedía soltarlos en una pantalla donde no hay temas)', () => {
    const s = src('PlaylistsPage.tsx')
    expect(s).not.toContain('Soltá temas de «Tu música» sobre una playlist')
    expect(s).toContain('arrastralos hasta «Playlists», a la izquierda, y soltalos en su nombre')
  })
  it('con un filtro de problema, el encabezado cuenta lo que se ve (mostraba el total de la colección)', () => {
    expect(src('Biblioteca.tsx')).toMatch(/const algunos = query \|\| filtro \? <>\{T\.soloN\(rows\.ids\.length, query, filtro\?\.label/)
    expect(src('Biblioteca.tsx')).toContain('sub={algunos ?? (cuenta ? T.temasPeso(')
  })
  it('tabla cómoda: tocar el artista edita el artista (editaba el título)', () => {
    const s = src('TrackTable.tsx')
    expect(src('columnasTabla.tsx')).toContain('<div className="t2" data-col="artist">')
    expect(s).toContain("c === TEMA && editing.key === 'artist' ? CELL_FIELD.artist")
    expect(s).toContain('onEdit?.(t.id, ef[0], v.trim() || null)')
  })
  it('Esc cierra la ficha del costado, salvo con una ventana abierta o escribiendo; y con Ctrl+K abierto no saca de Escuchando', () => {
    const s = src('hooks/useSelection.ts')
    expect(s).toContain("e.key !== 'Escape' || e.defaultPrevented || !document.querySelector('aside.detail') || document.querySelector('.modal-back, .menu-tema, .player-pop, .pl-menu')")
    expect(s).toContain('if (juntos.current) setEditando(null); else setSelected(null)')
    expect(src('playerTeclas.ts')).toContain("const otroSeLlevaEsc = () => !!document.querySelector('.modal-back, .menu-tema')")
    expect(src('playerTeclas.ts')).toContain('else if (expanded) onExpand?.(false)')
  })
})

describe('trabajos largos que no se pierden de vista', () => {
  it('Llevar → servidor: si te fuiste y volviste mientras revisaba, el resultado llega a la pantalla abierta (se perdía)', () => {
    const s = src('Servidor.tsx')
    expect(s).toContain('last = r; avisar?.(r)')
    expect(s).toContain('useEffect(() => { avisar = setRes; return () => { avisar = null } }, [])')
  })
  it('bajar el modelo de estilos muestra el avance, se puede cancelar y el cartelito de trabajo lleva a su pantalla', async () => {
    const s = src('EnergiaMarcas.tsx')
    expect(s).toContain("const bajando = useJob('estilo-modelo')")
    expect(s).toContain('<CancelarTrabajo job={bajando} tipo="estilo-modelo" />')
    expect(s).toContain('disabled={!!bajando?.running} loading={!!bajando?.running}')
    const { PAGINA_DE_TRABAJO } = await import('../apps/paila/ui/src/nav')
    expect(PAGINA_DE_TRABAJO['estilo-modelo']).toBe('setbuilder')
  })
})

describe('errores que se dicen, y en el idioma de la app', () => {
  it('Estadísticas, Registro y Configuración: si la carga falla lo dicen (quedaban vacías y calladas)', () => {
    expect(src('toast.tsx')).toContain("export const avisarError = (e: unknown) => toast(")
    expect(src('Stats.tsx')).toContain('collectionStats().then(setS).catch(avisarError)')
    expect(src('RegistroOps.tsx')).toContain('advOpLog().then(setR).catch(avisarError)')
    expect(src('Settings.tsx')).toContain('dictList().then(setList).catch(avisarError)')
    expect(src('Settings.tsx')).toContain('onlineKeys().then(setSt).catch(avisarError)')
  })
  it('los errores de «Para decidir» salen en el idioma de la app, y el motivo «Duplicados» de la papelera también', () => {
    const core = fs.readFileSync('packages/core/revision-armar.ts', 'utf8')
    expect(core).not.toMatch(/throw new Error\('/)
    for (const t of ['T.noSeSabe', 'T.conCual', 'T.faltan', 'T.yaNo']) expect(core).toContain(`throw new Error(${t})`)
    expect(core).toMatch(/noSeSabe: \{ es: 'No se sabe cuál se queda', en: "Can't tell which one stays" \}/)
    // lo traduce @paila/shared/motivo-papelera (qué dice en cada idioma: tests/textos-guardados-idioma.test.ts)
    expect(src('Cleanup.tsx')).toContain('{motivoDePapelera(b.reason)')
  })
})

describe('carpetas: una sola regla para el Inicio, Ordenar y Organizar (el autor, 09/12)', () => {
  const guardada = { regla: { rule: '%artista%/%titulo%', dest: 'Mi música' }, reglaGuardada: true }
  const ventana = { rule: '%artista%/%año% - %album%/%n% - %titulo%', dest: 'Biblioteca' }
  it('Organizar arranca con la regla guardada, no con la que recordaba la ventana', async () => {
    const { reglaInicial, esOtraRegla } = await import('../apps/paila/ui/src/organizarRegla')
    expect(reglaInicial(guardada, ventana)).toEqual({ rule: '%artista%/%titulo%', dest: 'Mi música', soloCarpetas: false })
    expect(reglaInicial({ ...guardada, reglaGuardada: false }, ventana)).toEqual(ventana) // nunca guardó una: la de la ventana
    expect(reglaInicial(null, ventana)).toEqual(ventana)
    // si cambiás la regla en pantalla, se avisa que el Inicio y Ordenar siguen con la anterior hasta sumarla
    expect(esOtraRegla(guardada, { rule: '%artista%/%titulo%', dest: 'Mi música' })).toBe(false)
    expect(esOtraRegla(guardada, { rule: '%artista%/%titulo%', dest: 'Mi música', soloCarpetas: true })).toBe(true)
    expect(esOtraRegla(guardada, ventana)).toBe(true)
    expect(esOtraRegla({ ...guardada, reglaGuardada: false }, ventana)).toBe(false)
    expect(src('Organize.tsx')).toContain('useState(() => reglaInicial(estado, ultimoOrden()).rule)')
  })
  it('las tres cuentan sobre el mismo plan: con lo que está para aplicar y sin los «¿son el mismo?» sin contestar', () => {
    const core = (f: string) => fs.readFileSync(`packages/core/${f}`, 'utf8')
    const ipc = (f: string) => fs.readFileSync(`apps/paila/electron/ipc/${f}`, 'utf8')
    // el Inicio, la vista previa de Carpetas y lo que suma su botón: el mismo plan (core/carpetas-cuenta.ts, tests/carpetas-una-cuenta.test.tsx)
    expect(core('estado-grupos.ts')).toContain('organizer.plan(regla, ...comoCuentaCarpetas(db))')
    expect(core('revision-armar.ts')).toContain('d.organizer.plan(reglaElegida(d.db), true, quietosPorPares(d.db))') // Ordenar
    // Organizar cuenta con lo que la barra de arriba va a aplicar ('elegido': sin lo que Ordenar armó sola, que esa barra no escribe;
    // revisión de E200, tests/organizar-barra.test.ts): es la que aplica lo que Organizar suma. El Inicio cuenta igual que ella (27/12); Ordenar, con todo lo de su lista, y lo dice
    expect(ipc('cleanup.ts')).toContain("planes(o, ...comoCuentaCarpetas(lib.db))") // la vista previa de Organizar
    expect(ipc('aplicar.ts')).toContain("planes(o, ...comoCuentaCarpetas(db))") // lo que Organizar suma a la lista
  })
})

describe('Papelera: los reemplazos que ya no se pueden deshacer van al fondo y plegados (el autor, 09/12)', () => {
  it('se parten en dos: arriba los que se pueden deshacer, y el resto aparte, cada parte en su orden', async () => {
    const { partirReemplazos, seDeshace } = await import('../apps/paila/ui/src/papeleraReemplazos')
    const reps = [
      { id: 1, undone: false, purgedAt: '2026-11-07' }, // se vació la papelera: ya no
      { id: 2, undone: false, purgedAt: null },
      { id: 3, undone: true, purgedAt: null }, // ya deshecho
      { id: 4, undone: false, purgedAt: null },
    ]
    const { vivos, viejos } = partirReemplazos(reps)
    expect(vivos.map((r) => r.id)).toEqual([2, 4])
    expect(viejos.map((r) => r.id)).toEqual([1, 3])
    expect(seDeshace(reps[0])).toBe(false)
  })
  it('la pantalla muestra los viejos dentro de un plegable, después de los que se pueden deshacer', () => {
    const s = src('Cleanup.tsx')
    expect(s).toContain('const { vivos: deshacibles, viejos: repsViejos } = partirReemplazos(reps)')
    expect(s.indexOf('{deshacibles.map(filaRep)}')).toBeGreaterThan(0)
    expect(s.indexOf('{repsViejos.map(filaRep)}')).toBeGreaterThan(s.indexOf('{deshacibles.map(filaRep)}'))
    expect(s).toMatch(/<details[^>]*>\s*<summary[^>]*>\{T\.repsViejos\(repsViejos\.length\)\}<\/summary>/)
  })
})

describe('la búsqueda de arriba dice dónde busca y deja pasar a toda la música (el autor, 09/12)', () => {
  it('dónde busca: la playlist abierta, la colección o el filtro; null cuando es en toda la música', async () => {
    const { dondeBusca } = await import('../apps/paila/ui/src/buscarEn')
    expect(dondeBusca({ playlist: 'Para el sábado', coleccion: 'Música', filtro: null })).toBe('«Para el sábado»')
    expect(dondeBusca({ playlist: null, coleccion: 'Música', filtro: null })).toBe('Música')
    expect(dondeBusca({ playlist: null, coleccion: 'Música', filtro: 'Sin tapa' })).toBe('Música (Sin tapa)')
    expect(dondeBusca({ playlist: null, coleccion: null, filtro: 'Sin tapa' })).toBe('Sin tapa')
    expect(dondeBusca({ playlist: null, coleccion: null, filtro: null })).toBeNull()
  })
  it('la caja lo dice antes de escribir y, con algo escrito, ofrece buscar lo mismo en todo', () => {
    const b = src('Buscador.tsx')
    expect(b).toContain('const dice = donde ? T.buscarEn(donde) : T.buscarTodo')
    expect(b).toContain('placeholder={dice} aria-label={dice}')
    // la oferta va en la lista, donde se está mirando lo que se encontró
    expect(src('Biblioteca.tsx')).toMatch(/\{query && donde && <p className="small muted lista-donde">[^\n]*onClick=\{onBuscarEnTodo\}>\{T\.buscarEnTodo\}<\/button>/)
    expect(src('App.textos.ts')).toContain("buscarEnTodo: { es: 'Buscar en toda tu música', en: 'Search all your music' }")
    const app = src('App.tsx')
    // pasar a todo: se sale de la playlist, de la colección y del filtro, y lo escrito queda
    expect(app).toContain("onBuscarEnTodo={() => showLibrary('todo')}")
    expect(app).toContain('const donde = !enTemas ? null : dondeBusca({ playlist: activeNode?.name ?? null, coleccion: kind ===')
    expect(app).toMatch(/const showLibrary = \(k[^)]*\) => \{ setKind\(k\); setProblem\(null\); setActivePl\(null\);/)
    expect(app).not.toContain('placeholder={T.buscar}')
  })
})

describe('respaldos viejos: una sola cuenta para Espacio y para el botón de Configuración (09/12)', () => {
  it('el botón «Borrar respaldos viejos» usa la misma regla que el renglón de Espacio, y no arma una propia', async () => {
    const s = src('Respaldos.tsx')
    expect(s).toContain('const viejos = respaldosViejos(list)')
    expect(s).not.toMatch(/!b\.light \|\|/)
    const { respaldosViejos, VIEJO_MS } = await import('../apps/paila/ui/src/EspacioPaila.lista')
    const ahora = Date.parse('2026-12-09T12:00:00Z')
    const r = (id: number, dias: number, extra: object = {}) => ({ id, op: 'tags', ref: 1, rootId: 1, dir: 'x', files: 1, bytes: 1, createdAt: new Date(ahora - dias * 86400e3).toISOString(), complete: true, exists: true, light: true, trashDir: null, ...extra })
    // viejo = más de 30 días y en su lugar; una copia completa de hace poco no es vieja, una cortada de hace mucho sí
    const lista = [r(1, 45), r(2, 3, { light: false }), r(3, 50, { complete: false }), r(4, 50, { trashDir: 'P' }), r(5, 50, { exists: false }), r(6, 29)]
    expect(respaldosViejos(lista as never, ahora).map((b) => b.id)).toEqual([1, 3])
    expect(VIEJO_MS).toBe(30 * 86400e3)
  })
})
