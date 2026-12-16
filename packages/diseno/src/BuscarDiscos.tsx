// "Artista entero, por discos" en la caja (DECISIONES 09/12, etapa 2): los discos del artista según MusicBrainz, de estudio
// tildados, EP y en vivo sin tildar, compilados y otros ocultos. De cada disco tildado trae la edición original y dice qué tenés
// ("lo tenés entero", "te faltan 3", "no lo tenés"), de a uno (MusicBrainz pide calma). Lo elegido va como una lista por disco, en
// "Artista/Disco" (@paila/shared/discografia, listasDeDiscos). Lo usa BuscarMusica, en NAPIA y en PAILA.
// Cada disco lleva su tapa (la de Deezer, por el nombre), en cuadrícula, como el resto de la caja (BuscarVista.tsx).
import { useEffect, useState } from 'react'
import { claveDisco, estimar, type ArtistaHallado, type BuscarApi, type Estimacion, type Marca } from '@paila/shared/buscar'
import { faltanDe, listasDeDiscos, OCULTO, TILDADO, type DiscoConTemas, type DiscoDelArtista, type Discografia, type TipoDisco } from '@paila/shared/discografia'
import type { Calidad, NapiaList } from '@paila/shared/napia'
import { cant, num, textos } from '@paila/shared/idioma'
import { Boton } from './Boton'
import { Aviso } from './Caja'
import { Tapa } from './BuscarPiezas'
import { Info } from './Info'
import { Pildora } from './Nota'

const T = textos({
  trayendo: { es: (a: string) => `Trayendo los discos de ${a}…`, en: (a: string) => `Fetching ${a}'s albums…` },
  sinMb: { es: 'MusicBrainz no contesta o no conoce a este artista: probá en un rato, o bajá lo más escuchado.', en: "MusicBrainz isn't answering or doesn't know this artist: try again later, or download the most played." },
  sinDiscos: { es: 'MusicBrainz no tiene discos de este artista.', en: 'MusicBrainz has no albums by this artist.' },
  titulo: { es: (a: string) => `Discos de ${a}`, en: (a: string) => `Albums by ${a}` },
  tituloTip: {
    es: 'La lista de discos sale de MusicBrainz, una enciclopedia de música abierta, que separa los de estudio, los en vivo y los compilados. De cada disco se baja la edición original. Cada uno queda en su carpeta: Artista, y adentro el disco.',
    en: 'The album list comes from MusicBrainz, an open music encyclopedia, which separates studio, live and compilation albums. The original edition of each album is downloaded. Each one goes in its own folder: Artist, and the album inside.',
  },
  estudio: { es: 'De estudio', en: 'Studio' },
  ep: { es: 'EP', en: 'EPs' },
  epTip: { es: 'Discos cortos, de pocos temas.', en: 'Short records, with a few tracks.' },
  vivo: { es: 'En vivo', en: 'Live' },
  ocultos: { es: (n: number) => `Compilados y otros: ${cant(n, 'disco oculto', 'discos ocultos')}`, en: (n: number) => `Compilations and others: ${cant(n, 'hidden album', 'hidden albums')}` },
  ocultosTip: { es: 'Compilados, remixes y bandas de sonido: casi siempre repiten temas de los discos. Se pueden mostrar y elegir igual.', en: 'Compilations, remixes and soundtracks: they almost always repeat tracks from the albums. You can show and pick them anyway.' },
  compilado: { es: 'Compilados y otros', en: 'Compilations and others' },
  mostrar: { es: 'Mostrar', en: 'Show' },
  mirando: { es: 'mirando…', en: 'checking…' },
  temas: { es: (n: number) => cant(n, 'tema', 'temas'), en: (n: number) => cant(n, 'track', 'tracks') },
  entero: { es: 'Lo tenés entero', en: 'You have all of it' },
  noLoTenes: { es: 'No lo tenés', en: "You don't have it" },
  teFaltan: { es: (k: number, n: number) => `Te ${k === 1 ? 'falta' : 'faltan'} ${num(k)} de ${num(n)}`, en: (k: number, n: number) => `Missing ${num(k)} of ${num(n)}` },
  teFaltanTip: { es: 'Se buscan solo los temas que te faltan, no el disco entero.', en: 'Only the missing tracks are searched for, not the whole album.' },
  parecidos: { es: (p: number) => ` De ${p === 1 ? 'uno' : num(p)} tenés ${p === 1 ? 'uno parecido' : 'parecidos'} (para confirmar en Lista): no se ${p === 1 ? 'busca' : 'buscan'}.`, en: (p: number) => ` You have ${p === 1 ? 'a similar one for one of them' : `similar ones for ${num(p)}`} (to confirm in List): not searched for.` },
  sinTemas: { es: 'sin lista de temas', en: 'no track list' },
  noContesto: { es: 'no contestó', en: "didn't answer" },
  resumen: {
    es: (d: number, t: number, tam: string) => `Se van a buscar ${cant(d, 'disco', 'discos')} (${cant(t, 'tema', 'temas')}, unos ${tam}). Lo que ya tenés no se baja.`,
    en: (d: number, t: number, tam: string) => `${cant(d, 'album', 'albums')} will be searched for (${cant(t, 'track', 'tracks')}, about ${tam}). What you already have is not downloaded.`,
  },
  nada: { es: 'Elegí al menos un disco que te falte.', en: 'Pick at least one album you are missing.' },
  esperando: { es: (n: number) => `Mirando ${cant(n, 'disco', 'discos')} más…`, en: (n: number) => `Checking ${cant(n, 'more album', 'more albums')}…` },
  volver: { es: 'Volver a los resultados', en: 'Back to results' },
  siSeguro: { es: 'Sí, sumarlos', en: 'Yes, add them' },
  mejorNo: { es: 'Mejor no', en: 'Better not' },
})

