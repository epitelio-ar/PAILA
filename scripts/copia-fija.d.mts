// Tipos de copia-fija.mjs (la foto fija de un commit para verificar o unir).
export interface Foto { dir: string; sha: string; ms: number; enlaces: number }
export declare const carpetaFotos: () => string
export declare function raizModulos(desde: string): string | null
export declare function sinCommitear(repo: string): string[]
export declare function enlazarModulos(origen: string, destino: string): number
export declare function enlazarRecursos(origenes: string[], destino: string): number
export declare function soltarEnlaces(dir: string): void
export declare function sacarCopia(dir: string, repo: string): void
export declare function limpiarViejas(repo: string): number
export declare function crearCopia(opts: { repo: string; ref?: string; conCambios?: boolean; carpeta?: string }): Foto
