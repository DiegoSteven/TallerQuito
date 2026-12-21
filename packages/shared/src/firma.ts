/**
 * Firma del cliente hecha con el dedo en la pantalla.
 * Se guarda como trazos (listas de puntos), no como imagen: pesa poco y se ve nítida en el PDF.
 */

/** Tamaño del lienzo donde se firma. Los puntos son enteros dentro de este rectángulo. */
export const LIENZO_FIRMA = { w: 600, h: 300 } as const;

const MAX_TRAZOS = 200;
const MAX_PUNTOS = 6000;
/** Un toque accidental no es una firma: hace falta al menos este largo de tinta. */
const TINTA_MINIMA = 80;

export type PuntoFirma = [number, number];
/** Cada trazo va desde que el dedo toca la pantalla hasta que se levanta. */
export type TrazosFirma = PuntoFirma[][];

export function largoFirma(trazos: TrazosFirma): number {
  let largo = 0;
  for (const t of trazos) for (let i = 1; i < t.length; i++) largo += Math.hypot(t[i][0] - t[i - 1][0], t[i][1] - t[i - 1][1]);
  return largo;
}

/** Revisa la firma recibida. Devuelve el error o null. */
export function validarFirma(trazos: unknown): string | null {
  if (!Array.isArray(trazos) || trazos.length === 0) return 'Falta la firma del cliente';
  if (trazos.length > MAX_TRAZOS) return 'La firma tiene demasiados trazos: bórrela y firme de nuevo';
  let puntos = 0;
  for (const t of trazos as unknown[]) {
    if (!Array.isArray(t) || t.length === 0) return 'Firma inválida';
    puntos += t.length;
    if (puntos > MAX_PUNTOS) return 'La firma es demasiado larga: bórrela y firme de nuevo';
    for (const p of t as unknown[]) {
      if (!Array.isArray(p) || p.length !== 2) return 'Firma inválida';
      const [x, y] = p as unknown[];
      if (!Number.isInteger(x) || !Number.isInteger(y)) return 'Firma inválida';
      if ((x as number) < 0 || (x as number) > LIENZO_FIRMA.w || (y as number) < 0 || (y as number) > LIENZO_FIRMA.h) return 'Firma fuera del recuadro';
    }
  }
  if (largoFirma(trazos as TrazosFirma) < TINTA_MINIMA) return 'La firma está muy corta: pida al cliente que firme de nuevo';
  return null;
}

/** Un trazo como atributo `d` de <path>. Un toque suelto (el punto de una "i") se dibuja como un punto. */
export function trazoFirma(puntos: PuntoFirma[]): string {
  const [[x, y], ...resto] = puntos;
  return `M${x} ${y}` + (resto.length ? resto.map(([a, b]) => `L${a} ${b}`).join('') : `L${x + 0.5} ${y}`);
}

/** La firma en SVG, recortada a lo dibujado para que se vea grande aunque se haya firmado en una esquina. */
export function svgFirma(trazos: TrazosFirma): string {
  const xs = trazos.flatMap((t) => t.map((p) => p[0]));
  const ys = trazos.flatMap((t) => t.map((p) => p[1]));
  const margen = 6;
  const x = Math.min(...xs) - margen;
  const y = Math.min(...ys) - margen;
  const w = Math.max(...xs) - x + margen;
  const h = Math.max(...ys) - y + margen;
  const paths = trazos.map((t) => `<path d="${trazoFirma(t)}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}"><g fill="none" stroke="#1e3a8a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`;
}
