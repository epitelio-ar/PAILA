// La ficha de un tema se abre desde cualquier pantalla que muestre temas (el autor, 08/12: «paila no deja editar o entrar a la ficha
// de los temas cuando estás trabajando duplicados por ej y demases»). Recorre todas las pantallas de la interfaz: la que arma algo
// con un tema de tu Música (su ruta, su id) tiene que usar <TemaFicha> (ui/src/ficha.tsx: un clic en el nombre abre la ficha al
// costado, con la edición; o `abrirFicha(id)` donde no hay un nombre, como el mapa de Espacio) o decir acá por qué no. Así una pantalla nueva no se queda sin ficha.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const UI = path.join(__dirname, '..', 'apps', 'paila', 'ui', 'src')
const leer = (f: string) => fs.readFileSync(path.join(UI, f), 'utf8')
const pantallas = fs.readdirSync(UI).filter((f) => f.endsWith('.tsx'))
/** Arma algo con un tema: su ruta (`x.rel`), su id (`fileId`, `trackId`). */
const MUESTRA_TEMAS = /\.rel\b|\bfileId\b|\btrackId\b/

/** Las que nombran temas sin mostrarlos como tema de tu Música, o que ya abren la ficha a su manera. */
const SIN_TEMA_FICHA: Record<string, string> = {
  'Arreglar.tsx': 'los números y las puertas: cada tema se ve adentro de una',
  'ArreglarLista.tsx': 'cada tema es la Fila de OrdenarGrupos.tsx, que abre la ficha',
  'ArreglarPropuesta.tsx': 'tres ejemplos de cómo quedan: la lista está adentro de la puerta',
  'ArreglarPuerta.tsx': 'arma la pantalla: los temas están en ArreglarLista.tsx y OrdenarDecidir.tsx',
  'AlbumsCovers.tsx': 'discos con su tapa, no temas sueltos',
  'UsarEnOtro.tsx': 'solo el texto de "rutas relativas"',
  'Inbox.tsx': 'arma la pantalla: los temas están en BandejaFilas.tsx y BandejaMismo.tsx, que abren la ficha del tuyo',
  'BandejaDisco.tsx': 'lo mismo: sus filas son las de BandejaFilas.tsx',
  'BandejaNuevos.tsx': 'lo que llegó todavía no es un tema tuyo; la ficha del tuyo se abre desde BandejaFilas.tsx',
  'BandejaResto.tsx': 'lo mismo: sus filas son las de BandejaFilas.tsx',
  'Cleanup.tsx': 'la papelera: lo que está ahí no está en tu Música (se restaura primero)',
  'AlCostado.tsx': 'es el panel donde vive la ficha',
  'AplicarAntes.tsx': 'sus filas, tema por tema, están en ChangesFila.tsx, que abre la ficha; lo demás son archivos sueltos, no temas',
  'Comprimidos.tsx': 'archivos adentro de un ZIP o RAR, todavía no son temas de tu Música',
  'Confirmar.tsx': 'la lista de lo que no se pudo hacer, al terminar',
  'Detail.tsx': 'es la ficha',
  'espacioRestos.tsx': 'archivos de la Música que no son temas (tapas que quedaron solas, auxiliares): se ven en su carpeta',
  'ExportarDj.tsx': 'la lista de lo que no se pudo exportar, al terminar',
  'Home.tsx': 'tarjetas de discos (tocarlas los hace sonar)',
  'InboxPlan.tsx': 'archivos que llegan a la Bandeja: todavía no están en tu Música',
  'Inspector.tsx': 'el modo avanzado: abre la ficha grande con su propio botón (onOpen)',
  'MultiEdit.tsx': 'la edición de varios temas elegidos en la biblioteca',
  'OrdenarArbol.tsx': 'el árbol de carpetas de cómo va a quedar',
  'PlaylistDeNapia.tsx': 'la pregunta antes de armar la playlist de NAPIA: cada tema se abre desde la playlist, ya armada',
  'Playlists.tsx': 'playlists (soltar temas en una)',
  'PlaylistsPage.tsx': 'playlists (soltar temas en una)',
  'NadaSuena.tsx': 'playlists y discos para escuchar, no temas sueltos',
  'Rekordbox.tsx': 'la lista de lo que no se pudo exportar, al terminar',
  'Replace.tsx': 'la ventana de reemplazar un tema: se abre desde su ficha',
  'Sidebar.tsx': 'soltar temas en una playlist de la barra',
  'InicioRecien.tsx': 'carpetas, no temas: cómo quedaron separadas la primera vez',
  'WizardRevision.tsx': 'carpetas: qué es cada una',
}

