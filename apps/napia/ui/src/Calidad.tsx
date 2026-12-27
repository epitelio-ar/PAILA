// La calidad real en la pantalla de NAPIA (la revisión está en packages/core/sockseek/control.ts): cómo se ve cada tema revisado
// (su nota, o por qué era trucho y si llegó otra copia) y el resumen de la lista: cuántos llegaron truchos, cuántos se
// reemplazaron por otra fuente y cuántos solo se encontraron en calidad falsa, con una ⓘ que lo explica. También lo usa el Historial.
// Lo que viene a reemplazar una copia tuya (la lista «Faltan o suenan mal» de PAILA) además tiene que ser mejor que esa: si una copia
// está bien pero no es mejor, se dice así ("No es mejor"), y si no aparece ninguna, "No se encontró una copia mejor que la tuya".
import { Info, type TonoPildora } from '@paila/diseno'
import { fraseMezcla, queCambia } from '@paila/shared/canales'
import type { CuentaCalidad, MotivoTrucho, RevisionCalidad, TrackProgress } from '@paila/shared/napia'
import { escucharTip, fraseEscuchar, fraseOtraSinMirar } from '@paila/shared/napia-en-curso'
import { textos } from '@paila/shared/idioma'
import { n } from './textos'

export const TC = textos({
  revisando: { es: 'Revisando', en: 'Checking' },
  trucho: { es: 'Trucho', en: 'Bogus' },
  noEsMejor: { es: 'No es mejor', en: 'Not better' },
  noEsMusica: { es: 'No es música', en: 'Not music' },
  lenta: { es: 'Lenta', en: 'Slow' },
  otraFuente: { es: 'Otra fuente', en: 'Other source' },
  reemplazado: { es: 'Reemplazado', en: 'Replaced' },
  soloFalsa: { es: 'Solo trucho', en: 'Only bogus' },
  sinNota: { es: 'Sin la nota', en: 'Below the grade' },
  sinMejor: { es: 'Sin mejora', en: 'No upgrade' },
  escuchar: { es: 'Para escuchar', en: 'Listen to it' },
  escucharSub: { es: (m: string) => `${m}. Está en la Bandeja de PAILA para que decidas`, en: (m: string) => `${m}. It's in PAILA's Inbox for you to decide` },
  revisandoSub: { es: 'Revisando la calidad real…', en: 'Checking the real quality…' },
  nota: { es: (nota: string, es: string) => `Nota ${nota} · ${es}`, en: (nota: string, es: string) => `Grade ${nota} · ${es}` },
  mejorQueTuya: { es: (nota: string) => `mejor que la tuya (nota ${nota})`, en: (nota: string) => `better than yours (grade ${nota})` },
  descartadoPorque: { es: (m: string) => `Descartado: ${m}`, en: (m: string) => `Discarded: ${m}` },
  llegoTrucho: { es: 'Llegó trucho', en: 'It arrived bogus' },
  ibaLenta: { es: 'La fuente iba muy lenta', en: 'The source was very slow' },
  noEraMusica: { es: 'Por dentro no era música (quedó en «descartados»)', en: "Inside, it wasn't music (it was left in “descartados”)" },
  soloNoMusicaSub: { es: 'Solo se encontró en archivos que por dentro no son música: quedaron en «descartados»', en: "Only found in files that aren't music inside: they were left in “descartados”" },
  sinRevisarSub: { es: (p: string) => `Llegó sin revisar: ${p}`, en: (p: string) => `Arrived unchecked: ${p}` },
  otraVersion: { es: 'Otra versión', en: 'Another version' },
  eraOtra: { es: (v: string) => `Llegó otra versión (${v}), no la que pediste`, en: (v: string) => `Another version arrived (${v}), not the one you asked for` },
  otraMezcla: { es: 'Otra mezcla', en: 'Another mix' },
  eraMezcla: { es: (q: string) => `Puede ser otra mezcla (${q})`, en: (q: string) => `It may be another mix (${q})` },
  lentaSub: { es: 'La fuente iba muy lenta (le faltaban más de 3 minutos) y no avanzaba nada más: se paró. Se prueba otra cuando termine la lista.', en: 'The source was very slow (over 3 minutes to go) and nothing else was moving: it was stopped. Another one is tried when the list ends.' },
  noMejorQueTuya: { es: (nota: string) => `No era mejor que la tuya (nota ${nota})`, en: (nota: string) => `It wasn't better than yours (grade ${nota})` },
  // i: cuántas veces se buscó otra fuente (la 1.ª vuelta trae la 2.ª fuente); avance: cuánto bajó de esa
  buscandoOtra: {
    es: (por: string, i: number, avance?: number | null) => `${por}: probando la ${i + 1}.ª fuente${avance != null ? ` · ${Math.round(avance)} %` : '…'}`,
    en: (por: string, i: number, avance?: number | null) => `${por}: trying source no. ${i + 1}${avance != null ? ` · ${Math.round(avance)}%` : '…'}`,
  },
  revisandoOtra: { es: (i: number) => `Revisando la calidad real de la ${i + 1}.ª fuente…`, en: (i: number) => `Checking the real quality of source no. ${i + 1}…` },
  esperaOtra: { es: (por: string) => `${por}: cuando termine la lista, se busca otra fuente.`, en: (por: string) => `${por}: when the list ends, another source is tried.` },
  enLaMuestra: { es: (m: string) => `Mientras bajaba, un pedazo ya sonaba trucho (${m}): se paró`, en: (m: string) => `While downloading, a piece already sounded bogus (${m}): it was stopped` },
  sonabaTrucho: { es: 'Sonaba trucho', en: 'Sounded bogus' },
  // d cuenta también las copias que se cortaron mientras bajaban (no llegaron ni dejaron archivo): por eso no dice «llegó»
  reemplazadoSub: { es: (d: number) => `${d === 1 ? 'Una copia no servía' : `${d} copias no servían`}; esta, de otra fuente, está bien`, en: (d: number) => `${d === 1 ? 'One copy was' : `${d} copies were`} no good; this one, from another source, is fine` },
  reemplazadoOtraSub: { es: (v: string) => `Primero llegó otra versión (${v}); esta copia de otra fuente es la que pediste`, en: (v: string) => `Another version arrived first (${v}); this copy from another source is the one you asked for` },
  reemplazadoTuyaSub: { es: (nota: string) => `Esta copia de otra fuente es mejor que la tuya (nota ${nota})`, en: (nota: string) => `This copy from another source is better than yours (grade ${nota})` },
  soloOtraSub: { es: (v: string) => `Solo se encontró otra versión${v ? ` (${v})` : ''}, no la que pediste: quedó en «descartados»`, en: (v: string) => `Only another version was found${v ? ` (${v})` : ''}, not the one you asked for: it was left in “descartados”` },
  soloFalsaSub: { es: 'Solo se encontró en calidad falsa: quedó en «descartados»', en: 'Only found in fake quality: it was left in “descartados”' },
  sinNotaSub: { es: (n: string) => `Solo se encontró con una nota más baja que la pedida${n ? ` (${n})` : ''}: quedó en «descartados»`, en: (n: string) => `Only found with a lower grade than requested${n ? ` (${n})` : ''}: it was left in “descartados”` },
  // `otra`: lo último que apareció fue otra versión (con copia tuya también termina «sin mejora»: que no se pierda el porqué)
  sinMejorSub: {
    es: (tuya: string, otra?: string | null) => `No se encontró una copia mejor que la tuya (${tuya})${otra != null ? `: apareció otra versión${otra ? ` (${otra})` : ''}` : ''}`,
    en: (tuya: string, otra?: string | null) => `Couldn't find a copy better than yours (${tuya})${otra != null ? `: another version turned up${otra ? ` (${otra})` : ''}` : ''}`,
  },
  motivo: {
    es: (m: MotivoTrucho) => ({ inflado: 'MP3 inflado', sinPerdidaFalso: 'falso sin pérdida', danado: 'archivo dañado', peorQuePedido: 'peor que lo pedido', noEsMejor: 'no es mejor que la tuya', lenta: 'fuente muy lenta', otraVersion: 'otra versión', otraMezcla: 'otra mezcla', noEsMusica: 'no es música' })[m],
    en: (m: MotivoTrucho) => ({ inflado: 'inflated MP3', sinPerdidaFalso: 'fake lossless', danado: 'damaged file', peorQuePedido: 'worse than requested', noEsMejor: 'not better than yours', lenta: 'very slow source', otraVersion: 'another version', otraMezcla: 'another mix', noEsMusica: 'not music' })[m],
  },
  cifra: { es: 'descartados por calidad falsa o baja', en: 'discarded for fake or low quality' },
  cifraConTuyas: { es: 'descartados (truchos o no mejores que los tuyos)', en: 'discarded (bogus or not better than yours)' },
  resumen: {
    // d son TEMAS con al menos una copia que no sirvió, apartada en «descartados» o cortada mientras bajaba (esa no deja archivo): por eso
    // dice «tuvieron una copia» y no «llegaron», y el número no es el de archivos de la carpeta (control-partes.ts, cuentaCalidad).
    // nm y ov: de los f, los que solo llegaron en archivos que no eran música o en otra versión (no eran truchos, y no se dice que lo eran)
    es: (d: number, r: number, f: number, m: number, nm = 0, ov = 0) => {
      const partes = [r && (r === 1 ? '1 se reemplazó por otra fuente' : `${n(r)} se reemplazaron por otra fuente`), f - nm - ov > 0 && (f - nm - ov === 1 ? '1 solo se encontró trucho' : `${n(f - nm - ov)} solo se encontraron truchos`),
        nm && (nm === 1 ? '1 solo llegó en archivos que no eran música' : `${n(nm)} solo llegaron en archivos que no eran música`),
        ov && (ov === 1 ? '1 solo apareció en otra versión' : `${n(ov)} solo aparecieron en otra versión`),
        m && (m === 1 ? '1 sin una copia mejor que la tuya' : `${n(m)} sin una copia mejor que la tuya`)].filter(Boolean)
      const tuvieron = d === 1 ? '1 tema tuvo una copia' : `${n(d)} temas tuvieron una copia`
      return `${tuvieron} ${ov ? 'que no servía' : m ? (nm ? 'que no servía (trucha, que no era música o no mejor que la tuya)' : 'que no servía (trucha o no mejor que la tuya)') : nm ? 'que no servía (trucha o que por dentro no era música)' : 'con calidad falsa'}${partes.length ? `: ${partes.join(', ').replace(/, ([^,]*)$/, ' y $1')}` : ''}.`
    },
    en: (d: number, r: number, f: number, m: number, nm = 0, ov = 0) => {
      const parts = [r && `${n(r)} replaced from another source`, f - nm - ov > 0 && `${n(f - nm - ov)} only found bogus`, nm && `${n(nm)} only arrived as files that weren't music`, ov && `${n(ov)} only turned up in another version`, m && `${n(m)} without a copy better than yours`].filter(Boolean)
      return `${d === 1 ? '1 track' : `${n(d)} tracks`} had a copy ${ov ? 'that was no good' : m ? (nm ? "that was no good (bogus, not music or not better than yours)" : 'that was no good (bogus or not better than yours)') : nm ? "that was no good (bogus or not music inside)" : 'with fake quality'}${parts.length ? `: ${parts.join(', ').replace(/, ([^,]*)$/, ' and $1')}` : ''}.`
    },
  },
  buscandoAhora: { es: 'Buscando otras fuentes para lo que no sirvió…', en: "Looking for other sources for what was no good…" },
  sinFfmpeg: { es: 'No se puede revisar la calidad real: falta ffmpeg, la herramienta que lee el audio (viene con PAILA).', en: "The real quality can't be checked: ffmpeg, the tool that reads the audio, is missing (it comes with PAILA)." },
  tip: {
    es: 'NAPIA no se fía de lo que dice cada archivo: apenas baja un tema, le pasa el análisis de calidad de PAILA (mira cómo suena de verdad, sin tocar el archivo). Si es trucho —un MP3 inflado que dice 320 pero suena a 128, un falso sin pérdida (un FLAC que por dentro es un MP3), un archivo dañado, algo que por dentro no es música (un programa o un comprimido con nombre de tema) o algo peor que lo pedido (con una nota mínima elegida, lo que no la saca)— lo aparta a la carpeta «descartados» de la lista (no lo borra) y lo deja pendiente, con ese usuario vetado, para las vueltas del final: otros usuarios, otro formato, solo el título y la búsqueda a fondo. El resto de la lista sigue bajando sin esperarlo. Mientras baja, también revisa un pedazo: si ya suena trucho y es lo único que queda bajando, lo para sin esperar a que termine. Lo mismo con una fuente muy lenta: si al ritmo que va le faltan más de 3 minutos y es lo único que queda bajando, la para y la deja pendiente igual, con ese usuario vetado; mientras haya otros temas en marcha, la deja seguir sin frenar a nadie. Si el tema viene a reemplazar uno que ya tenés (desde la lista «Mejorar calidad» de PAILA), además tiene que ser claramente mejor que el tuyo, con la misma vara que la Bandeja de PAILA: mejor nota, o la misma nota con más calidad real y entero; sin huecos si el tuyo no los tiene, sin saturar más y con la misma duración. A la Bandeja de PAILA solo llega lo que pasó la revisión.',
    en: "NAPIA doesn't trust what each file says: as soon as a track downloads, it runs PAILA's quality analysis on it (it checks how it really sounds, without touching the file). If it's bogus —an inflated MP3 that says 320 but sounds like 128, a FLAC that's really an MP3 inside, a damaged file, something that isn't music inside (a program or an archive named like a track), or something worse than requested (with a minimum grade chosen, whatever doesn't get it)— it moves it to the list's “descartados” folder (it doesn't delete it) and leaves it pending, with that user banned, for the rounds at the end: other users, another format, title only and the deep search. The rest of the list keeps downloading without waiting for it. While downloading, it also checks a piece: if it already sounds bogus and it's the only thing left downloading, it's stopped without waiting for it to finish. The same goes for a very slow source: if at its current pace it still needs more than 3 minutes and it's the only thing left downloading, it's stopped and left pending too, with that user banned; while other tracks are still going, it keeps going without holding anyone up. If the track comes to replace one you already have (from PAILA's \"Improve quality\" list), it also has to be clearly better than yours, with the same yardstick as PAILA's Inbox: a better grade, or the same grade with more real quality and nothing missing; no gaps if yours has none, no more clipping, and the same length. Only what passed the check reaches PAILA's Inbox.",
  },
})

