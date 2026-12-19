// Reglas de bodega (inventario de repuestos). Funciones puras: las usan la API y la web.
//
// En la etapa de transición conviven repuestos escritos a mano (sin producto) y repuestos de bodega.
// Solo los de bodega (con productoId) mueven stock.

/**
 * Interruptor de la bodega. Apagada: la API no publica las rutas de bodega, las órdenes no aceptan
 * repuestos de bodega y la web no muestra menú, pantallas ni buscador. Las tablas siguen en la base, vacías.
 * Para integrarla: poner en true (API y web leen este mismo valor).
 */
export const BODEGA_ACTIVA = false;

export type EstadoStock = 'NEGATIVO' | 'AGOTADO' | 'BAJO' | 'OK';

export const ETIQUETA_ESTADO_STOCK: Record<EstadoStock, string> = {
  NEGATIVO: 'En negativo',
  AGOTADO: 'Agotado',
  BAJO: 'Bajo el mínimo',
  OK: 'Con stock',
};

export const UNIDADES_PRODUCTO = ['unidad', 'galón', 'litro', 'juego', 'par', 'kit', 'metro'] as const;

/** Redondea a 2 decimales (cantidades y dinero se guardan así en la base). */
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function estadoStock(stock: number, minimo: number): EstadoStock {
  if (stock < 0) return 'NEGATIVO';
  if (stock === 0) return 'AGOTADO';
  if (minimo > 0 && stock <= minimo) return 'BAJO';
  return 'OK';
}

export interface ItemConProducto {
  productoId?: number | null;
  /** Número, texto o Decimal de Prisma (se convierte con Number). */
  cantidad: number | string | { toString(): string };
}

/**
 * Movimiento neto por producto entre los ítems de una orden antes y después de guardarla.
 * Cantidad negativa = sale de bodega; positiva = vuelve a bodega.
 * Crear una orden: antes = []. Anularla: después = [].
 */
export function diferenciasStock(antes: ItemConProducto[], despues: ItemConProducto[]): Map<number, number> {
  const usado = new Map<number, number>();
  for (const [lista, signo] of [
    [antes, 1],
    [despues, -1],
  ] as const) {
    for (const i of lista) {
      if (!i.productoId) continue;
      usado.set(i.productoId, (usado.get(i.productoId) ?? 0) + signo * Number(i.cantidad));
    }
  }
  const neto = new Map<number, number>();
  for (const [id, n] of usado) if (r2(n) !== 0) neto.set(id, r2(n));
  return neto;
}

/**
 * Costo promedio ponderado después de una compra.
 * Si no había stock (o estaba en negativo porque se usó antes de registrar la factura), el costo es el de la compra.
 */
export function costoPromedio(stock: number, costoActual: number, cantidadCompra: number, costoCompra: number): number {
  if (cantidadCompra <= 0) return r2(costoActual);
  if (stock <= 0) return r2(costoCompra);
  return r2((stock * costoActual + cantidadCompra * costoCompra) / (stock + cantidadCompra));
}

/** Ajustes de un inventario físico: solo los productos contados cuya cantidad no coincide con el sistema. */
export function diferenciasConteo(
  items: { productoId: number; stockSistema: number | string; contado: number | string | null }[],
): { productoId: number; diferencia: number }[] {
  return items
    .filter((i) => i.contado !== null && i.contado !== '')
    .map((i) => ({ productoId: i.productoId, diferencia: r2(Number(i.contado) - Number(i.stockSistema)) }))
    .filter((d) => d.diferencia !== 0);
}

/** Margen de ganancia en porcentaje sobre el precio de venta (null si no hay precio). */
export function margen(precioVenta: number, costo: number): number | null {
  if (!(precioVenta > 0)) return null;
  return r2(((precioVenta - costo) / precioVenta) * 100);
}
