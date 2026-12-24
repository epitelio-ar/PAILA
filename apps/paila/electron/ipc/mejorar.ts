// IPC de «Mejorar calidad» por tema, lo que no necesita la Bandeja: desde qué nota cuenta como mala, el estado de cada tema, anotar uno que
// falta y exportar la lista. La lista misma y lo que se le manda a NAPIA están en ipc/inbox.ts, que lo registra.
import { dialog } from 'electron'
import { pedido } from '../pedidos'
import { saveOpts } from './requests'
import { guardarNotaDesde, notaDesde } from '@paila/core/nota-desde'
import { guardarLista } from '@paila/core/guardar-lista'
import { fechaLocal } from '@paila/core/notasdeuso'
import type { NotaDesde } from '@paila/shared/nota-mala'
import type { TidyRule, WantedCriteria, WantedFormat, WantedQue, WantedStatus } from '@paila/shared/types'
import type { Ctx } from '../context'
import { textos } from '@paila/shared/idioma'

const T = textos({
  guardarLista: { es: 'Guardar la lista «Mejorar calidad»', en: 'Save the "Improve quality" list' },
})

export function registerMejorar(c: Ctx, { criteria, rules }: { criteria: () => WantedCriteria; rules: () => TidyRule[] | undefined }) {
  // desde qué nota cuenta como mala: la lista, el estado (Inicio), Sonido y la exportación la leen de la base (al cambiarla, el Inicio vuelve a contar)
  pedido('calidad:desde', () => notaDesde(c.lib.db))
  pedido('calidad:setDesde', (_e, d: NotaDesde) => { guardarNotaDesde(c.lib.db, d); c.send('estado:cambio', null) })
  // el tema se guarda con su nombre limpio: se espera al hilo (si ya terminó, no espera nada)
  pedido('want:status', async (_e, key: string, s: WantedStatus, note?: string) => { await c.wanted.limpios.limpiar(rules()); c.wanted.setStatus(key, s, note, rules()) })
  pedido('want:missing', (_e, artist: string, title: string, refFileId: number | null) => c.wanted.addMissing(artist, title, refFileId))
  pedido('want:export', async (_e, format: WantedFormat, onlyNew: boolean, playlistId?: number | null, que?: WantedQue) => {
    const day = fechaLocal(new Date()) // el día de la compu (m8)
    const r = await dialog.showSaveDialog(c.win()!, saveOpts(T.guardarLista, `Mejorar calidad ${day}`, format))
    if (r.canceled || !r.filePath) return null
    await c.wanted.limpios.limpiar(rules())
    const out = c.wanted.export(format, criteria(), { onlyNew, rules: rules(), playlistId, que, guardar: (texto) => guardarLista(r.filePath, texto) })
    return { path: r.filePath, count: out.count, marked: out.marked }
  })
}
