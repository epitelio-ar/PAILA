// Deshacer por partes (D242): de lo que se pide (un tipo de cambio, o cosas sueltas de una tanda), qué más tiene que volver y qué no se
// puede, ANTES de tocar nada. Solo lee; lo hace core/deshacer-hacer.ts, que vuelve a armar este plan justo antes.
// Lo que arrastra cada cosa (lo de después que la toca, en el mismo tema o en el mismo lugar):
//   un dato de adentro → el mismo dato cambiado de nuevo; BPM, tono y Serato van juntos;
//   el nombre          → otro nombre más nuevo, o un movido que también le cambió el nombre. Si solo cambió de carpeta, no: vuelve el
//                        nombre donde está, y el registro del movido pasa a decir el nombre de hoy (core/changes-deshacer.ts);
//   la extensión       → los datos escritos con ella: con la de antes no se podrían volver a escribir;
//   el lugar           → otro movido, un nombre o un cover.jpg puestos después; y con el último tema del disco, lo que lo acompaña;
//   el cover.jpg       → otro cover.jpg de esa carpeta, y lo que movió después al tema (y con él, al disco);
//   cualquiera         → la copia que reemplazó al archivo después, y lo que haya mandado el tema a la papelera;
//   una copia mejor    → todo lo que se le hizo al tema encima.
// Y si su lugar de antes lo ocupa otro archivo: si lo puso PAILA, eso vuelve también; si no, no se puede. Lo que cambió la persona
// queda como está (core/changes-suyo.ts), y lo que depende de eso también; si la cambió entre dos tandas de PAILA, la más vieja no se puede.
import fs from 'node:fs'
import path from 'node:path'
import { visible, type Db } from './db'
import type { CoverStore } from './coverstore'
import { comoEsta, igual, type Renglon } from './changes-suyo'
import { conLoTuyo } from './deshacer-avisos'
import { cosasHechas, dir, nombre, type Cosa } from './deshacer-renglones'
import type { MotivoNo, MotivoTambien } from './deshacer.textos'
import { sigueIgual } from './fecha-archivo'
import { lugaresDeTanda } from './lugares'
import { clave as lug, mismaRuta } from './mayusculas-disco'
import { sameButExtension } from './organizer'
import { respaldosDe } from './respaldos-camino'
import { COLUMN, TAG_FIELDS, type TagField } from './tagio'

export interface Cuenta {
  /** Lo que se deshace, de lo más nuevo a lo más viejo. */
  cosas: Cosa[]
  /** De lo que se deshace, lo que no se pidió: por qué. */
  porque: Map<string, MotivoTambien>
  /** De lo pedido, lo que no se puede: por qué. */
  no: Map<string, MotivoNo>
  /** Lo que cada cosa necesita que vuelva antes. */
  necesita: Map<string, string[]>
}
interface Tema { id: number; raiz: number; rel: string; size: number | null; mtime: number | null; perdido: string | null }
export interface PlanDeps { db: Db; rootPath: (rootId: number) => string | null; covers: () => CoverStore }

const GRUPO = new Set(['bpm', 'key', 'serato'])
const deNombre = (c: Cosa) => c.campo === 'filename' || c.campo === 'extension'
const adentro = (c: Cosa) => c.reg === 'j' && !deNombre(c) && c.campo !== 'folderCover'
const donde = (raiz: number | null, rel: string) => `${raiz}|${lug(rel)}`

export class Planificador {
  readonly todas: Cosa[]
  private por = new Map<string, Cosa>()
  private orden = new Map<string, number>()
  private deTema = new Map<number, Cosa[]>()
  private tapas = new Map<string, Cosa[]>() // los cover.jpg puestos, por carpeta
  private salen = new Map<string, Cosa[]>() // lo movido, por el lugar de donde salió
  private zips = new Map<string, Cosa[]>()
  private discos = new Map<string, { temas: Cosa[]; extras: Cosa[]; nombres: Map<string, Cosa[]> }>() // lo movido de una carpeta a otra (`nombres`: sus temas, por cómo se llaman)
  private temas = new Map<number, Tema | null>()
  private suyos = new Map<string, MotivoNo | null>()
  private raices = new Map<number, string | null>()

