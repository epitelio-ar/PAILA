// La columna de Arreglar: sus partes con el número de cada una (el mismo del Inicio) y, al pie, «Revisar y aplicar N», que abre la
// ventana de Aplicar. «Ordenar todo» lleva lo que PAILA armó sola y todavía no revisaste. En ella la pantalla tiene su propio Aplicar: al pie va solo lo que ella no incluye.
import type { LibraryStats } from '@paila/shared/tableview'
import type { PendingChange, ScanStatus } from '@paila/shared/types'
import { contarCambios } from '@paila/shared/aplicar-cuenta'
import { Boton } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { loQueAplicaLaBarra } from './aplicarOpciones'
import { T as A } from './Aplicar.textos'
import { verCambios } from './ChangesBar'
import { Columna } from './Columna'
import { renglones } from './Estado.lista'
import { n } from './format'
import { useEstado } from './hooks/useEstado'
import { useTrabajando } from './hooks/useTrabajando'
import { ARREGLAR, SOLAPAS, marcaDe } from './marco'
import { NAV_GROUPS, NAV_TOP, type PageKey } from './nav'

const T = textos({
  revisar: { es: (k: string) => `Revisar y aplicar ${k}`, en: (k: string) => `Review and apply ${k}` },
  proponeTip: { es: 'Cambios que PAILA armó sola y todavía no revisaste', en: "Changes PAILA put together on its own that you haven't reviewed yet" },
  aparte: { es: (k: string) => `Aparte: revisar ${k}`, en: (k: string) => `Separately: review ${k}` },
})

const ITEM = new Map([...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items)].map((it) => [it.page, it]))

export default function ColumnaArreglar({ page, stats, scan, pending, onPage }: { page: PageKey; stats: LibraryStats; scan: ScanStatus | null; pending: PendingChange[]; onPage: (p: PageKey) => void }) {
  const estado = useEstado(stats), trabajando = useTrabajando(scan), lista = estado ? renglones(estado, trabajando) : []
  const aparte = page === 'ordenar', cambios = contarCambios(loQueAplicaLaBarra(pending, aparte)).cambios
  const propone = pending.filter((c) => c.sola && !c.error).length
  return (
    <Columna titulo={SOLAPAS[3].label}
      partes={ARREGLAR.map((tramo) => tramo.map((p) => {
        const it = ITEM.get(p.page)!, m = p.page === 'ordenar' && propone > 0 ? { n: propone, lista: false, espera: undefined, dice: T.proponeTip } : marcaDe(p, estado, lista)
        return { id: p.page, label: it.label, help: m?.dice ? `${it.help}\n\n${m.dice}` : it.help, on: page === p.page, abrir: () => onPage(p.page), cuenta: m?.n, lista: m?.lista, espera: m?.espera }
      }))}
      pie={cambios > 0 && <Boton variant={aparte ? 'ghost' : 'aplicar'} title={aparte ? A.aparteTip : undefined} onClick={verCambios}>{(aparte ? T.aparte : T.revisar)(n(cambios))}</Boton>} />
  )
}
