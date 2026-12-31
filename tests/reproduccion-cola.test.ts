// La reproducción y la cola (el autor, 16/12: «la reproducción y la cola tienen problemas, con el botón izq no podés hacer tantas
// cosas aún, y si tenés que abrir ficha y agregar a cola se abre la cola y tapa la ficha»). Sus ejemplos son muestras: acá se
// controla la clase entera (nada que se abra solo tapando la ficha, avisos que no se tapan entre sí, el mismo menú del tema con
// clic izquierdo y derecho en todas las pantallas, varios temas a la cola, la cola que se reordena, de qué lista sigue un tema).
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { emptyQ, enqueue, moveInQueue, start } from '@paila/shared/playqueue'
import { pedidoDeSonar, sonables } from '../apps/paila/ui/src/playerprefs'
import { artistasDelCredito, esDelArtista } from '@paila/shared/orden-discos'
import { listasPrimero, lugarDelMenu } from '../apps/paila/ui/src/MenuTema'
import type { PlaylistNode, Track } from '@paila/shared/types'

const ui = (f: string) => fs.readFileSync(path.join(__dirname, '../apps/paila/ui/src', f), 'utf8')

describe('la cola se reordena', () => {
  const q = enqueue(start(emptyQ, [1, 2, 3], 1), [10, 11, 12], 'end')
  it('subir y bajar un tema de «En la cola»', () => {
    expect(moveInQueue(q, 2, 1).upNext).toEqual([10, 12, 11])
    expect(moveInQueue(q, 0, 2).upNext).toEqual([11, 12, 10])
  })
  it('fuera de rango no cambia nada (ni el primero sube ni el último baja)', () => {
    expect(moveInQueue(q, 0, -1)).toBe(q)
    expect(moveInQueue(q, 2, 3)).toBe(q)
    expect(moveInQueue(q, 1, 1)).toBe(q)
  })
  it('varios temas a la cola mantienen su orden, a continuación o al final', () => {
    expect(enqueue(q, [20, 21], 'next').upNext).toEqual([20, 21, 10, 11, 12])
    expect(enqueue(q, [20, 21], 'end').upNext).toEqual([10, 11, 12, 20, 21])
  })
})

describe('de qué lista sigue un tema', () => {
  const vista = { ids: [5, 6, 7], label: 'tu búsqueda «x»', enTuMusica: true }
  it('la cola saltea los temas desaparecidos (decía «Sigue de la lista (3.214)» con 3.112 que suenan)', async () => {
    const g = globalThis as unknown as { window?: unknown }
    const antes = g.window
    g.window = { paila: { playerNoSuenan: async () => [6, 9] } }
    try {
      expect(await sonables([5, 6, 7, 9], 5)).toEqual([5, 7])
      expect(await sonables([5, 6, 7], 6)).toEqual([5, 6, 7]) // el pedido queda aunque falte (la ficha ya no deja darle play)
    } finally { g.window = antes }
  })
  it('desde Tu música sigue con la lista que se ve', () => {
    expect(pedidoDeSonar(vista, 6, 1)).toEqual({ kind: 'play', id: 6, ids: [5, 6, 7], label: 'tu búsqueda «x»', at: 1 })
  })
  it('desde otra pantalla (Duplicados, la Bandeja…) suena solo, sin seguir con una lista que no estabas mirando', () => {
    expect(pedidoDeSonar({ ...vista, enTuMusica: false }, 6, 1)).toEqual({ kind: 'play', id: 6, ids: [6], label: undefined, at: 1 })
  })
  it('un tema que no está en la lista que se ve tampoco arrastra esa lista', () => {
    expect(pedidoDeSonar(vista, 99, 1).ids).toEqual([99])
  })
})

