// El año de un tema, leído igual en todos los caminos: las cuatro primeras letras de la fecha, sin los espacios de adelante. «2014-06-17»,
// «20140617» (YouTube) y « 2014» son 2014. Si el escaneo y quien escribe los tags no leen lo mismo, guardar otro dato se niega. Lo usan
// core/probe.ts, core/bloques-tags.ts y core/taglib-anio.ts. Tests: tests/anio.test.ts.
export const anioDeFecha = (s: string | null | undefined): string => (s ?? '').trim().slice(0, 4).trim()
