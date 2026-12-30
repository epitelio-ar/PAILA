// La oreja y cuánta cera tiene la música: la imagen y el título de cada nivel, una sola vez para el Inicio y Arreglar (la cuenta es de
// shared/oreja.ts). Sin temas suficientes no hay veredicto, y se dice.
import type { LibraryStats } from '@paila/shared/tableview'
import { minimoParaVeredicto, oreja } from '@paila/shared/oreja'
import { textos, tr } from '@paila/shared/idioma'
import oreja1 from './assets/oreja-1.png'
import oreja2 from './assets/oreja-2.png'
import oreja3 from './assets/oreja-3.png'
import oreja4 from './assets/oreja-4.png'
import oreja5 from './assets/oreja-5.png'

export const OREJAS = [oreja1, oreja2, oreja3, oreja4, oreja5]
/** El título de cada nivel («Tu música tiene limpia cera» no se dice). */
export const TITULO_OREJA: [string, string][] = tr({
  es: [['Tu música está', 'limpia'], ['Tu música tiene', 'un poquito de cera'], ['Tu música tiene', 'algo de cera'], ['Tu música tiene', 'bastante cera'], ['Tu música es', 'un desastre de cera']] as [string, string][],
  en: [['Your music is', 'clean'], ['Your music has', 'a little bit of wax'], ['Your music has', 'some wax'], ['Your music has', 'quite a lot of wax'], ['Your music is', 'a wax disaster']] as [string, string][],
})
const T = textos({
  sinSaber: { es: 'Todavía no escuché suficiente para decirte cómo suena', en: "I haven't listened to enough yet to tell you how it sounds" },
})

/** Cuánta cera, en palabras y en porcentaje (0 = limpia). `pct` null: todavía no se sabe. */
export function cera(stats: LibraryStats): { nivel: number; titulo: string; corto: string; pct: number | null } {
  const o = oreja(stats.music.byGrade)
  if (o.limpieza == null || o.analizados < minimoParaVeredicto(stats.music.total)) return { nivel: 0, titulo: T.sinSaber, corto: T.sinSaber, pct: null }
  const [a, b] = TITULO_OREJA[o.nivel]
  return { nivel: o.nivel, titulo: `${a} ${b}`, corto: b.charAt(0).toUpperCase() + b.slice(1), pct: 100 - o.limpieza }
}
export const Oreja = ({ nivel, className }: { nivel: number; className?: string }) => <img src={OREJAS[nivel]} alt="" className={className} />
