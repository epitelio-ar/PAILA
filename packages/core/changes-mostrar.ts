// Cómo se muestra cada cambio pendiente en la lista (core/changes.ts, `list`): lo que no se puede leer tal cual se pasa a palabras.
// Las tapas se describen («con tapa», «tapa nueva»), no con sus bytes; el volumen parejo, lo de Serato y el recorte, con su frase; y
// un comentario largo, en una línea. Salió de core/changes.ts al juntar tres ramas que lo pasaban del tope de renglones (23/12).
import type { PendingChange } from '@paila/shared/types'
import type { Pending } from './changes-meta'
import { gainText } from './foldercover'
import { seratoText } from './seratotag'
import { trimText } from './trim'
import { T } from './changes.textos'

/** Un comentario largo (un tracklist) se muestra en una línea: el principio y cuántos renglones tiene. */
function commentText(v: string | null): string | null {
  if (!v) return v
  const lines = v.split(/\r?\n/).filter((l) => l.trim())
  const first = lines[0].length > 60 ? `${lines[0].slice(0, 60)}…` : lines[0]
  return lines.length > 1 ? T.renglones(first, lines.length) : first
}

/** Un cambio pendiente, como va a la pantalla: sin quién lo propuso y con el antes y el después en palabras. */
export function paraMostrar({ source: _, ...c }: Pending): PendingChange {
  return c.field === 'cover' || c.field === 'folderCover' ? { ...c, before: c.before ? T.conTapa : T.sinTapa, after: c.after ? T.tapaNueva : T.sinTapa }
    : c.field === 'replaygain' ? { ...c, before: gainText(c.before), after: gainText(c.after) }
    : c.field === 'serato' ? { ...c, before: seratoText(c.before), after: seratoText(c.after) }
    : c.field === 'trim' ? { ...c, ...trimText(c.after) }
    : c.field === 'comment' ? { ...c, before: commentText(c.before), after: commentText(c.after) } : c
}
