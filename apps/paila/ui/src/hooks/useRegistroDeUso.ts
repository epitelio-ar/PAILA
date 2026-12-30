// Con el modo creador prendido, cada clic y cada tramo de scroll van al registro de uso (@paila/diseno uso.ts; `npm run uso`).
import { useEffect, useRef } from 'react'
import { mirarUso } from '@paila/diseno'
import type { PageKey } from '../nav'

export function useRegistroDeUso(page: PageKey) {
  const actual = useRef(page)
  actual.current = page
  useEffect(() => {
    let parar: (() => void) | null = null, vivo = true
    void window.paila.creadorActivo().then((on) => { if (on && vivo) parar = mirarUso(() => actual.current, (e) => { void window.paila.creadorUso(e).catch(() => null) }) }).catch(() => null)
    return () => { vivo = false; parar?.() }
  }, [])
}
