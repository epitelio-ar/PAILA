// La pasada de diseño del 13/12, segunda parte (docs/pruebas/2026-12-13-pasada-diseno.md, P1–P10 y la sección 3): lo que se arregló
// para que no vuelva. Cada `it` dice qué problema era.
import { describe, expect, it } from 'vitest'
import { pideMusica } from '../apps/paila/ui/src/marco'
import fs from 'node:fs'
import path from 'node:path'
import { LO_ULTIMO_MS, loUltimoFresco } from '../apps/paila/ui/src/loUltimo'
import { juntarNombres, type Renglon } from '../apps/paila/ui/src/Estado.lista'

const raiz = path.join(__dirname, '..')
const leer = (f: string) => fs.readFileSync(path.join(raiz, f), 'utf8')
const ui = (f: string) => leer(`apps/paila/ui/src/${f}`)
const sinComentarios = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('P1: las franjas de arriba no se comen la pantalla', () => {
  it('«Lo último» se va solo a los 10 minutos (sigue en el Historial)', () => {
    const ahora = Date.parse('2026-12-13T20:00:00Z')
    expect(loUltimoFresco({ at: new Date(ahora - 60_000).toISOString() }, ahora)).toBe(true)
    expect(loUltimoFresco({ at: new Date(ahora - LO_ULTIMO_MS - 1).toISOString() }, ahora)).toBe(false)
    expect(loUltimoFresco(null, ahora)).toBe(false)
  })
  it('«Ordenar propone…» no sale en ninguna parte de Arreglar: ahí el botón está al pie de la columna y es un número al lado de «Ordenar todo»', () => {
    expect(ui('App.tsx')).toMatch(/enArreglar = solapaDe\(page\) === 'arreglar'/)
    expect(ui('App.tsx')).toMatch(/sinPropone=\{enArreglar\} hayBoton=\{enArreglar\}/)
    expect(ui('ColumnaArreglar.tsx')).toMatch(/onClick=\{verCambios\}/)
    expect(ui('ColumnaArreglar.tsx')).toMatch(/p\.page === 'ordenar' && propone > 0 \?/)
  })
})

describe('P2: un solo «Exportar la lista ▾»', () => {
  it('ni Mejorar calidad ni Traer una lista tienen botones sueltos de .txt/.csv ni la palabra «sockseek» a la vista', () => {
    for (const f of ['WantedList.tsx', 'Requests.tsx']) {
      const s = sinComentarios(ui(f))
      expect(s).toMatch(/<ExportarLista /)
      expect(s).not.toMatch(/exportAs\('sockseek-(txt|csv)'\)/)
      expect(s).not.toMatch(/T\.paraSockseek/)
    }
    const e = ui('ExportarLista.tsx')
    for (const f of ['txt', 'csv', 'sockseek-txt', 'sockseek-csv']) expect(e).toContain(`f: '${f}'`)
  })
})

describe('P3: «Nombres oficiales» y «Nombres», un solo renglón en el Inicio', () => {
  const r = (clave: Renglon['clave'], como: Renglon['como'], texto: string): Renglon => ({ clave, como, texto, titulo: clave, page: 'tidy', lista: true })
  it('junta los dos números y lo que falta manda', () => {
    const j = juntarNombres([r('escuchar', 'hecho', 'listo'), r('repetidos', 'hecho', 'sin'), r('internet', 'falta', '31 temas sin buscar'), r('nombres', 'falta', '12 temas sin artista'), r('tapas', 'hecho', 'ok')])
    expect(j.map((x) => x.clave)).toEqual(['escuchar', 'repetidos', 'nombres', 'tapas'])
    expect(j[2]).toMatchObject({ titulo: 'Nombres y tags', texto: '31 temas sin buscar · 12 temas sin artista', como: 'falta', tambien: 'internet' })
  })
  it('con uno solo pendiente, dice solo ese; con los dos hechos, «no falta nada»', () => {
    expect(juntarNombres([r('internet', 'hecho', 'todo buscado'), r('nombres', 'falta', '3 temas')])[0]).toMatchObject({ texto: '3 temas', como: 'falta' })
    expect(juntarNombres([r('internet', 'hecho', 'a'), r('nombres', 'hecho', 'b')])[0]).toMatchObject({ texto: 'no falta nada', como: 'hecho' })
  })
})

describe('P5: los discos para completar viven en un solo lugar (Sonido → Te faltan)', () => {
  it('Traer una lista, Ordenar y Discos completos llevan ahí', () => {
    expect(ui('Sonido.tsx')).toMatch(/<DiscosQueFaltan grupos=\{discos\} \/>/)
    expect(sinComentarios(ui('Requests.tsx'))).not.toMatch(/<DiscosQueFaltan/)
    expect(ui('Requests.tsx')).toMatch(/<IrADiscosQueFaltan grupos=\{faltan\} onIr=\{\(\) => onGo\('sonido'\)\}/)
    expect(ui('OrdenarDiscos.tsx')).not.toMatch(/onGo\('requests'\)/)
    expect(ui('OrdenarDiscos.tsx')).not.toMatch(/Discos para completar»/)
    expect(ui('AlbumsComplete.tsx')).toMatch(/onClick=\{\(\) => onGo\('sonido'\)\}>\{T\.irLista\}/)
  })
})