  constructor(private d: PlanDeps) {
    this.todas = cosasHechas(d.db)
    const sumar = <K>(m: Map<K, Cosa[]>, k: K, c: Cosa) => { const l = m.get(k); if (l) l.push(c); else m.set(k, [c]) }
    this.todas.forEach((c, i) => {
      this.por.set(c.clave, c); this.orden.set(c.clave, i)
      if (c.ido) return // lo que se borró para siempre no vuelve, no frena y no arrastra
      if (c.tema != null) sumar(this.deTema, c.tema, c)
      if (c.campo === 'folderCover') sumar(this.tapas, donde(c.raiz, dir(c.de)), c)
      if (c.reg === 'z') sumar(this.zips, `${c.lote}|${c.zip}`, c)
      if (c.reg !== 'm') return
      sumar(this.salen, donde(c.raiz, c.de), c)
      const k = this.disco(c), x = this.discos.get(k) ?? { temas: [], extras: [], nombres: new Map<string, Cosa[]>() }
      x[c.tema == null ? 'extras' : 'temas'].push(c)
      if (c.tema != null) sumar(x.nombres, nombre(c.a), c)
      this.discos.set(k, x)
    })
  }

  cosa(clave: string) { return this.por.get(clave) }
  private disco = (c: Cosa) => `${donde(c.raiz, dir(c.de))}|${lug(dir(c.a))}`
  private despues = (c: Cosa, l: readonly Cosa[] | undefined) => { const o = this.orden.get(c.clave)!; return (l ?? []).filter((x) => this.orden.get(x.clave)! > o) }
  private raiz(id: number | null) {
    if (id == null) return null
    let r = this.raices.get(id)
    if (r === undefined) this.raices.set(id, r = this.d.rootPath(id))
    return r
  }
  private tema(id: number): Tema | null {
    let t = this.temas.get(id)
    if (t === undefined) this.temas.set(id, t = (this.d.db.prepare('SELECT id, root_id AS raiz, rel_path AS rel, size, mtime, missing_at AS perdido FROM files WHERE id = ?').get(id) as unknown as Tema | undefined) ?? null)
    return t
  }
  private abs(raiz: number | null, rel: string) { const r = this.raiz(raiz); return r && path.join(r, ...rel.split('/')) }
  /** Dónde está el tema en tu Música (en la papelera, el lugar de donde salió). */
  private lugar(id: number): string | null { return this.deTema.get(id)?.find((c) => c.reg === 't')?.de ?? this.tema(id)?.rel ?? null }

