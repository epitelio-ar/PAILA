// Bajando (NAPIA): el renglón del intento de la carpeta entera de un disco, arriba de la lista de temas (que siguen a la vista). Mientras
// corre dice en qué está; al terminar, qué trajo y por qué sigue tema por tema.
import { Info } from '@paila/diseno'
import type { IntentoCarpeta } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'
import { fraseFase } from './fase'
import { n } from './textos'

const T = textos({
  // qué es (un disco pedido entero, o los discos de una lista de los que se piden varios temas) y en qué está
  disco: { es: 'Primero, el disco entero de una sola persona', en: 'First, the whole album from a single person' },
  discos: { es: 'Primero, la carpeta de cada disco del que pedís varios temas', en: 'First, the folder of each album you asked several tracks from' },
  carpetaTip: {
    es: 'Una sola persona con la carpeta completa: todos los temas de la misma edición y una búsqueda en vez de una por tema. Si en un par de minutos nadie empieza a mandarla, o empieza y después deja de avanzar, sigue tema por tema.',
    en: 'A single person with the complete folder: every track from the same edition and one search instead of one per track. If nobody starts sending it within a couple of minutes, or it starts and then stops moving, it goes track by track.',
  },
  carpetaVa: { es: (l: string, d: string) => ` · ${l} de ${d} llegaron`, en: (l: string, d: string) => ` · ${l} of ${d} arrived` },
  carpetaDespues: { es: ' · cuando termina de bajar, se revisa cada tema y pasa a la lista', en: ' · when it finishes downloading, each track is checked and moved to the list' },
  carpetaTrajo: { es: (l: string, d: string) => `La carpeta entera trajo ${l} de ${d}; lo demás va tema por tema.`, en: (l: string, d: string) => `The whole folder brought ${l} of ${d}; the rest goes track by track.` },
  // no queda nada de la lista para ir a buscar tema por tema
  carpetaTrajoTodo: { es: (l: string, d: string) => `La carpeta entera trajo ${l} de ${d}.`, en: (l: string, d: string) => `The whole folder brought ${l} of ${d}.` },
  carpetaSinNinguno: { es: 'De la carpeta entera no quedó ningún tema: va tema por tema.', en: 'No track from the whole folder could be kept: it goes track by track.' },
  carpetaNada: { es: 'Nadie mandó la carpeta entera: va tema por tema.', en: 'Nobody sent the whole folder: it goes track by track.' },
  // empezó a llegar y se frenó: no es que «nadie la mandó»
  carpetaFrenada: { es: 'La carpeta entera empezó a llegar pero dejó de avanzar: va tema por tema.', en: 'The whole folder started arriving but stopped moving: it goes track by track.' },
  // se rompió algo en el medio: tampoco es que «nadie la mandó»
  carpetaError: { es: 'La carpeta entera se cortó por un error: va tema por tema.', en: 'The whole folder stopped because of an error: it goes track by track.' },
  carpetaConError: { es: ' Se cortó por un error: quedó lo que ya se había guardado.', en: ' It stopped because of an error: what was already saved was kept.' },
  carpetaPerdidos: {
    es: (k: number) => ` ${k === 1 ? 'Un tema que había llegado no apareció al ir a guardarlo: se busca suelto.' : `${n(k)} temas que habían llegado no aparecieron al ir a guardarlos: se buscan sueltos.`}`,
    en: (k: number) => ` ${k === 1 ? "One track that had arrived wasn't there when saving it: it is searched for on its own." : `${n(k)} tracks that had arrived weren't there when saving them: they are searched for on their own.`}`,
  },
  carpetaSeFreno: {
    es: (k: number) => ` ${k === 1 ? 'Dejó de avanzar y NAPIA no la siguió esperando: quedó lo que ya había llegado entero.' : `${n(k)} carpetas dejaron de avanzar y NAPIA no las siguió esperando: quedó lo que ya había llegado entero.`}`,
    en: (k: number) => ` ${k === 1 ? 'It stopped moving and NAPIA stopped waiting for it: what had fully arrived was kept.' : `${n(k)} folders stopped moving and NAPIA stopped waiting for them: what had fully arrived was kept.`}`,
  },
  carpetaSinReconocer: {
    es: (k: number) => ` ${k === 1 ? 'Un tema bajó con la carpeta pero no se pudo reconocer cuál de los archivos era: se busca suelto.' : `${n(k)} temas bajaron con la carpeta pero no se pudo reconocer cuáles de los archivos eran: se buscan sueltos.`}`,
    en: (k: number) => ` ${k === 1 ? 'One track was downloaded with the folder but its file could not be recognised: it is searched for on its own.' : `${n(k)} tracks were downloaded with the folder but their files could not be recognised: they are searched for on their own.`}`,
  },
  carpetaTruchos: { es: (t: number) => ` (${cant(t, 'llegó trucho', 'llegaron truchos')})`, en: (t: number) => ` (${t} arrived bogus)` },
})

/**
 * El intento de la carpeta entera: en qué está mientras corre; al terminar, qué trajo (los temas siguen a la vista abajo). `quedan`:
 * hay temas de la lista sin terminar. Se mira cada tema y no los totales: `llegaron` y `de` cuentan el disco entero, y la lista puede
 * tener menos (lo que ya tenías se saltea) o más (una lista común, con temas sueltos).
 */
export default function RenglonCarpeta({ carpeta, esDisco, quedan }: { carpeta: IntentoCarpeta; esDisco: boolean; quedan: boolean }) {
  if (!carpeta.de) return null // todos los discos ya estaban de una vez anterior: no hubo carpeta que pedir
  const truchos = carpeta.truchos ? T.carpetaTruchos(carpeta.truchos) : ''
  if (!carpeta.fase) {
    return <p className="small muted temas-carpeta">{carpeta.llegaron ? (quedan ? T.carpetaTrajo : T.carpetaTrajoTodo)(n(carpeta.llegaron), n(carpeta.de)) : carpeta.error ? T.carpetaError : carpeta.frenadas ? T.carpetaFrenada : carpeta.truchos || carpeta.sinReconocer || carpeta.perdidos ? T.carpetaSinNinguno : T.carpetaNada}{truchos}{carpeta.llegaron && carpeta.error ? T.carpetaConError : ''}{carpeta.llegaron && carpeta.frenadas ? T.carpetaSeFreno(carpeta.frenadas) : ''}{carpeta.sinReconocer ? T.carpetaSinReconocer(carpeta.sinReconocer) : ''}{carpeta.perdidos ? T.carpetaPerdidos(carpeta.perdidos) : ''}</p>
  }
  // mientras baja todavía no «llegó» ninguno de esta carpeta (se revisan al final): se dice eso, y lo que ya llegó de otras, si hay
  const bajando = carpeta.fase.tipo === 'bajando'
  // en la cola con los archivos ya pedidos, la frase ya dice que no llegó ninguno
  const sinCuenta = (bajando || (carpeta.fase.tipo === 'enCola' && !!carpeta.fase.archivos)) && !carpeta.llegaron
  return (
    <p className="small temas-carpeta">
      <b>{esDisco ? T.disco : T.discos}</b><Info tip={T.carpetaTip} />
      <span className="muted">{fraseFase(carpeta.fase)}{sinCuenta ? '' : T.carpetaVa(n(carpeta.llegaron), n(carpeta.de))}{bajando ? T.carpetaDespues : ''}{truchos}</span>
    </p>
  )
}
