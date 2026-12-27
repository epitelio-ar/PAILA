// Buscador de comandos (Ctrl+K): saltar a una pantalla, una playlist o un ajuste, o hacer una acción, sin usar el mouse. Adónde se puede
// ir lo arma comandos.ts, que también usa el buscador de arriba cuando no encuentra temas (SinResultados.tsx).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useComandos, type Comando, type Lugares } from './comandos'
import { Icon } from './icons'
import { textos } from '@paila/shared/idioma'
import { buscarComandos, discosComoComandos } from './palette-buscar'
import { irAlDisco } from './buscarEn'
import type { EnTuMusica } from '@paila/shared/buscar'

const T = textos({
  placeholder: { es: 'Ir a… (pantallas, playlists, ajustes, acciones)', en: 'Go to… (screens, playlists, settings, actions)' },
  deDisco: { es: (h: string) => `Disco tuyo · ${h}`, en: (h: string) => `Album of yours · ${h}` },
  nada: { es: 'No encontré nada con eso.', en: "I couldn't find anything for that." },
})

/** Buscador de todo (Ctrl+K): saltar a una pantalla, a una playlist o hacer una acción escribiendo. */
export default function CommandPalette({ onClose, ...lugares }: Lugares & { onClose: () => void }) {
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const all = useComandos(lugares)

  // los discos que ya tenés: escribir el nombre de un disco y llegar a él en Tu música (sin internet; al tocar, se ve ese disco)
  const [discos, setDiscos] = useState<EnTuMusica['discos']>([])
  useEffect(() => {
    const t = q.trim()
    if (t.length < 2) { setDiscos([]); return }
    let vale = true
    const h = setTimeout(() => { window.paila.buscarLocal(t).then((r) => { if (vale) setDiscos(r.discos) }).catch(() => { if (vale) setDiscos([]) }) }, 150)
    return () => { vale = false; clearTimeout(h) }
  }, [q])
  const shown = useMemo<Comando[]>(() => [...buscarComandos(all, q), ...discosComoComandos(discos, T.deDisco, (d) => irAlDisco(d))], [all, q, discos])

  useEffect(() => setSel(0), [q])
  // solo al moverse con el teclado: con el mouse, subir la fila bajo el puntero cambiaba la elegida y la lista rebotaba
  const conTeclado = useRef(false)
  useEffect(() => { if (conTeclado.current) { conTeclado.current = false; list.current?.querySelector('.cmd.on')?.scrollIntoView({ block: 'nearest' }) } }, [sel])
  const go = (c?: Comando) => { if (c && !c.espera) { onClose(); c.run() } }

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <div className="palette-input">
          <Icon name="search" size={16} />
          <input autoFocus placeholder={T.placeholder} value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
              else if (e.key === 'ArrowDown') { e.preventDefault(); conTeclado.current = true; setSel((s) => Math.min(shown.length - 1, s + 1)) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); conTeclado.current = true; setSel((s) => Math.max(0, s - 1)) }
              else if (e.key === 'Enter') go(shown[sel])
            }} />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list" ref={list}>
          {shown.map((c, i) => (
            <button key={c.id} className={`cmd ${i === sel ? 'on' : ''}`} aria-disabled={c.espera || undefined} onMouseEnter={() => setSel(i)} onClick={() => go(c)}>
              <Icon name={c.icon} size={16} /><span className="cmd-label">{c.label}</span><span className="muted small cmd-hint">{c.hint}</span>
            </button>
          ))}
          {!shown.length && <div className="muted" style={{ padding: 16 }}>{T.nada}</div>}
        </div>
      </div>
    </div>
  )
}