  /** Lo que tiene que volver antes que `c`, y por qué. */
  private antes(c: Cosa): [Cosa, MotivoTambien][] {
    const out: [Cosa, MotivoTambien][] = [], luego = this.despues(c, c.tema == null ? [] : this.deTema.get(c.tema))
    const va = (motivo: MotivoTambien, l: readonly Cosa[]) => { for (const x of l) if (x !== c) out.push([x, motivo]) }
    if (c.reg === 'z') va('partes', this.zips.get(`${c.lote}|${c.zip}`) ?? [])
    if (c.reg === 't' || c.reg === 'z' || c.reg === 'd') return out
    va('papelera', luego.filter((x) => x.reg === 't'))
    va(c.reg === 'r' ? 'mismo' : 'copia', luego.filter((x) => x.reg === 'r'))
    if (c.reg === 'r') va('sobreCopia', luego.filter((x) => x.reg !== 'r' && x.reg !== 't'))
    else if (c.reg === 'm') this.antesDeMover(c, luego, va)
    else if (c.campo === 'filename') {
      va('mismo', luego.filter((x) => x.campo === 'filename'))
      va('movido', luego.filter((x) => x.reg === 'm' && nombre(x.de) !== nombre(x.a)).slice(0, 1))
    } else if (c.campo === 'folderCover') {
      va('mismo', this.despues(c, this.tapas.get(donde(c.raiz, dir(c.de)))))
      va('movido', luego.filter((x) => x.reg === 'm'))
      va('acompana', this.despues(c, this.salen.get(donde(c.raiz, `${dir(c.de) ? `${dir(c.de)}/` : ''}cover.jpg`))))
    } else {
      const mismo = (x: Cosa) => x.campo === c.campo || (GRUPO.has(x.campo!) && GRUPO.has(c.campo!))
      va('mismo', luego.filter((x) => x.reg === 'j' && mismo(x)))
      if (GRUPO.has(c.campo!)) va('serato', this.deTema.get(c.tema!)!.filter((x) => x.lote === c.lote && x.reg === 'j' && mismo(x)))
      if (c.campo === 'extension') va('extension', this.deTema.get(c.tema!)!.filter((x) => adentro(x) && (x.lote === c.lote || luego.includes(x))))
    }
    return out
  }
  private antesDeMover(c: Cosa, luego: Cosa[], va: (m: MotivoTambien, l: readonly Cosa[]) => void) {
    if (c.tema != null) {
      va('mismo', luego.filter((x) => x.reg === 'm'))
      va('nombre', luego.filter((x) => x.campo === 'filename'))
      va('tapaCarpeta', luego.filter((x) => x.campo === 'folderCover'))
      return
    }
    // lo que acompaña a un disco: si se volvió a mover, si le cambiaron la tapa, y nunca sin su disco
    va('mismo', this.despues(c, this.salen.get(donde(c.raiz, c.a))))
    if (path.posix.basename(c.a).toLowerCase() === 'cover.jpg') va('tapaCarpeta', this.despues(c, this.tapas.get(donde(c.raiz, dir(c.a)))))
    if (c.tipo === 'movido') va('disco', (this.suTema(c) ?? this.discos.get(this.disco(c))?.temas ?? []).filter((x) => x.lote === c.lote))
  }
  /** Si es la letra de un tema (se llama igual que él), ese tema: va con él, no con el disco. */
  private suTema = (c: Cosa) => (/\.(lrc|txt)$/i.test(c.a) ? this.discos.get(this.disco(c))?.nombres.get(nombre(c.a)) : undefined)

  /** Por qué esa cosa no se puede deshacer por sí misma (el disco, el archivo, o que la persona la cambió), o null. */
  private traba(c: Cosa): MotivoNo | null {
    let m = this.suyos.get(c.clave)
    if (m === undefined) this.suyos.set(c.clave, m = this.mirar(c))
    return m
  }
  private mirar(c: Cosa): MotivoNo | null {
    if (!this.raiz(c.raiz)) return 'sinDisco'
    if (c.reg === 'd') return null
    if (c.reg === 't' || c.reg === 'z' || (c.reg === 'm' && c.tema == null)) return fs.existsSync(this.abs(c.raiz, c.a)!) || this.salio(c) ? null : 'noEsta'
    const t = this.tema(c.tema!), lugar = this.lugar(c.tema!)
    if (!t || !lugar || (t.perdido && c.campo !== 'folderCover')) return 'noEsta'
    // si PAILA volvió a tocar lo mismo después, se compara con lo que encontró esa vez (la persona pudo cambiarlo en el medio); si no, con lo de hoy
    const luego = this.despues(c, this.deTema.get(c.tema!)), sigue = (f: (x: Cosa) => boolean) => luego.find((x) => x.reg === 'r' || f(x))
    if (c.reg === 'm') {
      const x = sigue((y) => y.reg === 'm' || y.campo === 'filename')
      if (x?.reg === 'r') return null
      const hallo = !x ? lugar : x.reg === 'm' ? x.de : `${dir(x.de) ? `${dir(x.de)}/` : ''}${x.antes}${path.posix.extname(c.a)}`
      return hallo === c.a || sameButExtension(hallo, c.a) ? null : 'movido'
    }
    if (c.reg === 'r') return null // si se movió después, el original vuelve a donde está hoy (core/replace.ts)
    if (c.campo === 'filename') {
      const x = sigue((y) => y.campo === 'filename' || (y.reg === 'm' && nombre(y.de) !== nombre(y.a)))
      const hallo = !x ? nombre(lugar) : x.reg === 'r' ? c.despues! : x.reg === 'm' ? nombre(x.de) : x.antes!
      return igual('filename', hallo, c.despues!) || (!x && igual('filename', hallo, c.antes!)) ? null : 'suyo'
    }
    if (!adentro(c)) return null
    const x = sigue((y) => y.campo === c.campo)
    if (x) return x.reg === 'r' || igual(c.campo!, ...this.compacto(c, x.antes ?? null, c.despues ?? null)) ? null : 'suyo'
    return this.dato(c, t)
  }
  /** Las tapas se guardan de más de una forma: para compararlas, todas en la misma. */
  private compacto = (c: Cosa, a: string | null, b: string | null): [string | null, string | null] => (c.campo === 'cover' ? [this.d.covers().compact(a), this.d.covers().compact(b)] : [a, b])
  /** Lo que acompaña a un disco y PAILA volvió a mover: ya no está ahí, pero se sabe dónde. */
  private salio = (c: Cosa) => c.reg === 'm' && this.despues(c, this.salen.get(donde(c.raiz, c.a))).length > 0
  /** Un dato de adentro: ¿sigue como lo dejó PAILA? Si el archivo es el que tiene leído la base, alcanza con ella; si no, se lee. */
  private dato(c: Cosa, t: Tema): MotivoNo | null {
    const file = this.abs(t.raiz, t.rel)!
    let st: fs.Stats
    try { st = fs.statSync(file) } catch { return 'noEsta' }
    if (sigueIgual(st, t) && (TAG_FIELDS as readonly string[]).includes(c.campo!)) {
      const v = (this.d.db.prepare(`SELECT ${COLUMN[c.campo as TagField]} AS v FROM files WHERE id = ?`).get(t.id) as { v: string | null }).v
      if (igual(c.campo!, v, c.despues!)) return null
    }
    const r: Renglon = { id: c.id, field: c.campo!, before: c.antes!, after: c.despues! }
    try { return comoEsta(file, [r], this.d.covers(), lugaresDeTanda(respaldosDe(this.d.db, new Set([t.id])).get(t.id), c.lote)).get(c.id) === 'suyo' ? 'suyo' : null } catch { return null } // no se deja leer: lo dice al deshacer
  }

