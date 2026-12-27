// La pasada de diseño del 13/12 (docs/pruebas/2026-12-13-pasada-diseno.md): lo que se arregló para que no vuelva.
//  - Abajo no se dice «N temas en la vista» (contradecía el título de cada lista) y el total dice qué cuenta.
//  - El Inicio no tiene dos tarjetas que se llamen casi igual («Cómo está tu colección» y «Cómo está tu música»).
//  - Cada pantalla de Ordenar se titula como su renglón de la barra («Carpetas», no «Organizar carpetas»), y en Carpetas la regla
//    dice «Disco» como las piezas de la misma pantalla.
//  - «Todo» (todos los archivos) no se llama «Toda tu música», que en Llevar son solo los temas de Música.
//  - La explicación larga va en «Cómo funciona» (Géneros, Volumen parejo, Recortar silencios), no suelta ni en un ⓘ pegado al título.
//  - Las horas, en 24 h y sin segundos; los nombres de programas que se bajan para Separar voz, en la ⓘ.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import type { EstadoColeccion } from '@paila/shared/types'
import type { Renglon } from '../apps/paila/ui/src/Estado.lista'
import { ARREGLAR, marcaDe } from '../apps/paila/ui/src/marco'
import { NAV_GROUPS } from '../apps/paila/ui/src/nav'
import { MEDIDAS, leerMedidas } from '../scripts/recorrido-controles'

const raiz = path.join(__dirname, '..')
const leer = (f: string) => fs.readFileSync(path.join(raiz, 'apps/paila/ui/src', f), 'utf8')
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
const titulo = (f: string) => /titulo: \{ es: '([^']+)'/.exec(leer(f))?.[1]
const renglon = (page: string) => NAV_GROUPS.flatMap((g) => g.items).find((i) => i.page === page)?.label

describe('números que no se contradicen', () => {
  it('en ningún lado dice «temas en la vista», y el total se lee arriba de «Todo»', () => {
    const app = sinComentarios(leer('App.tsx')), t = leer('App.textos.ts')
    expect(app).not.toMatch(/enLaVista/)
    expect(t).not.toMatch(/en la vista/)
    // desde la 1.3 no hay barra de abajo: el total, con su peso, es el título de «Todo» (Biblioteca.tsx), el mismo número del costado
    expect(app).not.toMatch(/bibliotecaPesoTip/)
    expect(sinComentarios(leer('Biblioteca.tsx'))).toMatch(/cuenta \? T\.temasPeso\(cuenta\.n, .*, bytes\(cuenta\.bytes\)\)/)
  })
  it('«Todo» en Tu música y en Espacio; «Toda tu música» queda para Llevar (solo la Música)', () => {
    expect(leer('App.textos.ts')).toMatch(/todaBibliotecaTitulo: \{ es: 'Todo', en: 'All' \}/)
    expect(leer('Space.tsx')).toMatch(/ toda: \{ es: 'Todo', en: 'All' \}/)
  })
  it('el Inicio: la tarjeta de la calidad no se llama como «Cómo está tu colección», y el recorrido la sigue leyendo', () => {
    const home = leer('Home.tsx')
    expect(home).not.toMatch(/`Cómo está tu música/)
    expect(home).toMatch(/`La calidad de tu música · /)
    const m = MEDIDAS.filter((x) => x.pantalla === 'home')
    expect(leerMedidas('home', '', '1093x574', 'La calidad de tu música · 3.050 temas', '', m)[0]?.valor).toBe(3050)
    expect(leerMedidas('home', '', '1093x574', 'Cómo está tu música · 3.050 temas', '', m)[0]?.valor).toBe(3050)
  })
})

