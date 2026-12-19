import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type TipoMovimiento } from '@prisma/client';
import {
  costoPromedio,
  diferenciasConteo,
  diferenciasStock,
  estadoStock,
  margen,
  normalizarNombre,
  r2,
  type ItemConProducto,
} from '@taller/shared';
import { PrismaService } from '../prisma/prisma.service';
import type { CrearCompraDto, GuardarConteoDto, ListarProductosDto } from './bodega.dto';

type Tx = Prisma.TransactionClient;

interface Movimiento {
  productoId: number;
  /** Con signo: + entra a bodega, − sale. */
  cantidad: number;
  tipo: TipoMovimiento;
  costoUnitario?: number | Prisma.Decimal | null;
  ordenId?: number;
  compraId?: number;
  conteoId?: number;
  usuarioId?: number;
  nota?: string;
}

const n = (d: Prisma.Decimal | number | string | null | undefined) => (d == null ? 0 : Number(d));

/** Producto con su estado de stock y su margen (el margen y el valor se ocultan a quien no es dueño). */
function conEstado<T extends { stock: Prisma.Decimal; stockMinimo: Prisma.Decimal; precioVenta: Prisma.Decimal; costoPromedio: Prisma.Decimal }>(
  p: T,
) {
  return {
    ...p,
    estadoStock: estadoStock(n(p.stock), n(p.stockMinimo)),
    margen: margen(n(p.precioVenta), n(p.costoPromedio)),
    valorStock: r2(Math.max(n(p.stock), 0) * n(p.costoPromedio)),
  };
}

@Injectable()
export class BodegaService {
  constructor(private readonly prisma: PrismaService) {}

  /** ÚNICO lugar que cambia el stock: actualiza el producto y deja el movimiento en el kardex. */
  async moverStock(tx: Tx, m: Movimiento) {
    if (m.cantidad === 0) return;
    const p = await tx.producto.update({ where: { id: m.productoId }, data: { stock: { increment: m.cantidad } } });
    await tx.movimientoInventario.create({
      data: {
        productoId: m.productoId,
        tipo: m.tipo,
        cantidad: m.cantidad,
        costoUnitario: m.costoUnitario ?? p.costoPromedio,
        stockResultante: p.stock,
        ordenId: m.ordenId,
        compraId: m.compraId,
        conteoId: m.conteoId,
        usuarioId: m.usuarioId,
        nota: m.nota,
      },
    });
  }

  /**
   * Antes de guardar los ítems de una orden: comprueba que los repuestos de bodega existan y les pone el costo.
   * Los que ya estaban en la orden conservan su costo (la ganancia de esa orden no cambia con compras posteriores).
   * Los repuestos escritos a mano (sin productoId) pasan tal cual.
   */
  async prepararItemsOrden<T extends { productoId?: number | null }>(
    tx: Tx,
    items: T[],
    anteriores: { productoId: number | null; costoUnitario: Prisma.Decimal | null }[] = [],
  ): Promise<(T & { costoUnitario?: Prisma.Decimal | null })[]> {
    const ids = [...new Set(items.map((i) => i.productoId).filter((id): id is number => !!id))];
    if (!ids.length) return items;
    const productos = new Map((await tx.producto.findMany({ where: { id: { in: ids } } })).map((p) => [p.id, p]));
    const yaEstaban = new Map(anteriores.filter((a) => a.productoId).map((a) => [a.productoId!, a.costoUnitario]));
    return items.map((i) => {
      if (!i.productoId) return i;
      const p = productos.get(i.productoId);
      if (!p) throw new BadRequestException(`El repuesto de bodega #${i.productoId} no existe`);
      if (!p.activo && !yaEstaban.has(p.id)) throw new BadRequestException(`"${p.nombre}" está desactivado en bodega`);
      return { ...i, costoUnitario: yaEstaban.get(p.id) ?? p.costoPromedio };
    });
  }

