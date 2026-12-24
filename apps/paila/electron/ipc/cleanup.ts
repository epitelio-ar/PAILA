// IPC de orden y limpieza: duplicados, papelera, organizador de carpetas, espacio. Mandar a la papelera y mover se suman a la lista
// única y se aplican con todo lo demás (ipc/aplicar.ts).
import path from 'node:path'
import { shell } from 'electron'
import { pedido } from '../pedidos'
import { findDuplicates } from '@paila/core/duplicates'
import { spaceTree } from '@paila/core/space'
import { firmaPapelera, purgeTrash, trashSummary } from '@paila/core/purge'
import { tandasPapelera } from '@paila/core/papelera-pierde'
import type { Ctx } from '../context'
import { planEnHilo } from '../plan-hilo'
import { Hilo } from '@paila/core/hilo'
import type { PapeleraJob } from '@paila/core/papeleraworker'
import { registerEstado } from './estado'
import { guardarRepetidos, repetidosAlDia } from '@paila/core/repetidos-guardados'
import { quietosPorPares } from '@paila/core/revision-armar'
import type { OrganizeOptions, TrashSummary, TrashUsage } from '@paila/shared/types'
import { cant, idioma, textos } from '@paila/shared/idioma'

// Nombres de las tareas y lo que dicen al terminar (se ven en la barra de tareas). Se leen al correr cada una.
const T = textos({
  buscandoDup: { es: 'Buscando duplicados', en: 'Looking for duplicates' },
  grupos: {
    es: (g: number, v: number) => `${cant(g, 'grupo', 'grupos')} de duplicados${v ? ` y ${v} de versiones` : ''}`,
    en: (g: number, v: number) => `${cant(g, 'group', 'groups')} of duplicates${v ? ` and ${v} of versions` : ''}`,
  },
  ocultos: {
    es: (k: number) => ` (${k} ${k === 1 ? 'no se muestra porque ya lo marcaste' : 'no se muestran porque ya los marcaste'} como "No son duplicados")`,
    en: (k: number) => ` (${k} ${k === 1 ? "isn't shown because you already marked it" : "aren't shown because you already marked them"} as "They aren't duplicates")`,
  },
  aFlac: { es: 'Pasando WAV y AIFF a FLAC', en: 'Turning WAV and AIFF into FLAC' },
  convertidos: {
    es: (c: number, gb: string, f: number) => `${cant(c, 'convertido', 'convertidos')}${c ? `; liberás ${gb} GB cuando vacíes la papelera (los WAV y AIFF originales quedan ahí)` : ''}${f ? `; ${cant(f, 'no se convirtió', 'no se convirtieron')}` : ''}`,
    en: (c: number, gb: string, f: number) => `${c} converted${c ? `; you free up ${gb} GB when you empty the trash (the original WAV and AIFF files stay there)` : ''}${f ? `; ${f} weren't converted` : ''}`,
  },
})

