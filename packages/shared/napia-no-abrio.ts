// NAPIA no se abrió: lo que se dice (electron/abrirnapia.ts) y cómo lo reconoce la ventana para ofrecer «Abrir de nuevo» en el mismo aviso
// (ui/src/toast.tsx). Tests: tests/napia-no-abrio.test.tsx.
import { textos } from './idioma'

const T = textos({
  noAbrio: { es: 'NAPIA no se abrió', en: "NAPIA didn't open" },
  conLista: { es: 'La lista quedó guardada.', en: 'The list was saved.' },
  deNuevo: { es: 'Abrir de nuevo', en: 'Open again' },
})

export const textoNoAbrio = (por: string, conLista: boolean): string => `${T.noAbrio}: ${por.replace(/\.$/, '')}.${conLista ? ` ${T.conLista}` : ''}`
export const esNoAbrio = (texto: string): boolean => texto.startsWith(`${T.noAbrio}:`)
export const abrirDeNuevo = (): string => T.deNuevo
