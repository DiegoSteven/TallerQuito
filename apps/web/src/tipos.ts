import type { ChecklistRecepcion, MarcaDanio, TrazosFirma } from '@taller/shared';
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
  /** Lo que el vehículo necesita y no se hizo en esta orden (hechoEn null = sigue pendiente). */
  pendientes: { id: number; descripcion: string; hechoEn: string | null; hechoPor: { nombre: string } | null }[];
  descuento: string;
  /** null = todavía no se pregunta, "0" = sin IVA. */
  ivaPorcentaje: string | null;
  iva: string;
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
  actualizadoEn: string;
  /** Firma vigente del cliente en pantalla: ninguna o una. */
  firmas: { id: number; nombre: string; cedulaRuc: string | null; trazos: TrazosFirma; firmadaEn: string; tomadaPor: { nombre: string } | null }[];
  fotos: { id: number; creadoEn: string; subidaPorId: number | null; subidaPor: { nombre: string } | null }[];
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

/** Número escrito a mano, con punto o con coma decimal ("12,50"). Vacío = 0; si no es un número, NaN. */
export const aNumero = (v: string) => Number(v.trim().replace(',', '.'));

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

/** Celular o tablet que puede compartir archivos (iPhone, Android): ahí el PDF se comparte o guarda en vez de abrirse en una pestaña. */
const compartePdf = () =>
  typeof navigator.canShare === 'function' &&
  window.matchMedia('(pointer: coarse)').matches &&
  navigator.canShare({ files: [new File([''], 'a.pdf', { type: 'application/pdf' })] });

/** Pestaña para el PDF, abierta en el mismo clic (si se abre después de esperar, el navegador la bloquea). En celular no hace falta. */
export const pestanaParaPdf = (): Window | null => (compartePdf() ? null : window.open('', '_blank'));

/** Ventanita con los botones Compartir / Ver: el clic nuevo permite abrir el menú de compartir del teléfono. */
function ofrecerPdf(archivo: File, url: string) {
  const fondo = document.createElement('div');
  fondo.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.6);display:flex;align-items:flex-end;justify-content:center;padding:16px';
  fondo.innerHTML = `<div style="background:#fff;border-radius:16px;padding:20px;width:100%;max-width:420px;font-family:inherit;box-shadow:0 10px 30px rgba(0,0,0,.3)">
    <p style="font-weight:700;font-size:17px;margin:0 0 4px;color:#0f172a">PDF listo</p>
    <p style="font-size:14px;margin:0 0 16px;color:#64748b;word-break:break-all"></p>
    <button data-a="compartir" style="display:block;width:100%;padding:14px;border:0;border-radius:12px;background:#C8102E;color:#fff;font-weight:700;font-size:16px;margin-bottom:10px">Compartir / Guardar / Imprimir</button>
    <button data-a="ver" style="display:block;width:100%;padding:14px;border:1px solid #cbd5e1;border-radius:12px;background:#fff;color:#0f172a;font-weight:600;font-size:16px;margin-bottom:10px">Ver</button>
    <button data-a="cerrar" style="display:block;width:100%;padding:10px;border:0;background:none;color:#64748b;font-size:15px">Cerrar</button>
  </div>`;
  fondo.querySelector('p + p')!.textContent = archivo.name;
  const cerrar = () => {
    fondo.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  fondo.addEventListener('click', (e) => {
    const accion = (e.target as HTMLElement).dataset.a ?? (e.target === fondo ? 'cerrar' : undefined);
    if (accion === 'compartir') navigator.share({ files: [archivo], title: archivo.name }).catch(() => undefined);
    if (accion === 'ver') window.open(url, '_blank');
    if (accion === 'cerrar') cerrar();
  });
  document.body.appendChild(fondo);
}

/**
 * Abre un PDF protegido por token. En computadora va a una pestaña nueva (para ver o imprimir);
 * en celular ofrece compartirlo (WhatsApp, Guardar en Archivos, Imprimir), porque un PDF en pestaña no se puede descargar ahí.
 */
export async function abrirPdf(ruta: string, ventana: Window | null = pestanaParaPdf()) {
  const res = await fetch(`/api${ruta}`, { headers: { Authorization: `Bearer ${token.get()}` } });
  if (!res.ok) {
    ventana?.close();
    alert('No se pudo generar el PDF');
    return;
  }
  const nombre = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? ruta.split('/').pop() ?? 'documento.pdf';
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  if (ventana) {
    ventana.location.href = url;
    return;
  }
  if (compartePdf()) return ofrecerPdf(new File([blob], nombre, { type: 'application/pdf' }), url);
  // El navegador bloqueó la pestaña: se descarga el PDF sin salir de la pantalla actual.
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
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
