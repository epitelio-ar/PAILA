// En las pantallas donde se eligen temas (Grilla, Pendrive y celular), el buscador de arriba busca ahí mismo, entre los temas para elegir, en vez de llevar a
// Tu música. Cambiar de pantalla lo vacía.
import { useEffect, useState } from 'react'
import { tr } from '@paila/shared/idioma'
import { LUGAR } from '@paila/shared/lugares'
import type { PageKey } from '../nav'

const DONDE: Partial<Record<PageKey, string>> = { grilla: tr(LUGAR.grilla), carry: tr(LUGAR.pendrive) }

/** `q`: lo escrito para la pantalla; `arriba`: lo que le toca al buscador (nada, si la pantalla no es de estas). */
export function useBuscaAca(page: PageKey) {
  const [q, setQ] = useState('')
  useEffect(() => setQ(''), [page])
  const donde = DONDE[page]
  return { q, arriba: donde ? { query: q, donde, onQuery: setQ } : {} }
}
