// El resumen legible del banco de velocidad (scripts/velocidad-banco.ts): una tabla por etapa (tiempo, CPU de la PC y de PAILA,
// disco), las etapas ordenadas por tiempo (dónde se va), las fases del análisis, el desglose de a un tema, las pantallas, NAPIA
// y la comparación con otra corrida (la anterior de la misma carpeta, o la que se pida). Funciones puras: tests/velocidad-banco.test.ts.
import type { Etapa } from './velocidad-medidor'

export interface Resultado {
  etiqueta: string
  fecha: string
  commit: string
  pc: { cpu: string; hilos: number; memoriaGB: number }
  prueba: boolean
  opciones: Record<string, unknown>
  etapas: Etapa[]
  fases?: { job: string | null; fase: string; s: number; temas: number; cpu: number | null }[]
  analisisPorTema?: { temas: number; msMediana: number | null; msTotal: number }
  desglose?: Record<string, number>
  pantallas?: { clave: string; vez: number; ms: number; vistaMs?: number; tope: boolean }[]
  napia?: Record<string, unknown>
  /** Los pedidos que trabaron la ventana (el vigía de electron/pedidos.ts, en app.log): cuántas veces, el peor y la suma. */
  trabas?: { canal: string; veces: number; maxMs: number; totalMs: number }[]
  avisos: string[]
}

/** Junta las líneas del vigía de la app ("[vigía] history:list trabó la ventana 527 ms") por pedido, de la que más trabó a la que menos. */
export function trabasDelLog(texto: string): NonNullable<Resultado['trabas']> {
  const por = new Map<string, { canal: string; veces: number; maxMs: number; totalMs: number }>()
  for (const m of texto.matchAll(/\[vigía\] (\S+) trabó la ventana (\d+) ms/g)) {
    const x = por.get(m[1]) ?? { canal: m[1], veces: 0, maxMs: 0, totalMs: 0 }
    const ms = Number(m[2])
    x.veces++; x.maxMs = Math.max(x.maxMs, ms); x.totalMs += ms
    por.set(m[1], x)
  }
  return [...por.values()].sort((a, b) => b.totalMs - a.totalMs)
}

const s = (x: number) => (x >= 120 ? `${Math.floor(x / 60)} min ${Math.round(x % 60)} s` : `${x} s`)
/** La hora de la corrida, la de la PC (no la UTC del JSON). */
const fecha = (iso: string) => new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', hour12: false })
const celda = (x: unknown) => String(x ?? '—').replace(/\|/g, '/')

/** Un disco de la etapa, "leído / escrito MB (ocupado %)". */
const disco = (e: Etapa, d: string) => { const x = e.disco[d]; return x ? `${x.leidoMB} / ${x.escritoMB} MB (${x.ocupado} %)` : '—' }

/** Cuánto cambió una etapa contra otra corrida: "+12 %" (más lenta) o "−30 %". Diferencias de menos de medio segundo no cuentan. */
export function cambio(antes: number, ahora: number) {
  if (Math.abs(ahora - antes) < 0.5 || antes <= 0) return 'igual'
  const p = Math.round((100 * (ahora - antes)) / antes)
  return `${p > 0 ? '+' : '−'}${Math.abs(p)} %`
}

/** Las etapas comparables entre dos corridas: las del mismo nombre (los nombres no llevan cantidades: esas van en `opciones`). */
export function comparar(antes: Resultado, ahora: Resultado) {
  const de = new Map(antes.etapas.map((e) => [e.nombre, e]))
  return ahora.etapas.filter((e) => de.has(e.nombre)).map((e) => ({ nombre: e.nombre, antes: de.get(e.nombre)!.s, ahora: e.s, cambio: cambio(de.get(e.nombre)!.s, e.s) }))
}

