// Los textos de Bajada (sección Bajando), en castellano y en inglés (ver @paila/shared/idioma).
import { cant, textos } from '@paila/shared/idioma'

export const T = textos({
  // la única cuenta (avanceDe): la misma del menú, de la solapa Llegaron y de PAILA
  llegaron: { es: (k: number, a: string, b: string) => `${k === 1 ? 'Llegó' : 'Llegaron'} ${a} de ${b}.`, en: (_k: number, a: string, b: string) => `${a} of ${b} arrived.` },
  laDe: { es: (l: string, a: string, b: string) => `«${l}», la ${a} de ${b} listas. `, en: (l: string, a: string, b: string) => `«${l}», list ${a} of ${b}. ` },
  loQueElegiste: { es: (l: string) => `Lo que elegiste de «${l}». `, en: (l: string) => `What you picked from «${l}». ` },
  elegiste: { es: (d: string) => `Elegiste ${d}: baja apenas termine esta lista`, en: (d: string) => `You picked ${d}: it downloads as soon as this list finishes` },
  paraBajar: { es: (t: string, k: number) => `${t} ${k === 1 ? 'tema' : 'temas'} para bajar.`, en: (t: string, k: number) => `${t} ${k === 1 ? 'track' : 'tracks'} to download.` },
  nadaPara: { es: 'No hay nada para bajar.', en: 'Nothing to download.' },
  enListas: { es: (l: string) => `En ${l} listas. `, en: (l: string) => `In ${l} lists. ` },
  seguir: { es: 'Seguir bajando', en: 'Keep downloading' },
  sinFreno: { es: 'Este sockseek no es el que trae NAPIA', en: "This sockseek isn't the one that comes with NAPIA" },
  sinFrenoResto: {
    es: ': al buscar satura el router (por un rato no anda ni internet), así que casi nada baja.',
    en: ': when it searches it overloads the router (for a while not even the internet works), so almost nothing downloads.',
  },
  soulseekQt: {
    es: 'SoulseekQt está abierto. Si usa la misma cuenta, cerralo antes de bajar: Soulseek no deja entrar dos veces con la misma cuenta.',
    en: "SoulseekQt is open. If it uses the same account, close it before downloading: Soulseek doesn't let the same account sign in twice.",
  },
  verTuya: { es: 'Ver la tuya', en: 'See yours' },
  otraFormaUno: { es: 'Buscar de otra forma', en: 'Search another way' },
  verBajado: { es: 'Ver en PAILA', en: 'See in PAILA' },
  verBajadoTip: { es: 'Abre la Bandeja de PAILA con lo que bajó esta lista, para escucharlo y pasarlo a tu Música', en: 'Opens the PAILA Inbox with what this list downloaded, to listen to it and move it into your Music' },
  verTuyaTip: { es: 'Abre PAILA en tu copia de este tema, para escucharla y compararla', en: 'Opens PAILA on your copy of this track, to listen to it and compare' },
  cortarTodo: { es: 'Parar todo', en: 'Stop all' },
  cortar: { es: 'Parar', en: 'Stop' },
  cortarTip: {
    es: 'Para esta lista y frena la tanda: las que faltan quedan en espera. Lo bajado queda, y lo que estaba a medias sigue la próxima vez',
    en: 'Stops this list and pauses the batch: the remaining ones stay waiting. What was downloaded stays, and anything half-done resumes next time',
  },
  pararTip: {
    es: 'Lo bajado queda, y lo que estaba a medias sigue la próxima vez que bajes esta lista',
    en: 'What was downloaded stays, and anything half-done resumes the next time you download this list',
  },
  noEntra: {
    es: (ocupa: string, libre: string, disco: string) => `Esto puede ocupar hasta unos ${ocupa} y en ${disco} quedan ${libre}. Elegí otra carpeta en Ajustes (por ejemplo, en un disco externo), o bajá menos temas.`,
    en: (ocupa: string, libre: string, disco: string) => `This could take up to about ${ocupa}, and ${disco} has ${libre} left. Choose another folder in Settings (an external drive, for example), or download fewer tracks.`,
  },
  saltear: { es: 'Saltear esta lista', en: 'Skip this list' },
  saltearTip: { es: 'Para solo la lista que está bajando y sigue con la próxima', en: 'Stops only the list being downloaded and moves on to the next one' },
  faltaPreparar: { es: 'Falta preparar sockseek (arriba de todo).', en: 'sockseek still needs to be set up (at the very top).' },
  yaEstanTodos: {
    es: (varias: boolean) => `Todos los temas ${varias ? 'de estas listas' : 'de esta lista'} ya están en PAILA: no hay nada para bajar.`,
    en: (varias: boolean) => `All the tracks ${varias ? 'in these lists' : 'in this list'} are already in PAILA: there's nothing to download.`,
  },
  faltaConfirmar: { es: 'Falta confirmar dónde guardar (arriba: «Sí, guardar acá»).', en: 'You still need to confirm where to save (above: “Yes, save here”).' },
  minimizar: { es: 'Podés minimizar NAPIA: sigue sola.', en: 'You can minimize NAPIA: it keeps going on its own.' },
  noArranco: { es: 'No se pudo arrancar sockseek: ', en: "Couldn't start sockseek: " },
  noProbarMas: { es: 'No probar más', en: 'Stop trying' },
  tandaFrenada: {
    es: (motivo: string, quedan: number) => !quedan ? `La tanda se frenó: ${motivo}` : `La tanda se frenó: ${motivo} ${quedan === 1 ? 'Queda 1 lista en espera' : `Quedan ${cant(quedan, 'lista', 'listas')} en espera`}: cuando quieras, apretá «Seguir con la tanda».`,
    en: (motivo: string, quedan: number) => !quedan ? `The batch stopped: ${motivo}` : `The batch stopped: ${motivo} ${quedan === 1 ? '1 list is still waiting' : `${cant(quedan, 'list', 'lists')} are still waiting`}: whenever you want, press “Continue the batch”.`,
  },
  abrirCuenta: { es: 'Abrir «Cuenta de Soulseek»', en: 'Open “Soulseek account”' },
  noConseguidosTip: {
    es: (a: string, b: string) => `${a} nadie lo tenía; ${b} no se pudieron bajar o llegaron y no servían (truchas, otra versión, o no mejores que la tuya). Cada tema dice por qué.`,
    en: (a: string, b: string) => `${a} nobody had; ${b} couldn't be downloaded or arrived and were no use (fake quality, another version, or no better than yours). Each track says why.`,
  },
  cortasteBajada: { es: 'La paraste: lo que estaba a medio bajar se retoma al seguir.', en: 'You stopped it: what was half-downloaded resumes when you continue.' },
  otraBusquedaTip: {
    es: 'Sin el feat., sin (Remastered…), solo título y artista principal o la versión original: vos elegís',
    en: 'Without the feat., without (Remastered…), only title and main artist, or the original version: you choose',
  },
  seguirTanda: {
    es: (c: string, l: number) => `Seguir con la tanda (${c} ${l === 1 ? 'lista' : 'listas'})`,
    en: (c: string, l: number) => `Continue the batch (${c} ${l === 1 ? 'list' : 'lists'})`,
  },
  bajarTanda: { es: (_l: string, t: string) => `Bajar todo (${t})`, en: (_l: string, t: string) => `Download all (${t})` },
  bajarCon: { es: (t: string, k: number) => `Bajar ${t} ${k === 1 ? 'tema' : 'temas'}`, en: (t: string, k: number) => `Download ${t} ${k === 1 ? 'track' : 'tracks'}` },
})