  /** De lo que se deshace, qué hizo la persona encima y se va a la papelera con eso. */
  tuyas(cosas: readonly Cosa[]) { return conLoTuyo({ db: this.d.db, covers: this.d.covers, abs: (raiz, rel) => this.abs(raiz, rel) }, cosas, this.todas) }

  /** De esas cosas, cuáles tienen que volver antes que cada una (para saltear lo que dependa de algo que falle). */
  dependencias(cosas: readonly Cosa[]): Map<string, string[]> {
    const estan = new Set(cosas.map((c) => c.clave))
    return new Map(cosas.map((c) => [c.clave, this.antes(c).filter(([x]) => estan.has(x.clave)).map(([x]) => x.clave)]))
  }

  /** Qué vuelve si se pide `pedidas`, con lo que arrastra, y qué no se puede. */
  calcular(pedidas: readonly Cosa[]): Cuenta {
    const no = new Map<string, MotivoNo>()
    // si algo choca con un lugar ocupado se saca (y lo que dependa de eso) y se cuenta de nuevo; cada vuelta saca o suma algo
    const ocupa = new Map<string, Set<Cosa>>()
    for (;;) {
      const c = this.cerrar(pedidas, no, ocupa)
      if (!this.lugares(c, no, ocupa)) return c
    }
  }

