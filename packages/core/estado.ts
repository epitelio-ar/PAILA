// "El estado de la colección" (MASTERPLAN-5, 3.1 y etapa 1): cuántos repetidos sin resolver, temas sin buscar en internet, nombres
// rotos, discos con tapa para poner, temas fuera de su carpeta y lo que suena mal. Sale de la base tal como está (no de marcas): si
// deshacés Organizar, vuelve a decir "N temas fuera de su carpeta". Hecho quiere decir 0. Las cuentas están en core/estado-grupos.ts
// y "Dejar como está", en core/estado-dejar.ts. Los repetidos necesitan leer archivos: se calculan aparte, con el análisis terminado.
import fs from 'node:fs'
import path from 'node:path'
import { visible, type Db } from './db'
import { findDuplicates } from './duplicates'
import { guardarRepetidos, repetidosAlDia } from './repetidos-guardados'
import { recienBuscados } from './repetidos-mirar'
import { dejadosRepetidos } from './identidad/base'
import { pendingAnalysis, pendingPrints } from './queue'
import { sinEscuchar } from './estado-escuchar'
import type { Organizer } from './organizer'
import { ahorroWav } from './space'
import { carpetas, internet, nombres, repetidos, sonido, tapas } from './estado-grupos'
import { marcaBase } from './marca-base'
import { ausentes } from './la-que-queda'
import { dejadosDe, dejarComoEsta, guardarRegla, hayRegla, reglaElegida } from './estado-dejar'
import type { Pesadas } from './estado-hilo'
import type { FuentesActivas } from './official-run'
import { notaDesde } from './nota-desde'
import { temasNuevos } from './ordenar-nuevos'
import { GRUPOS_ESTADO, type DupGroup, type EstadoColeccion, type GrupoCuenta, type GrupoEstado, type OrganizeOptions } from '@paila/shared/types'

/** Sin veredicto con pocos datos: hasta tener 50 temas escuchados o el 10 %, lo que suena mal no se cuenta. */
export const hayVeredicto = (escuchados: number, total: number) => total > 0 && (escuchados >= 50 || escuchados >= total * 0.1)
/** La música está escuchada (para buscar repetidos por el sonido): falta como mucho el 2 % (lo que no se puede leer no traba). */
export const escuchada = (faltan: number, total: number) => faltan <= Math.floor(total * 0.02)

export interface EstadoDeps {
  /** Dónde está cada tema (los repetidos comparan archivos). */
  pathOf: (id: number) => string | null
  organizer: Organizer
  /** Avisa que hay un estado nuevo que no se pidió (terminaron de calcularse los repetidos). */
  onCambio?: () => void
  /**
   * Respiro (ms) entre dos cuentas cuando lo único que cambió es lo que PAILA va escuchando o leyendo sola (análisis, escaneo,
   * internet). Contar todo frena el proceso principal (arma el plan de Organizar, lee carpetas del disco) y, con el análisis
   * corriendo, la ventana lo pedía con cada tema: con 5.000 temas PAILA quedaba clavada (diagnóstico del autor, 05/12).
   * Lo que hacés vos (aplicar, deshacer, papelera, "Dejar como está", la regla) se cuenta siempre en el momento. 0: sin respiro.
   * Mientras tanto lo contado sale marcado (`viejo`) y el avance se lee del trabajo mismo, no de acá (ui/src/avanceAnalisis.ts).
   */
  respiro?: number
  /**
   * ¿PAILA está haciendo sola algo que cambia la base (escanear, analizar, buscar en internet)? El respiro fijo es solo para eso: apenas
   * termina, se cuenta de nuevo, esperando a lo sumo lo que pide el costo de contar. Sin esto, se toma como que sí.
   */
  trabajando?: () => boolean
  /** El reloj (para los tests). */
  ahora?: () => number
  /** Buscar los repetidos en otro hilo (core/dupsworker.ts): comparar huellas traba varios segundos. Null: lo cortó otro pedido. */
  buscarRepetidos?: () => Promise<DupGroup[] | null>
  /**
   * Las cuentas que tardan (internet, carpetas, nombres y tapas: ~2 s con 5.000 temas) en otro hilo (core/estado-hilo.ts). Sin esto se cuentan
   * en el momento; con esto, mientras se cuentan va lo último que se contó y, al llegar, se avisa con `onCambio`. Antes trababan
   * la ventana después de cada clic: "No son repetidos" la clavaba un segundo (el autor, 08/12).
   */
  pesadas?: () => Promise<Pesadas | null>
  /** Qué fuentes de internet están activas (claves y Deezer): de eso depende qué falta buscar. Sin esto, las que no piden clave. */
  fuentes?: () => FuentesActivas
}

