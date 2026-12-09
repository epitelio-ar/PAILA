// Opciones, «Velocidad»: cuántos temas y búsquedas a la vez y cuánto se espera un atasco (@paila/shared/napia-velocidad).
// Lo de fábrica todavía no lo confirmó el autor (DECISIONES, 08/12): por eso se puede cambiar, plegado para no molestar.
import { Boton, Campo } from '@paila/diseno'
import { LIMITES_VELOCIDAD, VELOCIDAD, velocidadDe, type NapiaOptions, type Velocidad as V } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'

const T = textos({
  titulo: { es: 'Velocidad', en: 'Speed' },
  resumen: { es: (d: number, b: number, a: number) => `${cant(d, 'tema', 'temas')} y ${cant(b, 'búsqueda', 'búsquedas')} a la vez · si se traba, vuelve a arrancar a los ${a} min`, en: (d: number, b: number, a: number) => `${cant(d, 'track', 'tracks')} and ${cant(b, 'search', 'searches')} at once · if it gets stuck, restarts after ${a} min` },
  descargas: { es: 'Temas a la vez', en: 'Tracks at once' },
  busquedas: { es: 'Búsquedas a la vez', en: 'Searches at once' },
  atasco: { es: 'Minutos trabada antes de volver a arrancar', en: 'Minutes stuck before restarting' },
  deFabrica: { es: 'Volver a lo de fábrica', en: 'Back to the defaults' },
  tipDescargas: {
    es: 'Cuántos temas baja NAPIA al mismo tiempo. Más es más rápido si los demás te mandan rápido; con el puerto del router cerrado, muchos a la vez se traban. De fábrica: 10.',
    en: 'How many tracks NAPIA downloads at the same time. More is faster if others send quickly; with the router port closed, too many at once get stuck. Default: 10.',
  },
  tipBusquedas: {
    es: 'Cuántos temas busca al mismo tiempo en Soulseek. Soulseek castiga 30 minutos a quien busca demasiado seguido, y NAPIA cuida ese límite igual. De fábrica: 2.',
    en: 'How many tracks it searches for at the same time on Soulseek. Soulseek bans you for 30 minutes if you search too often, and NAPIA keeps within that limit anyway. Default: 2.',
  },
  tipAtasco: {
    es: 'Lo trucho o lento no frena la lista: queda para el final. Pero si nada avanza (todo espera lugar o va lentísimo) durante estos minutos, NAPIA vuelve a arrancar sin esperar el final. De fábrica: 2.',
    en: "Bogus or slow tracks don't hold the list up: they wait for the end. But if nothing moves (everything is waiting for a slot or crawling) for these minutes, NAPIA starts again without waiting for the end. Default: 2.",
  },
})

export function Velocidad({ options, disabled, onOptions }: { options: NapiaOptions; disabled?: boolean; onOptions: (o: NapiaOptions) => void }) {
  const v = velocidadDe(options.velocidad)
  const poner = (k: keyof V, x: number) => onOptions({ ...options, velocidad: velocidadDe({ ...v, [k]: x }) })
  const campo = (k: keyof V, label: string, tip: string) => (
    <Campo label={label} info={tip}>
      <input type="number" min={LIMITES_VELOCIDAD[k][0]} max={LIMITES_VELOCIDAD[k][1]} value={v[k]} disabled={disabled} onChange={(e) => poner(k, Number(e.target.value))} style={{ width: 80 }} />
    </Campo>
  )
  const deFabrica = v.descargas === VELOCIDAD.descargas && v.busquedas === VELOCIDAD.busquedas && v.atascoMin === VELOCIDAD.atascoMin
  return (
    <details style={{ marginTop: 'var(--sp-3)' }}>
      <summary>{T.titulo} <span className="muted small">({T.resumen(v.descargas, v.busquedas, v.atascoMin)})</span></summary>
      <div className="row" style={{ gap: 'var(--sp-4)', marginTop: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        {campo('descargas', T.descargas, T.tipDescargas)}
        {campo('busquedas', T.busquedas, T.tipBusquedas)}
        {campo('atascoMin', T.atasco, T.tipAtasco)}
        {!deFabrica && <Boton size="sm" variant="ghost" disabled={disabled} onClick={() => onOptions({ ...options, velocidad: undefined })}>{T.deFabrica}</Boton>}
      </div>
    </details>
  )
}