const GRUPOS: { tipo: TipoDisco; titulo: () => string; tip?: () => string }[] = [
  { tipo: 'estudio', titulo: () => T.estudio }, { tipo: 'ep', titulo: () => T.ep, tip: () => T.epTip }, { tipo: 'vivo', titulo: () => T.vivo },
  { tipo: 'compilado', titulo: () => T.compilado, tip: () => T.ocultosTip }, { tipo: 'otro', titulo: () => '' },
]
type Info = { conTemas: DiscoConTemas | null; marcas: (Marca | null)[] } | 'cargando' | 'error'

export interface BuscarDiscosProps {
  artista: ArtistaHallado
  api: Required<Pick<BuscarApi, 'discografia' | 'temasDeDisco'>> & Pick<BuscarApi, 'marcar' | 'tapasDeArtista' | 'imagen'>
  /** El botón: "Sumar a la tanda" (NAPIA) o "Bajar con NAPIA" (PAILA). */
  accion: string
  onListas: (ls: NapiaList[]) => void | Promise<void>
  onVolver: () => void
  avisarGrande?: boolean
  calidad?: Calidad
  /** El texto del aviso antes de algo grande y su ayuda (los de BuscarMusica). */
  grande: (e: Estimacion) => string
  grandeTip: string
  tamano: (b: number) => string
}

