// «Bajar» vuelve a preguntarle a la Mac por el Llavero (apps/napia/electron/ipc.ts, `napia:start`): una vez por clic, aunque la tanda tenga
// varias listas; las que siguen solas no preguntan. NAPIA entera, con el sockseek de mentira (tests/napia-entera.ts).
import { expect, it, vi } from 'vitest'
import { abrir, hasta, lista } from './napia-entera'

const veces = vi.hoisted(() => ({ n: 0 }))
vi.mock('../apps/napia/electron/cuenta', () => ({ volverAPreguntar: () => { veces.n++ } }))

it('un clic, una vez, con dos listas en la tanda', async () => {
  const a = await abrir()
  a.pide('sumarATanda', lista('Primera', 'Uno')); a.pide('sumarATanda', lista('Segunda', 'Dos'))
  expect(veces.n).toBe(0)
  a.pide('start')
  await hasta(() => a.como().every((x) => x.endsWith('terminada')))
  expect(veces.n).toBe(1)
  a.pide('sumarATanda', lista('Tercera', 'Tres')); a.pide('start')
  await hasta(() => a.como().every((x) => x.endsWith('terminada')))
  expect(veces.n).toBe(2)
  await a.napia.cancel()
}, 40_000)
