/**
 * Carga de la cartera (clientes y vehículos) desde un Excel: reglas puras, sin base de datos.
 * Sirve para la plantilla del sistema y para la hoja "Clientes y vehículos" del Excel de verificación.
 */
import { normalizarNombre, placaCompacta, placaValida } from './importacion';
import { normalizarPlaca } from './placa';

/** Fila tal como viene del Excel (todo texto o número suelto). */
export interface FilaCartera {
  fila: number;
  nombre?: unknown;
  cedulaRuc?: unknown;
  telefono?: unknown;
  email?: unknown;
  direccion?: unknown;
  placa?: unknown;
  marca?: unknown;
  modelo?: unknown;
  anio?: unknown;
  color?: unknown;
  cilindraje?: unknown;
  km?: unknown;
  /** Columna ESTADO del Excel de verificación (si existe, solo entra "Verificado" o "Corregido"). */
  estado?: unknown;
}

export interface ClienteCartera {
  /** Clave para unir filas del mismo cliente: cédula, o el nombre normalizado. */
  clave: string;
  nombre: string;
  cedulaRuc: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  filas: number[];
}

export interface VehiculoCartera {
  placa: string;
  clienteClave: string;
  marca: string | null;
  modelo: string | null;
  anio: number | null;
  color: string | null;
  cilindraje: string | null;
  kmActual: number | null;
  filas: number[];
}

export interface AvisoCartera {
  fila: number;
  tipo: 'OMITIDA' | 'ERROR' | 'AVISO';
  texto: string;
}

const texto = (v: unknown): string | null => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s === '' ? null : s;
};

/** "984410000" → "0984410000" (Excel pierde el 0 inicial). Otros formatos se dejan tal cual. */
export function limpiarTelefono(v: unknown): string | null {
  const s = texto(v);
  if (!s) return null;
  const digitos = s.replace(/\D/g, '');
  if (/^9\d{8}$/.test(digitos)) return `0${digitos}`;
  if (/^0\d{8,9}$/.test(digitos)) return digitos;
  return s;
}

/** Placa a como se guarda ("PBA-1234"). Las de 3 números de antes se completan con 0 (PBA-123 → PBA-0123). */
export function limpiarPlaca(v: unknown): { placa: string | null; valida: boolean } {
  let p = placaCompacta(v);
  if (!p) return { placa: null, valida: false };
  if (/^[A-Z]{3}\d{3}$/.test(p)) p = `${p.slice(0, 3)}0${p.slice(3)}`;
  return { placa: normalizarPlaca(p), valida: placaValida(p) };
}

const MINUSCULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e']);
/** Nombre para guardar, conservando tildes y ñ: "SR. JOSÉ DE LA TORRE" → "José de la Torre". */
export function nombreParaGuardar(v: unknown): string {
  let s = (texto(v) ?? '').replace(/^(sr|sra|srta|sres|ing|dr|dra|lcdo|lcda)\.?\s+/i, '');
  if (s === s.toUpperCase() || s === s.toLowerCase()) {
    s = s
      .toLowerCase()
      .split(' ')
      .map((p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
      .join(' ');
  }
  return s;
}

const numero = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && String(v ?? '').trim() !== '' ? n : null;
};

/** Agrupa las filas del Excel en clientes y vehículos, con avisos por fila. */
export function prepararCartera(filas: FilaCartera[], conEstado: boolean) {
  const avisos: AvisoCartera[] = [];
  const clientes = new Map<string, ClienteCartera>();
  const vehiculos = new Map<string, VehiculoCartera>();
  const placaDuplicada = new Set<string>();

  for (const f of filas) {
    if (conEstado) {
      const estado = normalizarNombre(f.estado);
      if (estado !== 'VERIFICADO' && estado !== 'CORREGIDO') {
        avisos.push({ fila: f.fila, tipo: 'OMITIDA', texto: `No está verificada (${texto(f.estado) ?? 'sin estado'})` });
        continue;
      }
    }
    const nombreNorm = normalizarNombre(f.nombre);
    if (nombreNorm.length < 2) {
      avisos.push({ fila: f.fila, tipo: 'ERROR', texto: 'Falta el nombre del cliente' });
      continue;
    }
    const cedula = texto(f.cedulaRuc)?.replace(/\D/g, '') || null;
    const cedulaValida = cedula && /^\d{10}(\d{3})?$/.test(cedula) ? cedula : null;
    if (cedula && !cedulaValida) avisos.push({ fila: f.fila, tipo: 'AVISO', texto: `Cédula/RUC "${texto(f.cedulaRuc)}" no tiene 10 o 13 dígitos: no se carga` });

    // Mismo cliente: misma cédula, o (sin cédula) mismo nombre.
    const existente = [...clientes.values()].find((c) => (cedulaValida && c.cedulaRuc === cedulaValida) || normalizarNombre(c.nombre) === nombreNorm);
    const clave = existente?.clave ?? cedulaValida ?? nombreNorm;
    const c: ClienteCartera = existente ?? {
      clave,
      nombre: nombreParaGuardar(f.nombre),
      cedulaRuc: null,
      telefono: null,
      email: null,
      direccion: null,
      filas: [],
    };
    c.cedulaRuc ??= cedulaValida;
    c.telefono ??= limpiarTelefono(f.telefono);
    const email = texto(f.email);
    if (email && /^\S+@\S+\.\S+$/.test(email)) c.email ??= email.toLowerCase();
    c.direccion ??= texto(f.direccion);
    c.filas.push(f.fila);
    clientes.set(clave, c);

    const { placa, valida } = limpiarPlaca(f.placa);
    if (!placa) {
      if (texto(f.marca) || texto(f.modelo)) avisos.push({ fila: f.fila, tipo: 'AVISO', texto: 'Sin placa: se carga solo el cliente' });
      continue;
    }
    if (!valida) {
      avisos.push({ fila: f.fila, tipo: 'AVISO', texto: `Placa "${texto(f.placa)}" no es válida: se carga solo el cliente` });
      continue;
    }
    const anio = numero(f.anio);
    const km = numero(f.km);
    const previo = vehiculos.get(placa);
    if (previo && previo.clienteClave !== clave) {
      placaDuplicada.add(placa);
      avisos.push({ fila: f.fila, tipo: 'ERROR', texto: `La placa ${placa} aparece con dos clientes distintos: no se carga el vehículo` });
      continue;
    }
    const v: VehiculoCartera = previo ?? {
      placa,
      clienteClave: clave,
      marca: null,
      modelo: null,
      anio: null,
      color: null,
      cilindraje: null,
      kmActual: null,
      filas: [],
    };
    v.marca ??= texto(f.marca);
    v.modelo ??= texto(f.modelo);
    v.anio ??= anio && anio >= 1950 && anio <= 2100 ? Math.trunc(anio) : null;
    v.color ??= texto(f.color);
    v.cilindraje ??= texto(f.cilindraje);
    if (km && km >= 1 && km <= 1_500_000) v.kmActual = Math.max(v.kmActual ?? 0, Math.trunc(km));
    v.filas.push(f.fila);
    vehiculos.set(placa, v);
  }
  for (const p of placaDuplicada) vehiculos.delete(p);
  return { clientes: [...clientes.values()], vehiculos: [...vehiculos.values()], avisos };
}