export function BuscarDiscos({ artista, api, accion, onListas, onVolver, avisarGrande, calidad, grande, grandeTip, tamano }: BuscarDiscosProps) {
  const [dg, setDg] = useState<Discografia | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tildados, setTildados] = useState<Set<string>>(new Set())
  const [info, setInfo] = useState<Map<string, Info>>(new Map())
  const [verOcultos, setVerOcultos] = useState(false)
  const [confirmar, setConfirmar] = useState<Estimacion | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [tapas, setTapas] = useState<Record<string, string>>({})
  const src = (u: string | null | undefined) => (u && api.imagen ? api.imagen(u) : null)

  useEffect(() => {
    let vale = true
    api.discografia(artista.nombre).then((d) => { if (!vale) return; setDg(d); setTildados(new Set(d.discos.filter((x) => TILDADO[x.tipo]).map((x) => x.id))) }, (e) => vale && setError((e as Error).message))
    api.tapasDeArtista?.(artista).then((t) => vale && setTapas(t), () => undefined)
    return () => { vale = false }
  }, [artista.nombre]) // eslint-disable-line react-hooks/exhaustive-deps
  // de a un disco por vez: el próximo tildado que no se miró todavía
  useEffect(() => {
    if (!dg) return
    const d = dg.discos.find((x) => tildados.has(x.id) && !info.has(x.id))
    if (!d) return
    setInfo((m) => new Map(m).set(d.id, 'cargando'))
    void (async () => {
      let r: Info
      try {
        const c = await api.temasDeDisco(d, dg.artista)
        const marcas = c && api.marcar ? await api.marcar(c.temas.map((t) => ({ artist: t.artist, title: t.title, album: c.edicion.titulo, duration: t.duration, isrc: null }))).catch(() => c.temas.map(() => null)) : (c?.temas ?? []).map(() => null)
        r = { conTemas: c, marcas }
      } catch { r = 'error' }
      setInfo((m) => new Map(m).set(d.id, r))
    })()
  }, [dg, tildados, info]) // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <div className="buscar-elegida"><Aviso tone="error">{error}</Aviso><div className="row"><Boton variant="ghost" onClick={onVolver}>{T.volver}</Boton></div></div>
  if (!dg) return <p className="muted small">{T.trayendo(artista.nombre)}</p>

  const elegidos = dg.discos.filter((d) => tildados.has(d.id))
  const listos = elegidos.flatMap((d) => { const i = info.get(d.id); return i && typeof i === 'object' && i.conTemas ? [{ disco: d, conTemas: i.conTemas, marcas: i.marcas }] : [] })
  const pendientes = elegidos.filter((d) => { const i = info.get(d.id); return !i || i === 'cargando' }).length
  const listas = listasDeDiscos(dg.artista, listos)
  const temas = listas.flatMap((l) => l.tracks)
  const e = estimar(temas, calidad)
  const sumar = async (seguro = false) => {
    if (avisarGrande && e.grande && !seguro) { setConfirmar(e); return }
    setConfirmar(null); setOcupado(true)
    try { await onListas(listas) } catch (x) { setError((x as Error).message) } finally { setOcupado(false) }
  }
  const tildar = (id: string, si: boolean) => setTildados((s) => { const x = new Set(s); if (si) x.add(id); else x.delete(id); return x })
  const estado = (d: DiscoDelArtista) => {
    const i = info.get(d.id)
    if (!i) return null
    if (i === 'cargando') return <span className="muted small">{T.mirando}</span>
    if (i === 'error') return <span className="muted small">{T.noContesto}</span>
    if (!i.conTemas) return <span className="muted small">{T.sinTemas}</span>
    const n = i.conTemas.temas.length, k = faltanDe(i.conTemas.temas, i.marcas).length, p = i.marcas.filter((m) => m === 'quizas').length
    const tip = p ? T.parecidos(p).trim() : undefined
    return <>
      <span className="muted small">{T.temas(n)}</span>
      {k === 0 ? <Pildora tone="ok" title={tip}>{T.entero}</Pildora> : k === n ? <Pildora>{T.noLoTenes}</Pildora> : <Pildora tone="atencion" title={T.teFaltanTip + (p ? T.parecidos(p) : '')}>{T.teFaltan(k, n)}</Pildora>}
    </>
  }
  const ocultos = dg.discos.filter((d) => OCULTO[d.tipo])

  return (
    <div className="buscar-elegida buscar-discos bd-nueva bd-tarjetas">
      <div className="row bd-cabeza"><Tapa src={src(artista.foto)} nombre={dg.artista} lado={56} redonda /><b>{T.titulo(dg.artista)}</b><Info tip={T.tituloTip} /></div>
      {dg.sinMusicbrainz ? <Aviso tone="atencion">{T.sinMb}</Aviso> : !dg.discos.length ? <Aviso tone="info">{T.sinDiscos}</Aviso> : (
        <div className="buscar-resultados">
          {GRUPOS.filter((g) => g.tipo !== 'otro').map((g) => {
            const ds = dg.discos.filter((d) => (g.tipo === 'compilado' ? OCULTO[d.tipo] : d.tipo === g.tipo))
            if (!ds.length) return null
            if (g.tipo === 'compilado' && !verOcultos) return <div key={g.tipo} className="row muted small">{T.ocultos(ocultos.length)}<Info tip={T.ocultosTip} /><button className="link" onClick={() => setVerOcultos(true)}>{T.mostrar}</button></div>
            return <section key={g.tipo}><h4>{g.titulo()}{g.tip && <Info tip={g.tip()} />}</h4>
              <div className="bv-grilla">{ds.map((d) => (
                <label key={d.id} className="bv-cosa bd-disco" title={d.titulo}>
                  <input type="checkbox" checked={tildados.has(d.id)} onChange={(x) => tildar(d.id, x.target.checked)} />
                  <Tapa src={src(tapas[claveDisco(d.titulo)])} nombre={d.titulo} lado={112} />
                  <span className="tema-que"><b className="dos-renglones">{d.titulo}</b><span className="muted small">{d.anio ?? ''}</span></span>
                  <span className="row bd-estado">{estado(d)}</span>
                </label>
              ))}</div>
            </section>
          })}
        </div>
      )}
      {confirmar && (
        <Aviso tone="atencion" className="buscar-grande">
          {grande(confirmar)} <Info tip={grandeTip} />
          <div className="row" style={{ marginTop: 'var(--sp-2)' }}>
            <Boton size="sm" onClick={() => void sumar(true)}>{T.siSeguro}</Boton>
            <Boton size="sm" variant="ghost" onClick={() => setConfirmar(null)}>{T.mejorNo}</Boton>
          </div>
        </Aviso>
      )}
      <p className="small">{pendientes ? T.esperando(pendientes) : listas.length ? T.resumen(listas.length, temas.length, tamano(e.bytes)) : T.nada}</p>
      <div className="row">
        <Boton disabled={!!pendientes || !listas.length || !!confirmar || ocupado} onClick={() => void sumar()}>{accion}</Boton>
        <Boton variant="ghost" onClick={onVolver}>{T.volver}</Boton>
      </div>
    </div>
  )
}
