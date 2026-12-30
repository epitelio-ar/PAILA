// En el Inicio, solo después de la primera vez y hasta tocar «Listo»: cómo separó PAILA las carpetas (antes lo preguntaba la bienvenida), las
// que no estaba segura de qué son (de a una: al contestarla viene la otra), y cómo se ve PAILA. Bajita: el Inicio es lo que se ve primero. Lo dudoso quedó protegido (como samples o sets) hasta que la persona diga que es música.
import { useCallback, useEffect, useRef, useState } from 'react'
import { KINDS, type CarpetasRecien, type CollectionKind, type DudaRecien } from '@paila/shared/types'
import { Boton } from '@paila/diseno'
import { cant, num, textos } from '@paila/shared/idioma'
import { useEstiloPaila } from './EstiloChooser'
import { avisarCambioDeCarpetas, pedirAjustar } from './hooks/useCarpetas'
import { nombreDe } from './bandejaDiscos'
import { irASeccion } from './nav'
import { avisarError } from './toast'

const T = textos({
  titulo: { es: 'Así separé tus carpetas', en: 'How I sorted your folders' },
  samples: { es: 'Los samples nunca se renombran.', en: 'Samples are never renamed.' },
  afuera: { es: (n: string) => `No mira ${n}.`, en: (n: string) => `It doesn't look at ${n}.` },
  duda: { es: (n: string) => `¿Qué es «${n}»?`, en: (n: string) => `What is "${n}"?` },
  cortos: { es: (c: string, k: number) => (k === 1 ? `${c}, muy corto: parece un sample, y quedó como Producción.` : `${c}, casi todos cortos: parecen samples, y quedaron como Producción.`), en: (c: string, k: number) => (k === 1 ? `${c}, very short: it looks like a sample, so it went to Production.` : `${c}, almost all short: they look like samples, so they went to Production.`) },
  largos: { es: (c: string, k: number) => (k === 1 ? `${c}, larguísimo: parece un set, y quedó en Sets y en vivo.` : `${c}, larguísimos: parecen sets, y quedaron en Sets y en vivo.`), en: (c: string, k: number) => (k === 1 ? `${c}, very long: it looks like a set, so it went to Sets and live.` : `${c}, very long: they look like sets, so they went to Sets and live.`) },
  masDudas: { es: (k: number) => (k === 1 ? 'Después te pregunto por 1 más.' : `Después te pregunto por ${num(k)} más.`), en: (k: number) => (k === 1 ? "Then I'll ask you about 1 more." : `Then I'll ask you about ${num(k)} more.`) },
  nombre: { es: (c: string, k: string) => `${c}. Por el nombre, quedó en ${k}.`, en: (c: string, k: string) => `${c}. Going by the name, it went to ${k}.` },
  archivos: { es: (n: number) => cant(n, 'archivo', 'archivos'), en: (n: number) => cant(n, 'file', 'files') },
  bien: { es: 'Está bien', en: "That's right" },
  esMusica: { es: 'Es música', en: "It's music" },
  esMusicaTip: { es: 'Pasa a Música: PAILA la califica y te propone arreglos. No cambia ningún archivo.', en: "It moves to Music: PAILA grades it and suggests fixes. It doesn't change any file." },
  esperar: { es: 'Cuando PAILA termine de mirar tus carpetas.', en: 'Once PAILA finishes looking at your folders.' },
  cambiar: { es: 'Cambiar qué es cada una', en: 'Change what each one is' },
  historieta: { es: 'Se ve como historieta.', en: 'It looks like a comic.' },
  sobria: { es: 'Se ve sobria.', en: 'It has the studio look.' },
  aSobria: { es: 'Probar la sobria', en: 'Try the studio look' },
  aHistorieta: { es: 'Probar la historieta', en: 'Try the comic look' },
  listo: { es: 'Listo', en: 'Done' },
  produccion: { es: (n: string) => `${n} (samples y packs)`, en: (n: string) => `${n} (samples and packs)` },
})
/** «Producción» no le dice nada a quien llega: acá va con lo que es. */
const nombreTipo = (k: CollectionKind) => (k === 'produccion' ? T.produccion(KINDS[k].label) : KINDS[k].label)
const COLOR: Record<CollectionKind, string> = { musica: 'var(--k-musica)', produccion: 'var(--k-produccion)', proyectos: 'var(--k-proyectos)', sets: 'var(--k-sets)', revisar: 'var(--k-revisar)', excluir: 'var(--k-excluir)' }

