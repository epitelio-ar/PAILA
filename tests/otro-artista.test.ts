// Completar desde internet no usa una canción de OTRO artista que se llama igual (medición del 21/12,
// docs/pruebas/2026-12-21-identificar-temas/informe.md): por el sonido, «So Good» de Anfisa Letyago quedó con el disco y el año de la
// de Fade (1995), «Cashmere» de Hidden Empire con «Confessions» de Fransis Derelle, «Ethereal» de Fur Coat con «Rented Opinion» de
// Exium, «Summer» de Calvin Harris con 1995 y «Sign of the Times» de Harry Styles con el año original 1983. Un test por caso, con
// esos ejemplos armados a mano: la vara de artista (core/mismo-artista.ts), qué grabaciones de la huella se usan
// (core/sonido-mb.ts) y de dónde sale el año original (core/mb-resultado.ts). La búsqueda entera y lo guardado de antes, con una
// base: tests/otro-artista-guardadas.test.ts.
import { describe, expect, it } from 'vitest'
import { mismoArtista } from '@paila/core/mismo-artista'
import { esEsteTema } from '@paila/core/mb-pista'
import { resultadoDe, type MbRecording } from '@paila/core/mb-resultado'
import { idsDeSonido } from '@paila/core/sonido-mb'
import type { AcoustHit } from '@paila/core/online/sources'
import type { CreditPart } from '@paila/core/online/hits'

/** Una grabación de AcoustID: de quién (un nombre, o el crédito con sus uniones), cómo se llama y cuánto dura. */
const g = (id: string, de: string | CreditPart[], title: string, length: number | null) => ({ source: 'acoustid' as const, id, title, length, credit: typeof de === 'string' ? [{ name: de, join: '' }] : de })
const huella = (...recordings: ReturnType<typeof g>[]): AcoustHit[] => [{ score: 0.98, recordings }]

