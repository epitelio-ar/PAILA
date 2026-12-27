// Los textos de Sonido, una sola historia (Sonido.tsx), en castellano y en inglés.
import { cant, num, textos } from '@paila/shared/idioma'
import { LUGAR } from '@paila/shared/lugares'

export const T = textos({
  titulo: LUGAR.sonido,
  sub: { es: 'Lo que suena mal, lo que te falta y lo que llegó, en un solo lugar. NAPIA baja; vos aplicás.', en: "What sounds bad, what you're missing and what arrived, in one place. NAPIA downloads; you apply." },
  // null: todavía se está contando, y no se dice «(0)»; con temas sin escuchar, el número es «por ahora»
  malTitulo: { es: (k: number | null, faltan = 0) => `Suenan mal${k == null || (!k && faltan) ? ': contando…' : ` (${num(k)}${faltan ? ' por ahora' : ''})`}`, en: (k: number | null, faltan = 0) => `Sound bad${k == null || (!k && faltan) ? ': counting…' : ` (${num(k)}${faltan ? ' so far' : ''})`}` },
  malFaltan: { es: (k: number) => `PAILA todavía no escuchó ${cant(k, 'tema', 'temas')}.`, en: (k: number) => `PAILA hasn't listened to ${cant(k, 'track', 'tracks')} yet.` },
  malTip: {
    es: 'Temas que tenés pero suenan peor de lo que podrían: un MP3 muy comprimido (de pocos kbps), un falso sin pérdida (un "FLAC" que por dentro es un MP3) o uno inflado (guardado como si fuera mejor de lo que es). PAILA los escuchó todos; acá dice cómo suena cada uno, del que peor suena al que mejor.',
    en: "Tracks you have that sound worse than they could: a heavily compressed (low-kbps) MP3, a fake lossless (a \"FLAC\" that's really an MP3) or an inflated one (saved as if it were better than it is). PAILA listened to all of them; here it says how each one sounds, from the worst-sounding to the best.",
  },
  // sin música, «todo está en buena calidad» era mentira (pasada de diseño, 13/12)
  malSinMusica: { es: 'Todavía no hay música en tu carpeta para escuchar.', en: 'There is no music in your folder to listen to yet.' },
  malNada: { es: 'Nada suena mal: todo está en buena calidad.', en: 'Nothing sounds bad: everything is in good quality.' },
  mandarMal: { es: (k: number) => `Buscar mejores con NAPIA: ${k === 1 ? 'el que suena mal' : `los ${num(k)} que suenan mal`}`, en: (k: number) => `Find better ones with NAPIA: ${k === 1 ? 'the one that sounds bad' : `the ${num(k)} that sound bad`}` },
  mandarTip: {
    es: 'NAPIA empieza a bajar sola, minimizada, del que peor suena al que mejor: el avance se ve acá arriba y, al terminar, queda minimizada. Solo se queda con copias claramente mejores que la tuya; lo trucho lo aparta.',
    en: 'NAPIA starts downloading on its own, minimized, from the worst-sounding to the best: the progress shows up here at the top and, when it finishes, it stays minimized. It only keeps copies clearly better than yours; fakes are set aside.',
  },
  noSeMandan: { es: (k: number) => `No se mandan a NAPIA: ${num(k)} · por qué`, en: (k: number) => `Not sent to NAPIA: ${num(k)} · why` },
  noSeMandanTip: {
    es: 'Temas que no se pueden conseguir buscándolos así: sin artista, con un título genérico («Pista 12»), con un artista que no es uno («Efectos de Sonido», un género), producciones tuyas o karaokes. NAPIA los buscaba mal y tardaba en empezar a bajar lo demás. Si igual querés probar, mandalos a mano.',
    en: "Tracks that can't be found by searching them like this: no artist, a generic title (\"Track 12\"), an \"artist\" that isn't one (\"Sound Effects\", a genre), your own productions or karaokes. NAPIA searched for them badly and took longer to start downloading the rest. If you still want to try, send them by hand.",
  },
  masAfuera: { es: (k: number) => `… y ${num(k)} más.`, en: (k: number) => `… and ${num(k)} more.` },
  mandarIgual: { es: (k: number) => `Mandar a NAPIA igual: ${num(k)}`, en: (k: number) => `Send to NAPIA anyway: ${num(k)}` },
  mandando: { es: 'Mandando a NAPIA…', en: 'Sending to NAPIA…' },
  mandado: { es: (k: number) => `${cant(k, 'tema', 'temas')} para NAPIA: ya está bajando.`, en: (k: number) => `${cant(k, 'track', 'tracks')} for NAPIA: it's already downloading.` },
  bandeja: { es: ' La Bandeja vigila lo que baja.', en: ' The Inbox watches what it downloads.' },
  seSuma: { es: 'Se suma a lo que ya está bajando.', en: "It's added to what's already downloading." },
  faltanTitulo: { es: (k: number | null) => `Te faltan${k == null ? ': contando…' : ` (${num(k)})`}`, en: (k: number | null) => `You're missing${k == null ? ': counting…' : ` (${num(k)})`}` },
  faltanTip: {
    es: 'Los temas de tus listas que no tenés, y los que les faltan a tus discos.',
    en: "The tracks from your lists that you don't have, and the ones missing from your albums.",
  },
  faltanNada: { es: 'No te falta nada de tus listas.', en: "You're not missing anything from your lists." },
  mandarFaltan: { es: (k: number) => `Buscar con NAPIA: ${k === 1 ? 'el que te falta' : `los ${num(k)} que te faltan`}`, en: (k: number) => `Find with NAPIA: ${k === 1 ? "the one you're missing" : `the ${num(k)} you're missing`}` },
  verTodos: { es: (k: string) => `Ver los ${k}`, en: (k: string) => `See all ${k}` },
  llegaronTitulo: { es: 'Llegaron', en: 'Arrived' },
  llegaronTip: {
    es: 'Lo que bajó NAPIA (o dejaste en la Bandeja). PAILA lo reconoce por cómo suena, mira si es mejor que el tuyo y, si lo es, lo suma a lo que vas a aplicar. Lo que no es mejor no se toca.',
    en: "What NAPIA downloaded (or you left in the Inbox). PAILA recognizes it by how it sounds, checks whether it's better than yours and, if so, adds it to what you're going to apply. What isn't better is left alone.",
  },
  sinBandeja: { es: 'Todavía no llegó nada. Lo que baje NAPIA aparece acá solo.', en: "Nothing has arrived yet. What NAPIA downloads shows up here on its own." },
  // NAPIA baja adentro de tu música y no hay Bandeja: ahí no espera, lo suma el escaneo y aparece en Tu música, no acá
  sinBandejaMusica: { es: 'Todavía no llegó nada. NAPIA baja adentro de tu música: lo que baje aparece solo en Tu música.', en: 'Nothing has arrived yet. NAPIA downloads inside your music: what it downloads shows up in Your music on its own.' },
  nadaTodavia: { es: 'Todavía no llegó nada nuevo.', en: 'Nothing new has arrived yet.' },
  revisando: { es: (k: number) => `Revisando ${cant(k, 'archivo', 'archivos')}…`, en: (k: number) => `Checking ${cant(k, 'file', 'files')}…` },
  mejoresTexto: {
    es: (k: number) => `${cant(k, 'copia mejor ya está', 'copias mejores ya están')} en lo que vas a aplicar. Destildá la que no quieras.`,
    en: (k: number) => `${cant(k, 'better copy is', 'better copies are')} already in what you're going to apply. Untick any you don't want.`,
  },
  mejoresTip: {
    es: 'Al aplicar, tu copia va a la papelera de PAILA y la nueva toma su lugar con tus tags, tu tapa y tu nombre (cambia solo la extensión); sigue en todas tus playlists. Se deshace desde el Historial.',
    en: "When you apply, your copy goes to PAILA's Trash and the new one takes its place with your tags, cover and name (only the extension changes); it stays in all your playlists. You can undo it from History.",
  },
  aplicar: { es: (k: number) => `Aplicar ${cant(k, 'copia mejor', 'copias mejores')}`, en: (k: number) => `Apply ${cant(k, 'better copy', 'better copies')}` },
  aplicarPreg: { es: (k: number) => `¿Cambiar ${cant(k, 'tema', 'temas')} por la copia mejor que llegó?`, en: (k: number) => `Swap ${cant(k, 'track', 'tracks')} for the better copy that arrived?` },
  siAplicar: { es: 'Sí, aplicar', en: 'Yes, apply' },
  nuevos: { es: (k: number) => `${cant(k, 'tema que no tenías llegó', 'temas que no tenías llegaron')}.`, en: (k: number) => `${cant(k, 'track you were missing', 'tracks you were missing')} arrived.` },
  pasar: { es: 'Pasar a tu Música', en: 'Move to your Music' },
  conSuDisco: { es: (k: number) => `Con el resto de su disco, pasan ${k}.`, en: (k: number) => `With the rest of their album, ${k} move.` },
  otrosMas: { es: (k: number) => `… y ${cant(k, 'más', 'más')}, en la Bandeja.`, en: (k: number) => `… and ${cant(k, 'more', 'more')}, in the Inbox.` },
  otros: { es: (k: number) => `${cant(k, 'no sirvió o hay que mirarlo', 'no sirvieron o hay que mirarlos')}`, en: (k: number) => `${cant(k, "didn't qualify or needs a look", "didn't qualify or need a look")}` },
  noSirven: { es: (k: number) => cant(k, 'no mejora el tuyo', 'no mejoran los tuyos'), en: (k: number) => cant(k, "doesn't beat yours", "don't beat yours") },
  paraMirar: { es: (k: number) => `${num(k)} para mirar`, en: (k: number) => `${num(k)} to check` },
  conError: { es: (k: number) => cant(k, 'no se pudo revisar', 'no se pudieron revisar'), en: (k: number) => `${num(k)} couldn't be checked` },
  verBandeja: { es: 'Ver en la Bandeja', en: 'See in the Inbox' },
  arreglosTitulo: { es: 'Arreglos de sonido', en: 'Sound fixes' },
  arreglosTip: { es: 'Arreglos que no cambian de copia: se proponen, los aplicás y se deshacen como todo.', en: "Fixes that don't change the copy: they're proposed, you apply them and they can be undone like everything else." },
  volumen: { es: 'Volumen parejo', en: 'Even volume' },
  volumenTexto: { es: 'Que todos suenen igual de fuerte (solo un dato en el tag).', en: 'So all of them play equally loud (just a value in the tag).' },
  silencios: { es: 'Recortar silencios', en: 'Trim silences' },
  silenciosTexto: { es: 'Que no tarden en arrancar ni queden callados al final.', en: "So they don't take long to start or stay silent at the end." },
  todoBien: { es: 'Todo suena bien y no te falta nada.', en: "Everything sounds good and you're not missing anything." },
})

/** «Llegaron» sin Bandeja: dónde va a aparecer lo que baje NAPIA (`napiaBaja`, de ipc/sonido.ts). */
export const sinLlegadas = (napiaBaja?: string | null) => (napiaBaja === 'musica' ? T.sinBandejaMusica : T.sinBandeja)
