/** IVA vigente en Ecuador. Cada orden guarda el suyo: si cambia, las órdenes anteriores no se alteran. */
export const IVA_PORCENTAJE = 15;

export interface LineaValor {
  cantidad: number;
  precioUnitario: number;
}

export interface TotalesOrden {
  subtotal: number;
  descuento: number;
  iva: number;
  total: number;
}

const centavos = (n: number) => Math.round(n * 100);

/**
 * Valores de la orden. Los precios van sin IVA; el descuento se resta antes de calcular el IVA.
 * `ivaPorcentaje`: null = todavía no se pregunta, 0 = sin IVA. En los dos casos no se suma nada.
 */
export function calcularTotales(items: LineaValor[], descuento = 0, ivaPorcentaje: number | null = null): TotalesOrden {
  // Se trabaja con enteros para no arrastrar errores de decimales.
  const subtotal = Math.round(items.reduce((s, i) => s + centavos(i.cantidad) * centavos(i.precioUnitario), 0) / 100);
  const desc = centavos(descuento);
  const base = subtotal - desc;
  const iva = Math.round((base * (ivaPorcentaje ?? 0)) / 100);
  return { subtotal: subtotal / 100, descuento: desc / 100, iva: iva / 100, total: (base + iva) / 100 };
}

/** Devuelve el error, o null si el descuento es válido para ese subtotal. */
export function validarDescuento(descuento: number, subtotal: number): string | null {
  if (!Number.isFinite(descuento) || descuento < 0) return 'El descuento no es válido';
  if (centavos(descuento) > centavos(subtotal)) {
    return `El descuento ($${descuento.toFixed(2)}) no puede ser mayor que el subtotal ($${subtotal.toFixed(2)})`;
  }
  return null;
}