  /** Lo pedido y todo lo que necesita, sin lo que no se puede ni lo que depende de eso. */
  private cerrar(pedidas: readonly Cosa[], no: Map<string, MotivoNo>, ocupa: Map<string, Set<Cosa>>): Cuenta {
    const necesita = new Map<string, [Cosa, MotivoTambien][]>(), estan = new Map<string, Cosa>(), porque = new Map<string, MotivoTambien>()
    const abrir = (raiz: readonly Cosa[], motivo?: MotivoTambien) => {
      const cola = raiz.map((c) => [c, motivo] as const)
      for (let p = cola.pop(); p; p = cola.pop()) {
        const [c, m] = p
        if (c.ido || estan.has(c.clave)) continue
        estan.set(c.clave, c)
        if (m) porque.set(c.clave, m)
        const l = [...this.antes(c), ...[...(ocupa.get(c.clave) ?? [])].map((x): [Cosa, MotivoTambien] => [x, 'lugar'])].filter(([x]) => !x.ido)
        necesita.set(c.clave, l)
        for (const x of l) cola.push(x)
      }
    }
    const vivas = pedidas.filter((c) => !c.ido), pedida = new Set(vivas.map((c) => c.clave))
    abrir(vivas)
    // lo que acompaña a un disco vuelve con su último tema (y la letra, con el suyo): se suma hasta que no haya más
    for (let hubo = true; hubo;) {
      hubo = false
      const mal = this.malas(estan, necesita, no)
      for (const k of new Set([...estan.values()].filter((c) => c.reg === 'm' && c.tema != null && !mal.has(c.clave)).map(this.disco))) {
        const { temas, extras } = this.discos.get(k)!
        const vuelve = (x: Cosa) => estan.has(x.clave) && !mal.has(x.clave)
        const todos = temas.every((x) => vuelve(x) || !!this.traba(x))
        const con = extras.filter((x) => !estan.has(x.clave) && !this.traba(x) && (this.suTema(x)?.some(vuelve) ?? todos))
        if (con.length) { abrir(con, 'acompana'); hubo = true }
      }
    }
    // y se vuelve a armar solo con lo que se puede: lo que arrastraba algo que no se puede no vuelve de más
    const mal = this.malas(estan, necesita, no), quedan = new Map<string, Cosa>(), vuelven = new Set<string>() // `vuelven`: los discos de los que vuelve algún tema
    const entra = (c: Cosa) => { if (mal.has(c.clave) || quedan.has(c.clave)) return; quedan.set(c.clave, c); if (c.reg === 'm' && c.tema != null) vuelven.add(this.disco(c)); for (const [x] of necesita.get(c.clave)!) entra(x) }
    for (const c of vivas) entra(c)
    for (const c of estan.values()) if (porque.get(c.clave) === 'acompana' && vuelven.has(this.disco(c))) entra(c)
    const cosas = [...quedan.values()].sort((a, b) => this.orden.get(b.clave)! - this.orden.get(a.clave)!)
    return {
      cosas, porque: new Map(cosas.filter((c) => !pedida.has(c.clave)).map((c) => [c.clave, porque.get(c.clave) ?? 'mismo'])),
      no: new Map(vivas.filter((c) => mal.has(c.clave)).map((c) => [c.clave, mal.get(c.clave)!])),
      necesita: new Map(cosas.map((c) => [c.clave, necesita.get(c.clave)!.map(([x]) => x.clave)])),
    }
  }
  /** Lo que no se puede: por sí mismo, o porque necesita algo que no se puede. */
  private malas(estan: Map<string, Cosa>, necesita: Map<string, [Cosa, MotivoTambien][]>, no: Map<string, MotivoNo>): Map<string, MotivoNo> {
    const mal = new Map<string, MotivoNo>(), cuelgan = new Map<string, string[]>()
    for (const [k, l] of necesita) for (const [x] of l) { const q = cuelgan.get(x.clave); if (q) q.push(k); else cuelgan.set(x.clave, [k]) }
    const cola: string[] = []
    for (const c of estan.values()) { const m = no.get(c.clave) ?? this.traba(c); if (m) { mal.set(c.clave, m); cola.push(c.clave) } }
    for (let k = cola.pop(); k; k = cola.pop()) for (const q of cuelgan.get(k) ?? []) if (!mal.has(q)) { mal.set(q, 'frenado'); cola.push(q) }
    return mal
  }