/** Cuánto más que una cuenta dura el respiro: así contar nunca ocupa más de ~5 % del proceso principal, aunque la PC sea lenta. */
const VECES_COSTO = 20

/** Lo elegido a mano y lo destildado en Ordenar: de eso depende adónde va cada tema (core/carpetas-cuenta.ts). */
const ELEGIDO = `(SELECT COUNT(*) || '|' || MAX(at) FROM elegido_a_mano) AS em, (SELECT COUNT(*) || '|' || MAX(at) FROM revision_apagados) AS ra`
const esperando = (espera: GrupoCuenta['espera']): GrupoCuenta => ({ n: null, filas: [], dejados: 0, espera })
/** Una parte que no se pudo contar (una regla de carpetas rota, la base a medio migrar) no deja al Inicio sin las demás. */
const seguro = (f: () => GrupoCuenta): GrupoCuenta => { try { return f() } catch (e) { return { ...esperando('error'), error: (e as Error).message } } }

export class Estado {
  /** Lo último calculado, con la "firma" de la base de entonces: si la base no cambió, no se vuelve a calcular. */
  private ultimo: { firma: string; estado: EstadoColeccion } | null = null
  private dups: { firma: string; grupos: DupGroup[] } | null = null
  private calculando: string | null = null
  /** La última cuenta hecha (aunque los repetidos sigan calculándose), para el respiro: cuándo, cuánto tardó y lo que hiciste vos. */
  private reciente: { tuyo: string; at: number; costo: number; estado: EstadoColeccion } | null = null
  /** Lo último asentado con la marca de la base de antes de calcular (core/marca-base.ts): mientras no cambie, `leer` ni mira. */
  private visto: { marca: string; estado: EstadoColeccion } | null = null
  private enRespiro = false
  private despues: { t: ReturnType<typeof setTimeout>; cuando: number } | null = null
  /** Lo último que llegó del hilo de las cuentas pesadas, con la firma de la base de entonces, y la que se está contando. */
  private pes: { firma: string; r: Pesadas } | null = null
  private pesCalc: string | null = null

  constructor(private db: Db, private deps: EstadoDeps) {}

  /** Cómo está la colección ahora. */
  leer(): EstadoColeccion {
    // si no se escribió nada en la base desde la última cuenta asentada, vale tal cual: ni se arma la firma (~170 ms con la ventana pidiendo a cada rato)
    const marca = `${marcaBase(this.db)}|${this.sinDisco()}`
    if (this.visto?.marca === marca) return this.visto.estado
    this.enRespiro = false
    const estado = this.leerCalculando()
    if (this.ultimo?.estado === estado && !this.enRespiro) this.visto = { marca, estado }
    return estado
  }

  private leerCalculando(): EstadoColeccion {
    const firma = this.firma()
    if (this.ultimo?.firma === firma) return this.ultimo.estado
    const ahora = this.deps.ahora ?? Date.now
    const tuyo = this.firmaTuya()
    const r = this.reciente, respiro = this.deps.respiro ?? 0
    if (r && respiro > 0 && r.tuyo === tuyo) {
      // al terminar el trabajo no se espera el respiro fijo (el Inicio seguía 30 s en «0 de 14 temas» con todo escuchado, 26/12), pero sí
      // lo que pide el costo de contar: con 100.000 temas, contar de más traba la ventana
      const falta = Math.max(r.costo * VECES_COSTO, this.deps.trabajando?.() === false ? 0 : respiro) - (ahora() - r.at)
      if (falta > 0) {
        this.enRespiro = true // lo que va es lo viejo, y pasado el respiro vale otra cuenta aunque la base sea la misma: no se guarda como visto
        this.avisarEn(falta, ahora())
        return { ...r.estado, viejo: true }
      }
    }
    const desde = ahora()
    const estado = this.contar(firma)
    this.reciente = { tuyo, at: ahora(), costo: ahora() - desde, estado }
    return estado
  }

  /**
   * Pasado el respiro, se avisa a la ventana para que pida de nuevo. Si ahora falta menos que cuando se programó (el trabajo terminó), se
   * adelanta: con el aviso viejo, el número de Duplicados llegaba hasta 30 s después de terminar de escuchar (26/12).
   */
  private avisarEn(falta: number, ahora: number) {
    if (!this.deps.onCambio || (this.despues && this.despues.cuando <= ahora + falta)) return
    if (this.despues) clearTimeout(this.despues.t)
    const t = setTimeout(() => { this.despues = null; this.deps.onCambio?.() }, falta)
    t.unref?.()
    this.despues = { t, cuando: ahora + falta }
  }

