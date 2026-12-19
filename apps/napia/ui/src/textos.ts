// Las palabras de NAPIA (las mismas que PAILA, docs/GLOSARIO.md), en castellano y en inglés (ver @paila/shared/idioma): cómo se dice cada estado de un tema y las ⓘ de los términos.
import type { TonoPildora } from '@paila/diseno'
import type { TrackState } from '@paila/shared/napia'
import { num, textos } from '@paila/shared/idioma'

const E = textos({
  espera: { es: 'En espera', en: 'Waiting' },
  buscando: { es: 'Buscando', en: 'Searching' },
  bajando: { es: 'Bajando', en: 'Downloading' },
  bajado: { es: 'Bajado', en: 'Downloaded' },
  yaEstaba: { es: 'Ya estaba', en: 'Already had it' },
  noEncontrado: { es: 'No se encontró', en: 'Not found' },
  fallo: { es: 'No se pudo', en: "Couldn't get it" },
  cancelado: { es: 'Parado', en: 'Stopped' },
  enCola: { es: 'En cola', en: 'Queued' },
  enColaSub: { es: 'Esperando su turno con quien lo tiene: todavía no empezó a llegar', en: "Waiting for its turn with whoever has it: it hasn't started arriving yet" },
})

export const ESTADO: Record<TrackState, { tone: TonoPildora; label: string }> = {
  espera: { tone: 'neutro', get label() { return E.espera } },
  buscando: { tone: 'neutro', get label() { return E.buscando } },
  bajando: { tone: 'acento', get label() { return E.bajando } },
  bajado: { tone: 'ok', get label() { return E.bajado } },
  yaEstaba: { tone: 'info', get label() { return E.yaEstaba } },
  noEncontrado: { tone: 'atencion', get label() { return E.noEncontrado } },
  fallo: { tone: 'error', get label() { return E.fallo } },
  cancelado: { tone: 'neutro', get label() { return E.cancelado } },
}

/**
 * El estado que se muestra de un tema. «Bajando» recién cuando empieza a llegar: mientras espera en la cola de la otra persona
 * (sockseek ya lo pidió pero no llegó ni un byte) es «En cola» (el autor, 16/12: decía Bajando con el tema todavía esperando).
 */
export function estadoDeTema(t: { state: TrackState; bytes?: number | null; percent: number | null }): { tone: TonoPildora; label: string; sub?: string; llegando: boolean } {
  if (t.state === 'bajando' && !(t.bytes ?? 0) && !t.percent) return { tone: 'neutro', label: E.enCola, sub: E.enColaSub, llegando: false }
  return { ...ESTADO[t.state], llegando: t.state === 'bajando' }
}

/** Lo que piden las reglas de Soulseek sobre los derechos de autor (condiciones de uso, 13/12/2026): va en la guía para empezar. */
export const LEGAL = textos({
  soloLoQuePodes: {
    es: 'En Soulseek compartí y bajá solo lo que podés compartir y bajar legalmente: música tuya, libre o que tenés derecho a pasar. Lo piden las reglas de la red, y lo que hagas con tu cuenta es tu responsabilidad.',
    en: 'On Soulseek, only share and download what you are legally allowed to share and download: your own music, free music or music you have the right to pass on. The network\'s rules ask for this, and what you do with your account is your responsibility.',
  },
})