describe('¿es el mismo artista? (mismo-artista.ts)', () => {
  it('los ejemplos de la medición son de otro artista', () => {
    for (const [tema, otro] of [['Anfisa Letyago', 'Fade'], ['Hidden Empire', 'Fransis Derelle'], ['Fur Coat', 'Exium'], ['Calvin Harris', 'Lemonbabies'],
      ['Harry Styles', '8traC'], ['Harry Styles', 'The Belle Stars'], ['Trulalá', 'Los Tres Reyes'], ['Maluma', 'Enrique IglesiasMarco Antonio Solís'], ['Sia', 'Sam Tsui']])
      expect([tema, otro, mismoArtista(tema, otro)]).toEqual([tema, otro, false])
  })

  it('«feat.»: con o sin el invitado, y escrito de cualquier forma', () => {
    expect(mismoArtista('Shakira', 'Shakira feat. Maluma')).toBe(true)
    expect(mismoArtista('Shakira feat. Maluma', 'Shakira')).toBe(true)
    expect(mismoArtista('J Balvin ft. Farruko', 'J Balvin feat. Farruko')).toBe(true)
    expect(mismoArtista('J Balvin (feat. Farruko)', 'J Balvin')).toBe(true)
    expect(mismoArtista('Mark Ronson featuring Bruno Mars', 'Mark Ronson')).toBe(true)
    // la grabación a nombre del invitado solo: es uno de los artistas del tema
    expect(mismoArtista('Beyoncé feat. Jay-Z', 'Jay-Z')).toBe(true)
    expect(mismoArtista('Mark Ronson feat. Bruno Mars', 'Bruno Mars')).toBe(true)
  })

  it('compartir solo el invitado no alcanza (la parodia «Katy Desesperry feat. Nicki Minaj»)', () => {
    expect(mismoArtista('Katy Perry feat. Nicki Minaj', 'Katy Desesperry feat. Nicki Minaj')).toBe(false)
    expect(mismoArtista('Sia feat. Sean Paul', 'Hervé feat. Plastic Little')).toBe(false)
  })

  it('«A & B», «A, B» y «A x B»: alcanza con uno de los principales, en cualquier orden', () => {
    expect(mismoArtista('Duki & Khea', 'KHEA')).toBe(true)
    expect(mismoArtista('Duki, Khea', 'Duki & KHEA')).toBe(true)
    expect(mismoArtista('Bizarrap x Shakira', 'Shakira')).toBe(true)
    expect(mismoArtista('Dixon, Trikk & Tri/xon', 'Tri/xon')).toBe(true)
    expect(mismoArtista('Gloria Estefan & Miami Sound Machine', 'Miami Sound Machine')).toBe(true)
    expect(mismoArtista('Bruno Mars & Anderson .Paak & Silk Sonic', 'Silk Sonic')).toBe(true)
    expect(mismoArtista('Pitbull feat. Belinda', 'Belinda feat. Pitbull')).toBe(true)
    // un artista que lleva el «&» o la coma en el nombre es uno solo
    expect(mismoArtista('Simon & Garfunkel', 'Simon & Garfunkel')).toBe(true)
    expect(mismoArtista('Tyler, The Creator', 'Tyler, the Creator')).toBe(true)
    expect(mismoArtista('Chino y Nacho', 'Chino & Nacho')).toBe(true)
    expect(mismoArtista('Duki & Khea', 'Trueno & Nicki Nicole')).toBe(false)
  })

  it('acentos, mayúsculas, signos y el artículo no cambian al artista', () => {
    expect(mismoArtista('Mana', 'Maná')).toBe(true)
    expect(mismoArtista('RAGE AGAINST THE MACHINE', 'Rage Against the Machine')).toBe(true)
    expect(mismoArtista('Pointer Sisters', 'The Pointer Sisters')).toBe(true)
    expect(mismoArtista('Los Fabulosos Cadillacs', 'Fabulosos Cadillacs')).toBe(true)
    expect(mismoArtista('Kesha', 'Ke$ha')).toBe(true)
    expect(mismoArtista('Pink', 'P!nk')).toBe(true)
    expect(mismoArtista('Jay Z', 'JAY‐Z')).toBe(true)
    expect(mismoArtista('MILEY', 'Miley Cyrus')).toBe(true)
    expect(mismoArtista('Indio Solari', 'Indio Solari y los Fundamentalistas del Aire Acondicionado')).toBe(true)
  })

  it('el crédito pegado, como lo guarda Completar desde internet («ShakiraMaluma»)', () => {
    expect(mismoArtista('Shakira feat. Maluma', 'ShakiraMaluma')).toBe(true)
    expect(mismoArtista('Fergie feat. will.i.am', 'Fergiewill.i.am')).toBe(true)
    expect(mismoArtista('C.R.O', 'C.R.ODuki')).toBe(true)
    expect(mismoArtista('Daft Punk', 'Daft PunkJulian Casablancas')).toBe(true)
    expect(mismoArtista('Maluma', 'ShakiraMaluma')).toBe(true)
    expect(mismoArtista('Lady Gaga', 'ShakiraMaluma')).toBe(false)
  })

  it('varios artistas en el crédito de MusicBrainz: alcanza con que esté el del tema', () => {
    expect(mismoArtista('Fat Joe', 'Tito Nieves feat. Fat Joe & Miguel Play')).toBe(true)
    expect(mismoArtista('Ariana Grande feat. Iggy Azalea', 'Ariana GrandeIggy AzaleaJ Balvin')).toBe(true)
    expect(mismoArtista('Lit Killah', 'Lit Killah, Tiago PZK, María Becerra, Duki, Emilia, Rusherking, Big One & FMK')).toBe(true)
  })

  it('sin artista, o con uno de relleno, no se puede saber: no', () => {
    for (const vacio of ['', '  ', null, undefined, 'Unknown Artist', '[unknown]', 'Various Artists', 'Varios Artistas'])
      expect([vacio, mismoArtista(vacio, 'Fade'), mismoArtista('Fade', vacio), mismoArtista(vacio, vacio)]).toEqual([vacio, false, false, false])
  })

  it('un nombre adentro de otro vale solo con sus palabras enteras (revisión del 22/12)', () => {
    for (const [tema, otro] of [['Sia', 'Asia'], ['Ye', 'Yello'], ['Emilia', 'Emiliana Torrini'], ['Tini', 'Tinie Tempah'], ['Queen', 'Queens of the Stone Age'],
      ['Wos', 'Wossa'], ['Trueno', 'Truenos'], ['Jay-Z', 'Jay'], ['David Guetta & Sia', 'Asia'], ['Abba', 'ABBA-DJ']])
      expect([tema, otro, mismoArtista(tema, otro), mismoArtista(otro, tema)]).toEqual([tema, otro, false, false])
    for (const [tema, otro] of [['MILEY', 'Miley Cyrus'], ['Soulja Boy', "Soulja Boy Tell 'Em"], ['Dua Lipa/Calvin Harris', 'Calvin Harris'], ['Maroon 5', 'Maroon 5Cardi B'],
      ['Cardi B', 'Maroon 5Cardi B'], ['Lyke', 'MATHAMELyke'], ['Mathame', 'MATHAMELyke'], ['Sean Paul', 'SiaSean Paul']])
      expect([tema, otro, mismoArtista(tema, otro), mismoArtista(otro, tema)]).toEqual([tema, otro, true, true])
  })

  it('«Little Feat» es una banda: el «Feat» no la parte', () => {
    expect(mismoArtista('Little Feat', 'Little Richard')).toBe(false)
    expect(mismoArtista('Little Feat', 'Little Feat')).toBe(true)
    expect(mismoArtista('Little Feat feat. Bonnie Raitt', 'Little Feat')).toBe(true)
    expect(mismoArtista('Little Feat feat. Bonnie Raitt', 'Little Richard')).toBe(false)
    // seguido de «&» tampoco es un invitado: es otro artista al lado de la banda
    expect(mismoArtista('Little Feat & Bob Seger', 'Little Richard')).toBe(false)
    expect(mismoArtista('Little Feat & Bob Seger', 'Little Feat')).toBe(true)
    expect(mismoArtista('Lowell George feat. Little Feat', 'Little Feat')).toBe(true)
  })

  it('en el crédito pegado, un nombre que termina en «!», «.» o «?» no se come al que sigue (Miranda!, segunda revisión del 22/12)', () => {
    for (const [tema, pegado] of [['Miranda! feat. Lali', 'Miranda!Lali'], ['Miranda!', 'Miranda!Lali'], ['Miranda!', 'Miranda!Luck Ra'], ['Miranda', 'Miranda!Julieta Venegas'],
      ['Lali', 'Miranda!Lali'], ['Wham!', 'Wham!George Michael'], ['Boney M.', 'Boney M.Bobby Farrell'], ['R.E.M.', 'R.E.M.KRS‐One'], ['KRS-One', 'R.E.M.KRS‐One'],
      ['M.I.A.', 'M.I.A.Diplo'], ['Diplo', 'M.I.A.Diplo'], ['Run-D.M.C.', 'Run‐D.M.C.Aerosmith'], ['Aerosmith', 'Run‐D.M.C.Aerosmith'], ['Bours?', 'Bours?Otro Artista']])
      expect([tema, pegado, mismoArtista(tema, pegado)]).toEqual([tema, pegado, true])
    expect(mismoArtista('Miranda!', 'Miranda Lambert')).toBe(true) // límite: «Miranda» es una palabra entera de la otra
    expect(mismoArtista('Miranda!', 'Mirandas')).toBe(false)
  })

  it('lo que ya andaba sigue igual: signos que son letras, puntos, guiones y números adentro de un nombre', () => {
    for (const [a, b] of [['P!nk', 'Pink'], ['P!NK', 'Pink'], ['Pink', 'P!nkNate Ruess'], ['Ke$ha', 'Kesha'], ['Kesha', 'PitbullKe$ha'], ['will.i.am', 'Will I Am'], ['R.E.M.', 'REM'],
      ['AC/DC', 'ACDC'], ['blink‐182', 'Blink-182'], ['deadmau5', 'Deadmau5'], ['CeeLo Green', 'Ceelo Green'], ['2Pac', '2pac'], ['JAY‐Z', 'Jay-Z'], ['Jay Z', 'JAY‐ZAlicia Keys'],
      ['Panic! at the Disco', 'Panic! At The Disco'], ['N.W.A', 'N.W.ADr. Dre'], ['Kase.O', 'Ara MalikianKase.O'], ['C.R.O', 'C.R.ODuki']])
      expect([a, b, mismoArtista(a, b), mismoArtista(b, a)]).toEqual([a, b, true, true])
  })

  it('límites conocidos: una palabra entera de otro nombre sigue pasando, y un nombre en minúscula pegado a otro no se ve', () => {
    // no se persiguen: para llegar acá además tienen que llamarse igual el tema y sonar igual
    expect(mismoArtista('Rodrigo', 'Olivia Rodrigo')).toBe(true)
    expect(mismoArtista('ABBA', 'The Real ABBA Gold')).toBe(true)
    expect(mismoArtista('Led Zeppelin', 'They Play Led Zeppelin')).toBe(true)
    expect(mismoArtista('Tyler, the Creator', 'Bonnie Tyler')).toBe(true)
    // rechazo de más: en el crédito pegado no se sabe dónde termina "Fergie" (el que sigue empieza en minúscula), ni dónde se
    // parten dos nombres todos en mayúsculas; con los dos artistas en el tema sí coincide
    expect(mismoArtista('Fergie', 'Fergiewill.i.am')).toBe(false)
    expect(mismoArtista('Kaskade', 'Kaskadedeadmau5')).toBe(false)
    expect(mismoArtista('deadmau5', 'Kaskadedeadmau5')).toBe(false)
    expect(mismoArtista('TINI', 'TINILALI')).toBe(false)
    expect(mismoArtista('Fergie feat. will.i.am', 'Fergiewill.i.am')).toBe(true)
    expect(mismoArtista('TINI & LALI', 'TINILALI')).toBe(true)
  })

  it('alias: no hay lista; otro nombre del mismo artista da que no (límite conocido)', () => {
    // «Ye» pasaba solo por estar adentro de «Kanye»: se pierde ese alias antes que aceptar «Ye» en «Yello»
    expect(mismoArtista('Ye', 'Kanye West')).toBe(false)
    expect(mismoArtista('Kanye West', 'Ye')).toBe(false)
    expect(mismoArtista('Snoop Dogg', 'Snoop Doggy Dogg')).toBe(false)
    expect(mismoArtista('Puff Daddy', 'Diddy')).toBe(false)
    // escrito con otra letra tampoco: lo arregla Nombres oficiales, y con el nombre nuevo se vuelve a preguntar
    expect(mismoArtista('Led Zepelin', 'Led Zeppelin')).toBe(false)
    // una sola letra está adentro de cualquier nombre: solo vale si es todo el crédito
    expect(mismoArtista('M', 'Madonna')).toBe(false)
    expect(mismoArtista('Lenny Kravitz', 'K.')).toBe(false)
    expect(mismoArtista('M', 'M')).toBe(true)
  })

  it('la respuesta entera: mismo título y otro artista es otra canción', () => {
    expect(esEsteTema({ artist: 'Anfisa Letyago', title: 'So Good' }, { artist: 'Fade', title: 'So Good (original mix)' })).toBe('otro')
    expect(esEsteTema({ artist: 'Anfisa Letyago', title: 'So Good' }, { artist: 'Anfisa Letyago', title: 'So Good' })).toBe('igual')
    expect(esEsteTema({ artist: 'Maroon 5', title: 'Memories' }, { artist: 'Maroon 5Nipsey HussleYG', title: 'Memories (remix)' })).toBe('parecido')
    expect(esEsteTema({ artist: 'Anfisa Letyago', title: 'So Good' }, { artist: '', title: 'So Good' })).toBe('otro')
    expect(esEsteTema({ artist: 'Anfisa Letyago', title: 'So Good' }, null)).toBe('igual') // todavía no se preguntó
  })
})

