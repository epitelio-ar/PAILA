// La copia a un pendrive, una carpeta o el celular: la vista previa (se pide sola cuando cambia algo; no copia nada) y copiar. Cómo se copia y
// se convierte es de siempre: core/export.ts para un equipo o el auto, core/carry.ts para un celular.
import { useEffect, useMemo, useState } from 'react'
import type { CarrySource, ExportOptions, ExportResult, PhoneOptions, PhoneResult } from '@paila/shared/types'
import { cuentaCelular, cuentaEquipo, type Cuenta, type Donde, type Para } from '../copia'
import { useJob } from '../jobs'

export type OpcionesEquipo = Omit<ExportOptions, 'dest'>
export type OpcionesCelular = Omit<PhoneOptions, 'dest' | 'device'>
export type Hecho = { como: 'equipo'; r: ExportResult; donde: Donde } | { como: 'celular'; r: PhoneResult; donde: Donde }
const limpio = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

export function useCopia({ que, cuantos, donde, para, equipo, celular }: { que: CarrySource; cuantos: number; donde: Donde | null; para: Para; equipo: OpcionesEquipo; celular: OpcionesCelular }) {
  const deEquipo = useJob('export'), deCelular = useJob('carry-phone')
  const corre = deEquipo?.running ? 'export' as const : deCelular?.running ? 'carry-phone' as const : null
  const [vista, setVista] = useState<{ de: object; cuenta: Cuenta } | null>(null)
  const [error, setError] = useState<string | null>(null), [hecho, setHecho] = useState<Hecho | null>(null)
  const alCelular = donde?.tipo === 'celular' || para === 'celular'
  // lo pedido, entero: si cambia algo es otro, y la vista previa de antes ya no vale
  const pedido = useMemo(() => {
    if (!donde || !cuantos) return null
    const dest = donde.tipo === 'celular' ? '' : donde.ruta
    return { que, equipo: { ...equipo, dest }, celular: { ...celular, dest, device: donde.tipo === 'celular' ? donde.celu : null }, donde }
  }, [que, cuantos, donde, equipo, celular])
  useEffect(() => {
    setError(null)
    if (!pedido || corre) return
    let vivo = true
    // un respiro: tildando seguido se mira una sola vez (con miles, más: hay que ver que cada archivo esté)
    const t = setTimeout(() => {
      const p = alCelular ? window.paila.carryPhonePlan(pedido.que, pedido.celular).then(cuentaCelular) : window.paila.planExport(pedido.que, pedido.equipo).then(cuentaEquipo)
      p.then((cuenta) => { if (vivo) setVista({ de: pedido, cuenta }) }, (e) => { if (vivo) setError(limpio(e)) })
    }, cuantos > 2000 ? 700 : 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [pedido, alCelular, corre]) // eslint-disable-line react-hooks/exhaustive-deps
  const copiar = async () => {
    if (!pedido || corre) return
    setError(null); setHecho(null)
    try {
      setHecho(alCelular ? { como: 'celular', r: await window.paila.carryPhoneRun(pedido.que, pedido.celular), donde: pedido.donde } : { como: 'equipo', r: await window.paila.runExport(pedido.que, pedido.equipo), donde: pedido.donde })
    } catch (e) { setError(limpio(e)) }
  }
  return {
    /** null: todavía no se sabe. */ cuenta: vista && vista.de === pedido ? vista.cuenta : null, error, hecho, olvidar: () => setHecho(null), copiar, corre, alCelular,
    /** El avance, o cómo terminó si fue antes de abrir esta pantalla. */ job: corre ? (corre === 'export' ? deEquipo : deCelular) : hecho ? null : deEquipo ?? deCelular, tipo: corre ?? (deEquipo ? 'export' as const : 'carry-phone' as const),
  }
}
export type UsoCopia = ReturnType<typeof useCopia>
