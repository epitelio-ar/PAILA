// Qué es cada carpeta la primera vez, sin preguntarlo: lo que PAILA reconoce por el nombre y, en las dudosas, lo que parecen y no Música. Así
// nada dudoso se renombra ni se ordena hasta que la persona diga qué es (InicioRecien.tsx se lo muestra). También arma la lista del asistente.
import type { CollectionKind, FolderAnalysis, FolderDuda, FolderSuggestion } from './types/library'

export type CarpetaPropuesta = FolderSuggestion & { duda?: FolderDuda['porque'] }

const adentroDe = (rel: string, de: string) => de === '' || rel === de || rel.startsWith(`${de}/`)

/** Las sugerencias con las dudosas puestas en lo que parecen. Lo que se reconoció por su nombre no se toca. */
export function conDudas(a: Pick<FolderAnalysis, 'suggestions' | 'dudas'>): CarpetaPropuesta[] {
  const dudaDe = (rel: string) => a.dudas.filter((d) => adentroDe(rel, d.rel)).sort((x, y) => y.rel.length - x.rel.length)[0]
  const filas: CarpetaPropuesta[] = a.suggestions.map((s) => {
    const d = s.reason ? undefined : dudaDe(s.rel)
    return d ? { ...s, kind: d.kind, ...(d.rel === s.rel ? { duda: d.porque } : {}) } : s
  })
  for (const { porque, adentro: _, ...d } of a.dudas) if (!filas.some((f) => f.rel === d.rel)) filas.push({ ...d, reason: '', duda: porque })
  return filas.sort((x, y) => x.rel.localeCompare(y.rel, 'es'))
}

/** Lo que se guarda al empezar. */
export const reglasDe = (a: Pick<FolderAnalysis, 'suggestions' | 'dudas'>): { rel: string; kind: CollectionKind }[] => conDudas(a).map(({ rel, kind }) => ({ rel, kind }))