  private contar(firma: string): EstadoColeccion {
    const db = this.db
    const { total, escuchados } = db.prepare(
      `SELECT COUNT(*) AS total, COUNT(a.grade) AS escuchados FROM files f LEFT JOIN analysis a ON a.file_id = f.id
       WHERE ${visible('f')} AND f.error IS NULL AND f.kind = 'musica'`).get() as { total: number; escuchados: number }
    const veredicto = hayVeredicto(escuchados, total)
    const regla = reglaElegida(db)
    const d = (g: GrupoEstado) => dejadosDe(db, g)
    const grupos: Record<GrupoEstado, GrupoCuenta> = {
      repetidos: seguro(() => this.repetidos()),
      internet: this.deps.pesadas ? this.pesada('internet', firma) : seguro(() => internet(db, d('internet'), this.deps.fuentes?.())),
      nombres: this.deps.pesadas ? this.pesada('nombres', firma) : seguro(() => nombres(db, d('nombres'))),
      tapas: this.deps.pesadas ? this.pesada('tapas', firma) : seguro(() => tapas(db, d('tapas'))),
      carpetas: this.deps.pesadas ? this.pesada('carpetas', firma) : seguro(() => carpetas(db, this.deps.organizer, regla)),
      sonido: veredicto ? seguro(() => sonido(db, d('sonido'))) : esperando('escuchando'),
    }
    const estado: EstadoColeccion = { total, escuchados, hayVeredicto: veredicto, escuchar: sinEscuchar(db), grupos, regla, reglaGuardada: hayRegla(db), notaDesde: notaDesde(db), wav: ahorroWav(db), nuevos: temasNuevos(db) }
    // mientras se calculan los repetidos o las cuentas pesadas no se guarda: el próximo pedido los trae
    if (grupos.repetidos.espera !== 'calculando' && (!this.deps.pesadas || this.pes?.firma === firma)) this.ultimo = { firma, estado }
    return estado
  }

  /** "Dejar como está" (o volver a contar, con `si` = false) y el estado nuevo. */
  dejar(grupo: GrupoEstado, ids: number[] | 'todos', si = true): EstadoColeccion {
    dejarComoEsta(this.db, grupo, ids, si)
    return this.leer()
  }

  /** Guarda la regla de carpetas con que se cuenta (la ventana la recordaba antes del 02/11) y el estado nuevo. */
  regla(o: OrganizeOptions): EstadoColeccion {
    guardarRegla(this.db, o)
    return this.leer()
  }

  /** Los grupos que acaba de armar la pantalla Duplicados: así el estado no vuelve a leer los archivos. */
  recordarRepetidos(grupos: DupGroup[]) { this.dups = { firma: this.firmaDups(), grupos } }

  /** Espera a que terminen de calcularse los repetidos (para los tests y el recorrido automático). */
  async listo(): Promise<EstadoColeccion> {
    for (let i = 0; i < 600 && (this.leer().grupos.repetidos.espera === 'calculando' || this.pesCalc != null); i++) await new Promise((r) => setTimeout(r, 50))
    return this.leer()
  }

  private repetidos(): GrupoCuenta {
    const total = (this.db.prepare(`SELECT COUNT(*) AS n FROM files WHERE ${visible()} AND kind = 'musica'`).get() as { n: number }).n
    // mientras no se puede contar de nuevo (falta escuchar, o está buscando) va lo último que se supo, al día con la base: el mismo número que
    // muestra Duplicados. El renglón quedaba sin número al abrir y cada vez que llegaba música (27/12)
    const mientras = (espera: 'escuchando' | 'calculando'): GrupoCuenta => { const antes = repetidosAlDia(this.db); return antes ? { ...repetidos(antes.grupos, dejadosRepetidos(this.db)), espera } : esperando(espera) }
    if (!escuchada(pendingAnalysis(this.db) + pendingPrints(this.db), total)) return mientras('escuchando')
    const firma = this.firmaDups()
    // los grupos como están hoy (con lo que ya se sumó a la lista): los mismos que leen Duplicados y Ordenar
    if (this.dups?.firma === firma) return repetidos(repetidosAlDia(this.db)?.grupos ?? recienBuscados(this.dups.grupos, dejadosRepetidos(this.db)), dejadosRepetidos(this.db))
    // de a una cuenta por vez (el análisis suma huellas con cada tema y se juntaban varias a la vez, 08/12)
    if (this.calculando == null) {
      this.calculando = firma
      void (this.deps.buscarRepetidos ?? (() => findDuplicates(this.db, this.deps.pathOf)))().then((grupos) => {
        if (!grupos) return
        // si la base cambió mientras tanto, se vuelve a calcular en el próximo pedido
        this.dups = { firma, grupos }
        guardarRepetidos(this.db, grupos) // Duplicados los muestra sin buscar de nuevo (core/repetidos-guardados.ts)
      }, () => { this.dups = { firma, grupos: [] } }).finally(() => { this.calculando = null; this.reciente = null; this.visto = null; this.deps.onCambio?.() }) // los repetidos se ven sin esperar el respiro
    }
    return mientras('calculando')
  }