describe('las grabaciones de la huella que se usan (sonido-mb.ts, idsDeSonido)', () => {
  it('«So Good» de Anfisa Letyago: la huella trae la de Fade (dura 347 s más): no se usa', () => {
    expect(idsDeSonido(huella(g('fade', 'Fade', 'So Good (original mix)', 713)), { artist: 'Anfisa Letyago', title: 'So Good', duration: 366 })).toEqual([])
  })

  it('«Aventurera» de Trulalá: la de Los Tres Reyes dura lo mismo; la descarta el artista, no la duración', () => {
    expect(idsDeSonido(huella(g('reyes', 'Los Tres Reyes', 'Aventurera', 228)), { artist: 'Trulalá', title: 'Aventurera', duration: 229 })).toEqual([])
  })

  it('«Cashmere» de Hidden Empire y «Ethereal» de Fur Coat (esta, sin duración en AcoustID)', () => {
    expect(idsDeSonido(huella(g('derelle', 'Fransis Derelle', 'Cashmere', 144)), { artist: 'Hidden Empire', title: 'Cashmere', duration: 454 })).toEqual([])
    expect(idsDeSonido(huella(g('exium', 'Exium', 'Ethereal', null)), { artist: 'Fur Coat', title: 'Ethereal', duration: 479 })).toEqual([])
  })

  it('«Sign of the Times» de Harry Styles: de las tres de la huella queda la suya', () => {
    const hits = huella(g('harry', 'Harry Styles', 'Sign of the Times', 340), g('belle', 'The Belle Stars', 'Sign of the Times (remixed extended 12″ version)', 337), g('8trac', '8traC', 'Sign of the Times', 345))
    expect(idsDeSonido(hits, { artist: 'Harry Styles', title: 'Sign of the Times', duration: 341 })).toEqual(['harry'])
  })

  it('las versiones de otros que duran igual iban primero y tapaban las del artista («Rolling in the Deep»)', () => {
    const hits = huella(g('c1', 'Vazquez Sounds', 'Rolling in the Deep', 228), g('c2', 'Boyce Avenue', 'Rolling in the Deep', 228), g('c3', 'Vitamin String Quartet', 'Rolling in the Deep', 228),
      g('a2', 'Adele', 'Rolling in the Deep', 226), g('a1', 'Adele', 'Rolling in the Deep', 228))
    expect(idsDeSonido(hits, { artist: 'Adele', title: 'Rolling in the Deep', duration: 228 })).toEqual(['a1', 'a2'])
  })

  it('del mismo artista pero dura otra cosa (más de 7 s): es otra versión y no se usa', () => {
    // el remix del archivo contra la grabación original, que dura 62 s menos
    expect(idsDeSonido(huella(g('vivo', 'Gustavo Cerati', 'Cosas imposibles', 327)), { artist: 'Gustavo Cerati', title: 'Cosas Imposibles (Digi & Gabo Remix)', duration: 389 })).toEqual([])
    // de tres remixes, el que dura como el archivo
    const hits = huella(g('affani', 'Energy 52', 'Café del Mar (Affani remix)', 503), g('corto', 'Energy 52', 'Cafe del Mar (Tale of Us Renaissance remix)', 507), g('este', 'Energy 52', 'Cafe del Mar (Tale of Us Renaissance remix)', 516))
    expect(idsDeSonido(hits, { artist: 'Energy 52', title: 'Café Del Mar (Tale Of Us Renaissance Remix)', duration: 516 })).toEqual(['este'])
    // justo en la vara: 7 s entra, 8 no
    const borde = huella(g('ocho', 'Queen', 'Bohemian Rhapsody', 362), g('siete', 'Queen', 'Bohemian Rhapsody', 361), g('igual', 'Queen', 'Bohemian Rhapsody', 354))
    expect(idsDeSonido(borde, { artist: 'Queen', title: 'Bohemian Rhapsody', duration: 354 })).toEqual(['igual', 'siete'])
  })

  it('la que no dice cuánto dura pasa (no se puede decir que dure otra cosa), después de las que sí', () => {
    const hits = huella(g('sin', 'YSY A', 'Tamo loco', null), g('con', 'YSY A', 'Tamo loco', 215))
    expect(idsDeSonido(hits, { artist: 'YSY A', title: 'Tamo Loco', duration: 216 })).toEqual(['con', 'sin'])
    expect(idsDeSonido(huella(g('sin', 'YSY A', 'Tamo loco', null)), { artist: 'YSY A', title: 'Tamo Loco', duration: 216 })).toEqual(['sin'])
  })

  it('«feat.», varios artistas y remixers en el título no hacen rechazar de más', () => {
    const credito: CreditPart[] = [{ name: 'Rihanna', join: ' feat. ' }, { name: 'Calvin Harris', join: '' }]
    const hits = huella(g('cover', 'Rain Paris', 'We Found Love', 215), g('suya', credito, 'We Found Love', 215), g('extendida', 'Calvin Harris', 'We Found Love (Calvin Harris extended mix)', null))
    expect(idsDeSonido(hits, { artist: 'Rihanna feat. Calvin Harris', title: 'We Found Love', duration: 215 })).toEqual(['suya', 'extendida'])
    expect(idsDeSonido(hits, { artist: 'Rihanna', title: 'We Found Love', duration: 215 })).toEqual(['suya'])
    // el remix sigue siendo del artista del tema: el remixer está en el título de los dos lados
    const remix = huella(g('remix', 'Monolink', 'Black Day (Adam Beyer remix)', 400), g('original', 'Monolink', 'Black Day', 337))
    expect(idsDeSonido(remix, { artist: 'Monolink', title: 'Black Day (Adam Beyer Remix)', duration: 401 })).toEqual(['remix'])
    // límite conocido: si la grabación está a nombre del remixer solo, no se reconoce (va por el nombre)
    expect(idsDeSonido(huella(g('remixer', 'Adam Beyer', 'Black Day (Adam Beyer remix)', 400)), { artist: 'Monolink', title: 'Black Day (Adam Beyer Remix)', duration: 401 })).toEqual([])
  })

  it('un tema sin artista (o con uno de relleno) no usa el sonido: no se puede saber de quién es', () => {
    const hits = huella(g('fade', 'Fade', 'So Good', 366))
    for (const artist of [null, '', 'Unknown Artist']) expect(idsDeSonido(hits, { artist, title: 'So Good', duration: 366 })).toEqual([])
  })

  it('lo de antes no cambia: si ninguna se llama como el tema van todas (es otra canción y no se propone nada), y sin tema, todas', () => {
    const hits = huella(g('n', 'Los Charros', 'No me dejes sin tu amor', 168))
    expect(idsDeSonido(hits, { artist: 'Trulalá', title: 'Sueño con amarte', duration: 169 })).toEqual(['n'])
    expect(idsDeSonido(hits)).toEqual(['n'])
  })
})

