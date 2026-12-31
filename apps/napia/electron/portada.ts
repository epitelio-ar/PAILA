// Los pedidos de Buscar que miran tu música, leída de la base de PAILA sin tocarla: cuántos temas suenan mal (y abrir PAILA ahí), qué tenés de
// cada resultado, con su nota, y cuántos temas tenés de cada disco. Lo que tenés se dice aunque la opción de saltearlo esté apagada.
import { app } from 'electron'
import { pailaDbCandidates } from '@paila/core/sockseek/paila'
import { cuantosSuenanMal } from '@paila/core/sockseek/suenan-mal'
import { cuantosDeCadaDisco, notaParaTener, readPailaLibrary, saltearTenes } from '@paila/core/sockseek/yatenes'
import { appDataDe } from '@paila/shared/appdata'
import type { NapiaOptions } from '@paila/shared/napia'
import type { TemaPedido, TuCopia } from '@paila/shared/napia-portada'
import { abrirPaila } from './abrir-paila'
import { pedido } from './pedidos'

const bases = () => pailaDbCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, process.env.PAILA_USER_DATA)

export function registrarPortada(opciones: () => NapiaOptions) {
  pedido('napia:suenanMal', () => cuantosSuenanMal(bases()))
  pedido('napia:loTuyo', (_e, temas: TemaPedido[]): (TuCopia | null)[] => {
    const lib = readPailaLibrary(bases())
    if (!lib) return temas.map(() => null)
    const uno = saltearTenes(temas.map((t) => ({ artist: t.artist, title: t.title, album: t.album, duration: t.duration })), lib, notaParaTener(opciones().notaMinima))
    const k = (t: { artist: string; title: string }) => `${t.artist}|${t.title}`, m = new Map<string, TuCopia>()
    for (const t of uno.tenes) m.set(k(t), { marca: 'tenes', nota: t.nota ?? null })
    for (const t of uno.mejorar) m.set(k(t), { marca: 'mejorar', nota: t.nota })
    return temas.map((t) => m.get(k(t)) ?? { marca: 'falta', nota: null })
  })
  pedido('napia:tuyosPorDisco', (_e, discos: { artista: string; titulo: string }[]) => cuantosDeCadaDisco(discos, readPailaLibrary(bases())))
  pedido('napia:verSuenanMal', () => abrirPaila(['--parte=suenan']))
}
