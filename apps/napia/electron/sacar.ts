// NAPIA, la X de Bajando (el autor, 15/12: «sacar de los siguientes de la lista con una x»): saca un tema de la lista que está
// bajando. La lista continua lo deja de buscar (core/sockseek/continua.ts, `sacar`: si ya está en la corrida, se lo pide a sockseek
// sin cortar la lista) y sale también de la lista guardada en la tanda, así no vuelve si la lista se retoma (por su renglón: ahí puede estar
// escrito distinto, con «Remaster»).
import type { ListaContinua } from '@paila/core/sockseek/continua'
import type { TandaItem } from '@paila/shared/napia'
import { mismoRenglon } from '@paila/shared/como-se-pide'

/** true si se sacó; `alCambiarLista`: la lista guardada cambió (hay que guardar la tanda); `alCambiar`: avisarle a la pantalla. */
export async function sacarDeLista(lista: ListaContinua | null, item: TandaItem | null, artist: string, title: string, alCambiarLista: () => void, alCambiar: () => void): Promise<boolean> {
  const t = lista?.tracks.find((x) => x.artist === artist && x.title === title)
  if (!lista || !t || !await lista.sacar(t)) return false
  alCambiar()
  if (item) {
    item.list = { ...item.list, tracks: item.list.tracks.filter((x) => !mismoRenglon(x, t) && !(x.artist === artist && x.title === title)) }
    alCambiarLista()
  }
  return true
}
