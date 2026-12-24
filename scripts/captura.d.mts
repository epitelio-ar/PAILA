// Tipos de captura.mjs (una captura de una pantalla de PAILA o NAPIA; varias en una apertura: captura-varias.ts).
export interface OpcionesCaptura { pantalla?: string | null; salida?: string; cabina?: boolean; tamano?: string; js?: string; espera?: number; datos?: string | null; napia?: boolean; argumentos?: string[]; escribir?: boolean; limite?: number; escala?: number }
/** Los argumentos de la línea de comandos (`args`: los de `--arg`; `guion`: el archivo con los pasos de varias fotos). */
export declare function leerArgs(argv: string[]): Omit<OpcionesCaptura, 'salida'> & { salida: string | null; espera: number; args?: string[]; guion?: string }
export declare const slug: (s: string) => string
/** Falla si los datos son los de verdad, o si se pide escribir sin decir sobre qué datos. */
export declare function revisarFrenos(o: { datos?: string | null; escribir?: boolean }): void
export declare function ambienteCaptura(o: { raiz: string; datos: string; napia?: boolean }): Record<string, string>
export declare function ambienteDeUnaFoto(o: OpcionesCaptura, d: { raiz: string; datos: string; salida: string }): Record<string, string | undefined>
export declare function copiaDeLaBase(carpeta?: string): string
export declare function guion(o: { pantalla?: string | null; cabina?: boolean; js?: string; estricto?: boolean }): string
export declare function capturar(o: OpcionesCaptura): string