function Duda({ d, quedan, espera, onDecir }: { d: DudaRecien; quedan: number; espera: boolean; onDecir: (k: CollectionKind) => void }) {
  const cuantos = T.archivos(d.temas)
  return (
    <div className="recien-duda">
      <span><b title={d.ruta}>{T.duda(d.nombre)}</b><small>{d.porque === 'cortos' ? T.cortos(cuantos, d.temas) : d.porque === 'largos' ? T.largos(cuantos, d.temas) : T.nombre(cuantos, nombreTipo(d.kind))}{quedan > 0 && ` ${T.masDudas(quedan)}`}</small></span>
      <span className="row">
        <Boton size="sm" variant="ghost" disabled={espera} title={espera ? T.esperar : undefined} onClick={() => onDecir(d.kind)}>{T.bien}</Boton>
        <Boton size="sm" variant="ghost" disabled={espera} title={espera ? T.esperar : T.esMusicaTip} onClick={() => onDecir('musica')}>{T.esMusica}</Boton>
      </span>
    </div>
  )
}

export default function InicioRecien() {
  const [r, setR] = useState<CarpetasRecien | null>(null), [mirando, setMirando] = useState(false)
  const [estilo, setEstilo] = useEstiloPaila()
  const ultimo = useRef(0)
  const leer = useCallback(() => { ultimo.current = Date.now(); void window.paila.carpetasRecien().then(setR).catch(avisarError) }, [])
  useEffect(() => {
    leer()
    let corria = false
    void window.paila.getState().then((s) => { corria = s.scan.running && s.scan.job === 'scan'; setMirando(corria) })
    return window.paila.onScanStatus((s) => {
      const corre = s.running && s.job === 'scan'
      setMirando(corre)
      if (corre !== corria || (corre && Date.now() - ultimo.current > 4000)) leer()
      corria = corre
    })
  }, [leer])
  if (!r) return null

  const decir = (d: DudaRecien, k: CollectionKind) => void window.paila.contestarDuda(d.rootId, d.rel, k).then((x) => { setR(x); if (k !== d.kind) avisarCambioDeCarpetas() }, avisarError)
  const cambiar = () => (r.carpetas.length === 1 ? pedirAjustar(r.carpetas[0].id) : irASeccion('cfg-discos', () => window.dispatchEvent(new CustomEvent('paila:ir-a', { detail: 'settings' }))))
  const tieneSamples = r.tipos.some((t) => t.kind === 'produccion')
  return (
    <section className="box recien">
      <div className="recien-arriba">
        <div className="recien-tipos">
          <span className="rotulo">{T.titulo}</span>
          {r.tipos.map((t) => <span key={t.kind} title={KINDS[t.kind].help}><i style={{ background: COLOR[t.kind] }} />{nombreTipo(t.kind)} <b>{num(t.temas)}</b></span>)}
        </div>
        <Boton size="sm" onClick={() => { void window.paila.recienVisto().then(() => setR(null), avisarError) }}>{T.listo}</Boton>
      </div>
      {r.dudas.length > 0 && <Duda key={`${r.dudas[0].rootId}|${r.dudas[0].rel}`} d={r.dudas[0]} quedan={r.dudas.length - 1} espera={mirando} onDecir={(k) => decir(r.dudas[0], k)} />}
      <div className="recien-pie muted small">
        {r.tipos.length > 0 && <button type="button" className="link" disabled={mirando} title={mirando ? T.esperar : undefined} onClick={cambiar}>{T.cambiar}</button>}
        {tieneSamples && <span>{T.samples}</span>}
        {r.afuera.length > 0 && <span title={r.afuera.join('\n')}>{T.afuera(r.afuera.slice(0, 3).map((x) => `«${nombreDe(x)}»`).join(', ') + (r.afuera.length > 3 ? '…' : ''))}</span>}
        <span>{estilo === 'historieta' ? T.historieta : T.sobria} <button type="button" className="link" onClick={() => setEstilo(estilo === 'historieta' ? 'actual' : 'historieta')}>{estilo === 'historieta' ? T.aSobria : T.aHistorieta}</button></span>
      </div>
    </section>
  )
}