describe('la ficha desde cualquier pantalla', () => {
  it('cada pantalla que muestra temas los abre con TemaFicha (o dice por qué no)', () => {
    const faltan = pantallas.filter((f) => f !== 'ficha.tsx' && MUESTRA_TEMAS.test(leer(f)) && !/<TemaFicha\b|abrirFicha\(/.test(leer(f)) && !(f in SIN_TEMA_FICHA) && f !== 'App.tsx')
    expect(faltan, 'estas pantallas muestran temas y no abren la ficha: usá <TemaFicha id={…}> de ./ficha').toEqual([])
  })

  it('las excepciones siguen existiendo y de verdad no usan TemaFicha (si ahora la usan, sacalas de la lista)', () => {
    for (const f of Object.keys(SIN_TEMA_FICHA)) {
      expect(fs.existsSync(path.join(UI, f)), f).toBe(true)
      expect(/<TemaFicha\b/.test(leer(f)), f).toBe(false)
    }
  })

  it('las pantallas de la tarea abren la ficha: Duplicados, Ordenar, Sonido, Faltan, Bandeja, Historial, Cambios pendientes y más', () => {
    for (const f of ['Duplicates.tsx', 'OrdenarDecidir.tsx', 'OrdenarGrupos.tsx', 'Sonido.tsx', 'WantedList.tsx', 'BandejaFilas.tsx', 'BandejaMismo.tsx', 'CopiasMejores.tsx', 'History.tsx', 'ChangesFila.tsx',
      'Organize.tsx', 'Tidy.tsx', 'TidyMano.tsx', 'DiscoAnioPista.tsx', 'Genres.tsx', 'Silencios.tsx', 'SetBuilder.tsx', 'SepararVoz.tsx', 'Tracklist.tsx', 'Requests.tsx', 'TraerRekordbox.tsx',
      'PlaylistTools.tsx', 'CopiaOpciones.tsx', 'Estado.tsx', 'AlbumsGain.tsx']) {
      expect(/<TemaFicha\b/.test(leer(f)), f).toBe(true)
    }
  })

  it('un clic en TemaFicha pide la ficha, y App.tsx la abre al costado sin cambiar de pantalla', () => {
    const ficha = leer('ficha.tsx'), app = leer('App.tsx')
    expect(ficha).toMatch(/onClick=\{\(e\) => \{ e\.stopPropagation\(\); abrirFicha\(id\) \}\}/)
    expect(app).toMatch(/useAbrirFicha\(sel\.mirar\)/)
    // abrir la ficha elige el tema y no toca la pantalla (setPage): seguís donde estabas
    const ver = /const mirar = useCallback\(\(id: number\) => \{([^}]*)\}/.exec(leer('hooks/useSelection.ts'))?.[1] ?? ''
    expect(ver).toContain('setSelected(id)')
    expect(ver).not.toContain('setPage')
    // y el panel de la ficha se muestra en cualquier pantalla (no solo en la biblioteca), salvo la ficha grande y Escuchando
    expect(app).toMatch(/\{alCostado && <AlCostado tema=\{selectedTrack\}/)
    expect(leer('AlCostado.tsx')).toMatch(/if \(cuantos\)[^]*if \(!tema\) return null[^]*<Detail t=\{tema\}/)
    expect(app).toContain("const alCostado = page !== 'ficha' && page !== 'escuchando'")
  })
})
