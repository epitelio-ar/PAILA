// Los textos de la ventana «¿Armo la playlist?» que pide NAPIA (PlaylistDeNapia.tsx), en castellano e inglés.
import { cant, num, textos } from '@paila/shared/idioma'

const temas = (k: number) => cant(k, 'tema', 'temas'), tracks = (k: number) => cant(k, 'track', 'tracks')
export const T = textos({
  titulo: { es: (l: string) => `¿Armo la playlist «${l}»?`, en: (l: string) => `Make the playlist «${l}»?` },
  completar: { es: (l: string) => `¿Completo la playlist «${l}»?`, en: (l: string) => `Complete the playlist «${l}»?` },
  /** `orden`: ¿va en el de la lista? null: todavía no se sabe. */
  sub: { es: (orden: boolean | null): string => `Es la lista que bajó NAPIA${orden ? ', en el mismo orden' : orden === false ? '; en qué orden estaba no se guardó' : ''}. Todavía no se tocó nada.`, en: (orden: boolean | null): string => `The list NAPIA downloaded${orden ? ', in the same order' : orden === false ? "; its order wasn't saved" : ''}. Nothing has been touched yet.` },
  yaHay: { es: (l: string, x: string) => `Ya tenés una «${l}»: esta va a ser «${x}».`, en: (l: string, x: string) => `You already have a «${l}»: this one will be «${x}».` },
  mirando: { es: 'Mirando qué tenés de la lista…', en: 'Checking what you have from the list…' },
  // la cuenta: cada parte dice qué pasa con esos temas
  yaEstan: { es: (k: number): string => `${temas(k)} ya ${k === 1 ? 'está' : 'están'} en tu música`, en: (k: number): string => `${tracks(k)} already in your music` },
  pasan: { es: (k: number): string => `${temas(k)} ${k === 1 ? 'pasa' : 'pasan'} de la Bandeja a tu música`, en: (k: number): string => `${tracks(k)} moving from the Inbox to your music` },
  esperan: { es: (k: number): string => `${temas(k)} ${k === 1 ? 'entra' : 'entran'} después`, en: (k: number): string => `${tracks(k)} joining later` },
  deciden: { es: (k: number): string => `${temas(k)} para decidir en la Bandeja`, en: (k: number): string => `${tracks(k)} to decide in the Inbox` },
  dudan: { es: (k: number): string => `${temas(k)} para que confirmes`, en: (k: number): string => `${tracks(k)} for you to confirm` },
  faltan: { es: (k: number): string => `${k === 1 ? 'falta' : 'faltan'} ${num(k)}`, en: (k: number): string => `${num(k)} missing` },
  seSuman: { es: 'Lo que falta queda anotado con la lista, en «Traer una lista», y se suma a su lugar si llega.', en: "What's missing is noted with the list, in «Bring in a list», and joins in its place if it arrives." },
  // dónde está cada uno
  dMusica: { es: 'en tu música', en: 'in your music' },
  dOtraCopia: { es: 'en tu música; la copia que llegó queda en la Bandeja', en: 'in your music; the copy that arrived stays in the Inbox' },
  dice: { es: (x: string) => `sus datos dicen «${x}»`, en: (x: string) => `its tags say “${x}”` },
  dMejor: { es: 'en tu música; llegó una copia mejor: reemplazala en la Bandeja', en: 'in your music; a better copy arrived: replace it in the Inbox' },
  dDecidir: { es: 'puede ser uno que ya tenés: decidilo en la Bandeja', en: 'it may be one you already have: decide in the Inbox' },
  dSumando: { es: 'PAILA lo está sumando', en: 'PAILA is adding it' },
  dMirando: { es: 'la Bandeja todavía no lo revisó', en: "the Inbox hasn't checked it yet" },
  dDudoso: { es: (f: string) => `se parece a «${f}»: confirmalo después en Traer una lista`, en: (f: string) => `looks like «${f}»: confirm it later in Bring a list` },
  dFalta: { es: 'falta', en: 'missing' },
  dQueda: { es: 'queda en la Bandeja', en: 'stays in the Inbox' },
  escuchar: { es: 'para que lo escuches antes', en: 'for you to listen to first' },
  pasar: { es: (t: string) => `Pasar «${t}» a tu música`, en: (t: string) => `Move «${t}» to your music` },
  sinBandeja: { es: 'La Bandeja no mira la carpeta donde baja NAPIA: por eso no los puede pasar a tu música.', en: "The Inbox isn't watching NAPIA's download folder, so it can't move them to your music." },
  vigilar: { es: 'Que la mire', en: 'Watch it' },
  noSePuede: { es: 'Esa carpeta no puede ser la Bandeja: elegí otra desde la Bandeja.', en: "That folder can't be the Inbox: pick another from the Inbox." },
  sinMusica: { es: 'La carpeta de tu Música no está conectada: la playlist se arma igual, y los temas se pasan cuando la conectes.', en: "Your Music folder isn't connected: the playlist is made anyway, and the tracks can be moved when you connect it." },
  armar: { es: 'Armar la playlist', en: 'Make the playlist' },
  completarla: { es: 'Completar la playlist', en: 'Complete the playlist' },
  pasarPreg: { es: (k: number) => `¿${k === 1 ? 'Paso 1 tema' : `Paso ${num(k)} temas`} a tu música y armo la playlist?`, en: (k: number) => `Move ${tracks(k)} to your music and make the playlist?` },
  armando: { es: 'Armando…', en: 'Making it…' },
  ahoraNo: { es: 'Ahora no', en: 'Not now' },
  ahoraNoTip: { es: 'Vuelve a preguntar la próxima vez que abras PAILA.', en: 'Asks again the next time you open PAILA.' },
  noLaQuiero: { es: 'No la quiero', en: "I don't want it" },
  lista: { es: (l: string) => `Playlist «${l}» armada.`, en: (l: string) => `Playlist «${l}» made.` },
  entrando: { es: (k: number) => ` ${k === 1 ? 'El que pasó entra' : `Los ${num(k)} que pasaron entran`} apenas PAILA ${k === 1 ? 'lo lea' : 'los lea'}.`, en: (k: number) => ` The ${k === 1 ? 'one' : num(k)} just moved will join as soon as PAILA reads ${k === 1 ? 'it' : 'them'}.` },
  fallaron: { es: (k: number, por: string) => `${cant(k, 'tema no se pudo pasar', 'temas no se pudieron pasar')}: ${k === 1 ? 'sigue' : 'siguen'} en la Bandeja (${por}).`, en: (k: number, por: string) => `${tracks(k)} couldn't be moved: still in the Inbox (${por}).` },
})