  /** Internet o carpetas desde el hilo: si la base cambió, se piden de nuevo y mientras tanto va lo último que llegó. */
  private pesada(g: keyof Pesadas, firma: string): GrupoCuenta {
    if (this.pes?.firma !== firma && this.pesCalc !== firma) {
      this.pesCalc = firma
      void this.deps.pesadas!().then((r) => { if (r) { this.pes = { firma, r }; guardarCuentas(this.db, r) } }, () => { /* queda lo último */ })
        .finally(() => { if (this.pesCalc === firma) { this.pesCalc = null; this.reciente = null; this.visto = null; this.deps.onCambio?.() } })
    }
    // al abrir PAILA, las cuentas de la vez anterior mientras se rehacen (decía «contando…» en todo el Inicio: el autor, 14/12)
    if (!this.pes) { const prev = cuentasGuardadas(this.db); if (prev) this.pes = { firma: '', r: prev } }
    return this.pes ? ajustar(this.pes.r[g], dejadosDe(this.db, g)) : esperando('calculando')
  }

  /** Las carpetas de música que no están a mano: al desconectar o conectar un disco cambian los repetidos, sin que la base cambie. */
  private sinDisco() { return [...ausentes(this.db).keys()].join() }

  /** Lo que cambia por algo que hiciste vos (conectar un disco también): aplicar o deshacer cambios, mover, la papelera, "Dejar como está", la regla, desde qué nota es mala y qué es cada carpeta. */
  private firmaTuya(): string {
    return this.sinDisco() + JSON.stringify(this.db.prepare(
      `SELECT (SELECT MAX(id) FROM journal) AS j, (SELECT COUNT(undone_at) FROM journal) AS ju, (SELECT MAX(id) FROM moves_log) AS mv,
              (SELECT COUNT(undone_at) FROM moves_log) AS mu, (SELECT COUNT(*) FROM pending_changes) AS pc, ${ELEGIDO}, (SELECT GROUP_CONCAT(root_id || rel_prefix || '=' || kind) FROM rules) AS qe,
              (SELECT COUNT(*) || '|' || MAX(at) FROM dejar_como_esta) AS d, (SELECT value FROM settings WHERE key = 'organizar.regla') AS r, (SELECT value FROM settings WHERE key = 'ordenar.carpetas') AS oc, (SELECT value FROM settings WHERE key = 'repetidos.dicho') AS rd,
              (SELECT COUNT(*) FROM trash_log WHERE restored_at IS NULL) AS t, (SELECT value FROM settings WHERE key = 'calidad.desde') AS nd, (SELECT value FROM settings WHERE key = 'tidy.reglas') AS tr,
              (SELECT value FROM settings WHERE key = 'wanted.criterios') AS wc, (SELECT COUNT(*) || '|' || MAX(updated_at) FROM wanted) AS w`).get())
  }

  /** Lo que cambia la cuenta de repetidos: qué temas hay a la vista, cuáles se comparan (los de música: decir «Es música» de una carpeta suma los suyos) y qué huellas tienen. */
  private firmaDups(): string {
    return JSON.stringify(this.db.prepare(
      `SELECT (SELECT COUNT(*) FROM files WHERE ${visible()}) AS n, (SELECT MAX(id) FROM files) AS m, (SELECT TOTAL(size) + TOTAL(mtime) FROM files WHERE ${visible()}) AS s,
              (SELECT COUNT(*) || '|' || TOTAL(id) FROM files WHERE ${visible()} AND kind IN ('musica', 'revisar')) AS k,
              (SELECT COUNT(prints_at) || '|' || MAX(prints_at) FROM analysis) AS p, (SELECT COUNT(audio_md5) FROM analysis) AS a, (SELECT COUNT(*) FROM trash_log WHERE restored_at IS NULL) AS t`).get())
  }

