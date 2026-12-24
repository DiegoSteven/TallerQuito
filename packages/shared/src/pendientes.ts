/**
 * Avisos al cliente por WhatsApp: trabajos que quedaron pendientes.
 * El sistema solo arma el enlace con el mensaje escrito; quien lo envía es una persona del taller.
 */
import { TALLER } from './taller';

/** Un trabajo pendiente es una línea corta, y una orden no lleva decenas de ellos. */
export const PENDIENTE_LARGO_MAX = 200;
export const PENDIENTES_MAX = 20;

/**
 * Celular ecuatoriano en el formato de wa.me: "099 539 6039" → "593995396039".
 * Si hay varios números ("022345678 / 0995396039") toma el primer celular. null = no hay ninguno.
 */
export function celularWhatsapp(telefono: string | null | undefined): string | null {
  for (const parte of (telefono ?? '').split(/[/,;|]|\s+[yo]\s+/i)) {
    const m = parte.replace(/\D/g, '').match(/^(?:593)?0?(9\d{8})$/);
    if (m) return `593${m[1]}`;
  }
  return null;
}

/** Enlace que abre el chat con el mensaje escrito. null = el teléfono no es un celular. */
export function enlaceWhatsapp(telefono: string | null | undefined, mensaje: string): string | null {
  const celular = celularWhatsapp(telefono);
  return celular && `https://wa.me/${celular}?text=${encodeURIComponent(mensaje)}`;
}

/** Página pública donde el cliente ve lo pendiente de su vehículo. */
export const enlaceConsulta = (placa: string) => `${TALLER.web}/?placa=${encodeURIComponent(placa)}#consulta-placa`;

export interface DatosAviso {
  cliente: string;
  vehiculo: { placa: string; marca?: string | null; modelo?: string | null };
  trabajos: string[];
}

export function mensajePendientes({ cliente, vehiculo: v, trabajos }: DatosAviso): string {
  const carro = [v.marca, v.modelo].filter(Boolean).join(' ') || 'vehículo';
  return [
    `Hola ${cliente.trim()}, le saluda ${TALLER.nombreCorto}.`,
    `A su ${carro} (${v.placa}) le quedó pendiente:`,
    ...trabajos.map((t) => `• ${t}`),
    '',
    '¿Le agendamos un turno?',
    `Puede revisarlo aquí: ${enlaceConsulta(v.placa)}`,
  ].join('\n');
}

export interface DatosMantenimiento extends Omit<DatosAviso, 'trabajos'> {
  servicio: string;
  /** false = todavía falta un poco ("pronto"). */
  leToca: boolean;
}

export function mensajeMantenimiento({ cliente, vehiculo: v, servicio, leToca }: DatosMantenimiento): string {
  const carro = [v.marca, v.modelo].filter(Boolean).join(' ') || 'vehículo';
  return [
    `Hola ${cliente.trim()}, le saluda ${TALLER.nombreCorto}.`,
    `A su ${carro} (${v.placa}) ${leToca ? 'ya le toca' : 'pronto le toca'}: ${servicio}.`,
    '',
    '¿Le agendamos un turno?',
    `Puede revisarlo aquí: ${enlaceConsulta(v.placa)}`,
  ].join('\n');
}

/** Algo nuevo por avisar a un cliente. */
export interface NovedadTaller {
  tipo: 'LE_TOCA' | 'PRONTO' | 'PENDIENTE';
  vehiculo: DatosAviso['vehiculo'];
  trabajo: string;
}

/** Líneas por grupo: el mensaje debe leerse de un vistazo y caber en el límite de Telegram (4096). */
const ALERTA_LINEAS_MAX = 5;

export interface NotificacionTaller {
  titulo: string;
  cuerpo: string;
  /** Página del sistema que se abre al tocarla. */
  url: string;
}

const TITULOS = { LE_TOCA: 'ya le toca', PRONTO: 'pronto le toca', PENDIENTE: 'quedó pendiente' } as const;

const tituloAlerta = (novedades: NovedadTaller[]) => {
  const carros = new Set(novedades.map((n) => n.vehiculo.placa)).size;
  return `${carros} ${carros === 1 ? 'vehículo' : 'vehículos'} por avisar`;
};

/** Versión corta para la notificación del navegador, que muestra pocas líneas y se puede ver con la pantalla bloqueada. */
export function notificacionTaller(novedades: NovedadTaller[]): NotificacionTaller {
  const orden = (['LE_TOCA', 'PENDIENTE', 'PRONTO'] as const).flatMap((tipo) => novedades.filter((n) => n.tipo === tipo));
  return {
    titulo: tituloAlerta(novedades),
    cuerpo: [
      ...orden.slice(0, 3).map((n) => `${n.vehiculo.placa} ${TITULOS[n.tipo]}: ${n.trabajo}`),
      ...(orden.length > 3 ? [`… y ${orden.length - 3} más`] : []),
    ].join('\n'),
    url: orden.some((n) => n.tipo !== 'PENDIENTE') ? '/recordatorios' : '/pendientes',
  };
}

/** Alerta interna para el taller. Sale a Telegram: no lleva nombres ni teléfonos de clientes. */
export function mensajeAlertaTaller(novedades: NovedadTaller[], app?: string): string {
  const grupo = (titulo: string, tipo: NovedadTaller['tipo'], ruta: string) => {
    const lista = novedades.filter((n) => n.tipo === tipo);
    if (!lista.length) return [];
    return [
      '',
      `${titulo} (${lista.length})`,
      ...lista.slice(0, ALERTA_LINEAS_MAX).map(({ vehiculo: v, trabajo }) => `• ${[v.placa, v.marca, v.modelo].filter(Boolean).join(' ')}: ${trabajo}`),
      ...(lista.length > ALERTA_LINEAS_MAX ? [`… y ${lista.length - ALERTA_LINEAS_MAX} más`] : []),
      ...(app ? [`${app}${ruta}`] : []),
    ];
  };
  return [
    `🔔 ${tituloAlerta(novedades)}`,
    ...grupo('🔴 Ya le toca', 'LE_TOCA', '/recordatorios'),
    ...grupo('🟡 Pronto le toca', 'PRONTO', '/recordatorios'),
    ...grupo('🔧 Quedó pendiente', 'PENDIENTE', '/pendientes'),
  ].join('\n');
}
