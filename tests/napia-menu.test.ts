// El menú de arriba de NAPIA (apps/napia/electron/menu.ts): en castellano o inglés según PAILA, solo con lo que sirve (nada de
// recargar ni los enlaces de Electron), y cada renglón propio le pasa su pedido a la pantalla. El autor, 08/12: "no está ni en
// castellano". También que la ventana lo use: antes `autoHideMenuBar` y el color de fondo quedaban dentro de un comentario.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { menuDock, menuNapia } from '../apps/napia/electron/menu'
import { ponerIdioma } from '@paila/shared/idioma'
import type { MacMenuItem } from '@paila/shared/menumac'
import type { AccionMenu } from '@paila/shared/napia-cuenta'

const todos = (m: MacMenuItem[]): MacMenuItem[] => m.flatMap((x) => [x, ...todos(x.submenu ?? [])])
const armar = (mac = false, desarrollo = false) => {
  const pedidos: AccionMenu[] = []
  let acerca = 0
  const m = menuNapia({ mac, desarrollo, enviar: (a) => pedidos.push(a), acercaDe: () => { acerca++ } })
  return { m, pedidos, acerca: () => acerca }
}

describe('el menú de arriba de NAPIA', () => {
  it('en castellano: Archivo, Edición, Ver y Ayuda, con todos los renglones con nombre', () => {
    ponerIdioma('es')
    const { m } = armar()
    expect(m.map((x) => x.label)).toEqual(['Archivo', 'Edición', 'Ver', 'Ayuda'])
    for (const x of todos(m)) if (x.type !== 'separator') expect(x.label, JSON.stringify(x)).toBeTruthy()
    expect(m[0].submenu!.map((x) => x.label).filter(Boolean)).toEqual(['Abrir una lista…', 'Abrir la carpeta de lo bajado', 'Cuenta de Soulseek…', 'Abrir PAILA', 'Salir'])
  })
  it('en inglés si PAILA está en inglés', () => {
    ponerIdioma('en')
    try {
      expect(armar().m.map((x) => x.label)).toEqual(['File', 'Edit', 'View', 'Help'])
    } finally { ponerIdioma('es') }
  })
  it('sin lo que no sirve: recargar, cerrar ventana, ni herramientas de programador instalada', () => {
    const roles = todos(armar().m).map((x) => x.role).filter(Boolean)
    for (const r of ['reload', 'forceReload', 'toggleDevTools', 'close', 'windowMenu', 'help']) expect(roles).not.toContain(r)
    expect(todos(armar(false, true).m).map((x) => x.role)).toContain('toggleDevTools')
  })
  it('cada renglón propio le pasa su pedido a la pantalla', () => {
    const { m, pedidos, acerca } = armar()
    for (const x of todos(m)) x.click?.()
    expect(pedidos).toEqual(['abrirLista', 'carpeta', 'cuenta', 'abrirPaila', 'buscar', 'bajando', 'historial', 'compartir', 'ajustes', 'sockseek'])
    expect(acerca()).toBe(1)
  })
  it('en Mac: primero el menú del programa, y Salir y Acerca de quedan ahí (no repetidos)', () => {
    const { m, pedidos } = armar(true)
    expect(m[0].label).toBe('NAPIA')
    const roles = todos(m).map((x) => x.role)
    expect(roles.filter((r) => r === 'quit')).toHaveLength(1)
    expect(m.map((x) => x.label)).toEqual(['NAPIA', 'Archivo', 'Edición', 'Ver', 'Ventana', 'Ayuda'])
    for (const r of ['close', 'minimize']) expect(roles.filter((x) => x === r)).toHaveLength(1)
    expect(todos(m).filter((x) => x.label === 'Acerca de NAPIA')).toHaveLength(1)
    todos(m).find((x) => x.accelerator === 'Cmd+,')!.click!()
    expect(pedidos).toEqual(['ajustes'])
  })
  it('en Mac, el clic derecho del ícono abre PAILA sin pasar por la ventana, en los dos idiomas', () => {
    let veces = 0
    const m = menuDock(() => { veces++ })
    expect(m).toHaveLength(1)
    m[0].click!()
    expect([m[0].label, veces]).toEqual(['Abrir PAILA', 1])
    ponerIdioma('en')
    try { expect(menuDock(() => {})[0].label).toBe('Open PAILA') } finally { ponerIdioma('es') }
  })
  it('la ventana usa el menú y su color de fondo (no quedan dentro de un comentario)', () => {
    const main = fs.readFileSync('apps/napia/electron/main.ts', 'utf8')
    expect(main).toMatch(/^\s*backgroundColor: '#0e1013',/m)
    expect(main).toContain('Menu.setApplicationMenu(Menu.buildFromTemplate(menuNapia(')
  })
})