describe('el año original sale solo de grabaciones del artista de la elegida (mb-resultado.ts)', () => {
  const disco = (id: string, title: string, date: string) => ({ id, title, date, status: 'Official', 'release-group': { id: `g-${id}`, 'primary-type': 'Album' } })
  const rec = (id: string, artistas: string[], title: string, primera: string, releases: object[]): MbRecording =>
    ({ id, title, score: 100, 'first-release-date': primera, 'artist-credit': artistas.map((name) => ({ name, artist: { name } })), releases }) as MbRecording

  it('«Sign of the Times»: 2017 de Harry Styles, no 1983 de The Belle Stars', () => {
    const r = resultadoDe([rec('h', ['Harry Styles'], 'Sign of the Times', '2017-04-07', [disco('hs', 'Harry Styles', '2017-05-12')]), rec('b', ['The Belle Stars'], 'Sign of the Times', '1983-01-01', [])])
    expect(r).toMatchObject({ artist: 'Harry Styles', album: 'Harry Styles', year: '2017', anioOriginal: '2017' })
  })

  it('«Cheap Thrills» de Sia con Sean Paul: vale la de Sia sola (2015), no la de Hervé (2008)', () => {
    const r = resultadoDe([rec('s2', ['Sia', 'Sean Paul'], 'Cheap Thrills', '2016-02-11', [disco('tia', 'This Is Acting', '2016-10-21')]), rec('s1', ['Sia'], 'Cheap Thrills', '2015-12-17', []),
      rec('h', ['Hervé', 'Plastic Little'], 'Cheap Thrills', '2008-01-01', [])])
    expect(r).toMatchObject({ artist: 'SiaSean Paul', album: 'This Is Acting', anioOriginal: '2015' })
  })

  it('con varios artistas en el crédito se comparan separados, no pegados: «TINILALI» no se puede partir y «TINI & LALI» sí', () => {
    // la elegida está a nombre de las dos; la más vieja, de una sola: es la misma artista y su año cuenta
    const r = resultadoDe([rec('dos', ['TINI', 'LALI'], 'Cupido', '2023-02-16', [disco('c', 'Cupido', '2023-02-16')]), rec('una', ['TINI'], 'Cupido', '2022-11-10', [])])
    expect(r).toMatchObject({ artist: 'TINILALI', album: 'Cupido', year: '2023', anioOriginal: '2022' })
    // lo mismo con uno que empieza en minúscula
    const f = resultadoDe([rec('dos', ['Fergie', 'will.i.am'], 'Fergalicious', '2006-09-13', [disco('d', 'The Dutchess', '2006-09-13')]), rec('una', ['Fergie'], 'Fergalicious', '2005-01-01', []),
      rec('otro', ['Kidz Bop Kids'], 'Fergalicious', '2001-01-01', [])])
    expect(f).toMatchObject({ artist: 'Fergiewill.i.am', anioOriginal: '2005' })
  })

  it('las remasterizaciones del mismo artista siguen contando: vale la más vieja («Personal Jesus»)', () => {
    const r = resultadoDe([rec('r', ['Depeche Mode'], 'Personal Jesus', '2023-03-01', [disco('v', 'Violator', '1990-03-19')]), rec('o', ['Depeche Mode'], 'Personal Jesus', '1989-08-29', [])])
    expect(r.anioOriginal).toBe('1989')
  })
})
