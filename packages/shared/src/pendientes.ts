/**
 * Avisos al cliente por WhatsApp: trabajos que quedaron pendientes y mantenimientos que le tocan.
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

function mensaje({ cliente, vehiculo: v, trabajos }: DatosAviso, motivo: string): string {
  const carro = [v.marca, v.modelo].filter(Boolean).join(' ') || 'vehículo';
  return [
    `Hola ${cliente.trim()}, le saluda ${TALLER.nombreCorto}.`,
    `A su ${carro} (${v.placa}) ${motivo}:`,
    ...trabajos.map((t) => `• ${t}`),
    '',
    '¿Le agendamos un turno?',
    `Puede revisarlo aquí: ${enlaceConsulta(v.placa)}`,
  ].join('\n');
}

export const mensajePendientes = (d: DatosAviso) => mensaje(d, 'le quedó pendiente');
export const mensajeMantenimiento = (d: DatosAviso, pronto = false) =>
  mensaje(d, pronto ? 'pronto le toca el mantenimiento de' : 'ya le toca el mantenimiento de');
