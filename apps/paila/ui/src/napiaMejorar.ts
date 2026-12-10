// «Buscar mejor copia con NAPIA» desde la ficha o una selección: manda esos temas y dice qué pasó. Antes, si ninguno se podía
// buscar (les falta el artista o el título) o NAPIA no abría, el botón no hacía nada a la vista (auditoría del 09/12).
import { textos } from '@paila/shared/idioma'
import { toast } from './toast'

const T = textos({
  ninguno: { es: 'Ninguno de estos temas se puede buscar: les falta el artista o el título.', en: 'None of these tracks can be searched: they have no artist or no title.' },
})

/** Qué decir según cuántos temas se mandaron (null = nada: NAPIA ya se abrió con la lista). */
export const avisoMejorar = (mandados: number): string | null => (mandados > 0 ? null : T.ninguno)

export async function mejorarConNapia(ids: number[]) {
  try { const aviso = avisoMejorar(await window.paila.mejorarConNapia(ids)); if (aviso) toast(aviso, 'info') } catch (e) { toast((e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''), 'error') }
}
