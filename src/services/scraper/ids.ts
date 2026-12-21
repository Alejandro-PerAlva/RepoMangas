/**
 * listadomanga.es identifica cada entidad con una URL tipo `/coleccion/naruto-edt-glenat-castellano-ww39g`.
 * El sufijo de 5 caracteres [a-z0-9] es el identificador real; la web acepta `/coleccion/x-<código>`.
 * Lo convertimos a un entero estable (base 36, < 36^5 = 60.466.176) para seguir usando ids numéricos en SQLite.
 */
export const CODE_LEN = 5;

export const codeToId = (code: string): number => parseInt(code.toLowerCase(), 36);

export const idToCode = (id: number): string => id.toString(36).padStart(CODE_LEN, '0');

/** Extrae el código de una URL o fragmento: `/coleccion/x-ww39g`, `?editorial=rba-9xn4a`, `/autor/x-gqumr/`. */
export function codeFrom(s: string | undefined | null): string | null {
  if (!s) return null;
  const all = [...s.matchAll(/-([a-z0-9]{5})(?=$|[?#/&])/gi)];
  return all.length ? all[all.length - 1][1].toLowerCase() : null;
}