/** Por qué se descartó la última copia: trucha, o (viene a reemplazar la tuya) no era mejor que esa. */
const porQue = (c: RevisionCalidad) => (c.motivo === 'noEsMejor' && c.tuya ? TC.noMejorQueTuya(c.tuya.nota) : c.motivo === 'lenta' ? TC.ibaLenta : c.motivo === 'otraVersion' ? TC.eraOtra(c.otra ?? '') : c.motivo === 'otraMezcla' && c.mezcla ? TC.eraMezcla(queCambia(c.mezcla)) : c.motivo === 'noEsMusica' ? TC.noEraMusica : TC.llegoTrucho)

/** «No se encontró una copia mejor que la tuya», con lo último que apareció si era otra versión u otra mezcla. */
export const sinMejorDe = (c: RevisionCalidad) => `${TC.sinMejorSub(c.tuya?.que ?? c.tuya?.nota ?? '', c.motivo === 'otraVersion' ? c.otra ?? '' : null)}${c.motivo === 'otraMezcla' && c.mezcla ? `. ${fraseMezcla(c.mezcla)}` : ''}`

const conPunto = (c: RevisionCalidad) => { const f = fraseOtraSinMirar(c); return f && `.${f}` }

/** Cómo se ve un tema con su revisión: tono, palabra y renglón de abajo. null: como cualquier tema (sin revisión que mostrar). */
export function filaCalidad(t: TrackProgress): { tone?: TonoPildora; label?: string; sub: string; activo: boolean } | null {
  const c = t.calidad
  if (!c) return null
  // se revisó y servía, pero no se pudo pasar a tu carpeta (core/sockseek/carpetas.ts): manda cómo terminó, con su porqué
  if (t.state === 'fallo' && (c.estado === 'buena' || c.estado === 'reemplazado' || c.estado === 'sinRevisar')) return null
  // llegó igual, con la palabra de siempre (Bajado), y se dice por qué no se pudo revisar
  if (c.estado === 'sinRevisar') return c.noRevisado ? { sub: TC.sinRevisarSub(c.noRevisado), activo: false } : null
  const nota = c.nota && c.es ? TC.nota(c.nota, c.es) : ''
  switch (c.estado) {
    case 'revisando': return { tone: 'acento', label: TC.revisando, sub: c.intentos ? TC.revisandoOtra(c.intentos) : TC.revisandoSub, activo: true }
    // la palabra y el tono de siempre (Bajado, Ya estaba); si viene a reemplazar la tuya, que es mejor
    case 'buena': return { sub: c.tuya ? `${nota} · ${TC.mejorQueTuya(c.tuya.nota)}` : nota, activo: false }
    case 'trucho': return c.motivo === 'lenta' ? { tone: 'atencion', label: TC.lenta, sub: TC.lentaSub, activo: true }
      : c.muestra && c.motivo ? { tone: 'atencion', label: TC.sonabaTrucho, sub: TC.esperaOtra(TC.enLaMuestra(TC.motivo(c.motivo))), activo: true }
      : { tone: 'atencion', label: c.motivo === 'noEsMejor' ? TC.noEsMejor : c.motivo === 'otraVersion' ? TC.otraVersion : c.motivo === 'otraMezcla' ? TC.otraMezcla : c.motivo === 'noEsMusica' ? TC.noEsMusica : TC.trucho, sub: `${c.motivo && c.motivo !== 'otraVersion' && c.motivo !== 'otraMezcla' && c.motivo !== 'noEsMusica' ? `${TC.descartadoPorque(TC.motivo(c.motivo))} · ` : ''}${TC.esperaOtra(porQue(c))}`, activo: false }
    case 'otraFuente': return { tone: 'atencion', label: TC.otraFuente, sub: TC.buscandoOtra(porQue(c), c.intentos, c.avance), activo: true }
    case 'reemplazado': return { tone: 'ok', label: TC.reemplazado, sub: `${c.tuya ? TC.reemplazadoTuyaSub(c.tuya.nota) : c.motivo === 'otraVersion' ? TC.reemplazadoOtraSub(c.otra ?? '') : TC.reemplazadoSub(c.descartadas + (c.enMuestra ?? 0))}${nota ? ` · ${nota}` : ''}`, activo: false }
    case 'soloFalsa': return c.motivo === 'otraVersion' ? { tone: 'atencion', label: TC.otraVersion, sub: TC.soloOtraSub(c.otra ?? ''), activo: false } : c.motivo === 'peorQuePedido' ? { tone: 'error', label: TC.sinNota, sub: TC.sinNotaSub(nota), activo: false } : c.motivo === 'noEsMusica' ? { tone: 'error', label: TC.noEsMusica, sub: TC.soloNoMusicaSub, activo: false }
      : { tone: 'error', label: TC.soloFalsa, sub: `${TC.soloFalsaSub}${c.motivo ? ` (${TC.motivo(c.motivo)})` : ''}`, activo: false }
    case 'paraEscuchar': return { tone: 'info', label: TC.escuchar, sub: `${TC.escucharSub(c.mezcla ? fraseMezcla(c.mezcla) : c.es ?? '')}${conPunto(c)}`, activo: false }
    case 'sinMejor': return { tone: 'atencion', label: TC.sinMejor, sub: `${sinMejorDe(c)}${conPunto(c)}`, activo: false }
  }
}