export function registerCleanup(c: Ctx) {
  const { lib, trash, organizer, space, replacer } = c
  const estado = registerEstado(c) // el estado de la colección: Duplicados le pasa lo que encontró

  // Duplicados y papelera
  pedido('dup:find', (_e, raiz?: number) => c.jobs.run('dups', T.buscandoDup,
    // lee los archivos un rato: lo que mueve archivos espera a que termine (un par movido en el medio se perdía: choques del 27/10, C7)
    (h) => lib.ops.read(T.buscandoDup, async () => {
      const g = await findDuplicates(lib.db, (id) => lib.trackPath(id), (msg, done, total) => h.update({ current: msg, ...(done != null ? { done, total } : {}) }), h.cancelled, { raiz })
      h.update({ done: 0, total: 0, current: '' }) // que la barra no quede en "0 de N" al terminar
      estado.recordarRepetidos(g); guardarRepetidos(lib.db, g) // quedan en la base: salís y volvés, y siguen ahí
      return g
    }, h),
    // lo mismo que muestra la pantalla (sin lo que marcaste "No son repetidos" ni lo que ya no está): antes decía "2 grupos y 209
    // versiones" arriba y "0 grupos y 201" abajo (captura del autor, 05/12)
    (g) => {
      const vistos = repetidosAlDia(lib.db)?.grupos ?? g
      const v = vistos.filter((x) => x.level === 'version').length, ocultos = g.length - vistos.length
      return T.grupos(vistos.length - v, v) + (ocultos > 0 ? T.ocultos(ocultos) : '')
    }))
  pedido('trash:batches', () => trash.batches())
  pedido('trash:items', () => trash.items())
  pedido('trash:restore', (_e, id: number) => c.withPaused(() => trash.restore(id)))
  // Vaciar papelera: lo único que borra de verdad. Se borran solo las tandas que el usuario vio y confirmó (se recalcula acá).
  // cuánto ocupa, de qué, y si conviene avisar (barra lateral, Inicio): que nadie junte GB sin darse cuenta
  // en otro hilo, y una sola vez mientras no cambie nada de la papelera (con el disco frío llegó a trabar la ventana 16 s, 08/12)
  const papelera = new Hilo<PapeleraJob, TrashSummary>(path.join(__dirname, 'papelera-worker.js'), false)
  let resumen: { firma: string; at: number; r: Promise<TrashSummary> } | null = null
  pedido('trash:summary', () => {
    const firma = firmaPapelera(lib.db) + JSON.stringify(lib.roots().map((r) => [r.id, r.available])) + idioma()
    if (resumen?.firma === firma && Date.now() - resumen.at < 60_000) return resumen.r
    const roots = lib.roots().map(({ id, path: p, available, rules }) => ({ id, path: p, available, rules: rules.map(({ rel, kind }) => ({ rel, kind })) }))
    const r = papelera.correr({ file: path.join(c.userData, 'paila.db'), roots, idioma: idioma() }).then((x) => x ?? trashSummary(lib.db, () => lib.roots()), () => trashSummary(lib.db, () => lib.roots()))
    resumen = { firma, at: Date.now(), r }
    void r.catch(() => { resumen = null })
    return r
  })
  // las tandas con lo que se pierde si se vacía cada una (de dónde vino, sin otra copia, qué ya no se deshace: E154), en el mismo hilo
  // que el resumen: mira cada «otra copia» en el disco y con una papelera grande trababa la ventana. Si el hilo falla, acá mismo.
  const tandas = new Hilo<PapeleraJob, TrashUsage>(path.join(__dirname, 'papelera-worker.js'), false)
  const raices = () => lib.roots().map(({ id, path: p, available, rules }) => ({ id, path: p, available, rules: rules.map(({ rel, kind }) => ({ rel, kind })) }))
  pedido('trash:usage', () => {
    const i = idioma() // el mismo en el hilo y, si el hilo falla, acá
    const aca = () => tandasPapelera(lib.db, () => lib.roots(), i)
    return tandas.correr({ file: path.join(c.userData, 'paila.db'), roots: raices(), idioma: i, que: 'tandas' }).then((x) => x ?? aca(), aca)
  })
  pedido('trash:purge', (_e, keys: string[]) => c.withPaused(() => purgeTrash(lib.db, () => lib.roots(), keys)))

  // Organizador de carpetas: la vista previa mira los temas como van a quedar después de aplicar lo que ya está para aplicar
  // (core/organizer-futuro.ts). Lo que mueve se suma a la lista única y se aplica con todo lo demás (ipc/aplicar.ts).
  // en un hilo aparte: con 5.000 temas tarda ~1 s y trababa la ventana al abrir Organizar (08/12)
  const planes = planEnHilo(c)
  // sin los temas de un «¿son el mismo?» sin contestar, que al aplicar no se mueven (como Ordenar y el Inicio). Y sobre cómo van a
  // quedar los temas con lo que la barra de arriba va a aplicar: los nombres que Ordenar armó sola no cuentan (revisión de E200)
  pedido('org:plan', (_e, o: OrganizeOptions) => planes(o, 'elegido', quietosPorPares(lib.db)))
  pedido('org:batches', () => organizer.batches())
  pedido('org:undo', (_e, id: number) => c.withPaused(() => organizer.undo(id)))

  // Espacio
  pedido('space:tree', () => spaceTree(lib.db))
  pedido('space:junk', () => space.junk())
  pedido('space:imagen', (_e, rootId: number, rel: string) => space.imagen(rootId, rel))
  pedido('space:mostrar', (_e, rootId: number, rel: string) => { const abs = space.dentro(rootId, rel); if (abs) shell.showItemInFolder(abs) })
  pedido('space:empty', (_e, items: { rootId: number; rel: string }[]) => space.empty.remove(items))
  pedido('space:savings', () => space.savings())
  pedido('space:dups', () => space.duplicateSavings((id) => lib.trackPath(id)))
  pedido('space:shrink', () => c.jobs.run('shrink', T.aFlac,
    (h) => c.withPaused(() => space.wavToFlac(space.convertibles().map((x) => x.id), (id) => lib.trackPath(id), replacer, c.ffmpeg, path.join(c.userData, 'shrink'),
      (p) => h.update({ done: p.done, total: p.total, current: p.current }), h.cancelled), h),
    (r) => T.convertidos(r.converted, (r.savedBytes / 1e9).toFixed(2), r.failed.length)))
}