  /** Mueve la bodega según cómo cambiaron los repuestos de una orden (crear: antes = []; anular: después = []). */
  async aplicarOrden(tx: Tx, orden: { id: number; numero: number }, antes: ItemConProducto[], despues: ItemConProducto[], usuarioId?: number) {
    for (const [productoId, cantidad] of diferenciasStock(antes, despues)) {
      await this.moverStock(tx, {
        productoId,
        cantidad,
        tipo: cantidad < 0 ? 'ORDEN' : 'DEVOLUCION_ORDEN',
        ordenId: orden.id,
        usuarioId,
        nota: `Orden ${orden.numero}`,
      });
    }
  }

  // ───────── Productos ─────────

  async listarProductos({ q, estado, todos, pagina, porPagina }: ListarProductosDto) {
    const texto = q?.trim();
    const where: Prisma.ProductoWhereInput = {
      ...(todos === 'true' ? {} : { activo: true }),
      ...(texto
        ? {
            OR: [
              { nombre: { contains: texto, mode: 'insensitive' } },
              { codigo: { contains: texto, mode: 'insensitive' } },
              { marca: { contains: texto, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    // La bodega de un taller tiene cientos de productos, no miles: se filtra por estado en memoria
    // (Prisma no compara dos columnas, stock ≤ stockMinimo, en el where).
    const todosLos = (await this.prisma.producto.findMany({ where, orderBy: { nombre: 'asc' } })).map(conEstado);
    const filtrados = todosLos.filter((p) =>
      estado === 'NEGATIVO' ? p.estadoStock === 'NEGATIVO' : estado === 'BAJO' ? p.estadoStock !== 'OK' : true,
    );
    return {
      total: filtrados.length,
      pagina,
      porPagina,
      datos: filtrados.slice((pagina - 1) * porPagina, pagina * porPagina),
    };
  }

  async obtenerProducto(id: number) {
    const p = await this.prisma.producto.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Repuesto no encontrado');
    return conEstado(p);
  }

  async kardex(id: number) {
    await this.obtenerProducto(id);
    return this.prisma.movimientoInventario.findMany({
      where: { productoId: id },
      include: {
        usuario: { select: { id: true, nombre: true } },
        orden: { select: { id: true, numero: true, vehiculo: { select: { placa: true } } } },
        compra: { select: { id: true, numeroFactura: true, proveedor: { select: { nombre: true } } } },
      },
      orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
      take: 300,
    });
  }

  // ───────── Compras ─────────

  async crearCompra(dto: CrearCompraDto, usuarioId: number) {
    if (!(await this.prisma.proveedor.findUnique({ where: { id: dto.proveedorId } }))) {
      throw new BadRequestException('Proveedor no encontrado');
    }
    const total = r2(dto.items.reduce((s, i) => s + i.cantidad * i.costoUnitario, 0));
    return this.prisma.$transaction(async (tx) => {
      const compra = await tx.compra.create({
        data: {
          proveedorId: dto.proveedorId,
          numeroFactura: dto.numeroFactura?.trim() || null,
          fecha: new Date(dto.fecha),
          notas: dto.notas,
          total,
          usuarioId,
          items: { create: dto.items },
        },
      });
      for (const i of dto.items) {
        const p = await tx.producto.findUnique({ where: { id: i.productoId } });
        if (!p) throw new BadRequestException(`El repuesto #${i.productoId} no existe`);
        await tx.producto.update({
          where: { id: p.id },
          data: { costoPromedio: costoPromedio(n(p.stock), n(p.costoPromedio), i.cantidad, i.costoUnitario) },
        });
        await this.moverStock(tx, {
          productoId: p.id,
          cantidad: i.cantidad,
          tipo: 'COMPRA',
          costoUnitario: i.costoUnitario,
          compraId: compra.id,
          usuarioId,
          nota: dto.numeroFactura ? `Factura ${dto.numeroFactura}` : undefined,
        });
      }
      return tx.compra.findUnique({ where: { id: compra.id }, include: this.incluirCompra });
    });
  }

  readonly incluirCompra = {
    proveedor: true,
    usuario: { select: { id: true, nombre: true } },
    items: { include: { producto: { select: { id: true, nombre: true, codigo: true, unidad: true } } }, orderBy: { id: 'asc' } },
  } satisfies Prisma.CompraInclude;

  /** Anula una compra mal registrada: sus cantidades salen de bodega. El costo promedio no se recalcula hacia atrás. */
  async anularCompra(id: number, usuarioId: number) {
    const compra = await this.prisma.compra.findUnique({ where: { id }, include: { items: true } });
    if (!compra) throw new NotFoundException('Compra no encontrada');
    if (compra.anulada) throw new BadRequestException('La compra ya está anulada');
    return this.prisma.$transaction(async (tx) => {
      for (const i of compra.items) {
        await this.moverStock(tx, {
          productoId: i.productoId,
          cantidad: -n(i.cantidad),
          tipo: 'ANULA_COMPRA',
          costoUnitario: i.costoUnitario,
          compraId: id,
          usuarioId,
          nota: 'Compra anulada',
        });
      }
      return tx.compra.update({ where: { id }, data: { anulada: true }, include: this.incluirCompra });
    });
  }

  // ───────── Inventario físico ─────────

  readonly incluirConteo = {
    usuario: { select: { id: true, nombre: true } },
    items: {
      include: { producto: { select: { id: true, nombre: true, codigo: true, unidad: true, ubicacion: true, stock: true } } },
      orderBy: { producto: { nombre: 'asc' } },
    },
  } satisfies Prisma.ConteoInventarioInclude;

  /** Nuevo conteo: una fila por cada repuesto activo, con lo que dice el sistema y "contado" vacío. */
  async crearConteo(usuarioId: number) {
    if (await this.prisma.conteoInventario.findFirst({ where: { estado: 'BORRADOR' } })) {
      throw new BadRequestException('Ya hay un inventario en borrador: termínelo o descártelo antes de empezar otro');
    }
    const productos = await this.prisma.producto.findMany({ where: { activo: true } });
    return this.prisma.conteoInventario.create({
      data: {
        usuarioId,
        items: { create: productos.map((p) => ({ productoId: p.id, stockSistema: p.stock, contado: null })) },
      },
      include: this.incluirConteo,
    });
  }

  async obtenerConteo(id: number) {
    const c = await this.prisma.conteoInventario.findUnique({ where: { id }, include: this.incluirConteo });
    if (!c) throw new NotFoundException('Inventario no encontrado');
    return c;
  }

  /** Guarda lo contado (borrador). Agrega al conteo los repuestos creados después de empezarlo. */
  async guardarConteo(id: number, dto: GuardarConteoDto) {
    const c = await this.obtenerConteo(id);
    if (c.estado !== 'BORRADOR') throw new BadRequestException('Este inventario ya fue aplicado');
    return this.prisma.$transaction(async (tx) => {
      for (const i of dto.items) {
        const p = await tx.producto.findUnique({ where: { id: i.productoId } });
        if (!p) continue;
        await tx.conteoItem.upsert({
          where: { conteoId_productoId: { conteoId: id, productoId: i.productoId } },
          update: { contado: i.contado },
          create: { conteoId: id, productoId: i.productoId, stockSistema: p.stock, contado: i.contado },
        });
      }
      return tx.conteoInventario.update({ where: { id }, data: { nota: dto.nota }, include: this.incluirConteo });
    });
  }

  /**
   * Aplica el inventario: la diferencia se calcula contra el stock de ESTE momento (por si entre el borrador
   * y el conteo se usaron repuestos en órdenes) y queda como movimiento AJUSTE en el kardex.
   */
  async aplicarConteo(id: number, usuarioId: number) {
    const c = await this.obtenerConteo(id);
    if (c.estado !== 'BORRADOR') throw new BadRequestException('Este inventario ya fue aplicado');
    return this.prisma.$transaction(async (tx) => {
      const actuales = new Map(
        (await tx.producto.findMany({ where: { id: { in: c.items.map((i) => i.productoId) } } })).map((p) => [p.id, p.stock]),
      );
      for (const i of c.items) {
        await tx.conteoItem.update({ where: { id: i.id }, data: { stockSistema: actuales.get(i.productoId) ?? i.stockSistema } });
      }
      const ajustes = diferenciasConteo(
        c.items.map((i) => ({
          productoId: i.productoId,
          stockSistema: n(actuales.get(i.productoId) ?? i.stockSistema),
          contado: i.contado == null ? null : n(i.contado),
        })),
      );
      for (const a of ajustes) {
        await this.moverStock(tx, {
          productoId: a.productoId,
          cantidad: a.diferencia,
          tipo: 'AJUSTE',
          conteoId: id,
          usuarioId,
          nota: `Inventario físico #${id}`,
        });
      }
      return tx.conteoInventario.update({
        where: { id },
        data: { estado: 'APLICADO', aplicadoEn: new Date() },
        include: this.incluirConteo,
      });
    });
  }

  async descartarConteo(id: number) {
    const c = await this.obtenerConteo(id);
    if (c.estado !== 'BORRADOR') throw new BadRequestException('Un inventario aplicado no se puede descartar');
    await this.prisma.conteoInventario.delete({ where: { id } });
    return { ok: true };
  }

  // ───────── Para el dueño ─────────

  /** Valor de la bodega, alertas y ganancia por repuestos de bodega en un rango de fechas de orden. */
  async resumen(desde?: string, hasta?: string) {
    const productos = (await this.prisma.producto.findMany({ where: { activo: true } })).map(conEstado);
    const items = await this.prisma.ordenItem.findMany({
      where: {
        productoId: { not: null },
        orden: {
          estado: { not: 'ANULADA' },
          fecha: { ...(desde ? { gte: new Date(desde) } : {}), ...(hasta ? { lte: new Date(hasta) } : {}) },
        },
      },
      select: { cantidad: true, precioUnitario: true, costoUnitario: true },
    });
    const venta = r2(items.reduce((s, i) => s + n(i.cantidad) * n(i.precioUnitario), 0));
    const costo = r2(items.reduce((s, i) => s + n(i.cantidad) * n(i.costoUnitario), 0));
    return {
      productos: productos.length,
      valorStock: r2(productos.reduce((s, p) => s + p.valorStock, 0)),
      bajoMinimo: productos.filter((p) => p.estadoStock === 'BAJO' || p.estadoStock === 'AGOTADO').length,
      negativos: productos.filter((p) => p.estadoStock === 'NEGATIVO').length,
      ventaRepuestos: venta,
      costoRepuestos: costo,
      gananciaRepuestos: r2(venta - costo),
    };
  }

  /**
   * Transición: repuestos que se siguen escribiendo a mano en las órdenes, agrupados por nombre,
   * para que el dueño decida cuáles conviene tener en bodega.
   */
  async repuestosLibres() {
    const [items, productos] = await Promise.all([
      this.prisma.ordenItem.findMany({
        where: { tipo: 'REPUESTO', productoId: null, orden: { estado: { not: 'ANULADA' } } },
        select: { descripcion: true, cantidad: true, precioUnitario: true, orden: { select: { fecha: true } } },
      }),
      this.prisma.producto.findMany({ select: { nombre: true } }),
    ]);
    const yaEnBodega = new Set(productos.map((p) => normalizarNombre(p.nombre)));
    const grupos = new Map<string, { escrituras: Map<string, number>; veces: number; cantidad: number; precios: number[]; ultima: Date }>();
    for (const i of items) {
      const clave = normalizarNombre(i.descripcion);
      if (!clave || yaEnBodega.has(clave)) continue;
      const g = grupos.get(clave) ?? { escrituras: new Map(), veces: 0, cantidad: 0, precios: [] as number[], ultima: i.orden.fecha };
      g.escrituras.set(i.descripcion.trim(), (g.escrituras.get(i.descripcion.trim()) ?? 0) + 1);
      g.veces++;
      g.cantidad += n(i.cantidad);
      if (n(i.precioUnitario) > 0) g.precios.push(n(i.precioUnitario));
      if (i.orden.fecha > g.ultima) g.ultima = i.orden.fecha;
      grupos.set(clave, g);
    }
    return [...grupos.values()]
      .map((g) => ({
        descripcion: [...g.escrituras].sort((a, b) => b[1] - a[1])[0][0],
        veces: g.veces,
        cantidad: r2(g.cantidad),
        precioPromedio: g.precios.length ? r2(g.precios.reduce((s, p) => s + p, 0) / g.precios.length) : null,
        ultimaVez: g.ultima,
      }))
      .sort((a, b) => b.veces - a.veces || b.ultimaVez.getTime() - a.ultimaVez.getTime())
      .slice(0, 50);
  }
}
