// Los clics de la ventana «Cuenta de Soulseek» (apps/napia/ui/src/Cuenta.tsx): qué se le pide al proceso principal al poner la cuenta y al
// pasarla al Llavero, y qué cartel sale si falla (la cuenta está mal escrita, o no se pudo guardar). Sin ventana: la pieza se llama
// como función, con un `useState` propio, y se aprietan los botones de lo que devuelve.
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'
import type { SockseekInfo } from '@paila/shared/napia'

const memoria = vi.hoisted(() => ({ mia: false, valores: [] as unknown[], n: 0 }))
vi.mock('react', async (original) => {
  const de = await original<typeof import('react')>()
  const useState = (inicial: unknown) => {
    if (!memoria.mia) return (de.useState as (x: unknown) => unknown)(inicial)
    const i = memoria.n++
    if (!(i in memoria.valores)) memoria.valores[i] = inicial
    return [memoria.valores[i], (v: unknown) => { memoria.valores[i] = v }]
  }
  return { ...de, default: { ...de, useState }, useState }
})
const { MiCuenta, Llavero } = await import('../apps/napia/ui/src/Cuenta')

type Props = Record<string, never> & { children?: ReactNode; type?: string; onClick?: () => unknown; onChange?: (e: unknown) => void }
/** Una pieza andando: `ver` la dibuja con lo que recuerda, `piezas` da todo lo que devolvió. */
function andando<P>(Pieza: (p: P) => ReactNode, props: P) {
  memoria.valores = []
  const arbol = (): ReactNode => { memoria.mia = true; memoria.n = 0; try { return Pieza(props) } finally { memoria.mia = false } }
  const dentro = (x: ReactNode): ReactElement<Props>[] => (Array.isArray(x) ? x.flatMap(dentro) : isValidElement<Props>(x) ? [x, ...dentro(x.props.children)] : [])
  const buscar = (f: (p: Props) => boolean) => { const r = dentro(arbol()).find((x) => f(x.props)); if (!r) throw new Error('no está'); return r.props }
  return { ver: () => renderToStaticMarkup(<>{arbol()}</>), escribir: (type: string | undefined, value: string) => buscar((p) => !!p.onChange && p.type === type).onChange!({ target: { value } }), marcar: () => buscar((p) => p.type === 'checkbox').onChange!({ target: { checked: true } }), apretar: () => buscar((p) => !!p.onClick).onClick!() }
}

const info = { cuentaEnMac: true, cuentaLlavero: false, config: null, configDefault: 'x' } as unknown as SockseekInfo
const pedidos: unknown[][] = []
let contesta: () => unknown = () => info
beforeEach(() => {
  pedidos.length = 0; contesta = () => info
  const anotar = (que: string) => async (...a: unknown[]) => { pedidos.push([que, ...a]); return contesta() }
  vi.stubGlobal('window', { napia: { ponerCuenta: anotar('ponerCuenta'), elegirCuenta: anotar('elegirCuenta') } })
})
const llena = (i = info) => { const p = andando(MiCuenta, { info: i, onChange: () => {}, boton: 'Usar', lista: 'Listo' }); p.escribir(undefined, 'pepita'); p.escribir('password', 'Secreta1'); return p }

it('la casilla del Llavero va con la cuenta: sin marcarla, no; marcada, sí; y donde no se ofrece, nunca', async () => {
  await llena().apretar()
  const p = llena(); p.marcar(); await p.apretar()
  await llena({ ...info, cuentaEnMac: undefined }).apretar()
  expect(pedidos).toEqual([false, true, false].map((llavero) => ['ponerCuenta', 'pepita', 'Secreta1', llavero]))
  expect(p.ver()).toContain('Listo')
})

it('si falla, el cartel dice por qué: mal escrita, o no se pudo guardar', async () => {
  const falla = async (texto: string) => { contesta = () => { throw new Error(`Error invoking remote method 'napia:ponerCuenta': Error: ${texto}`) }; const p = llena(); await p.apretar(); return p.ver() }
  const MAL = 'Revisá el usuario y la contraseña', LUGAR = 'NAPIA no pudo guardar la cuenta en esta compu'
  const mal = await falla('cuenta'), lugar = await falla('EACCES: permission denied')
  expect(mal).toContain(MAL); expect(mal).not.toContain(LUGAR)
  expect(lugar).toContain(LUGAR); expect(lugar).not.toContain(MAL)
})

it('pasarla al Llavero y sacarla piden cosas distintas; si la Mac no deja, lo dice', async () => {
  contesta = () => ({ info, hecho: true })
  for (const cuentaLlavero of [false, true]) { const p = andando(Llavero, { info: { ...info, cuentaLlavero }, running: false, onChange: () => {} }); await p.apretar(); expect(p.ver()).not.toContain('No se pudo') }
  expect(pedidos).toEqual([['elegirCuenta', 'llavero'], ['elegirCuenta', 'archivo']])
  contesta = () => ({ info, hecho: false })
  const p = andando(Llavero, { info, running: false, onChange: () => {} })
  await p.apretar()
  expect(p.ver()).toContain('Tu contraseña quedó donde estaba')
})
