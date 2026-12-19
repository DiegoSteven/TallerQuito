import { CallHandler, ExecutionContext, Injectable, NestInterceptor, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import { map, type Observable } from 'rxjs';
import type { UsuarioSesion } from './decorators';

/** Datos de bodega que solo ve el dueño: costos y ganancia. */
const CAMPOS_COSTO = new Set(['costoPromedio', 'costoUnitario', 'margen', 'valorStock']);

export const MOSTRAR_COSTOS = 'mostrarCostos';
/**
 * Deja pasar los costos a cualquier rol en esa ruta. Se usa en Compras: quien registra
 * la factura del proveedor necesita escribir y ver lo que dice la factura.
 */
export const MostrarCostos = () => SetMetadata(MOSTRAR_COSTOS, true);

function quitarCostos(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(quitarCostos);
  if (valor === null || typeof valor !== 'object' || valor instanceof Date || Prisma.Decimal.isDecimal(valor)) return valor;
  if (Buffer.isBuffer(valor)) return valor;
  const limpio: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(valor)) if (!CAMPOS_COSTO.has(k)) limpio[k] = quitarCostos(v);
  return limpio;
}

/** Quita costos y márgenes de todas las respuestas cuando quien consulta no es el dueño. */
@Injectable()
export class OcultarCostosInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const usuario: UsuarioSesion | undefined = ctx.switchToHttp().getRequest().user;
    const permitido = this.reflector.getAllAndOverride<boolean>(MOSTRAR_COSTOS, [ctx.getHandler(), ctx.getClass()]);
    if (!usuario || usuario.rol === 'DUENO' || permitido) return next.handle();
    return next.handle().pipe(map(quitarCostos));
  }
}
