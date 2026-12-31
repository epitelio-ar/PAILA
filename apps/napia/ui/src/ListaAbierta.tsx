// Una lista abierta en Buscar (NAPIA): un disco, una playlist, lo más escuchado de un artista o el link pegado. Se elige entera o de a temas.
import { useMemo, useState } from 'react'
import { Aviso, Boton, TapaDeDisco, abrirDisco, type Escucha, type VistaBuscar } from '@paila/diseno'
import { listaDeHallada, type ArtistaHallado, type ListaHallada } from '@paila/shared/buscar'
import { num, textos } from '@paila/shared/idioma'
import { useVerMas } from './verMas'
import FilaElegir from './FilaElegir'
import { claveDe, type LoElegido, type TemaElegido } from './loElegido'
import { losQueTengo } from './apiBuscar'
import { imagenDe } from './tapas'

const T = textos({
  volver: { es: '‹ Volver a los resultados', en: '‹ Back to results' },
  todos: { es: (n: number) => (n === 1 ? 'Elegirlo' : `Elegir los ${num(n)}`), en: (n: number) => (n === 1 ? 'Pick it' : `Pick all ${num(n)}`) },
  tenesTodo: { es: 'Ya lo tenés todo', en: 'You have it all' },
  tenesTip: { es: 'Lo que ya tenés queda sin tildar. Si querés otra copia, tildala.', en: "What you already have stays unticked. If you want another copy, tick it." },
  sacar: { es: 'Elegidos · Sacar', en: 'Picked · Remove' },
  cuantos: { es: 'Cuántos temas', en: 'How many tracks' },
  cortada: { es: (n: string) => `La playlist es más larga: se traen los primeros ${n} temas.`, en: (n: string) => `The playlist is longer: the first ${n} tracks are fetched.` },
})
const DE_A = 200

export default function ListaAbierta({ v, l, id, de, elegido, escucha }: { v: VistaBuscar; l: ListaHallada; id: string; /** Si es lo más escuchado: de quién (se elige cuántos). */ de?: ArtistaHallado; elegido: LoElegido; escucha: Escucha }) {
  const entera = elegido.tieneLista(id), { tope, mas } = useVerMas(l.temas.length, DE_A)
  const vistos = useMemo(() => new Map(l.temas.map((t): [string, TemaElegido] => [claveDe(t), { tema: t, igual: v.tuya(t)?.marca === 'tenes' }])), [l, v])
  // lo que ya tenés queda sin tildar, como en los resultados: el botón dice los que faltan
  const faltan = l.temas.filter((t) => v.tuya(t)?.marca !== 'tenes').length, [mirando, setMirando] = useState(false)
  const elegirla = async () => { const x = listaDeHallada(l); if (entera) { elegido.tocarLista(id, x); return } setMirando(true); elegido.tocarLista(id, x, await losQueTengo(x)); setMirando(false) }
  return (
    <div className="lista-abierta">
      {v.onVolver && <button type="button" className="link" onClick={v.onVolver}>{T.volver}</button>}
      <div className="lista-abierta-cab">
        <TapaDeDisco src={imagenDe(de?.foto ?? l.temas[0]?.tapa)} nombre={l.nombre} lado={72} redonda={!!de} />
        <div className="lista-abierta-que"><h2 className="titulo ellipsis" title={l.nombre}>{l.nombre}</h2><span className="muted">{l.fuente} · {v.elegidaResumen}</span></div>
        {de && <select aria-label={T.cuantos} title={T.cuantos} value={v.cuantos} disabled={v.ocupado || entera} onChange={(e) => v.onArtista(de, Number(e.target.value))}>{[10, 25, 50].map((k) => <option key={k} value={k}>{k}</option>)}</select>}
        <Boton variant={entera ? 'primary' : undefined} aria-pressed={entera} disabled={!entera && (!faltan || v.ocupado || mirando)} title={faltan < l.temas.length ? T.tenesTip : undefined} onClick={() => void elegirla()}>{entera ? T.sacar : faltan || !l.temas.length ? T.todos(faltan) : T.tenesTodo}</Boton>
      </div>
      {l.cortada && <Aviso tone="atencion">{T.cortada(num(l.temas.length))}</Aviso>}
      <div className={`res-caja${entera ? ' entera' : ''}`}>
        {l.temas.slice(0, tope).map((t, i) => {
          const k = claveDe(t)
          // elegida entera, cada tema se saca o se suma de ella
          return <FilaElegir key={`${k}${i}`} t={id.startsWith('disco:') ? { ...t, album: null } : t} n={i + 1} tapa={imagenDe(t.tapa)} tuya={v.tuya(t)} si={entera ? elegido.enLista(id, k) : elegido.tiene(k)} onTocar={(tramo) => { if (entera) elegido.tocarDeLista(id, k); else elegido.tocar(k, vistos, tramo) }} escucha={escucha}
            red={v.api.red} exige={v.exige} onDisco={id.startsWith('disco:') ? undefined : abrirDisco(v, t)} />
        })}
        {mas}
      </div>
    </div>
  )
}
