import type { ChecklistRecepcion, MarcaDanio } from '@taller/shared';
import { token } from './api';

export { formatoNumeroOrden as formatoNumero } from '@taller/shared';

export interface Cliente {
  id: number;
  nombre: string;
  cedulaRuc: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
}

export interface Vehiculo {
  id: number;
  placa: string;
  marca: string | null;
  modelo: string | null;
  anio: number | null;
  color: string | null;
  cilindraje: string | null;
  vin: string | null;
  kmActual: number | null;
  clienteId: number;
  cliente: Cliente;
}

export type TipoItem = 'MANO_OBRA' | 'REPUESTO';
export type EstadoOrden = 'ABIERTA' | 'CERRADA' | 'ANULADA';

export interface ItemOrden {
  id?: number;
  tipoServicioId?: number | null;
  /** Repuesto de bodega (mueve stock). Null = escrito a mano. */
  productoId?: number | null;
  tipo: TipoItem;
  descripcion: string;
  cantidad: number | string;
  precioUnitario: number | string;
  /** Próximo cambio propio de este trabajo (null = el del catálogo). */
  intervaloKm?: number | null;
  intervaloMeses?: number | null;
  tipoServicio?: { id: number; nombre: string; intervaloKm: number | null; intervaloMeses: number | null } | null;
  producto?: { id: number; nombre: string; codigo: string | null; unidad: string; stock: string } | null;
  /** Solo lo recibe el dueño. */
  costoUnitario?: string | null;
}

export interface Orden {
  id: number;
  numero: number;
  fecha: string;
  kilometraje: number;
  estado: EstadoOrden;
  motivo: string | null;
  observaciones: string | null;
  total: string;
  fechaLlegada: string | null;
  fechaPedidoRepuestos: string | null;
  fechaLlegadaRepuestos: string | null;
  fechaEntrega: string | null;
  combustible: number | null;
  recepcion: ChecklistRecepcion | null;
  carroceria: 'AUTO' | 'CAMIONETA' | null;
  danios: MarcaDanio[] | null;
  vehiculo: Vehiculo;
  /** Quién trajo el carro en esta orden (puede no ser el dueño actual). */
  cliente: Cliente | null;
  items: ItemOrden[];
  creadoPor: { nombre: string } | null;
}

export interface TipoServicio {
  id: number;
  nombre: string;
  categoria: string | null;
  intervaloKm: number | null;
  intervaloMeses: number | null;
}

/** "158.300 km · may 2027" a partir de un próximo cambio. */
export function textoProximo(p: { km: number | null; fecha: Date | null }): string {
  return [p.km ? `${p.km.toLocaleString('es-EC')} km` : null, p.fecha ? p.fecha.toLocaleDateString('es-EC', { month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('.', '') : null]
    .filter(Boolean)
    .join(' · ');
}

// ─── Formatos ───
export const km = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('es-EC'));
export const dinero = (n: number | string) => `$${Number(n).toFixed(2)}`;
export const fechaCorta = (s: string) => new Date(s).toLocaleDateString('es-EC', { timeZone: 'UTC' });
export const fechaHora = (s: string | null) =>
  s ? new Date(s).toLocaleString('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '—';

/** ISO → valor de <input type="datetime-local"> en hora local. */
export function aInputFechaHora(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export const deInputFechaHora = (v: string) => (v ? new Date(v).toISOString() : null);

/**
 * Abre un PDF protegido por token en una pestaña nueva (para ver o imprimir).
 * La pestaña se abre antes de pedir el PDF; si se abre después de esperar, el navegador la bloquea.
 * Por eso se puede pasar una pestaña ya abierta en el clic.
 */
export async function abrirPdf(ruta: string, ventana: Window | null = window.open('', '_blank')) {
  const res = await fetch(`/api${ruta}`, { headers: { Authorization: `Bearer ${token.get()}` } });
  if (!res.ok) {
    ventana?.close();
    alert('No se pudo generar el PDF');
    return;
  }
  const url = URL.createObjectURL(await res.blob());
  if (ventana) {
    ventana.location.href = url;
    return;
  }
  // El navegador bloqueó la pestaña: se descarga el PDF sin salir de la pantalla actual.
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = ruta.split('/').pop() ?? 'documento.pdf';
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const ESTADOS_ORDEN: Record<EstadoOrden, { texto: string; clase: string }> = {
  ABIERTA: { texto: 'En el taller', clase: 'bg-amber-100 text-amber-800' },
  CERRADA: { texto: 'Entregada', clase: 'bg-green-100 text-green-700' },
  ANULADA: { texto: 'Anulada', clase: 'bg-gray-200 text-gray-600' },
};

// ───────── Bodega ─────────
export type EstadoStock = 'NEGATIVO' | 'AGOTADO' | 'BAJO' | 'OK';

export interface Producto {
  id: number;
  codigo: string | null;
  nombre: string;
  marca: string | null;
  categoria: string | null;
  unidad: string;
  precioVenta: string;
  stock: string;
  stockMinimo: string;
  ubicacion: string | null;
  activo: boolean;
  estadoStock: EstadoStock;
  /** Solo los recibe el dueño. */
  costoPromedio?: string;
  margen?: number | null;
  valorStock?: number;
}

export interface Proveedor {
  id: number;
  nombre: string;
  ruc: string | null;
  telefono: string | null;
  notas: string | null;
}

export const ESTADOS_STOCK: Record<EstadoStock, { texto: string; clase: string }> = {
  NEGATIVO: { texto: 'En negativo', clase: 'bg-red-100 text-red-800' },
  AGOTADO: { texto: 'Agotado', clase: 'bg-orange-100 text-orange-800' },
  BAJO: { texto: 'Comprar pronto', clase: 'bg-amber-100 text-amber-800' },
  OK: { texto: 'Con stock', clase: 'bg-emerald-100 text-emerald-800' },
};

/** Cantidad sin ceros de más: "2.00" → "2", "1.50" → "1.5". */
export const cantidad = (n: number | string | null | undefined) =>
  n == null ? '—' : Number(n).toLocaleString('es-EC', { maximumFractionDigits: 2 });
