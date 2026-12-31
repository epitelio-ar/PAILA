// Los resultados de Buscar en NAPIA (rediseño del 30/12, D254): a la izquierda los temas, cada uno con su casilla y lo que ya tenés con su
// nota; al costado los discos, los artistas y las playlists, que se eligen enteros o se abren (ListaAbierta.tsx). Elegir no baja nada ni se
// pierde al buscar otra cosa (loElegido.ts): lo baja el pie (PieElegidos.tsx). Lo escrito tal cual va siempre al final, para lo que no
// está en ningún catálogo. Lo busca y lo corrige la caja de siempre (@paila/diseno, BuscarMusica), que pasa todo en `v`.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Boton, Info, MuestraDeezer, TapaDeDisco, abrirDisco, rico, useEscucha, type VistaBuscar } from '@paila/diseno'
import { escritoEsElMejor, listaDeHallada, literal, type ArtistaHallado, type DiscoHallado, type ListaHallada, type PlaylistHallada, type TemaHallado } from '@paila/shared/buscar'
import { cant, num, textos } from '@paila/shared/idioma'
import FilaElegir, { FilaEscrita } from './FilaElegir'
import ListaAbierta from './ListaAbierta'
import { claveDe, type LoElegido, type TemaElegido } from './loElegido'
import { losQueTengo } from './apiBuscar'
import { imagenDe } from './tapas'

const T = textos({
  temas: { es: 'Temas', en: 'Tracks' },
  discos: { es: 'Discos', en: 'Albums' },
  artistas: { es: 'Artistas', en: 'Artists' },
  playlists: { es: 'Playlists', en: 'Playlists' },
  playlistsTip: { es: 'Playlists públicas de Deezer, de cualquier persona: mirá la lista antes de elegirla.', en: 'Public Deezer playlists, made by anyone: check the list before picking it.' },
  muestro: { es: (q: string) => `Te muestro **${q}**.`, en: (q: string) => `Showing **${q}**.` },
  talCual: { es: (q: string) => `Buscar «${q}» tal cual`, en: (q: string) => `Search "${q}" exactly as typed` },
  masEscuchado: { es: 'Lo más escuchado', en: 'Most played' },
  masDe: { es: (a: string) => `Lo más escuchado de ${a}`, en: (a: string) => `${a}'s most played` },
  todosSus: { es: 'Todos sus discos', en: 'All their albums' },
  todosTip: { es: 'Sus discos, para elegir cuáles: los de estudio vienen tildados. Cada uno queda en su carpeta.', en: 'Their albums, to pick which ones: studio albums come ticked. Each one goes in its own folder.' },
  cuantos: { es: (n: number) => cant(n, 'tema', 'temas'), en: (n: number) => cant(n, 'track', 'tracks') },
  tenes: { es: (n: number) => `tenés ${num(n)}`, en: (n: number) => `you have ${num(n)}` },
  elegirDisco: { es: 'Elegir el disco', en: 'Pick the album' },
  elegirPlaylist: { es: 'Elegir la playlist', en: 'Pick the playlist' },
  elegido: { es: 'Elegido · Sacar', en: 'Picked · Remove' },
  trayendo: { es: 'Trayendo…', en: 'Fetching…' },
  noVino: { es: 'No se pudo traer: probá de nuevo.', en: "It couldn't be fetched: try again." },
  yaTodo: { es: 'Ya lo tenés todo. Si querés otra copia, abrilo y tildala.', en: 'You have it all. If you want another copy, open it and tick it.' },
  de: { es: (q: string) => `de ${q}`, en: (q: string) => `by ${q}` },
  fans: { es: (n: string) => `${n} fans`, en: (n: string) => `${n} fans` },
  versiones: { es: (n: number) => cant(n, 'versión en vivo o remix, oculta', 'versiones en vivo o remix, ocultas'), en: (n: number) => cant(n, 'live or remix version, hidden', 'live or remix versions, hidden') },
  versionesTip: { es: 'De fábrica se muestra la versión de estudio. Si querés la en vivo o un remix, mostralas, o escribí "en vivo" o "remix" en la búsqueda.', en: 'The studio version is shown by default. If you want the live one or a remix, show them, or type "live" or "remix" in the search.' },
  mostrar: { es: 'Mostrar', en: 'Show' },
  verTodos: { es: (n: number) => `Ver los ${num(n)}`, en: (n: number) => `See all ${num(n)}` },
})
/** Cuántos discos y playlists se ven de entrada: que la columna no sea más larga que los temas. */
const A_LA_VISTA = 4