/** El renglón del resumen: cuántos llegaron sin servir y qué pasó con ellos (nada si no llegó ninguno). */
export function ResumenCalidad({ cuenta, small }: { cuenta: Pick<CuentaCalidad, 'descartados' | 'reemplazados' | 'soloFalsa'> & Partial<CuentaCalidad>; small?: boolean }) {
  if (cuenta.activa === false) return <p className="muted small">{TC.sinFfmpeg}</p>
  const escuchar = cuenta.paraEscuchar ?? 0
  if (!cuenta.descartados && !cuenta.buscandoOtra && !escuchar) return null
  return (
    <p className={small ? 'small' : 'muted small'} style={{ margin: 'var(--sp-1) 0 0' }}>
      {cuenta.descartados > 0 && TC.resumen(cuenta.descartados, cuenta.reemplazados, cuenta.soloFalsa, cuenta.sinMejor ?? 0, cuenta.noEsMusica ?? 0, cuenta.otraVersion ?? 0)}
      {cuenta.buscandoOtra && <> <b>{TC.buscandoAhora}</b></>}
      {(cuenta.descartados > 0 || cuenta.buscandoOtra) && <Info tip={TC.tip} />}
      {escuchar > 0 && <> <b>{fraseEscuchar(escuchar)}</b><Info tip={escucharTip()} /></>}
    </p>
  )
}
