// Textos de Aplicar que también usan Ordenar y las pantallas (los de la línea y la ventana, en Aplicar.textos.ts), en castellano y en inglés (ver @paila/shared/idioma).
import { textos, cant, plural } from '@paila/shared/idioma'
import type { CuentaDeAplicar } from '@paila/shared/types'
import { n } from './format'

export const T = textos({
  papelera: { es: 'A la papelera', en: 'To the trash' },
  limpieza: { es: 'No es música', en: "Isn't music" },
  comprimido: { es: 'Comprimido ya abierto', en: 'Archive already opened' },
  reemplazo: { es: 'Copia mejor', en: 'Better copy' },
  mover: { es: 'Lugar nuevo', en: 'New place' },
  trim: { es: 'Silencio al empezar o al terminar', en: 'Silence at the start or end' },
  cover: { es: 'Tapa', en: 'Cover' },
  folderCover: { es: 'cover.jpg de la carpeta', en: 'Folder cover.jpg' },
  replaygain: { es: 'Volumen parejo (ReplayGain)', en: 'Even volume (ReplayGain)' },
  comment: { es: 'Comentario (tracklist)', en: 'Comment (tracklist)' },
  serato: { es: 'Grilla y cues para Serato', en: 'Grid and cues for Serato' },
  bpm: { es: 'BPM del tag', en: 'BPM in the tag' },
  key: { es: 'Tono del tag', en: 'Key in the tag' },
  filename: { es: 'Nombre del archivo', en: 'File name' },
  extension: { es: 'Extensión del archivo', en: 'File extension' },
  title: { es: 'Título', en: 'Title' },
  artist: { es: 'Artista', en: 'Artist' },
  albumArtist: { es: 'Artista del álbum', en: 'Album artist' },
  album: { es: 'Álbum', en: 'Album' },
  track: { es: 'N.º de tema', en: 'Track no.' },
  year: { es: 'Año', en: 'Year' },
  genre: { es: 'Género', en: 'Genre' },
  // cuando lo aplicado y las fallas de abajo (que van por tema) no explican todo lo que decía la barra: cómo terminó cada cambio
  cuenta: {
    es: (c: CuentaDeAplicar) => `De los ${n(c.pedidos)} que había para aplicar: ${[cant(c.aplicados, 'aplicado', 'aplicados'), c.fallaron && cant(c.fallaron, 'no se pudo', 'no se pudieron'),
      c.yaNoVan && cant(c.yaNoVan, 'ya no se mueve con los nombres de ahora', 'ya no se mueven con los nombres de ahora'),
      c.cambiaron && cant(c.cambiaron, 'cambió desde que lo miraste y no se tocó', 'cambiaron desde que los miraste y no se tocaron'),
      c.destildados && cant(c.destildados, 'está sin tildar', 'están sin tildar'), c.sinTocar && cant(c.sinTocar, 'quedó sin tocar', 'quedaron sin tocar'),
      c.conSuTema && cant(c.conSuTema, 'ya no hacía falta porque su tema fue a la papelera', 'ya no hacían falta porque su tema fue a la papelera'),
      c.yaEstaban && cant(c.yaEstaban, 'ya estaba en su lugar', 'ya estaban en su lugar'),
      c.sobraron && cant(c.sobraron, 'ya no hacía falta porque se recortó el tema', 'ya no hacían falta porque se recortó el tema'),
      c.sinExplicar && cant(c.sinExplicar, 'quedó sin un resultado claro (mirá la lista)', 'quedaron sin un resultado claro (mirá la lista)')].filter(Boolean).join(', ')}.`,
    en: (c: CuentaDeAplicar) => `Of the ${n(c.pedidos)} there were to apply: ${[`${n(c.aplicados)} applied`, c.fallaron && `${n(c.fallaron)} couldn't be applied`,
      c.yaNoVan && cant(c.yaNoVan, 'no longer moves with the names it has now', 'no longer move with the names they have now'),
      c.cambiaron && cant(c.cambiaron, 'changed since you looked at it and was left alone', 'changed since you looked at them and were left alone'),
      c.destildados && cant(c.destildados, 'is unticked', 'are unticked'), c.sinTocar && `${n(c.sinTocar)} left untouched`,
      c.conSuTema && cant(c.conSuTema, 'was no longer needed because its track went to the trash', 'were no longer needed because their track went to the trash'),
      c.yaEstaban && cant(c.yaEstaban, 'was already in place', 'were already in place'),
      c.sobraron && cant(c.sobraron, 'was no longer needed because the track was trimmed', 'were no longer needed because the track was trimmed'),
      c.sinExplicar && cant(c.sinExplicar, 'ended without a clear result (check the list)', 'ended without a clear result (check the list)')].filter(Boolean).join(', ')}.`,
  },
  proponeMas: {
    es: (k: number) => `Aparte, «Ordenar todo» propone ${cant(k, 'cambio', 'cambios')} que todavía no elegiste.`,
    en: (k: number) => `Separately, "Organize everything" suggests ${cant(k, 'change', 'changes')} you haven't picked yet.`,
  },
  revisarEnOrdenar: { es: 'Revisar en «Ordenar todo»', en: 'Review in "Organize everything"' },
  // los restos de las carpetas viejas que no son seguro basura (core/restos-organizar.ts; revisión del 13/12, M2)
  sinTildar: {
    es: (k: number) => `${k === 1 ? 'Quedó 1 archivo' : `Quedaron ${k} archivos`} en las carpetas viejas que no ${k === 1 ? 'es tema' : 'son temas'} (videos, PDF, listas…). Están **sin tildar**: no van a la papelera si no los tildás.`,
    en: (k: number) => `${k === 1 ? '1 file that isn\'t a track was' : `${k} files that aren't tracks were`} left in the old folders (videos, PDFs, lists…). They're **not ticked**: they won't go to the trash unless you tick them.`,
  },
  sinTildarTip: { es: 'No es seguro que sean basura: puede ser el video del disco, el librito en PDF o la lista del CD. Miralos antes.', en: "It isn't certain they're junk: it may be the album's video, the PDF booklet or the CD's list. Look at them first." },
  tildarlos: { es: 'Tildarlos para la papelera', en: 'Tick them for the trash' },
  tildarlosTip: { es: 'Pasan a lo que vas a aplicar, para la papelera (se deshace desde el Historial, salvo que los borres definitivo)', en: "They go into what you're going to apply, for the trash (it can be undone from History, unless you delete them for good)" },
  dejarlos: { es: 'Dejarlos donde están', en: 'Leave them where they are' },
  dejarlosTip: { es: 'Los saca de la lista sin tocar ningún archivo', en: 'Removes them from the list without touching any file' },
  orden: { es: 'Se aplica en este orden, sin que tengas que pensarlo: papelera, nombres y tags, carpetas, tapas.', en: 'It is applied in this order, without you having to think about it: trash, names and tags, folders, covers.' },
  sacarlosTip: { es: 'Los saca de lo que vas a aplicar sin tocar ningún archivo', en: 'Removes them from what you are going to apply without touching any file' },
  probarTip: { es: 'Por si ya se arregló lo que pasaba (por ejemplo, conectaste el disco)', en: 'In case what was wrong is fixed now (for example, you connected the drive)' },
  motivo: { es: (k: string, por: string) => `${k} · ${por}`, en: (k: string, por: string) => `${k} · ${por}` },
  aplicarTip: { es: 'Hace todo lo de la lista en tus archivos, en orden (con verificación y deshacer)', en: 'Does everything on the list to your files, in order (with checking and undo)' },
  aplicarBorraTip: { es: 'Hace todo lo de la lista en tus archivos, en orden y con verificación. Lo que borres definitivo no vuelve. Lo demás (tags, nombres, carpetas) se puede deshacer desde el Historial, que te dice cuántos archivos no vuelven.', en: "Does everything on the list to your files, in order and with checking. What you delete for good doesn't come back. The rest (tags, names, folders) can be undone from History, which tells you how many files won't come back." },
  borrados: { es: (k: number, b: string) => `${plural(k, 'Se borró', 'Se borraron')} para siempre ${cant(k, 'archivo', 'archivos')} (${b}).`, en: (k: number, b: string) => `${cant(k, 'file was', 'files were')} deleted for good (${b}).` },
  // la lista cambió por atrás entre que se mostró y el Aplicar: esos renglones no se tocaron (core/lista-vista.ts)
  cambiaron: {
    es: (k: number) => `${cant(k, 'cambio no se aplicó', 'cambios no se aplicaron')} porque la lista cambió desde que la viste. Ya está al día: mirala de nuevo.`,
    en: (k: number) => `${cant(k, "change wasn't applied", "changes weren't applied")} because the list changed since you saw it. It's up to date now: look at it again.`,
  },
  // lo mismo al apretar «Tildarlos»: el resto que ya no es el que se mostró no se tilda
  noSeTildaron: {
    es: (k: number) => `${cant(k, 'archivo no se tildó', 'archivos no se tildaron')} porque la lista cambió desde que la viste. Ya está al día: mirala de nuevo.`,
    en: (k: number) => `${cant(k, "file wasn't ticked", "files weren't ticked")} because the list changed since you saw it. It's up to date now: look at it again.`,
  },
  // se canceló un Aplicar con «Borrar definitivo» tildado: no se borra nada, y hay que decirlo (core/aplicar-borrar.ts, `sinBorrar`)
  sinBorrar: {
    es: (k: number) => `Cancelaste: ${k === 1 ? 'el archivo que fue a la papelera no se borró, sigue ahí' : `los ${n(k)} archivos que fueron a la papelera no se borraron, siguen ahí`}.`,
    en: (k: number) => `You canceled: ${k === 1 ? "the file that went to the trash wasn't deleted, it's still there" : `the ${n(k)} files that went to the trash weren't deleted, they're still there`}.`,
  },
  respaldo: {
    es: (k: number, b: string, d: string) => `Respaldo: de ${cant(k, 'archivo', 'archivos')}, PAILA guarda solo lo que cambia (unos ${b}) en ${d}. Con eso, deshacer deja cada archivo idéntico a como estaba.`,
    en: (k: number, b: string, d: string) => `Backup: for ${cant(k, 'file', 'files')}, PAILA saves only what changes (about ${b}) in ${d}. With that, undo puts every file back exactly as it was.`,
  },
  ultimo: { es: (que: string) => `Lo último: **${que}**`, en: (que: string) => `The last thing: **${que}**` },
  hoy: { es: (h: string) => `hoy a las ${h}`, en: (h: string) => `today at ${h}` },
  ayer: { es: (h: string) => `ayer a las ${h}`, en: (h: string) => `yesterday at ${h}` },
  otroDia: { es: (d: string, h: string) => `el ${d} a las ${h}`, en: (d: string, h: string) => `on ${d} at ${h}` },
  seRestauraron: { es: (k: number) => `${plural(k, 'Se restauró', 'Se restauraron')} ${cant(k, 'tema', 'temas')}.`, en: (k: number) => `${cant(k, 'track was', 'tracks were')} restored.` },
  seDeshizo: { es: (k: number) => `Listo, se deshizo (${cant(k, 'tema', 'temas')}).`, en: (k: number) => `Done, it was undone (${cant(k, 'track', 'tracks')}).` },
  // deshacer un Aplicar cuenta cambios, como su botón («Deshacer los 154»), y lo dice el registro (core/history-cuenta.ts)
  seDeshicieron: { es: (k: number) => `Listo, ${plural(k, 'se deshizo', 'se deshicieron')} ${cant(k, 'cambio', 'cambios')}.`, en: (k: number) => `Done, ${cant(k, 'change was', 'changes were')} undone.` },
  pausa: { es: 'El análisis se pausa solo mientras se aplican los cambios y sigue después.', en: 'The analysis pauses by itself while the changes are applied, and carries on afterwards.' },
  unidadCambios: { es: 'cambios', en: 'changes' }, // el avance cuenta cambios: un tema puede tener varios
})