describe('los nombres de las pantallas', () => {
  it('Carpetas se titula como su renglón, y el atajo y Carpetas → Playlists la nombran igual', () => {
    expect(titulo('Organize.tsx')).toBe(renglon('organize'))
    expect(leer('atajos.ts')).not.toMatch(/'Organizar carpetas'/)
    expect(leer('FolderPlaylists.tsx')).not.toMatch(/usá Organizar carpetas/)
  })
  it('en Carpetas la regla dice «Disco», como las piezas de la misma pantalla', () => {
    const o = leer('Organize.tsx')
    expect(o).toMatch(/r1: \{ es: 'Artista \/ Año - Disco \/ N\.º - Título'/)
    expect(o).not.toMatch(/es: '[^']*Álbum[^']*'/)
  })
  it('Carpetas → Playlists se explica sin «carpetas-playlist»', () => {
    expect(leer('FolderPlaylists.tsx')).not.toMatch(/carpetas-playlist/)
    expect(leer('nav.ts')).not.toMatch(/carpetas-playlist/)
  })
  it('los botones dicen qué hacen: «Fijarme» y «No son duplicados» en un grupo de versiones', () => {
    expect(leer('OrdenarDiscos.tsx')).not.toMatch(/es: 'Fijarme'/)
    expect(leer('Duplicates.tsx')).toMatch(/isVersion \? T\.dejarVersiones\(items\.length\) : T\.dejar/)
  })
})

describe('cabeceras: título, una frase y «Cómo funciona»', () => {
  it('Géneros: sin ⓘ pegado al título, la explicación en «Cómo funciona»', () => {
    const g = sinComentarios(leer('Genres.tsx'))
    expect(g).not.toMatch(/<Cabecera[^>]*info=/)
    expect(g).toMatch(/<Cabecera nivel=\{2\} titulo=\{T\.titulo\} sub=\{T\.sub\} ayuda=\{<><p className="muted small">\{T\.tipQue\}/)
  })
  it('Volumen parejo y Recortar silencios llevan «Cómo funciona» y nada suelto antes del botón', () => {
    expect(leer('Volume.tsx')).toMatch(/ayuda=\{<GainAyuda \/>\}/)
    const gain = sinComentarios(leer('AlbumsGain.tsx'))
    expect(gain.slice(gain.indexOf('export default function AlbumsGain'))).not.toMatch(/T\.intro|T\.aviso|callout small/)
    const sil = sinComentarios(leer('Silencios.tsx'))
    expect(sil).toMatch(/<Cabecera nivel=\{2\} titulo=\{T\.titulo\} sub=\{T\.sub\} ayuda=\{<p className="muted small"><Rico texto=\{T\.intro\}/)
  })
  it('Espacio: cómo se lee el mapa va en la ⓘ, no en un párrafo arriba del mapa', () => {
    const s = sinComentarios(leer('Space.tsx'))
    expect(s).not.toMatch(/<Rico texto=\{T\.mapaIntro\}/)
    expect(s).toMatch(/<Info tip=\{T\.mapaIntro\.replace/)
  })
  it('Separar voz: los nombres de los programas que se bajan van en la ⓘ', () => {
    const s = sinComentarios(leer('SepararVoz.tsx'))
    expect(s).not.toMatch(/>\{seBaja\}</)
    expect(s).toMatch(/\\n\\n\$\{seBaja\}/)
    expect(leer('SepararVoz.textos.ts')).toMatch(/menosDeUnMega/)
  })
})

describe('lo que ocupaba lugar sin decir nada', () => {
  it('Mejorar calidad y la Bandeja no dibujan la banda de NAPIA quieta', () => {
    const b = leer('NapiaBanda.tsx')
    expect(b).toMatch(/const quieta = !e \|\| \(!e\.corriendo && !e\.fin && !\(e\.abierta && \(e\.falta \|\| e\.problema\)\)\)/)
    expect(b).toMatch(/return quieta \? null : <NapiaBanda e=\{e\} \/>/)
  })
  it('la Papelera no repite el total como desglose cuando hay una sola parte', () => {
    expect(leer('Cleanup.tsx')).toMatch(/desglose\.length > 1 &&/)
  })
  it('en Carpetas, lo que propuso Ordenar todo lleva a Ordenar todo (arriba no hay un Aplicar)', () => {
    const o = leer('Organize.tsx')
    // la cuenta salió a organizarSumado.ts (moverEnLista; probada en tests/organizar-sumado.test.ts): «ordenar» = todo lo que se mueve lo propuso Ordenar sola
    expect(o).toContain("sumado === 'ordenar'")
    expect(o).toMatch(/T\.yaEnOrdenar\(n\(enLista\.deOrdenar\)\)[\s\S]{0,80}onGo\('ordenar'\)/)
  })
  it('el costado y la columna traen a la vista el renglón marcado', () => {
    expect(leer('Sidebar.tsx')).toMatch(/\.side-item\.on'\)\?\.scrollIntoView\?\.\(\{ block: 'nearest' \}\) \}, \[p\.page, p\.kind, p\.activePl\]\)/)
    expect(leer('Columna.tsx')).toMatch(/\.parte\.on'\)\?\.scrollIntoView[^\n]*\[abierta\]\)/)
  })
})

describe('la base nueva, con la carpeta vacía', () => {
  it('el Inicio dice que no hay música en la carpeta (no «temas analizados») y no ofrece «Mejorar calidad»', () => {
    const h = sinComentarios(leer('Home.tsx'))
    expect(h).toMatch(/\{total === 0 && !scan\.running \? \(<>[\s\S]{0,200}T\.sinMusica/)
    expect(h).toMatch(/\{total > 0 && !falta && <div className="heroe-botones">/)
  })
  it('Tu música vacía dice que la carpeta no tiene música, no «Probá con otra búsqueda»', () => {
    expect(leer('App.tsx')).toMatch(/sinMusica=\{!s\.running && counts\.todo\.n === 0\}/)
    expect(leer('TrackTable.tsx')).toMatch(/sinMusica \? <SinMusica \/> : vacio \?\? <EmptyState title=\{T\.nadaT\}>/)
  })
  it('Sonido de un vistazo no dice «todo está en buena calidad» si no hay música', () => {
    expect(leer('App.tsx')).toMatch(/<Sonido sinMusica=\{!counts\.musica\?\.n\}/)
    expect(leer('Sonido.tsx')).toMatch(/sinMusica \? T\.malSinMusica : T\.malNada/)
  })
  it('sin música, ninguna parte de Arreglar sale con ✓', () => {
    const vacio = { total: 0, grupos: {} } as unknown as EstadoColeccion
    const listo = ARREGLAR.flat().flatMap((p) => p.claves).map((clave) => ({ clave, como: 'hecho', titulo: '', texto: '' }) as unknown as Renglon)
    for (const p of ARREGLAR.flat()) expect(marcaDe(p, vacio, listo), p.page).toBeNull()
  })
})

describe('fechas y horas', () => {
  it('el Historial usa fechaHora (24 h en castellano), no toLocaleTimeString', () => {
    const h = sinComentarios(leer('History.tsx'))
    expect(h).not.toMatch(/toLocaleTimeString/)
    expect(h).toMatch(/fechaHora\(e\.at, \{ hour: '2-digit', minute: '2-digit' \}\)/)
  })
  it('en el Historial la etiqueta de la tanda no parece un botón («Aplicado», no «Aplicar») y Carpetas se llama igual que la pestaña', () => {
    expect(leer('historialCadena.tsx')).toMatch(/aplicar: \{ es: 'Aplicado', en: 'Applied' \}/)
    expect(leer('History.textos.ts')).toMatch(/k_organizar: \{ es: "Carpetas"/)
  })
  it('Papelera, Respaldos y Espacio muestran la fecha sin segundos', () => {
    for (const f of ['Cleanup.tsx', 'Respaldos.tsx', 'Space.tsx']) {
      const s = leer(f)
      expect(s, f).not.toMatch(/fechaHora\([rb]\.createdAt\)/)
      expect(s, f).toMatch(/fechaHora\([rb]\.createdAt, SIN_SEGUNDOS\)/)
    }
  })
})
