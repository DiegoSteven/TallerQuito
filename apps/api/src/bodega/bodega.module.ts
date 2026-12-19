import { Body, Controller, Get, Module, NotFoundException, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { BusquedaDto } from '../common/paginacion.dto';
import { Roles, UsuarioActual, type UsuarioSesion } from '../common/decorators';
import { MostrarCostos } from '../common/ocultar-costos.interceptor';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActualizarProductoDto,
  ActualizarProveedorDto,
  CrearCompraDto,
  CrearProductoDto,
  CrearProveedorDto,
  GuardarConteoDto,
  ListarProductosDto,
  RangoFechasDto,
} from './bodega.dto';
import { BodegaService } from './bodega.service';

const limpiarCodigo = <T extends { codigo?: string | null }>(dto: T) =>
  dto.codigo === undefined ? dto : { ...dto, codigo: dto.codigo?.trim() || null };

// Costos y márgenes: el interceptor global OcultarCostosInterceptor los quita para quien no es dueño.

@ApiTags('bodega')
@ApiBearerAuth()
@Controller('bodega/productos')
class ProductosController {
  constructor(
    private readonly bodega: BodegaService,
    private readonly prisma: PrismaService,
  ) {}

  /** Lista y busca repuestos (nombre, código o marca). `?estado=BAJO` = lo que hay que comprar. */
  @Get()
  listar(@Query() filtros: ListarProductosDto) {
    return this.bodega.listarProductos(filtros);
  }

  /** Para el dueño: valor de la bodega y ganancia por repuestos (`?desde=&hasta=` por fecha de orden). */
  @Roles('DUENO')
  @Get('resumen')
  resumen(@Query() { desde, hasta }: RangoFechasDto) {
    return this.bodega.resumen(desde, hasta);
  }

  /** Para el dueño: repuestos que se siguen escribiendo a mano en las órdenes (candidatos a bodega). */
  @Roles('DUENO')
  @Get('escritos-a-mano')
  escritosAMano() {
    return this.bodega.repuestosLibres();
  }

  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.bodega.obtenerProducto(id);
  }

  /** Kardex: entradas y salidas del repuesto, la más reciente primero. */
  @Get(':id/kardex')
  kardex(@Param('id', ParseIntPipe) id: number) {
    return this.bodega.kardex(id);
  }

  /** El stock no se escribe aquí: entra con compras o inventario físico y sale con las órdenes. */
  @Roles('DUENO', 'RECEPCION')
  @Post()
  crear(@Body() dto: CrearProductoDto) {
    return this.prisma.producto.create({ data: limpiarCodigo(dto) });
  }

  @Roles('DUENO', 'RECEPCION')
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() dto: ActualizarProductoDto) {
    return this.prisma.producto.update({ where: { id }, data: limpiarCodigo(dto) });
  }
}

@ApiTags('bodega')
@ApiBearerAuth()
@Controller('bodega/proveedores')
class ProveedoresController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  listar(@Query() { q }: BusquedaDto) {
    return this.prisma.proveedor.findMany({
      where: q ? { nombre: { contains: q, mode: 'insensitive' } } : {},
      orderBy: { nombre: 'asc' },
    });
  }

  @Roles('DUENO', 'RECEPCION')
  @Post()
  crear(@Body() dto: CrearProveedorDto) {
    return this.prisma.proveedor.create({ data: { ...dto, nombre: dto.nombre.trim() } });
  }

  @Roles('DUENO', 'RECEPCION')
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() dto: ActualizarProveedorDto) {
    return this.prisma.proveedor.update({ where: { id }, data: dto });
  }
}

/** Compras a proveedores. Quien registra la factura ve sus costos, por eso esta ruta no los oculta. */
@ApiTags('bodega')
@ApiBearerAuth()
@MostrarCostos()
@Roles('DUENO', 'RECEPCION')
@Controller('bodega/compras')
class ComprasController {
  constructor(
    private readonly bodega: BodegaService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async listar(@Query() { q, pagina, porPagina }: BusquedaDto) {
    const where: Prisma.CompraWhereInput = q
      ? { OR: [{ numeroFactura: { contains: q, mode: 'insensitive' } }, { proveedor: { nombre: { contains: q, mode: 'insensitive' } } }] }
      : {};
    const [total, datos] = await this.prisma.$transaction([
      this.prisma.compra.count({ where }),
      this.prisma.compra.findMany({
        where,
        include: { proveedor: { select: { id: true, nombre: true } }, _count: { select: { items: true } } },
        orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        skip: (pagina - 1) * porPagina,
        take: porPagina,
      }),
    ]);
    return { total, pagina, porPagina, datos };
  }

  @Get(':id')
  async obtener(@Param('id', ParseIntPipe) id: number) {
    const c = await this.prisma.compra.findUnique({ where: { id }, include: this.bodega.incluirCompra });
    if (!c) throw new NotFoundException('Compra no encontrada');
    return c;
  }

  @Post()
  crear(@Body() dto: CrearCompraDto, @UsuarioActual() u: UsuarioSesion) {
    return this.bodega.crearCompra(dto, u.id);
  }

  @Roles('DUENO')
  @Post(':id/anular')
  anular(@Param('id', ParseIntPipe) id: number, @UsuarioActual() u: UsuarioSesion) {
    return this.bodega.anularCompra(id, u.id);
  }
}

/** Inventario físico: borrador → (contar) → aplicar. Solo el dueño aplica. */
@ApiTags('bodega')
@ApiBearerAuth()
@Roles('DUENO', 'RECEPCION')
@Controller('bodega/inventarios')
class InventariosController {
  constructor(
    private readonly bodega: BodegaService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  listar() {
    return this.prisma.conteoInventario.findMany({
      include: { usuario: { select: { id: true, nombre: true } }, _count: { select: { items: true, movimientos: true } } },
      orderBy: { id: 'desc' },
      take: 50,
    });
  }

  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.bodega.obtenerConteo(id);
  }

  @Post()
  crear(@UsuarioActual() u: UsuarioSesion) {
    return this.bodega.crearConteo(u.id);
  }

  @Patch(':id')
  guardar(@Param('id', ParseIntPipe) id: number, @Body() dto: GuardarConteoDto) {
    return this.bodega.guardarConteo(id, dto);
  }

  @Roles('DUENO')
  @Post(':id/aplicar')
  aplicar(@Param('id', ParseIntPipe) id: number, @UsuarioActual() u: UsuarioSesion) {
    return this.bodega.aplicarConteo(id, u.id);
  }

  @Post(':id/descartar')
  descartar(@Param('id', ParseIntPipe) id: number) {
    return this.bodega.descartarConteo(id);
  }
}

@Module({
  controllers: [ProductosController, ProveedoresController, ComprasController, InventariosController],
  providers: [BodegaService],
  exports: [BodegaService],
})
export class BodegaModule {}
