// El motivo de una tanda de la papelera, en el idioma de la app. En la base queda como se guardó (`trash_log.reason`, siempre en
// castellano) y se traduce al mostrarlo: la pantalla Papelera, Vaciar la papelera, el Historial y la ficha del tema.
import { textos } from './idioma'

const T = textos({ duplicados: { es: 'Duplicados', en: 'Duplicates' } })

/** El único motivo que escribe PAILA es «Duplicados»; cualquier otro se muestra tal cual. */
export const motivoDePapelera = (guardado: string | null): string | null =>
  guardado === 'Duplicados' /* idioma-ok: así se guarda */ ? T.duplicados : guardado
