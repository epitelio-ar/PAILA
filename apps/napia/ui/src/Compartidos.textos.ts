// Los textos de «Qué se llevan de tu carpeta» (Compartidos.tsx, en la sección Compartir), en castellano y en inglés (ver @paila/shared/idioma).
import { cant, num, textos } from '@paila/shared/idioma'

export const T = textos({
  titulo: { es: 'Qué se llevan de tu carpeta', en: 'What people take from your folder' },
  tituloTip: {
    es: 'NAPIA anota cada tema que otra persona terminó de bajarse de tu carpeta: la fecha, el tema y el tamaño. Nunca quién: Soulseek no se lo dice a NAPIA. Lo anotado no se borra solo.',
    en: "NAPIA notes every track someone else finished downloading from your folder: the date, the track and the size. Never who: Soulseek doesn't tell NAPIA. What's noted is never deleted on its own.",
  },
  vistas: { es: 'Qué mostrar', en: 'What to show' },
  historial: { es: 'Historial', en: 'History' },
  mas: { es: 'Los más bajados', en: 'Most downloaded' },
  lista: { es: 'Lo que compartís', en: 'What you share' },
  buscar: { es: 'Buscar un tema, artista o carpeta', en: 'Search a track, artist or folder' },
  nada: { es: 'Nada con eso.', en: 'Nothing matches.' },

  vacio: {
    es: 'Todavía nadie terminó de bajarse nada de tu carpeta. Cuando pase, cada tema aparece acá con su fecha.',
    en: "Nobody has finished downloading anything from your folder yet. When it happens, each track shows up here with its date.",
  },
  resumen: {
    es: (n: number, t: number, desde: string, peso: string) => `${cant(n, 'bajada', 'bajadas')} de ${cant(t, 'tema distinto', 'temas distintos')} desde el ${desde} · ${peso}`,
    en: (n: number, t: number, desde: string, peso: string) => `${cant(n, 'download', 'downloads')} of ${cant(t, 'different track', 'different tracks')} since ${desde} · ${peso}`,
  },
  todosRotos: {
    es: (n: number) => `No se pudo leer ningún renglón del registro de lo que se llevaron (${num(n)}): puede estar dañado. NAPIA sigue anotando las bajadas nuevas.`,
    en: (n: number) => `None of the lines in the record of what people took could be read (${num(n)}): it may be damaged. NAPIA keeps noting new downloads.`,
  },
  futuras: {
    es: (n: number) => `${cant(n, 'bajada tiene', 'bajadas tienen')} fecha más adelante que el reloj de esta PC: se van a ver cuando llegue esa hora.`,
    en: (n: number) => `${cant(n, 'download has', 'downloads have')} a date later than this PC's clock: they'll show up when that time comes.`,
  },
  rotos: {
    es: (n: number) => `${n === 1 ? 'Un renglón' : `${num(n)} renglones`} del registro no se ${n === 1 ? 'pudo' : 'pudieron'} leer y no se cuenta${n === 1 ? '' : 'n'}.`,
    en: (n: number) => `${n === 1 ? 'One line' : `${num(n)} lines`} of the record couldn't be read and ${n === 1 ? "isn't" : "aren't"} counted.`,
  },
  hoy: { es: 'Hoy', en: 'Today' },
  ayer: { es: 'Ayer', en: 'Yesterday' },
  enElDia: { es: (n: number, peso: string) => `${cant(n, 'bajada', 'bajadas')} · ${peso}`, en: (n: number, peso: string) => `${cant(n, 'download', 'downloads')} · ${peso}` },

  desde: {
    es: (f: string) => `Cuántas veces se llevaron cada tema desde el ${f}: ahí empieza el registro, lo de antes no está anotado.`,
    en: (f: string) => `How many times each track was taken since ${f}: that's where the record starts; nothing before it was noted.`,
  },
  veces: { es: (n: number) => (n === 1 ? '1 vez' : `${num(n)} veces`), en: (n: number) => (n === 1 ? 'once' : `${num(n)} times`) },
  ultima: { es: (f: string) => `última: ${f}`, en: (f: string) => `last: ${f}` },

  leyendo: { es: 'Leyendo la carpeta…', en: 'Reading the folder…' },
  sinCarpeta: { es: 'Ahora no compartís ninguna carpeta.', en: "You're not sharing any folder right now." },
  noEsta: { es: 'La carpeta no está ahora (¿un disco desenchufado?): no hay nada para mostrar.', en: "The folder isn't there right now (an unplugged drive?): there's nothing to show." },
  vacia: { es: 'En esa carpeta no hay temas de audio.', en: 'There are no audio tracks in that folder.' },
  cuantos: {
    es: (t: number, c: number) => `${cant(t, 'tema', 'temas')} en ${cant(c, 'carpeta', 'carpetas')}: es lo que las demás personas pueden buscar y bajarse mientras NAPIA está conectada.`,
    en: (t: number, c: number) => `${cant(t, 'track', 'tracks')} in ${cant(c, 'folder', 'folders')}: this is what other people can search and download while NAPIA is connected.`,
  },
  cuantosTip: {
    es: 'Solo los archivos de audio que no están vacíos, con las mismas reglas que usa Soulseek en NAPIA. No aparecen los marcados como ocultos o de sistema en Windows, la papelera ni los respaldos de PAILA, los proyectos de Ableton, las notas de voz ni lo que en PAILA marcaste como Inéditos, Producción o Excluir.',
    en: "Only audio files that aren't empty, with the same rules Soulseek uses in NAPIA. Files marked hidden or system in Windows, PAILA's trash and backups, Ableton projects, voice notes and what you marked in PAILA as Unreleased, Production or Exclude don't show up.",
  },
  noSabe: { es: 'Este sockseek no sabe compartir: ahora no se comparte nada. Volvé a instalar PAILA para tener el de NAPIA.', en: 'This sockseek can’t share: nothing is shared right now. Reinstall PAILA to get NAPIA’s.' },
  sinBase: {
    es: 'Ahora no se comparte nada: NAPIA no pudo leer la base de PAILA para saber qué carpetas son privadas, y por las dudas no comparte ninguna. Probá cerrar y volver a abrir PAILA y NAPIA.',
    en: 'Nothing is shared right now: NAPIA couldn’t read PAILA’s database to know which folders are private, so to be safe it shares none. Try closing and reopening PAILA and NAPIA.',
  },
  noSePuede: { es: 'Esa carpeta no se puede compartir: ahora no se comparte nada. Elegí otra arriba.', en: 'That folder can’t be shared: nothing is shared right now. Choose another one above.' },
  apagado: { es: 'NAPIA no está conectada a Soulseek ahora: esto es lo que se va a compartir cuando se conecte.', en: 'NAPIA isn’t connected to Soulseek right now: this is what will be shared when it connects.' },
  distinto: {
    es: (n: number, h: string) => `Soulseek ve ${cant(n, 'tema', 'temas')}: es lo que había a las ${h}, cuando NAPIA se conectó. Lo que agregaste o sacaste después cuenta desde la próxima vez que se conecte.`,
    en: (n: number, h: string) => `Soulseek sees ${cant(n, 'track', 'tracks')}: that's what was there at ${h}, when NAPIA connected. What you added or removed later counts from the next time it connects.`,
  },
  seguidas: { es: (n: number) => `× ${num(n)}`, en: (n: number) => `× ${num(n)}` },
  seguidasTip: {
    es: (n: number) => `Se lo llevaron ${num(n)} veces seguidas (la hora es la de la última): suele ser gente distinta, o alguien que lo volvió a pedir porque se cortó.`,
    en: (n: number) => `Taken ${num(n)} times in a row (the time is the latest one): usually different people, or someone who asked again because it got cut.`,
  },
  pendiente: {
    es: (alTerminar: boolean) => `Cambiaste lo privado en PAILA: para dejar de compartirlo, NAPIA reinicia la conexión ${alTerminar ? 'cuando termine lo que está haciendo (una bajada o una búsqueda en la red; lo revisa cada 30 segundos)' : 'en menos de un minuto'}. Mientras, nadie puede bajarse nada, pero los nombres se siguen viendo en las búsquedas de los demás hasta que reinicie. Esta lista es lo que se comparte hasta entonces.`,
    en: (alTerminar: boolean) => `You changed what's private in PAILA: to stop sharing it, NAPIA restarts the connection ${alTerminar ? 'when what it is doing finishes (a download or a network search; it checks every 30 seconds)' : 'in less than a minute'}. Meanwhile nobody can download anything, but the names still show up in other people's searches until it restarts. This list is what's shared until then.`,
  },
  nadaPeroSoulseek: {
    es: (n: number, h: string) => `Soulseek dice que está compartiendo ${cant(n, 'tema', 'temas')} (lo leyó a las ${h}), pero NAPIA no puede armar la lista de cuáles. Probá Actualizar; si sigue, cerrá y volvé a abrir NAPIA.`,
    en: (n: number, h: string) => `Soulseek says it is sharing ${cant(n, 'track', 'tracks')} (it read them at ${h}), but NAPIA can't build the list of which. Try Refresh; if it persists, close and reopen NAPIA.`,
  },
  soulseekNada: {
    es: (h: string) => `Soulseek dice que no está compartiendo ningún tema (lo leyó a las ${h}): esta lista es lo que se va a compartir la próxima vez que NAPIA se conecte.`,
    en: (h: string) => `Soulseek says it isn't sharing any track (it read at ${h}): this list is what will be shared the next time NAPIA connects.`,
  },
  viejo: {
    es: 'Este sockseek es anterior al que deja afuera lo privado: también comparte lo que en PAILA marcaste como privado, la papelera de PAILA, los proyectos de Ableton y las notas de voz (y acá se ven). Volvé a instalar PAILA para tener el nuevo.',
    en: 'This sockseek is older than the one that leaves private things out: it also shares what you marked private in PAILA, PAILA’s trash, Ableton projects and voice notes (and they show here). Reinstall PAILA to get the new one.',
  },
  sinMirarOcultos: { es: 'No se pudo preguntarle a Windows qué está oculto: alguno de esta lista puede no compartirse.', en: 'Couldn’t ask Windows what is hidden: some of this list may not be shared.' },
  sinLeer: { es: (n: number) => `${cant(n, 'carpeta no se pudo leer', 'carpetas no se pudieron leer')} (sin permiso): tampoco se comparte${n === 1 ? '' : 'n'}.`, en: (n: number) => `${cant(n, 'folder', 'folders')} couldn't be read (no permission): not shared either.` },
  leida: { es: (h: string) => `Leída a las ${h}.`, en: (h: string) => `Read at ${h}.` },
  tope: { es: (n: string) => `La carpeta tiene más de ${n} temas: se muestran los primeros ${n}.`, en: (n: string) => `The folder has more than ${n} tracks: the first ${n} are shown.` },
  enLaCarpeta: { es: (n: number) => cant(n, 'tema', 'temas'), en: (n: number) => cant(n, 'track', 'tracks') },
})
