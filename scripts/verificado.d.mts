// Tipos de verificado.mjs (lo que ya pasó la verificación, por árbol de git, para no repetirla).
export type Modo = 'completa' | 'rapida'
export interface Huellas { laboratorio: string; recursos: string; node: string; electron: string }
export interface Verificado { arbol: string; modo: Modo; huellas: Huellas; fecha: string; quien: string; foto: string; tests: number; resumen: string; ms: number }
export declare const VENCE: number
export declare function archivoVerificados(repo: string): string
export declare function arbolDe(repo: string, ref?: string): string
export declare function huellaLab(lab?: string): string
export declare function huellaRecursos(dir: string): string
export declare function huellas(dir: string, opts?: { lab?: string }): Huellas
export interface Clave { arbol: string; huellas: Huellas }
export declare function claveDe(dir: string, opts?: { lab?: string }): Clave | null
export declare function envClave(clave: Clave | null): Record<string, string>
export declare function claveDelEnv(env?: Record<string, string | undefined>): Clave | null
export declare function leerVerificados(archivo: string): Verificado[]
export declare function buscarVerificado(entradas: Verificado[], q: { arbol: string; modo: Modo; huellas: Huellas; ahora?: number; vence?: number }): Verificado | null
export declare function anotar(entradas: Verificado[], o: { bien: boolean; entrada: Verificado; ahora?: number; vence?: number }): Verificado[]
export declare function guardarVerificado(archivo: string, o: { bien: boolean; entrada: Verificado; ahora?: number }): void
export declare function avisoYaPaso(e: Verificado, ahora?: Date): string
