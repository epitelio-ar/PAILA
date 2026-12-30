// Adónde se copia (Pendrive y celular): los pendrives conectados, que aparecen y se van solos al enchufarlos, los celulares con el cable y la
// carpeta que se elija. Con un pendrive enchufado queda puesto ese; si se saca, no queda nada puesto.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Pendrive, PhoneDevice, PhoneTarget } from '@paila/shared/types'
import { esMac } from '@paila/shared/teclas'
import type { Donde } from '../copia'
import { avisarError } from '../toast'

const CADA = 4000
/** Lo que conviene de un celular: el primer almacenamiento y la carpeta Music. */
const enSuMusica = (d: PhoneDevice): PhoneTarget => ({ id: d.id, name: d.name, storage: d.storages[0].name, folder: 'Music' }) // idioma-ok
const sirve = (d: PhoneDevice) => !d.apple && d.storages.length > 0

export function useDonde(titulo: string) {
  const [donde, setDonde] = useState<Donde | null>(null)
  const [pendrives, setPendrives] = useState<Pendrive[] | null>(null)
  /** null: buscando por primera vez. Por cable, solo en Windows (core/mtp.ts). */
  const [celulares, setCelulares] = useState<PhoneDevice[] | null>(esMac ? [] : null)
  const [buscando, setBuscando] = useState(false)
  /** Se tocó «Celular» sin uno que sirva: se dice cómo conectarlo. */
  const [comoConectar, setComoConectar] = useState(false)
  const vivo = useRef(true)
  const poner = (d: Donde | null) => { setComoConectar(false); setDonde(d) }
  const elPendrive = (p: Pendrive): Donde => ({ tipo: 'pendrive', ruta: p.ruta, nombre: p.nombre || p.ruta.replace(/\\$/, '') })
  const elCelular = (d: PhoneDevice): Donde => ({ tipo: 'celular', nombre: d.name, celu: enSuMusica(d) })

  useEffect(() => {
    vivo.current = true
    const mirar = () => window.paila.carryPendrives().then((l) => {
      if (!vivo.current) return
      setPendrives((a) => (JSON.stringify(a) === JSON.stringify(l) ? a : l))
      setDonde((d) => {
        if (d?.tipo === 'pendrive' && !l.some((p) => p.ruta === d.ruta)) return l[0] ? elPendrive(l[0]) : null
        return d ?? (l[0] ? elPendrive(l[0]) : null)
      })
    }, () => { if (vivo.current) setPendrives((a) => a ?? []) })
    void mirar()
    const t = setInterval(() => { if (!document.hidden) void mirar() }, CADA)
    return () => { vivo.current = false; clearInterval(t) }
  }, [])

  const buscarCelulares = useCallback(async () => {
    if (esMac) return
    setBuscando(true)
    try {
      const l = await window.paila.carryDevices(), uno = l.find(sirve)
      if (!vivo.current) return
      setCelulares(l)
      setDonde((d) => (d?.tipo === 'celular' && !l.some((x) => x.id === d.celu.id) ? null : d) ?? (uno ? elCelular(uno) : null))
      if (uno) setComoConectar(false)
    } catch (e) { avisarError(e); setCelulares((a) => a ?? []) } finally { if (vivo.current) setBuscando(false) }
  }, [])
  useEffect(() => { void buscarCelulares() }, [buscarCelulares])

  return {
    donde, pendrives, celulares, buscando, comoConectar, buscarCelulares,
    pendrive: (p: Pendrive) => poner(elPendrive(p)),
    celular: (d: PhoneDevice | null) => { if (d && sirve(d)) poner(elCelular(d)); else { setComoConectar(true); if (!d && !buscando) void buscarCelulares() } },
    /** Otro almacenamiento u otra carpeta del mismo celular. */
    enElCelular: (c: Partial<PhoneTarget>) => setDonde((d) => (d?.tipo === 'celular' ? { ...d, celu: { ...d.celu, ...c } } : d)),
    carpeta: async () => { const ruta = await window.paila.carryPick(titulo); if (ruta) poner({ tipo: 'carpeta', ruta, nombre: ruta.split(/[\\/]/).filter(Boolean).pop() ?? ruta }) },
  }
}
export type UsoDonde = ReturnType<typeof useDonde>