  /**
   * Lo último que buscó internet: recorrer lo guardado tarda ~20 ms y la ventana pide el estado a cada rato. Es algo que PAILA hace
   * sola (va con respiro): con respiro, se mira de nuevo cada 2 s. Lo que hacés vos se ve siempre al toque (08/12).
   */
  private internetVisto: { at: number; v: unknown } | null = null
  private ultimaBusqueda(): unknown {
    const ahora = (this.deps.ahora ?? Date.now)()
    if (this.internetVisto && (this.deps.respiro ?? 0) > 0 && ahora - this.internetVisto.at < 2000) return this.internetVisto.v
    const v = (this.db.prepare('SELECT MAX(looked_at) AS l FROM online_cache').get() as { l: string | null }).l
    this.internetVisto = { at: ahora, v }
    return v
  }

  /** Lo que cambia alguna cuenta: temas, tags, análisis, cambios, movimientos, papelera, internet, lo dejado, la regla y desde qué nota es mala. */
  private firma(): string {
    return JSON.stringify([this.firmaDups(), this.sinDisco(), this.db.prepare(
      `SELECT (SELECT MAX(probed_at) FROM files) AS p, (SELECT COUNT(grade) || '|' || COUNT(error) || '|' || COUNT(*) FROM analysis) AS g, (SELECT MAX(id) FROM journal) AS j,
              (SELECT COUNT(undone_at) FROM journal) AS ju, (SELECT MAX(id) FROM moves_log) AS mv, (SELECT COUNT(undone_at) FROM moves_log) AS mu,
              (SELECT COUNT(*) FROM online_cache) AS c, (SELECT COUNT(*) FROM pending_changes) AS pc, ${ELEGIDO},
              (SELECT COUNT(*) || '|' || MAX(at) FROM dejar_como_esta) AS d, (SELECT value FROM settings WHERE key = 'organizar.regla') AS r, (SELECT value FROM settings WHERE key = 'ordenar.carpetas') AS oc, (SELECT value FROM settings WHERE key = 'repetidos.dicho') AS rd,
              (SELECT value FROM settings WHERE key = 'calidad.desde') AS nd, (SELECT value FROM settings WHERE key = 'tidy.reglas') AS tr,
              (SELECT at FROM resultados WHERE clave = 'tapas') AS ta, (SELECT value FROM settings WHERE key = 'wanted.criterios') AS wc, (SELECT COUNT(*) || '|' || MAX(updated_at) FROM wanted) AS w,
              (SELECT COUNT(*) || '|' || MAX(creada) FROM propuestas WHERE tipo = 'papelera') AS pp`).get(), // lo sumado a la papelera cambia la cuenta de repetidos
      this.ultimaBusqueda(), this.dups?.firma ?? null])
  }
}

/**
 * Lo que llegó del hilo, con lo que dejaste como está desde entonces: el renglón que marcaste sale al toque (sin esperar otra cuenta).
 * Un renglón (un tema, o un disco con todos sus temas) sale si todos sus temas están dejados.
 */
function ajustar(c: GrupoCuenta, dejados: ReadonlySet<number>): GrupoCuenta {
  if (c.n == null || !dejados.size) return c
  const quedan = c.filas.filter((f) => !f.ids.every((id) => dejados.has(id)))
  const sacadas = c.filas.filter((f) => f.ids.every((id) => dejados.has(id)))
  return sacadas.length ? { ...c, n: c.n - sacadas.length, filas: quedan, dejados: c.dejados + sacadas.length, dejadas: [...sacadas, ...(c.dejadas ?? [])] } : c
}

/** El que sigue: la primera parte con algo para hacer, en el orden de GRUPOS_ESTADO. Null si está todo al día (o esperando). */
export const siguienteGrupo = (e: EstadoColeccion): GrupoEstado | null => GRUPOS_ESTADO.find((g) => (e.grupos[g].n ?? 0) > 0) ?? null

// En un archivo al lado de la base y no en la base: escribir en la base cambia su marca (core/marca-base.ts) y Ordenar se rearmaría.
function archivoCuentas(db: Db): string | null {
  try {
    const f = (db.prepare("SELECT file FROM pragma_database_list WHERE name = 'main'").get() as { file: string } | undefined)?.file
    return f ? path.join(path.dirname(f), 'ultimas-cuentas.json') : null
  } catch { return null }
}
/** Las últimas cuentas pesadas, para mostrarlas al abrir mientras se rehacen. */
export function cuentasGuardadas(db: Db): Pesadas | null {
  const f = archivoCuentas(db)
  try { return f ? (JSON.parse(fs.readFileSync(f, 'utf8')) as Pesadas) : null } catch { return null }
}
export function guardarCuentas(db: Db, r: Pesadas): void {
  const f = archivoCuentas(db)
  try { if (f) fs.writeFileSync(f, JSON.stringify(r)) } catch { /* no se guarda: la próxima vez dice «contando…» */ }
}
