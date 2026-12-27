// «¿Son el mismo?» se contesta en un solo lugar (core/identidad; E179, paso 3). Esta prueba falla si aparece un archivo nuevo que
// compara sonidos, elige qué copia queda o manda a la papelera por su cuenta: cada uno que lo hace está acá, con el motivo por el
// que pasa por el módulo o por el que no le toca. Si falla: pasá por core/identidad, o sumalo acá diciendo por qué no.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/** Lo que decide por parecido o saca archivos: comparar sonidos, comparar nombres de versiones, elegir la copia, la papelera. */
const DECIDE = /\b(soundRelation|sameAudioLonger|otraToma|pickKeeper|proponerPapelera|sonElMismo|decidirGrupo)\(|\btrash\.trash\(/

const PERMITIDOS: Record<string, string> = {
  // el módulo y lo que usa por abajo
  'packages/core/identidad/mismo.ts': 'el módulo: la respuesta de un par',
  'packages/core/identidad/grupo.ts': 'el módulo: qué se hace con un grupo',
  'packages/core/soundmatch.ts': 'la cuenta de la huella (no decide nada: la usa el módulo)',
  'packages/core/dupnames.ts': 'las palabras de los nombres (una pista para el módulo: sola no decide)',
  'packages/core/dupkeeper.ts': 'cuál es la mejor copia por calidad (no dice si son el mismo: el módulo la recibe ya elegida)',
  // los que pasan por el módulo
  'packages/core/duplicates.ts': 'Duplicados: junta candidatos y le pregunta al módulo (decidirGrupo); no tilda nada por su cuenta',
  'packages/core/revision-armar.ts': 'Ordenar: suma sola solo lo que dice la política del módulo (el audio idéntico); el resto, lo que elige la persona en una carta',
  // la papelera en sí y lo que la persona elige a mano
  'packages/core/propuestas.ts': 'guarda lo propuesto para la papelera (no decide qué)',
  'packages/core/aplicar.ts': 'el Aplicar único: manda a la papelera lo que está en la lista y la persona aplicó',
  'packages/core/repetidos-guardados.ts': 'Duplicados, «Sumar»: lo que la persona eligió en la pantalla',
  // no mandan nada a la papelera
  'packages/core/improve.ts': 'Mejorar una playlist: cambia qué copia usa la playlist; no saca archivos',
  'packages/core/playlistops.ts': 'Playlists: saca repetidos de adentro de una playlist; no saca archivos',
  'packages/core/printmatch.ts': 'la Bandeja: reconoce por la huella lo que llega (diseño de E179, paso 4: todavía no pasa por el módulo)',
  'packages/core/inboxflow.ts': 'la Bandeja: entre dos archivos nuevos para el mismo tema, cuál entra (paso 4, igual que arriba)',
  'packages/core/sockseek/huella.ts': 'NAPIA: compara lo que bajó con lo pedido; no toca la música guardada',
}

function archivos(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`
    if (e.isDirectory()) return ['node_modules', 'dist', 'out', 'recursos'].includes(e.name) ? [] : archivos(p)
    return /\.tsx?$/.test(e.name) && !/\.textos\.ts$|\.d\.ts$/.test(e.name) ? [p] : []
  })
}
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const deciden = ['packages', 'apps'].flatMap(archivos).filter((f) => DECIDE.test(sinComentarios(fs.readFileSync(f, 'utf8'))))

describe('«¿son el mismo?» en un solo lugar', () => {
  it('nadie nuevo decide por parecido ni manda a la papelera por su cuenta', () => {
    expect(deciden.filter((f) => !(f in PERMITIDOS))).toEqual([])
  })
  it('la lista no guarda lugares que ya no existen o ya no deciden', () => {
    expect(Object.keys(PERMITIDOS).filter((f) => !deciden.includes(f))).toEqual([])
  })
  it('Duplicados no arma un grupo tildado sin la respuesta del módulo', () => {
    const s = sinComentarios(fs.readFileSync(path.join('packages', 'core', 'duplicates.ts'), 'utf8'))
    expect(s).toContain('decidirGrupo(')
    // la copia que queda sale siempre del módulo (`c.keep`: la decisión del grupo o la de sus gemelos); lo demás va sin ninguna
    expect([...s.matchAll(/\bkeep: ([\w.]+)/g)].map((m) => m[1]).filter((k) => k !== 'c.keep' && k !== 'null')).toEqual([])
  })
  it('Ordenar, sus cartas y el Inicio leen el estado de cada grupo del mismo lugar (`estadoDeGrupo`), sin deducirlo por su cuenta', () => {
    const armar = sinComentarios(fs.readFileSync(path.join('packages', 'core', 'revision-armar.ts'), 'utf8'))
    // lo que Ordenar suma sola viene marcado de la lectura al día, que lo saca de `estadoDeGrupo` (también lo que la persona ya eligió)
    expect(armar).toContain('if (!g.sola) continue')
    // qué va y por cuál lo arma un solo lugar (repetidos-mirar.ts), que le pregunta a la política qué se suma sola; la pantalla lo lee, no lo deduce
    const mirar = sinComentarios(fs.readFileSync(path.join('packages', 'core', 'repetidos-mirar.ts'), 'utf8'))
    for (const usa of ["g.van.some((v) => v.ya === 'sola') ? { ...g, sola: true", 'sumaSola({ ...g, keep: v.por })', 'solas && !sumaSola(g)']) expect(mirar).toContain(usa)
    expect(sinComentarios(fs.readFileSync(path.join('packages', 'core', 'repetidos-guardados.ts'), 'utf8'))).toContain('mirarGrupos(entradas, contexto(')
    const quienVa = ['packages', 'apps'].flatMap(archivos).filter((f) => /\b(sumaSola|estados|mirarGrupos)\(/.test(sinComentarios(fs.readFileSync(f, 'utf8'))))
    expect(quienVa.sort()).toEqual(['packages/core/repetidos-dicho.ts', 'packages/core/repetidos-guardados.ts', 'packages/core/repetidos-mirar.ts'])
    expect(armar).toContain("parPendiente = (g: GrupoAlDia) => estadoDeGrupo(g) === 'decidir'")
    expect(sinComentarios(fs.readFileSync(path.join('packages', 'core', 'repetidos-cuenta.ts'), 'utf8'))).toContain('estadoDeGrupo(g)')
    // el Inicio, Espacio y la foto del mes, con la misma cuenta
    for (const a of ['estado-grupos.ts', 'space.ts', 'foto-mensual.ts']) expect(sinComentarios(fs.readFileSync(path.join('packages', 'core', a), 'utf8'))).toContain('cuentaRepetidos(')
    // ninguno mira el nivel del grupo para decidir: eso es de la política
    for (const a of ['revision-armar.ts', 'repetidos-guardados.ts', 'repetidos-dicho.ts', 'repetidos-mirar.ts', 'estado-grupos.ts', 'revision.ts', 'repetidos-cuenta.ts', 'space.ts', 'foto-mensual.ts']) expect(sinComentarios(fs.readFileSync(path.join('packages', 'core', a), 'utf8'))).not.toMatch(/level [!=]== '(exact|quality|probable)'/)
  })
  it('qué se tilda sola está en un solo punto: la tabla de core/identidad/politica.ts', () => {
    const usan = ['packages', 'apps'].flatMap(archivos).filter((f) => /\bTILDA_SOLA\b/.test(sinComentarios(fs.readFileSync(f, 'utf8'))))
    expect(usan.sort()).toEqual(['packages/core/identidad/grupo.ts', 'packages/core/identidad/politica.ts'])
    const p = sinComentarios(fs.readFileSync(path.join('packages', 'core', 'identidad', 'politica.ts'), 'utf8'))
    // lo que no es idéntico no lo suma Ordenar sola (F1); cambiarlo es una decisión del dueño, no un descuido
    expect(p).toMatch(/igual: \{ duplicados: (true|false), ordenar: false \}/)
  })
})