export const TIP = textos({
  sockseek: {
    es: 'El programa que busca y baja de Soulseek. NAPIA no baja nada: le arma la lista a sockseek, lo corre y te muestra cómo va.',
    en: "The program that searches and downloads from Soulseek. NAPIA doesn't download anything: it builds the list for sockseek, runs it and shows you how it's going.",
  },
  soulseek: {
    es: 'Una red donde la gente comparte su música, compu a compu. Se entra con una cuenta (usuario y contraseña). Sus reglas piden compartir y bajar solo lo que uno puede compartir y bajar legalmente.',
    en: 'A network where people share their music, computer to computer. You sign in with an account (username and password). Its rules ask you to share and download only what you are legally allowed to share and download.',
  },
  config: {
    es: 'El archivo donde sockseek guarda tu cuenta de Soulseek y sus preferencias (sockseek.conf). NAPIA no lee ni guarda tu contraseña: solo mira si está puesta.',
    en: "The file where sockseek keeps your Soulseek account and its preferences (sockseek.conf). NAPIA doesn't read or store your password: it only checks whether one is set.",
  },
  lista: {
    es: 'Una lista de temas: un CSV bajado de Exportify, Chosic o TuneMyMusic (por ejemplo de una playlist de Spotify), un texto con un "Artista - Tema" por renglón, o lo que exporta PAILA (desde «Mejorar calidad» o desde una lista que trajiste).',
    en: 'A list of tracks: a CSV from Exportify, Chosic or TuneMyMusic (for example from a Spotify playlist), a text with one "Artist - Track" per line, or what PAILA exports (from "Improve quality" or from a list you brought in).',
  },
  nombre: {
    es: 'Los temas quedan en una carpeta con este nombre, y NAPIA recuerda lo que ya bajó de esa lista. Con el mismo nombre, la próxima vez lo saltea.',
    en: "The tracks end up in a folder with this name, and NAPIA remembers what it already downloaded from this list. With the same name, next time it skips it.",
  },
  kbps: {
    es: 'kbps: cuánta información por segundo guarda un MP3. 320 es lo máximo; con menos se pierden detalles que en un buen equipo se notan.',
    en: 'kbps: how much information per second an MP3 keeps. 320 is the maximum; with less you lose details that you can hear on good speakers.',
  },
  laQueHaya: {
    es: 'No descarta nada, pero entre lo que encuentra elige en este orden: primero sin pérdida (FLAC, WAV, AIFF), después MP3 de 320 kbps y, si no hay, lo que haya. Igual, NAPIA revisa la calidad real de cada tema: lo que dice ser algo que no es (un MP3 inflado, o un falso sin pérdida: un FLAC que viene de un MP3) lo aparta y busca otra copia.',
    en: "It doesn't rule anything out, but among what it finds it picks in this order: lossless first (FLAC, WAV, AIFF), then 320 kbps MP3 and, if there's none, whatever is there. NAPIA still checks the real quality of each track: anything that claims to be something it isn't (an inflated MP3, or a fake lossless: a FLAC that comes from an MP3) is set aside and another copy is looked for.",
  },
  notaMinima: {
    es: 'Cada opción pide una nota de PAILA (de A+ a F). «Buena calidad»: C o mejor (un MP3 de 320 que suena a 320 es B). «Solo sin pérdida»: un FLAC, WAV o AIFF de verdad, B o mejor. «La que haya»: cualquiera. Apenas llega cada tema, NAPIA le pone la nota de verdad: lo que queda debajo va a la carpeta «descartados» de la lista (no se borra) y se busca de otro usuario.',
    en: "Each option asks for a PAILA grade (from A+ to F). “Good quality”: C or better (a 320 MP3 that really sounds like 320 is B). “Lossless only”: a real FLAC, WAV or AIFF, B or better. “Whatever is there”: anything. As soon as each track arrives, NAPIA gives it its real grade: anything below goes to the list's “descartados” folder (it isn't deleted) and is looked for from another user.",
  },
  notaB: {
    es: 'B: un MP3 de 320 kbps que suena a 320 de verdad, o un archivo sin pérdida. Un MP3 inflado (dice 320 pero suena a 192) es C o menos y no sirve.',
    en: "B: a 320 kbps MP3 that really sounds like 320, or a lossless file. An inflated MP3 (it says 320 but sounds like 192) is C or lower and doesn't count.",
  },
  notaA: {
    es: 'La nota es la de PAILA. A: un archivo sin pérdida que llega hasta arriba, como un CD. Un MP3, aunque sea de 320 kbps, es B como mucho. NAPIA le pide a sockseek solo FLAC, WAV o AIFF y, apenas llega cada tema, le pone la nota. Si no es A (por ejemplo, un FLAC que por dentro es un MP3), lo aparta a la carpeta «descartados» de la lista (no lo borra) y lo busca de otro usuario.',
    en: "The grade is PAILA's. A: a lossless file that reaches all the way up, like a CD. An MP3, even at 320 kbps, is B at most. NAPIA asks sockseek for FLAC, WAV or AIFF only and grades each track as soon as it arrives. If it isn't A (for example, a FLAC that's really an MP3 inside), it moves it to the list's “descartados” folder (it doesn't delete it) and looks for it from another user.",
  },
  notaAmas: {
    es: 'A+: hi-res de verdad. El archivo es de más de 48 kHz y tiene sonido arriba de los 23 kHz, donde un CD ya no llega. Muchos «hi-res» son un CD pasado a 96 kHz: esos son A, y NAPIA los aparta igual. Le pide a sockseek solo sin pérdida de más de 48 kHz, primero de 24 bits; lo que no llega a A+ va a «descartados» (no se borra) y se busca de otro usuario.',
    en: "A+: real hi-res. The file is above 48 kHz and has sound above 23 kHz, where a CD can't reach. Many “hi-res” files are a CD converted to 96 kHz: those are A, and NAPIA sets them aside too. It asks sockseek for lossless above 48 kHz only, 24-bit first; whatever doesn't reach A+ goes to “descartados” (it isn't deleted) and is looked for from another user.",
  },
  sinPerdida: {
    es: 'Sin pérdida (FLAC, WAV, AIFF): el sonido completo, como en el disco original. Pesan más y hay menos.',
    en: 'Lossless (FLAC, WAV, AIFF): the full sound, just like the original record. The files are bigger and there are fewer of them.',
  },
  remaster: {
    es: 'Spotify agrega cosas como "- 2011 Remaster" a muchos títulos y en Soulseek casi nadie los nombra así. Sacarlo ayuda a encontrarlos.',
    en: 'Spotify adds things like "- 2011 Remaster" to many titles, and on Soulseek almost nobody names them that way. Removing it helps find them.',
  },
  yaTenes: {
    es: 'NAPIA mira la biblioteca de PAILA (sin tocarla) y no baja los temas que ya tenés bien: mismo artista, mismo título, la misma duración y buena calidad (nota A o B). Lo que tenés en mala calidad se baja igual y se queda solo si es claramente mejor que tu copia. Si lo que tenés es otra versión (en vivo, remix), o al traer una lista en PAILA dijiste que «No es», ese sí se baja.',
    en: "NAPIA looks at PAILA's library (without touching it) and doesn't download tracks you already have in good shape: same artist, same title, same length and good quality (grade A or B). What you have in poor quality is downloaded anyway and kept only if it's clearly better than your copy. If what you have is another version (live, remix), or when bringing in a list in PAILA you said “It isn't”, that one is downloaded.",
  },
  nombres: {
    es: 'En Soulseek los archivos se llaman de cualquier forma y los datos de adentro (artista, título) vienen vacíos o rotos. Con esto, lo que llega se llama como en la lista y lleva ese artista y ese título adentro del archivo (se revisa que el sonido quede idéntico). Si el archivo dice otra versión («Extended Mix»), se deja como vino. El resto (mayúsculas, disco, tapa) lo arregla PAILA desde la Bandeja.',
    en: "On Soulseek files are named any old way and the details inside them (artist, title) come empty or broken. With this, what arrives is named like in the list and carries that artist and title inside the file (the sound is checked to stay identical). If the file says it's another version (“Extended Mix”), it's left as it came. The rest (capitals, album, cover) PAILA fixes from the Inbox.",
  },
  estudio: {
    es: 'Si en la lista dice «En vivo», «Acústico», «Unplugged» o «Demo» (por ejemplo, porque tu copia es en vivo y la querés cambiar), NAPIA busca la de estudio y aparta lo que llegue en vivo. Solo mira lo que está entre paréntesis o después de un guion: «Live Forever» queda igual. Si querés justo la versión en vivo, sacá la marca.',
    en: 'If the list says “Live”, “Acoustic”, “Unplugged” or “Demo” (for example, because your copy is live and you want to swap it), NAPIA looks for the studio one and sets aside anything that arrives live. It only looks at what is in brackets or after a dash: “Live Forever” stays as is. If you want the live version on purpose, untick this.',
  },
  probar: {
    es: 'Baja solo los primeros 5 para ver que encuentra bien. Después bajá la lista entera: lo que ya bajó lo saltea.',
    en: "Downloads only the first 5 so you can check it finds them well. Then download the whole list: what's already downloaded is skipped.",
  },
  bandeja: {
    es: 'La Bandeja de PAILA vigila una carpeta: lo que llega ahí lo reconoce por cómo suena, te dice si es mejor que lo que tenés y te deja reemplazarlo.',
    en: "PAILA's Inbox watches a folder: whatever arrives there is recognized by how it sounds, and it tells you if it's better than what you have and lets you replace it.",
  },
  cortes: {
    es: 'En Soulseek es normal que algunos usuarios no respondan o corten la conexión. sockseek prueba solo con otro: no hace falta hacer nada.',
    en: "On Soulseek it's normal for some users not to answer or to drop the connection. sockseek tries another one on its own: you don't need to do anything.",
  },
  aMedias: {
    es: 'Archivos que no llegaron enteros (por ejemplo, porque se paró la bajada). Se retoman la próxima vez que bajes la misma lista.',
    en: 'Files that didn\'t arrive whole (for example because the download was stopped). They resume the next time you download the same list.',
  },
  noEncontrado: {
    es: 'Nadie los tenía compartidos con ese nombre, o no en la calidad pedida. Probá más tarde, con otra calidad, o corregí el nombre en la lista.',
    en: "Nobody had them shared under that name, or not in the quality you asked for. Try later, with another quality, or fix the name in the list.",
  },
  noSePudo: {
    es: 'sockseek los encontró, pero no pudo bajarlos: los que los tenían no respondieron o no se pudo conectar con ellos. Si pasa con todos, el aviso de arriba dice por qué y cómo se arregla.',
    en: "sockseek found them but couldn't download them: the people who had them didn't answer or it couldn't connect to them. If it happens with all of them, the notice above says why and how to fix it.",
  },
  puerto: {
    es: 'Para bajar, sockseek llama a los que tienen el tema; si tu router deja, ellos también te pueden llamar a vos, y se baja de más gente. NAPIA se lo pide sola a tu router mientras bajás y lo vuelve a cerrar al terminar: no tenés que tocar nada. Este cuadro solo aparece si de verdad no hubo forma.',
    en: "To download, sockseek calls the people who have the track; if your router allows it, they can also call you, and you download from more people. NAPIA asks your router for this on its own while you download and closes it again when it's done: you don't have to touch anything. This box only shows up if there was really no way.",
  },
  puertoCerrado: {
    es: 'El puerto es la puerta por la que los demás usuarios de Soulseek llegan a tu compu. Cerrado, solo podés bajar de los que la tienen abierta: los que también la tienen cerrada no te pueden mandar nada, y NAPIA deja para el final a los que ya no contestaron otras veces. NAPIA le pide a tu router que la abra sola (UPnP, NAT-PMP o PCP) y la cierra al terminar; si tu router no contesta, «Cómo mejorarlo» dice cómo hacerlo a mano. Es opcional: se baja igual.',
    en: "The port is the door other Soulseek users use to reach your computer. When it's closed you can only download from people whose door is open: those who also have it closed can't send you anything, and NAPIA leaves for last the ones who didn't answer before. NAPIA asks your router to open it on its own (UPnP, NAT-PMP or PCP) and closes it when done; if your router doesn't answer, \"How to improve it\" explains how to do it by hand. It's optional: downloads work anyway.",
  },
  conexionCompartida: {
    es: 'Tu proveedor comparte tu conexión con otros clientes (se llama CGNAT). Si querés, le podés pedir una "IP pública"; no hace falta para usar NAPIA.',
    en: 'Your provider shares your connection with other customers (it\'s called CGNAT). If you want, you can ask them for a "public IP"; you don\'t need it to use NAPIA.',
  },
  numeroPuerto: {
    es: 'Puerto: el número por el que los demás usuarios de Soulseek llegan a tu compu (como el número de una puerta).',
    en: "Port: the number other Soulseek users use to reach your computer (like a door number).",
  },
  carpeta: {
    es: 'sockseek baja cada tema en una carpeta de trabajo de NAPIA (junto con sus propias anotaciones) y, cuando termina, NAPIA lo pasa a la carpeta de la lista. Así en tu música no queda nada a medio bajar ni archivos que no son música.',
    en: "sockseek downloads each track into a NAPIA working folder (along with its own notes) and, when it's done, NAPIA moves it to the list's folder. That way nothing half-downloaded and no non-music files end up in your music.",
  },
  modificada: {
    es: 'Es una versión modificada de sockseek (y de la librería Soulseek.NET), armada para NAPIA con un freno de conexiones: no es la oficial ni la mantienen o avalan sus autores. Se identifica ante Soulseek con su propio número de cliente. Detalle y licencias: recursos\\sockseek\\AVISO.txt.',
    en: "It's a modified version of sockseek (and of the Soulseek.NET library), built for NAPIA with a connection brake: it isn't the official one and its authors don't maintain or endorse it. It identifies itself to Soulseek with its own client number. Details and licenses: recursos\\sockseek\\AVISO.txt.",
  },
  freno: {
    es: 'Con el puerto cerrado, cada usuario que tiene lo que buscás pide que lo llames, y sockseek los llama a todos a la vez: miles. El sockseek modificado para NAPIA los llama de a pocos, así el router no se traba.',
    en: "With the port closed, every user who has what you're looking for asks you to call them, and sockseek calls them all at once: thousands. The sockseek modified for NAPIA calls just a few at a time, so the router doesn't choke.",
  },
  upnp: {
    es: 'UPnP: una opción del router que deja que los programas de tu compu le pidan abrir un puerto solos. La usan las consolas de juegos, muchos programas para compartir y NAPIA.',
    en: 'UPnP: a router option that lets programs on your computer ask it to open a port on their own. Game consoles, many sharing programs and NAPIA use it.',
  },
  tanda: {
    es: 'Una tanda son varias listas que NAPIA baja una detrás de otra, sin que tengas que volver a apretar nada. Cada una queda en su propia carpeta. Podés sumar listas también mientras baja. Si pasa algo que frenaría a todas (por ejemplo la cuenta de Soulseek o el router trabado), la tanda se para y lo que falta queda esperando.',
    en: "A batch is several lists that NAPIA downloads one after another, without you having to press anything again. Each one ends up in its own folder. You can add lists while it's downloading too. If something happens that would stop all of them (for example the Soulseek account or a stuck router), the batch stops and what's left stays waiting.",
  },
  historial: {
    es: 'NAPIA anota cada lista que termina: cuándo, cuántos temas llegaron, cuáles no y adónde fueron. Se guarda en esta compu, en la carpeta de datos de NAPIA.',
    en: "NAPIA notes every list that finishes: when, how many tracks arrived, which ones didn't and where they went. It's saved on this computer, in NAPIA's data folder.",
  },
  reintento: {
    es: 'Sin agregados: sin el «feat.» y sin cosas como «(Remastered 2011)» u «(Original Mix)». Solo título y artista principal: además, solo el primer artista y sin lo que va entre paréntesis. La versión original: si era un remix, un edit o en vivo, busca el tema original. Se busca con la misma calidad que elegiste.',
    en: "Without extras: without the “feat.” and without things like “(Remastered 2011)” or “(Original Mix)”. Only title and main artist: also only the first artist and nothing in parentheses. The original version: if it was a remix, an edit or live, it looks for the original track. It searches with the same quality you chose.",
  },
  ipPublica: {
    es: 'Una dirección de internet propia. Muchas empresas comparten una entre varios clientes (se llama CGNAT): así nadie puede conectarse con tu compu desde afuera.',
    en: "An internet address of your own. Many providers share one among several customers (it's called CGNAT): that way nobody can connect to your computer from outside.",
  },
  yaEstabanTip: {
    es: 'Se habían bajado antes con esta misma lista: no se bajan de nuevo.',
    en: "They were downloaded before with this same list: they aren't downloaded again.",
  },
  yaEstabanCifra: {
    es: 'Se bajaron antes con esta misma lista: sockseek los saltea.',
    en: 'They were downloaded before with this same list: sockseek skips them.',
  },
})

/** "1.234" con punto de miles en castellano, "1,234" en inglés (como en PAILA). */
export const n = (x: number) => num(x)
export const mmss = (s: number | null) => (s == null ? '' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`)
