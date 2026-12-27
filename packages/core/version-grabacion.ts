// Qué versión de un tema es una grabación de MusicBrainz, en palabras: el ÚNICO lugar donde se leen (revisión del 26/12). Sirve para
// EXPLICAR en pantalla qué dice el código de grabación y qué dicen el sonido y el nombre (`versionDe`), y trae el texto con que se
// reconoce la misma toma cuando MusicBrainz la tiene como dos grabaciones, el original y su remaster (`textoDeToma`). Las palabras
// no deciden: lo que manda es si es la misma grabación o el mismo texto (mb-codigo.ts, conElCodigo). Mira tres cosas: lo que el título lleva entre
// paréntesis o después de un guion («Tema (Live)», «Tema - Fulano Remix»), la aclaración de MusicBrainz («live, 1995-03-04», «mono»)
// y el tipo de sus discos (si todos son en vivo, es un vivo). Las palabras son las del proyecto (versionwords.ts). Puro.
// No son otra versión: una remasterización ni un «edit» de simple, de radio, de álbum o de video (la misma grabación, otra edición:
// lo que dura distinto ya lo separa el filtro de duración), ni «album version». Una aclaración que nombra un disco («album version
// from "Live Through This"») no dice nada: lo que va entre comillas o después de «from» no se mira.
import type { VersionGrabacion } from '@paila/shared/version-grabacion'
import type { MbRecording } from './mb-resultado'
import { versionRe } from './versionwords'

const VIVO = versionRe(['vivo'])
// de «mezcla» quedan las que cambian la música (remix, rework, dub, bootleg, mashup…); afuera las que son ediciones o no dicen nada
const MEZCLA = versionRe(['mezcla'], { except: ['mix', 'edit', 're-edit', 'reedit', 'version', 'extended', 'club', 'radio'] })
// «re-recorded» no está en versionwords.ts y MusicBrainz lo usa en la aclaración de las regrabaciones: es otra grabación del tema
const OTRA = versionRe(['grabacion'], { extra: ['re-recorded', 'rerecorded', 're-recording'] })
const MONO = /\bmono\b/i, STEREO = /\bstereo\b/i

/** Del título, solo lo que va entre paréntesis o corchetes, o después de un guion: «Live and Let Die» no es un vivo. */
const marcasDelTitulo = (t: string) => [...t.matchAll(/[([]([^)\]]*)[)\]]/g)].map((m) => m[1]).concat(/\s[-–—]\s(.+)$/.exec(t)?.[1] ?? '').join(' · ')
/** De la aclaración, sin los nombres propios: lo que va entre comillas o después de «from». */
const sinNombres = (a: string) => a.replace(/"[^"]*"|“[^”]*”|«[^»]*»|'[^']*'/g, ' ').replace(/\bfrom\b.*$/i, ' ')

/** Qué versión es esa grabación. Sin nada que diga otra cosa, de estudio. */
export function versionDe(r: Pick<MbRecording, 'title' | 'disambiguation' | 'releases'>): VersionGrabacion {
  const texto = `${marcasDelTitulo(r.title ?? '')} · ${sinNombres(r.disambiguation ?? '')}`
  const tipos = (r.releases ?? []).map((x) => x['release-group']?.['secondary-types'] ?? [])
  const todos = (tipo: string) => tipos.length > 0 && tipos.every((t) => t.includes(tipo))
  const clase = VIVO.test(texto) || todos('Live') ? 'vivo' : MEZCLA.test(texto) || todos('Remix') ? 'mezcla' : OTRA.test(texto) ? 'otra' : 'estudio'
  const canal = MONO.test(texto) ? 'mono' : STEREO.test(texto) ? 'stereo' : undefined
  return { clase, ...(canal ? { canal } : {}) }
}

// Lo que no cambia la toma: los invitados y una lista CORTA y exacta de ediciones (la misma grabación publicada de otra forma)
const INVITADOS = /[([]\s*(?:feat|ft|featuring)\b\.?[^)\]]*[)\]]|\s(?:feat|ft|featuring)\b\.?\s.*$/gi
const EDICIONES = /\b(?:(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+\d{4})?|(?:album|single|radio)\s+(?:version|edit)|explicit|clean|stereo)\b/gi
/**
 * El texto que dice qué toma es una grabación: el título y la aclaración juntos, sin los invitados ni esas ediciones, y normalizado
 * («&» es «and», «Pt.» es «Part»). Dos grabaciones con el mismo texto son la misma toma; con texto distinto, no se puede decir
 * (mb-codigo.ts, conElCodigo). No hay palabras «entendidas»: «alternative version», «BBC session» o «take 2» quedan en el texto.
 */
export function textoDeToma(r: Pick<MbRecording, 'title' | 'disambiguation'>): string {
  const limpio = (s: string) => s.replace(INVITADOS, ' ').replace(EDICIONES, ' ')
  return `${limpio(r.title ?? '')} ${limpio(r.disambiguation ?? '')}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/\bpt\b\.?/g, 'part').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
}

/** ¿Pueden ser la misma versión? La misma clase, y el mismo canal si las dos lo dicen (de la que no lo dice no se sabe). */
export const mismaVersion = (a: VersionGrabacion, b: VersionGrabacion) => a.clase === b.clase && (!a.canal || !b.canal || a.canal === b.canal)
