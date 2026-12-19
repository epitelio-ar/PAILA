// NAPIA y PAILA: qué carpeta vigila la Bandeja de PAILA (para que lo bajado le llegue solo). Se lee la base de PAILA en
// modo solo lectura; si no está, no se puede abrir o la Bandeja no tiene carpeta, se sigue sin ella.
// Y al revés: dónde guarda NAPIA (su napia.json, cuando la carpeta quedó confirmada), para que la Bandeja la ofrezca.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { leerAjuste } from '../datos/ajustes'

/**
 * Dónde puede estar la base de PAILA: la de la portable (al lado del programa) primero y la instalada después. Con `datos`
 * (PAILA_USER_DATA: el modo prueba o una copia), solo esa: si no, la prueba caería en la Bandeja de la PAILA de verdad.
 */
export function pailaDbCandidates(appData: string | undefined, portableDir?: string, datos?: string): string[] {
  if (datos) return [path.join(datos, 'paila.db')]
  return [portableDir && path.join(portableDir, 'PAILA-datos', 'paila.db'), appData && path.join(appData, 'PAILA', 'paila.db')].filter((x): x is string => !!x)
}

/** Dónde puede estar el napia.json de NAPIA: el de la portable (NAPIA-datos, al lado del programa) primero. Con `datos` (NAPIA_USER_DATA), solo ese. */
export function napiaJsonCandidates(appData: string | undefined, portableDir?: string, datos?: string): string[] {
  if (datos) return [path.join(datos, 'napia.json')]
  return [portableDir && path.join(portableDir, 'NAPIA-datos', 'napia.json'), appData && path.join(appData, 'NAPIA', 'napia.json')].filter((x): x is string => !!x)
}

/** La carpeta donde NAPIA guarda lo bajado, si se confirmó (null si NAPIA no está o todavía no la eligió). */
export function napiaFolder(files: string[]): string | null {
  for (const f of files) {
    try {
      const d = (JSON.parse(fs.readFileSync(f, 'utf8')) as { destino?: unknown }).destino
      if (typeof d === 'string' && d.trim()) return d
    } catch { /* sin NAPIA o archivo roto */ }
  }
  return null
}

const norm = (p: string) => path.resolve(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
/** ¿La Bandeja que vigila `bandeja` (con sus subcarpetas) recibe lo que llega a `carpeta`? */
export const bandejaCubre = (bandeja: string | null, carpeta: string) => !!bandeja && (norm(carpeta) === norm(bandeja) || norm(carpeta).startsWith(norm(bandeja) + '/'))
/**
 * ¿La Bandeja abarca una carpeta entera de la biblioteca (es la misma o la contiene)? Entonces revisaría como "nuevos" todos los
 * temas que ya tenés, y cada pocos minutos de nuevo: en la PC del autor vigilaba F:\Música con 793 en cola (04/12) y PAILA
 * se trababa. Una Bandeja DENTRO de la biblioteca (la subcarpeta de una lista de NAPIA) sí se puede: es chica.
 */
export const bandejaTapaRaiz = (bandeja: string | null, raices: string[]) => !!bandeja && raices.some((r) => bandejaCubre(bandeja, r))

/**
 * Las carpetas (o archivos) que PAILA marcó Inéditos, Producción o Excluir, con su ruta entera: NAPIA no las comparte nunca
 * (compartir.ts, rutasPrivadas). La base se lee solo para leer; si no está, ninguna. null: está pero no se pudo leer (ahí no
 * se comparte nada: mejor eso que compartir un inédito).
 */
export function privadasDePaila(dbFiles: string[]): { raiz: string | null; rel: string; kind: string }[] | null {
  for (const f of dbFiles) {
    if (!fs.existsSync(f)) continue
    try {
      const db = new DatabaseSync(f, { readOnly: true })
      try {
        return (db.prepare(`SELECT r.rel_prefix AS rel, r.kind AS kind, v.last_mount AS mount, ro.rel_path AS root FROM rules r
          JOIN roots ro ON ro.id = r.root_id JOIN volumes v ON v.id = ro.volume_id`).all() as { rel: string; kind: string; mount: string | null; root: string }[])
          .map((r) => ({ rel: r.rel, kind: r.kind, raiz: r.mount ? path.join(r.mount, r.root) : null }))
      } finally { db.close() }
    } catch { return null }
  }
  return []
}

export function bandejaFolder(dbFiles: string[]): string | null {
  for (const f of dbFiles) {
    if (!fs.existsSync(f)) continue
    try {
      const db = new DatabaseSync(f, { readOnly: true })
      try {
        const v = leerAjuste(db, 'inbox_dir')
        if (v) return v
      } finally { db.close() }
    } catch { /* base ocupada o vieja: se sigue sin la Bandeja */ }
  }
  return null
}