describe('P6 y P7: el costado', () => {
  it('no repite las solapas de arriba: ni Inicio, ni Bandeja, ni Arreglar', () => {
    expect(sinComentarios(ui('Sidebar.tsx'))).not.toMatch(/SOLAPAS|'home'|'inbox'|'ordenar'/)
  })
  it('Llevar: los destinos (y Otra compu) son renglones de su columna, sin pestañas adentro de la pantalla', () => {
    const c = sinComentarios(ui('Carry.tsx'))
    expect(c).not.toMatch(/<Pestanas/)
    expect(c).not.toMatch(/cfg-mudanza/)
    expect(ui('App.tsx')).toMatch(/page === 'carry' \? <ColumnaLlevar /)
    expect(ui('ColumnaLlevar.tsx')).toMatch(/irASeccion\('cfg-mudanza'/)
  })
})

describe('P8: en Duplicados lo que no borra va primero', () => {
  it('«Quedarme con las dos» antes que «Borrar las dos», y este como enlace chico', () => {
    const s = ui('Duplicates.tsx')
    const dejar = s.indexOf('T.dejarVersiones(items.length)'), borrar = s.indexOf('T.borrarTodas(items.length)')
    expect(dejar).toBeGreaterThan(0)
    expect(borrar).toBeGreaterThan(dejar)
    expect(s).toMatch(/<button className="link small dup-borrar-todas"/)
  })
})

describe('P9: NAPIA sin jerga ni elecciones que se pisan', () => {
  it('el subtítulo dice qué hace, sin «panel de control para sockseek»', () => {
    for (const f of ['apps/napia/ui/src/App.tsx', 'apps/napia/electron/main.ts']) expect(leer(f)).not.toMatch(/Panel de control para sockseek/)
  })
  it('una sola elección de calidad (la nota en la ⓘ) y «Elegir otra» una sola vez la primera vez', () => {
    const o = sinComentarios(leer('apps/napia/ui/src/Opciones.tsx'))
    expect(o).not.toMatch(/const NOTAS/)
    expect(o).not.toMatch(/T\.notaMinima/)
    expect(o).toMatch(/calidad: c\.key, notaMinima: null/)
    expect(o).toMatch(/destino\.confirmado && <Boton[^\n]*\{T\.elegirOtra\}<\/Boton>\}/)
  })
})

describe('P10 y sección 3', () => {
  it('sin música, Ordenar y Sonido muestran solo el aviso de carpeta vacía', () => {
    expect(ui('App.tsx')).toMatch(/const vacia = !s\.running && \(counts\.todo\?\.n \?\? 0\) === 0 && pideMusica\(page\)/)
    expect((['ordenar', 'dups', 'sonido', 'wishlist', 'inbox'] as const).map(pideMusica)).toEqual([true, true, true, true, false]) // la Bandeja, no: por ahí entra el primer tema
  })
  it("nada de «unos 1 min»", () => {
    for (const f of ['apps/paila/ui/src/jobs.tsx', 'apps/paila/ui/src/SepararVoz.textos.ts', 'packages/diseno/src/BuscarMusica.tsx']) expect(leer(f)).toMatch(/cerca de 1 min/)
  })
  it('«Organizar carpetas» ya no se ve: la pantalla se llama «Carpetas»', () => {
    for (const f of ['apps/paila/ui/src/Tidy.textos.ts', 'apps/paila/ui/src/InboxPlan.tsx', 'apps/paila/ui/src/Rekordbox.textos.ts', 'packages/core/serverready.ts', 'packages/core/recovery.textos.ts']) {
      expect(sinComentarios(leer(f))).not.toMatch(/'[^']*Organizar carpetas|«Organizar carpetas|\*\*Organizar carpetas/)
    }
  })
  it('«Llegaron hace poco» no tiene un «Ver los discos» que lleva a Tapas', () => {
    expect(sinComentarios(ui('Home.tsx'))).not.toMatch(/onGo\('albums'\)\}>\{T\.verDiscos\}/)
  })
})

describe('detalles de las capturas de la tanda 3 (14/12)', () => {
  it('«Artista - Título» sin la raya sola cuando falta el artista', async () => {
    const { artistaYTitulo } = await import('../packages/shared/nombre-tema')
    expect(artistaYTitulo('', 'WhatsApp Audio 2024', ' — ')).toBe('WhatsApp Audio 2024')
    expect(artistaYTitulo('Soda', 'Persiana', ' — ')).toBe('Soda — Persiana')
    expect(artistaYTitulo(null, null, ' - ', 'x.mp3')).toBe('x.mp3')
    expect(ui('Sonido.tsx')).not.toMatch(/\{x\.artist\} — \{x\.title\}/)
  })
  it('sin música: el Inicio ofrece por dónde empezar no pide elegir «de abajo»', () => {
    expect(ui('App.tsx')).not.toMatch(/bibliotecaPeso/) // ya no hay renglón de abajo
    expect(ui('Home.tsx')).toMatch(/<SalidasSinMusica/)
    expect(ui('Home.tsx')).toMatch(/\{playingId != null && <SeguirEscuchando/)
  })
})