  /** ¿Los lugares a los que vuelve cada archivo van a estar libres? Si no, anota qué más tiene que volver o qué no se puede, y devuelve true. */
  private lugares(c: Cuenta, no: Map<string, MotivoNo>, ocupa: Map<string, Set<Cosa>>): boolean {
    const pasoPor = new Set(c.cosas.filter((y) => y.reg === 'm' && y.tema == null).map((y) => `${y.raiz}|${y.a}`))
    const vuelven = new Set(c.cosas.map((x) => x.clave)), deja = new Set<string>(), van = new Map<string, { fin: string; cs: Cosa[] }>()
    const porTema = new Map<number, Cosa[]>()
    let cambio = false
    const llega = (raiz: number | null, hoy: string | null, fin: string, cs: Cosa[]) => {
      if (hoy) deja.add(donde(raiz, hoy))
      if (hoy && mismaRuta(hoy, fin)) return
      const k = donde(raiz, fin), otro = van.get(k)
      if (otro) { for (const x of cs) no.set(x.clave, 'ocupado'); cambio = true } else van.set(k, { fin, cs })
    }
    for (const x of c.cosas) {
      if (x.tema != null && (x.reg !== 'j' || x.campo === 'filename')) { const l = porTema.get(x.tema); if (l) l.push(x); else porTema.set(x.tema, [x]) } // de lo más nuevo a lo más viejo
      else if (x.reg === 'z' || (x.reg === 'm' && !pasoPor.has(`${x.raiz}|${x.de}`))) llega(x.raiz, x.a, x.de, [x])
    }
    const pasan: [string, string, Cosa][] = [] // y los lugares del medio: el archivo pasa por ahí antes de llegar
    for (const [id, cs] of porTema) {
      const t = this.tema(id)!, propio = donde(t.raiz, t.rel)
      let rel = cs[0].reg === 't' ? cs[0].de : t.rel
      for (const x of cs) {
        const ext = path.posix.extname(rel), con = (d: string, n: string, e = ext) => (d ? `${d}/` : '') + n + e
        if (x.reg === 'm') rel = x.de.replace(/\.[^./]+$/, '') + ext
        else if (x.campo === 'filename') rel = con(dir(rel), x.antes!)
        else if (x.reg === 'r') rel = rel === x.a ? x.de : con(dir(rel), nombre(rel), path.posix.extname(x.de))
        if (x !== cs.at(-1) && donde(t.raiz, rel) !== propio) pasan.push([donde(t.raiz, rel), rel, x])
      }
      llega(t.raiz, t.rel, rel, cs)
    }
    for (const [k, fin, cs] of [...[...van].map(([k, v]) => [k, v.fin, v.cs] as const), ...pasan.map(([k, rel, x]) => [k, rel, [x]] as const)]) {
      if (deja.has(k)) continue
      if (!fs.existsSync(this.abs(cs[0].raiz, fin)!)) continue // lo que PAILA puso ahí pudo irse después (un cover.jpg que se fue con su disco)
      const puso = this.quienEsta(k)?.filter((x) => !vuelven.has(x.clave) && !x.ido) ?? []
      cambio = true
      for (const x of cs) {
        const l = ocupa.get(x.clave) ?? new Set()
        if (!puso.length || puso.every((y) => l.has(y))) no.set(x.clave, 'ocupado')
        else { for (const y of puso) l.add(y); ocupa.set(x.clave, l) }
      }
    }
    return cambio
  }
  /** Quién ocupa hoy ese lugar, si es un tema o algo que puso PAILA: lo último que lo llevó ahí ([] = es de la persona). null: nadie que se sepa. */
  private quienEsta(k: string): Cosa[] | null {
    this.ocupados ??= new Map((this.d.db.prepare(`SELECT id, root_id AS r, rel_path AS rel FROM files WHERE ${visible()}`).all() as { id: number; r: number; rel: string }[]).map((f) => [donde(f.r, f.rel), f.id]))
    const id = this.ocupados.get(k)
    if (id != null) {
      const l = (this.deTema.get(id) ?? []).filter((x) => x.reg === 'm' || x.campo === 'filename' || x.reg === 'r')
      return l.slice(-1)
    }
    const tapa = /[|/]cover\.jpg$/.test(k) ? this.tapas.get(k.replace(/\/?cover\.jpg$/, '')) : undefined
    const extra = this.todas.filter((x) => x.reg === 'm' && x.tema == null && !x.ido && donde(x.raiz, x.a) === k)
    return tapa?.length ? [...tapa] : extra.length ? extra.slice(-1) : null
  }
  private ocupados: Map<string, number> | null = null
}