export function resumen(r: Resultado, discos: { musica: string; sistema: string }, anterior?: Resultado | null): string {
  const L: string[] = []
  L.push(`# Banco de velocidad · ${fecha(r.fecha)} · ${r.etiqueta}`, '')
  if (r.prueba) L.push('> **Corrida de prueba** (con la PC ocupada o sin el aviso de medición): sirve para ver que el banco anda, los números no valen.', '')
  L.push(`PC: ${r.pc.cpu}, ${r.pc.hilos} hilos, ${r.pc.memoriaGB} GB · commit ${r.commit} · opciones: ${Object.entries(r.opciones).map(([k, v]) => `${k} ${v}`).join(', ')}`, '')
  L.push('## Etapas', '', `| Etapa | Tiempo | CPU de la PC (prom. / pico) | CPU de PAILA | Disco de la música ${discos.musica} (leído / escrito) | Disco del sistema ${discos.sistema} |`, '|---|---:|---|---:|---|---|')
  for (const e of r.etapas) L.push(`| ${celda(e.nombre)}${e.error ? ` **(falló: ${celda(e.error.slice(0, 80))})**` : ''} | ${s(e.s)} | ${e.cpu ? `${e.cpu.promedio} % / ${e.cpu.pico} %` : '—'} | ${e.paila ? `${e.paila.cpuS} s` : '—'} | ${disco(e, discos.musica)} | ${disco(e, discos.sistema)} |`)
  L.push('', '## Dónde se va el tiempo', '', 'Las etapas de más larga a más corta (sin las de preparar y dejar todo como estaba):', '')
  const largas = r.etapas.filter((e) => !/^(Preparar|Dejar|Copiar)/.test(e.nombre)).sort((a, b) => b.s - a.s)
  const total = largas.reduce((a, e) => a + e.s, 0)
  largas.slice(0, 8).forEach((e, i) => L.push(`${i + 1}. ${e.nombre}: ${s(e.s)} (${total ? Math.round((100 * e.s) / total) : 0} %)${e.paila ? ` · PAILA usó ${e.paila.cpuS} s de CPU${Object.keys(e.paila.porProceso).length ? ` (${Object.entries(e.paila.porProceso).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, x]) => `${n} ${x} s`).join(', ')})` : ''}` : ''}`))
  if (r.fases?.length) {
    L.push('', '## Escaneo y análisis de los temas nuevos, por fase', '', '| Trabajo | Fase | Tiempo | CPU de la PC |', '|---|---|---:|---:|')
    for (const f of r.fases) L.push(`| ${celda(f.job)} | ${celda(f.fase)} | ${s(f.s)} | ${f.cpu ?? '—'} % |`)
    if (r.analisisPorTema) L.push('', `Cada tema en el análisis (lo que anota PAILA, con varios a la vez): mediana ${r.analisisPorTema.msMediana ?? '—'} ms, ${r.analisisPorTema.temas} temas, ${Math.round(r.analisisPorTema.msTotal / 1000)} s sumados.`)
  }
  if (r.desglose) {
    L.push('', '## El análisis de un tema, por etapa (de a uno, sin nada más andando; scripts/velocidad.ts)', '', '| Etapa | ms por tema (promedio) |', '|---|---:|')
    for (const [k, v] of Object.entries(r.desglose)) L.push(`| ${k} | ${v} |`)
  }
  if (r.pantallas?.length) {
    L.push('', '## Pantallas', '', 'Hasta que muestran algo (sin la ruedita de cargando) · hasta que quedan quietas con sus datos.', '', '| Pantalla | Primera vez | Segunda vez |', '|---|---:|---:|')
    for (const c of [...new Set(r.pantallas.map((p) => p.clave))]) {
      const v = (n: number) => { const p = r.pantallas!.find((x) => x.clave === c && x.vez === n); return p ? `${p.vistaMs != null ? `${(p.vistaMs / 1000).toFixed(1)} s · ` : ''}${(p.ms / 1000).toFixed(1)} s${p.tope ? ' (no se quedó quieta)' : ''}` : '—' }
      L.push(`| ${c} | ${v(1)} | ${v(2)} |`)
    }
  }
  if (r.trabas?.length) {
    L.push('', '## Lo que trabó la ventana (el vigía de PAILA: pedidos que la dejaron sin responder)', '', '| Pedido | Veces | La peor | Suma |', '|---|---:|---:|---:|')
    for (const x of r.trabas.slice(0, 15)) L.push(`| ${celda(x.canal)} | ${x.veces} | ${x.maxMs} ms | ${(x.totalMs / 1000).toFixed(1)} s |`)
  }
  if (r.napia) L.push('', '## NAPIA (sin bajar nada)', '', '```json', JSON.stringify(r.napia, null, 1), '```')
  if (anterior) {
    L.push('', `## Contra la corrida del ${fecha(anterior.fecha)} (${anterior.etiqueta}${anterior.prueba ? ', de prueba' : ''})`, '', '| Etapa | Antes | Ahora | Cambio |', '|---|---:|---:|---:|')
    for (const c of comparar(anterior, r)) L.push(`| ${celda(c.nombre)} | ${s(c.antes)} | ${s(c.ahora)} | ${c.cambio} |`)
  }
  if (r.avisos.length) L.push('', '## Avisos', '', ...r.avisos.map((a) => `- ${a}`))
  return L.join('\n') + '\n'
}