/** Un disco, un artista o una playlist, al costado: tapa, nombre, qué trae y lo que se puede hacer. */
function Cosa({ src, nombre, redonda, sub, onAbrir, children }: { src: string | null; nombre: string; redonda?: boolean; sub: ReactNode; onAbrir?: () => void; children: ReactNode }) {
  return (
    <div className="res-cosa">
      <button type="button" className="res-cosa-tapa" disabled={!onAbrir} title={nombre} aria-label={nombre} tabIndex={-1} onClick={onAbrir}><TapaDeDisco src={src} nombre={nombre} lado={70} redonda={redonda} /></button>
      <div className="res-cosa-que">
        {onAbrir ? <button type="button" className="res-cosa-nombre ellipsis" title={nombre} onClick={onAbrir}>{nombre}</button> : <b className="res-cosa-nombre ellipsis" title={nombre}>{nombre}</b>}
        <span className="muted ellipsis">{sub}</span>
        <div className="res-cosa-botones">{children}</div>
      </div>
    </div>
  )
}

export default function Resultados({ v, elegido }: { v: VistaBuscar; elegido: LoElegido }) {
  const escucha = useEscucha(v.api.escucha)
  // la lista abierta: con qué nombre queda elegida entera y, si es lo más escuchado, de quién
  const [abierta, setAbierta] = useState<{ id: string; de?: ArtistaHallado }>({ id: 'link' })
  const [tuyos, setTuyos] = useState<number[]>([])
  const [trayendo, setTrayendo] = useState<string | null>(null)
  const [fallo, setFallo] = useState<{ id: string; dice: string } | null>(null)
  const [todos, setTodos] = useState(false)
  useEffect(() => {
    let vivo = true
    setTuyos([]); setTodos(false); setFallo(null)
    if (v.discos.length) window.napia.tuyosPorDisco(v.discos.map((d) => ({ artista: d.artista, titulo: d.titulo }))).then((n) => { if (vivo) setTuyos(n) }, () => {})
    return () => { vivo = false }
  }, [v.discos])
  const a = v.arriba
  const temas = useMemo(() => (a?.tipo === 'tema' ? [a.tema, ...v.temas] : v.temas), [a, v.temas])
  const vistos = useMemo(() => new Map(temas.map((t): [string, TemaElegido] => [claveDe(t), { tema: t, igual: v.tuya(t)?.marca === 'tenes' }])), [temas, v])
  if (!a) return null

  const abrirArtista = (x: ArtistaHallado) => { setAbierta({ id: `artista:${x.id}`, de: x }); v.onArtista(x) }
  const abrirElDisco = v.onDisco && ((d: DiscoHallado) => { setAbierta({ id: `disco:${d.id}` }); v.onDisco!(d) })
  const abrirPlaylist = (p: PlaylistHallada) => { setAbierta({ id: `playlist:${p.id}` }); v.onPlaylist(p) }
  const l = a.tipo === 'lista' ? a.lista : v.elegida
  if (l) return <>{v.aviso('arriba')}<ListaAbierta v={v} l={l} id={abierta.id} de={abierta.de} elegido={elegido} escucha={escucha} /><MuestraDeezer escucha={escucha} /></>

  /** Elegir entero un disco o una playlist desde el costado: primero hay que saber qué temas trae. */
  const entera = (id: string, traer: () => Promise<ListaHallada>, etiqueta: string) => {
    const si = elegido.tieneLista(id)
    const tocar = async () => {
      if (si) { elegido.tocarLista(id, { name: '', source: '', skipped: [], tracks: [] }); return }
      setTrayendo(id); setFallo(null)
      try {
        const x = listaDeHallada(await traer()), tenes = await losQueTengo(x)
        if (x.tracks.length && x.tracks.every((t) => tenes.has(claveDe(t)))) setFallo({ id, dice: T.yaTodo }); else elegido.tocarLista(id, x, tenes)
      } catch { setFallo({ id, dice: T.noVino }) } finally { setTrayendo(null) }
    }
    return <>
      <Boton size="sm" variant={si ? 'primary' : 'ghost'} aria-pressed={si} disabled={trayendo === id} onClick={() => void tocar()}>{trayendo === id ? T.trayendo : si ? T.elegido : etiqueta}</Boton>
      {fallo?.id === id && <span className="small res-fallo" role="alert">{fallo.dice}</span>}
    </>
  }
  const artista = a.tipo === 'artista' ? a.artista : v.artistas[0]
  const otros = v.artistas.filter((x) => x.id !== artista?.id)
  const discos = todos ? v.discos : v.discos.slice(0, A_LA_VISTA)
  const fila = (t: TemaHallado) => {
    const id = claveDe(t), disco = abrirDisco(v, t)
    return <FilaElegir key={id} t={t} tapa={imagenDe(t.tapa)} tuya={v.tuya(t)} si={elegido.tiene(id)} onTocar={(tramo) => elegido.tocar(id, vistos, tramo)} escucha={escucha} red={v.api.red} exige={v.exige}
      onDisco={disco && (() => { setAbierta({ id: `disco:${t.albumId}` }); disco() })} />
  }
  return (
    <div className="resultados">
      {v.corregido && <p className="res-corregido">{rico(T.muestro(v.corregido))} <button type="button" className="link" disabled={v.ocupado} onClick={v.onTalCual}>{T.talCual(v.buscado)}</button></p>}
      {v.aviso('arriba')}
      <div className={`res-dos${v.discos.length || v.playlists.length || otros.length ? '' : ' sola'}`}>
        <section className="res-temas">
          <div className="res-cab"><h2 className="titulo">{T.temas}</h2>{artista && <button type="button" className="link" disabled={v.ocupado} onClick={() => abrirArtista(artista)}>{T.masDe(artista.nombre)}</button>}</div>
          <div className="res-caja">
            {temas.map(fila)}
            {!escritoEsElMejor(a, v.buscado) && <FilaEscrita key={v.buscado} texto={v.buscado} elegido={elegido} red={v.api.red} exige={v.exige} leer={literal} />}
          </div>
          {v.versionesOcultas > 0 && <div className="row muted small">{T.versiones(v.versionesOcultas)}<Info tip={T.versionesTip} /><button type="button" className="link" onClick={v.onVerVersiones}>{T.mostrar}</button></div>}
        </section>
        <aside className="res-costado">
          {(v.discos.length > 0 || (artista && v.onDiscografia)) && <section>
            <div className="res-cab"><h2 className="titulo">{T.discos}</h2>{artista && v.onDiscografia && <button type="button" className="link" title={T.todosTip} disabled={v.ocupado} onClick={() => v.onDiscografia!(artista)}>{T.todosSus}</button>}</div>
            {discos.length > 0 && <div className="res-cosas">{discos.map((d, i) => (
              <Cosa key={d.id} src={imagenDe(d.tapa)} nombre={d.titulo} onAbrir={abrirElDisco && (() => abrirElDisco(d))}
                sub={[d.artista === artista?.nombre ? '' : d.artista, d.temas ? T.cuantos(d.temas) : '', tuyos[i] ? T.tenes(tuyos[i]) : ''].filter(Boolean).join(' · ')}>
                {v.api.disco && entera(`disco:${d.id}`, () => v.api.disco!(d), T.elegirDisco)}
              </Cosa>
            ))}</div>}
            {discos.length < v.discos.length && <button type="button" className="link" onClick={() => setTodos(true)}>{T.verTodos(v.discos.length)}</button>}
          </section>}
          {otros.length > 0 && <section>
            <div className="res-cab"><h2 className="titulo">{T.artistas}</h2></div>
            <div className="res-cosas">{otros.map((x) => (
              <Cosa key={x.id} src={imagenDe(x.foto)} nombre={x.nombre} redonda sub={T.fans(num(x.fans))} onAbrir={() => abrirArtista(x)}>
                <button type="button" className="link" disabled={v.ocupado} onClick={() => abrirArtista(x)}>{T.masEscuchado}</button>
                {v.onDiscografia && <button type="button" className="link" title={T.todosTip} disabled={v.ocupado} onClick={() => v.onDiscografia!(x)}>{T.todosSus}</button>}
              </Cosa>
            ))}</div>
          </section>}
          {v.playlists.length > 0 && <section>
            <div className="res-cab"><h2 className="titulo">{T.playlists}</h2><Info tip={T.playlistsTip} /></div>
            <div className="res-cosas">{v.playlists.map((p) => (
              <Cosa key={p.id} src={imagenDe(p.foto)} nombre={p.titulo} sub={[T.cuantos(p.temas), p.de ? T.de(p.de) : ''].filter(Boolean).join(' · ')} onAbrir={() => abrirPlaylist(p)}>
                {entera(`playlist:${p.id}`, () => v.api.playlist(p), T.elegirPlaylist)}
              </Cosa>
            ))}</div>
          </section>}
        </aside>
      </div>
      <MuestraDeezer escucha={escucha} />
    </div>
  )
}