describe('nada se abre solo tapando la ficha', () => {
  it('sumar a la cola no abre la cola: el botón se ilumina y suma el número', () => {
    const p = ui('Player.tsx')
    expect(p).not.toMatch(/setPanel\('cola'\)/)
    expect(p).toContain('setLatido(Date.now())')
    expect(ui('styles/escuchar.css')).toContain('.pbtn-latido')
  })
  it('la cola y la salida van abajo de la columna de avisos: a la izquierda de la ficha y sin cartelitos encima', () => {
    expect(ui('App.tsx')).toContain('<div className="avisos-lado"><div id="lugar-paneles" className="lugar-paneles" /><ToastHost />')
    expect(ui('PlayerQueue.tsx')).toContain("useEffect(() => setLugar(document.getElementById('lugar-paneles')), [])")
    expect(ui('Player.tsx')).toMatch(/\{enLaColumna\(<>\{panel === 'cola' && !expanded && cola\(false\)\}/)
    expect(ui('styles/marco.css')).toContain('.lugar-paneles .player-pop { position: static;')
  })
  it('la X del panel de la derecha no tapa «Agregar a playlist»', () => {
    expect(ui('styles/layout.css')).toContain('.detail > .add-pl { padding-right: 44px; }')
  })
  it('una tapa rota no sale como imagen rota: se ven las iniciales (reproductor, ficha, tabla, Inicio, Tapas)', () => {
    expect(ui('thumbs.ts')).toMatch(/window\.paila\.coverThumb\(id\)\)\.catch\(\(\) => undefined\)\.then\(.*return seAbre\(s\)/)
    for (const f of ['Player.tsx', 'Detail.tsx', 'AlbumsCovers.tsx']) expect(ui(f), f).toMatch(/tapaGrande\(/)
    // si la grande no abre, la chica (la de la tabla): que no muestren cosas distintas
    expect(ui('thumbs.ts')).toContain('return (await seAbre(await window.paila.getCover(id).catch(() => null))) ?? (await thumb(id, true))')
  })
  it('los avisos flotantes van en una sola columna, a la izquierda de la ficha, sin lugares fijos que se pisen', () => {
    const app = ui('App.tsx')
    expect(app).toContain('<ToastHost /><UpdateNotice /><AvisoChequeo onGo={setPage} /><DjOffer /></div>')
    const css = ui('styles/marco.css')
    expect(ui('styles/ventana.css')).toContain('.app.with-detail .avisos-lado { right: calc(var(--detail-w) + 16px); }')
    expect(css).toContain('.avisos-lado .toasts, .avisos-lado .update-notice { position: static; }')
    expect(ui('styles/pages.css')).not.toMatch(/bottom: 280px/)
  })
  it('Escuchando ocupa el centro: la ficha no queda abierta abajo, escondida', () => {
    expect(ui('App.tsx')).toContain("const alCostado = page !== 'ficha' && page !== 'escuchando'")
  })
  it('Esc cierra primero la cola o la salida, después vuelve de Escuchando; nunca se lleva el Esc de un menú o una ventana', () => {
    const t = ui('playerTeclas.ts')
    expect(t).toContain("const otroSeLlevaEsc = () => !!document.querySelector('.modal-back, .menu-tema')")
    expect(t).toMatch(/if \(panel\) t\.cerrarPanel\(\)\s*else if \(expanded\) onExpand\?\.\(false\)/)
  })
})

describe('el menú del tema, con el clic izquierdo y el derecho, en todas partes', () => {
  const menu = ui('MenuTema.tsx')
  it('ofrece todo lo que se hace con un tema', () => {
    for (const x of ['reproducirTemas(ids)', "encolarTemas(ids, 'next')", "encolarTemas(ids, 'end')", 'escucharDisco(tema)', 'abrirFicha(ids[0])', 'irAlDisco(disco, tema.albumArtist, tema.id)', 'irAlArtista(a)', "setPaso('playlist')", 'window.paila.reveal(ids[0])', 'queTemaEs(ids)', 'separarTemas(ids)']) expect(menu).toContain(x)
  })
  it('en Tu música: el «⋯» de cada fila (clic izquierdo), el clic derecho y la tecla de menú', () => {
    const t = ui('TrackTable.tsx')
    expect(t).toContain("menuDebajo(e.currentTarget, dragIds(t.id), 'tabla')")
    expect(t).toContain("abrirMenuTema({ x: e.clientX, y: e.clientY, ids: dragIds(t.id), desde: 'tabla', de: e.currentTarget })")
    expect(t).toContain("e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')")
  })
  it('en la cola, en la ficha, en Escuchando y en cualquier pantalla que nombra un tema (TemaFicha)', () => {
    expect(ui('PlayerQueue.tsx')).toContain("menuDebajo(e.currentTarget, [id], 'cola')")
    expect(ui('PlayerQueue.tsx')).toContain("abrirMenuTema({ x: e.clientX, y: e.clientY, ids: [id], desde: 'cola', de: e.currentTarget })")
    expect(ui('Detail.tsx')).toContain("menuDebajo(e.currentTarget, [t.id], 'ficha')")
    expect(ui('Escuchando.tsx')).toContain("menuDebajo(e.currentTarget, [track.id], 'pantalla')")
    expect(ui('ficha.tsx')).toContain("abrirMenuTema({ x: e.clientX, y: e.clientY, ids: [id], desde: 'pantalla', de: e.currentTarget })")
  })
  it('un solo menú para toda la app', () => {
    expect(ui('App.tsx').match(/<MenuTema /g)?.length).toBe(1)
  })
})

describe('varios temas elegidos', () => {
  it('E y Mayús + E suman todos los elegidos, no solo uno', () => {
    expect(ui('App.tsx')).toContain('onEnqueueSelected={(where) => selected != null && queueIds(dragIds(selected), where)}')
  })
  it('la barra de lo elegido lleva al menú del tema con todos: ahí suenan, van a la cola o se editan juntos', () => {
    expect(ui('BarraTemas.tsx')).toContain("menuDebajo(e.currentTarget, lista, 'barra')")
    expect(ui('MenuTema.tsx')).toMatch(/reproducirTemas\(ids\)[^]*encolarTemas\(ids, 'next'\)[^]*encolarTemas\(ids, 'end'\)[^]*!uno && [^]*editarJuntos\(ids\)/)
    expect(ui('AlCostado.tsx')).toMatch(/if \(cuantos\)[^]*<MultiEdit tracks=\{varios\}/)
  })
  it('arrastrar temas al botón de la cola o al panel los suma al final', () => {
    expect(ui('Player.tsx')).toContain('{...soltarEnCola(encolarSoltados)}')
    expect(ui('PlayerQueue.tsx')).toContain('{...soltarEnCola(onDrop)}')
  })
})

describe('arreglos de la prueba en su PC (16/12)', () => {
  it('«Ir a…» lleva a cada artista del crédito, no al crédito entero; «&» no parte un nombre', () => {
    expect(artistasDelCredito('Aaron Smith feat. Luvli')).toEqual(['Aaron Smith', 'Luvli'])
    expect(artistasDelCredito('A*S*Y*S, Kai Tracid, Tom Wax')).toEqual(['A*S*Y*S', 'Kai Tracid', 'Tom Wax'])
    expect(artistasDelCredito('Bad Bunny (feat. Drake)')).toEqual(['Bad Bunny', 'Drake'])
    expect(artistasDelCredito('Simon & Garfunkel')).toEqual(['Simon & Garfunkel'])
    expect(artistasDelCredito('Lefty')).toEqual(['Lefty'])
    const t = { artist: 'Aaron Smith feat. Luvli', albumArtist: null, title: 'Dancin', filename: 'x.mp3', album: null } as unknown as Track
    expect(esDelArtista(t, 'luvli')).toBe(true)
    expect(esDelArtista(t, 'aaron smith')).toBe(true)
    expect(esDelArtista(t, 'aaron')).toBe(false)
  })
  it('«Agregar a una playlist…» en el orden de la barra: fijadas y recientes, después las de más temas', () => {
    const pl = (id: number, name: string, count: number) => ({ id, name, count, kind: 'list' }) as unknown as PlaylistNode
    const nodes = [pl(1, 'a', 3), pl(2, 'Fiesta 2026', 300), pl(3, 'c', 50), { id: 4, name: 'carpeta', count: 0, kind: 'folder' } as unknown as PlaylistNode]
    expect(listasPrimero(nodes, []).map((n) => n.id)).toEqual([2, 3, 1])
    expect(listasPrimero(nodes, [1]).map((n) => n.id)).toEqual([1, 2, 3])
  })
  it('los avisos de la cola nombran el tema y tienen una sola forma; las playlists con comillas «»', () => {
    const r = ui('hooks/useReproducir.ts')
    expect(r).toContain('`«${t}» suena a continuación`')
    expect(r).toContain('`«${t}» va al final de la cola`')
    expect(ui('hooks/usePlaylists.ts')).not.toMatch(/es: [^\n]*"\$\{name\}"/)
    expect(ui('Player.tsx')).toContain("const encolarSoltados = (ids: number[]) => encolarTemas(ids, 'end')")
  })
  it('el menú dice de qué tema es, marca la fila de la que salió y no la tapa', () => {
    const m = ui('MenuTema.tsx')
    expect(m).toContain("p.de?.classList.add('con-menu')")
    expect(m).toContain('<div className="menu-tema-cab"')
    expect(m).toContain("el.style.maxHeight = 'none'") // se mide entero, con su borde (scrollHeight no lo contaba)
    const v = { w: 1093, h: 535 }, menu = { alto: 300, ancho: 260 }
    expect(lugarDelMenu(menu, { top: 100, bottom: 130 }, { x: 900, y: 115 }, v)).toEqual({ left: 825, top: 132 }) // abajo de la fila, aunque el mouse esté adentro
    expect(lugarDelMenu(menu, { top: 470, bottom: 500 }, { x: 50, y: 485 }, v)).toEqual({ left: 50, top: 168 }) // arriba de la fila
    const medio = lugarDelMenu({ alto: 375, ancho: 260 }, { top: 250, bottom: 280 }, { x: 50, y: 265 }, v)
    expect(medio).toEqual({ left: 50, top: 282, maxHeight: 245 }) // no entra: del lado con más lugar (abajo), con barra, sin tapar la fila
    expect(medio.top + medio.maxHeight!).toBeLessThanOrEqual(535 - 8)
    const alto = lugarDelMenu({ alto: 375, ancho: 260 }, { top: 300, bottom: 330 }, { x: 50, y: 315 }, v)
    expect(alto).toEqual({ left: 50, top: 8, maxHeight: 290 }) // más lugar arriba: arriba, terminando antes de la fila
    expect(alto.top + alto.maxHeight!).toBeLessThanOrEqual(300)
    // en notebook (ventana baja) las herramientas van en un paso aparte para que el menú entre arriba o abajo de la fila
    expect(m).toContain("{bajita ? <button role=\"menuitem\" onClick={() => setPaso('herramientas')}>{T.herramientas}</button> : herramientas}")
  })
  it('mientras se arrastra un tema, el botón de la cola se marca; los botones de la cola sin subrayado de enlace', () => {
    expect(ui('Player.tsx')).toContain("${arrastrando ? ' pbtn-soltable' : ''}")
    expect(ui('PlayerQueue.tsx')).not.toMatch(/className="link pq-/)
  })
})
