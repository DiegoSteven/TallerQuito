import {
  BadRequestException,
  ConflictException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { BODEGA_ACTIVA, calcularTotales, formatoNumeroOrden, IVA_PORCENTAJE, validarChecklist, validarDescuento, validarFirma, validarMarcas } from '@taller/shared';
import type { Response } from 'express';
import { isDeepStrictEqual } from 'node:util';
import { Roles, UsuarioActual, UsuarioSesion } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { logoParaPdf } from '../landing/logo';
import { BodegaService } from '../bodega/bodega.service';
import { FotosOrdenController, FotosOrdenService } from './fotos-orden';
import { generarPdfOrden } from './orden-pdf';
import { ActualizarOrdenDto, CrearOrdenDto, EntregarOrdenDto, FirmarOrdenDto, ItemOrdenDto, ListarOrdenesDto, PendienteOrdenDto } from './ordenes.dto';

const INCLUIR_DETALLE = {
  vehiculo: { include: { cliente: true } },
  /** Quién trajo el carro en esta orden (puede no ser el dueño actual del vehículo). */
  cliente: true,
  items: {
    include: { tipoServicio: true, producto: { select: { id: true, nombre: true, codigo: true, unidad: true, stock: true } } },
    orderBy: { id: 'asc' },
  },
  mecanico: { select: { id: true, nombre: true } },
  creadoPor: { select: { id: true, nombre: true } },
  /** Firma vigente del cliente (ninguna o una). */
  firmas: {
    where: { anuladaEn: null },
    include: { tomadaPor: { select: { id: true, nombre: true } } },
    orderBy: { id: 'desc' },
    take: 1,
  },
  pendientes: { select: { id: true, descripcion: true, hechoEn: true, hechoPor: { select: { nombre: true } } }, orderBy: { id: 'asc' } },
  fotos: { select: { id: true, creadoEn: true, subidaPorId: true, subidaPor: { select: { nombre: true } } }, orderBy: { id: 'asc' } },
} satisfies Prisma.OrdenTrabajoInclude;

export type OrdenDetalle = Prisma.OrdenTrabajoGetPayload<{ include: typeof INCLUIR_DETALLE }>;

/** Fecha de hoy en Ecuador (YYYY-MM-DD), aunque el servidor esté en UTC. */
const hoyEcuador = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/Guayaquil' });

type ValoresOrden = Pick<OrdenDetalle, 'items' | 'descuento' | 'ivaPorcentaje'>;

/** Descuento, IVA y total para guardar. Lo que no viene en `cambios` se toma de la orden actual. */
function valoresOrden(cambios: { items?: ItemOrdenDto[]; descuento?: number | null; conIva?: boolean | null }, actual?: ValoresOrden) {
  const items = cambios.items ?? actual?.items.map((i) => ({ cantidad: Number(i.cantidad), precioUnitario: Number(i.precioUnitario) })) ?? [];
  const descuento = cambios.descuento ?? Number(actual?.descuento ?? 0);
  const anterior = actual?.ivaPorcentaje == null ? null : Number(actual.ivaPorcentaje);
  // Una orden que ya tenía IVA conserva su porcentaje aunque la tarifa haya cambiado.
  const ivaPorcentaje = cambios.conIva == null ? anterior : cambios.conIva ? anterior || IVA_PORCENTAJE : 0;
  const { subtotal, iva, total } = calcularTotales(items, descuento, ivaPorcentaje);
  const error = validarDescuento(descuento, subtotal);
  if (error) throw new BadRequestException(error);
  return { descuento, ivaPorcentaje, iva, total };
}

const aFecha = (s?: string | null) => (s === undefined ? undefined : s === null ? null : new Date(s));

/** Lo que el cliente acepta al firmar: después de la firma no se cambia. */
function cambiosEnLoFirmado(
  o: Pick<OrdenDetalle, 'kilometraje' | 'motivo' | 'combustible' | 'recepcion' | 'carroceria' | 'danios'>,
  dto: ActualizarOrdenDto,
): string[] {
  const distinto = (nuevo: unknown, actual: unknown, vacio: unknown) =>
    nuevo !== undefined && !isDeepStrictEqual(JSON.parse(JSON.stringify(nuevo ?? vacio)), actual ?? vacio);
  const cambios: string[] = [];
  if (distinto(dto.kilometraje, o.kilometraje, null)) cambios.push('kilometraje');
  if (distinto(dto.motivo, o.motivo, '')) cambios.push('lo que pide el cliente');
  if (distinto(dto.combustible, o.combustible, null)) cambios.push('combustible');
  if (distinto(dto.recepcion, o.recepcion, {})) cambios.push('checklist');
  if (distinto(dto.danios, o.danios, []) || distinto(dto.carroceria, o.carroceria, 'AUTO')) cambios.push('estado de la carrocería');
  return cambios;
}

@Injectable()
export class OrdenesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bodega: BodegaService,
  ) {}

  /** Repuestos solo con tipo REPUESTO pueden venir de bodega. */
  private validarItems(items: ItemOrdenDto[]) {
    if (!BODEGA_ACTIVA && items.some((i) => i.productoId)) {
      throw new BadRequestException('La bodega todavía no está activa: escriba el repuesto a mano');
    }
    if (items.some((i) => i.productoId && i.tipo !== 'REPUESTO')) {
      throw new BadRequestException('Solo los repuestos pueden venir de bodega');
    }
  }

  /** Valida lo que viene de la recepción (checklist y golpes) con las reglas compartidas. */
  private validarRecepcion(dto: Pick<CrearOrdenDto, 'recepcion' | 'danios'>) {
    const error = (dto.recepcion && validarChecklist(dto.recepcion)) || (dto.danios && validarMarcas(dto.danios));
    if (error) throw new BadRequestException(error);
  }

  /** El km no puede bajar respecto a otras visitas, salvo que se confirme (cambio de odómetro). */
  private async validarKm(vehiculoId: number, km: number, forzar?: boolean, excluirOrdenId?: number) {
    if (forzar) return;
    const max = await this.prisma.ordenTrabajo.aggregate({
      where: { vehiculoId, estado: { not: 'ANULADA' }, ...(excluirOrdenId ? { id: { not: excluirOrdenId } } : {}) },
      _max: { kilometraje: true },
    });
    // Sin órdenes previas (vehículo importado del Excel): se compara con el último km que traía el Excel.
    const ultimo =
      max._max.kilometraje ??
      (await this.prisma.vehiculo.findUnique({ where: { id: vehiculoId }, select: { kmActual: true } }))?.kmActual ??
      null;
    if (ultimo !== null && km < ultimo) {
      throw new BadRequestException(
        `El kilometraje (${km}) es menor al último registrado (${ultimo}). ` +
          'Revise el dato o confirme con forzarKm si se cambió el odómetro.',
      );
    }
  }

  private async actualizarKmVehiculo(tx: Prisma.TransactionClient, vehiculoId: number) {
    const max = await tx.ordenTrabajo.aggregate({
      where: { vehiculoId, estado: { not: 'ANULADA' } },
      _max: { kilometraje: true },
    });
    await tx.vehiculo.update({ where: { id: vehiculoId }, data: { kmActual: max._max.kilometraje } });
  }

  listar({ estado, vehiculoId, pagina, porPagina }: ListarOrdenesDto) {
    const where: Prisma.OrdenTrabajoWhereInput = { estado, vehiculoId };
    return this.prisma.$transaction(async (tx) => ({
      total: await tx.ordenTrabajo.count({ where }),
      pagina,
      porPagina,
      datos: await tx.ordenTrabajo.findMany({
        where,
        include: {
          vehiculo: { include: { cliente: { select: { id: true, nombre: true, telefono: true } } } },
          cliente: { select: { id: true, nombre: true, telefono: true } },
        },
        orderBy: [{ fecha: 'desc' }, { numero: 'desc' }],
        skip: (pagina - 1) * porPagina,
        take: porPagina,
      }),
    }));
  }

  async crear(dto: CrearOrdenDto, usuario: UsuarioSesion) {
    const vehiculo = await this.prisma.vehiculo.findUnique({ where: { id: dto.vehiculoId } });
    if (!vehiculo) throw new NotFoundException('Vehículo no encontrado');
    this.validarRecepcion(dto);
    await this.validarKm(dto.vehiculoId, dto.kilometraje, dto.forzarKm);

    const items = dto.items ?? [];
    this.validarItems(items);
    if (dto.entregada && items.length === 0) {
      throw new BadRequestException('Una orden entregada debe tener al menos un trabajo o repuesto');
    }
    const fechaLlegada = dto.fechaLlegada ? new Date(dto.fechaLlegada) : dto.entregada ? undefined : new Date();
    const fecha = dto.fecha ?? hoyEcuador(fechaLlegada);

    return this.prisma.$transaction(async (tx) => {
      const itemsConCosto = await this.bodega.prepararItemsOrden(tx, items);
      const orden = await tx.ordenTrabajo.create({
        data: {
          vehiculoId: dto.vehiculoId,
          clienteId: vehiculo.clienteId,
          mecanicoId: dto.mecanicoId,
          creadoPorId: usuario.id,
          fecha: new Date(fecha),
          kilometraje: dto.kilometraje,
          motivo: dto.motivo,
          observaciones: dto.observaciones,
          ...valoresOrden({ ...dto, items }),
          estado: dto.entregada ? 'CERRADA' : 'ABIERTA',
          fechaLlegada,
          fechaPedidoRepuestos: aFecha(dto.fechaPedidoRepuestos),
          fechaLlegadaRepuestos: aFecha(dto.fechaLlegadaRepuestos),
          fechaEntrega: aFecha(dto.fechaEntrega),
          combustible: dto.combustible,
          recepcion: dto.recepcion,
          carroceria: dto.carroceria,
          danios: dto.danios as unknown as Prisma.InputJsonValue,
          items: { create: itemsConCosto },
          pendientes: { create: dto.pendientes?.map((p) => ({ descripcion: p.descripcion.trim() })) },
        },
      });
      await this.bodega.aplicarOrden(tx, orden, [], items, usuario.id);
      await this.actualizarKmVehiculo(tx, dto.vehiculoId);
      return tx.ordenTrabajo.findUniqueOrThrow({ where: { id: orden.id }, include: INCLUIR_DETALLE });
    });
  }

  async obtener(id: number): Promise<OrdenDetalle> {
    const o = await this.prisma.ordenTrabajo.findUnique({ where: { id }, include: INCLUIR_DETALLE });
    if (!o) throw new NotFoundException('Orden no encontrada');
    return o;
  }

  /**
   * Mientras el carro está en el taller se completa la orden: repuestos, mano de obra, hitos…
   * Una orden entregada solo la corrige el dueño.
   */
  async actualizar(id: number, dto: ActualizarOrdenDto, usuario: UsuarioSesion) {
    const actual = await this.obtener(id);
    if (actual.estado === 'ANULADA') throw new BadRequestException('La orden está anulada');
    if (actual.estado === 'CERRADA' && usuario.rol !== 'DUENO') {
      throw new ForbiddenException('La orden ya fue entregada; solo el dueño puede corregirla');
    }
    this.validarRecepcion(dto);
    if (dto.kilometraje !== undefined) await this.validarKm(actual.vehiculoId, dto.kilometraje, dto.forzarKm, id);

    if (dto.items) this.validarItems(dto.items);

    return this.prisma.$transaction(async (tx) => {
      const { orden: vigente, firma } = await this.bloquearConFirma(tx, id);
      if (firma) {
        const cambios = cambiosEnLoFirmado(vigente, dto);
        if (cambios.length) {
          throw new BadRequestException(
            `El cliente ya firmó la recepción: no se puede cambiar ${cambios.join(', ')}. Para corregirlo, el dueño debe anular la firma.`,
          );
        }
      }
      const itemsConCosto = dto.items ? await this.bodega.prepararItemsOrden(tx, dto.items, actual.items) : undefined;
      if (dto.items) await tx.ordenItem.deleteMany({ where: { ordenId: id } });
      if (dto.pendientes) await this.guardarPendientes(tx, id, vigente.pendientes, dto.pendientes);
      const orden = await tx.ordenTrabajo.update({
        where: { id },
        data: {
          fecha: dto.fecha ? new Date(dto.fecha) : undefined,
          kilometraje: dto.kilometraje,
          mecanicoId: dto.mecanicoId,
          motivo: dto.motivo,
          observaciones: dto.observaciones,
          fechaLlegada: aFecha(dto.fechaLlegada),
          fechaPedidoRepuestos: aFecha(dto.fechaPedidoRepuestos),
          fechaLlegadaRepuestos: aFecha(dto.fechaLlegadaRepuestos),
          fechaEntrega: aFecha(dto.fechaEntrega),
          combustible: dto.combustible,
          recepcion: dto.recepcion,
          carroceria: dto.carroceria,
          danios: dto.danios as unknown as Prisma.InputJsonValue | undefined,
          ...(itemsConCosto ? { items: { create: itemsConCosto } } : {}),
          ...(dto.items || dto.descuento != null || dto.conIva != null ? valoresOrden(dto, vigente) : {}),
        },
      });
      // Solo la diferencia de repuestos de bodega mueve stock (p. ej. de 2 a 3 galones: sale 1).
      if (dto.items) await this.bodega.aplicarOrden(tx, orden, actual.items, dto.items, usuario.id);
      if (dto.kilometraje !== undefined) await this.actualizarKmVehiculo(tx, actual.vehiculoId);
      return tx.ordenTrabajo.findUniqueOrThrow({ where: { id }, include: INCLUIR_DETALLE });
    });
  }

  /** Deja los pendientes de la orden como en la lista. Los que ya se marcaron hechos no se tocan: son historial. */
  private async guardarPendientes(tx: Prisma.TransactionClient, ordenId: number, actuales: OrdenDetalle['pendientes'], lista: PendienteOrdenDto[]) {
    const porId = new Map(actuales.map((p) => [p.id, p]));
    const siguen = new Set(lista.map((p) => p.id));
    await tx.trabajoPendiente.deleteMany({
      where: { ordenId, hechoEn: null, id: { in: actuales.filter((p) => !siguen.has(p.id)).map((p) => p.id) } },
    });
    for (const { id, descripcion } of lista) {
      const texto = descripcion.trim();
      const actual = id === undefined ? undefined : porId.get(id);
      if (!actual) await tx.trabajoPendiente.create({ data: { ordenId, descripcion: texto } });
      else if (!actual.hechoEn && actual.descripcion !== texto) {
        await tx.trabajoPendiente.updateMany({ where: { id: actual.id, hechoEn: null }, data: { descripcion: texto } });
      }
    }
  }

  /** Reserva la orden hasta terminar la transacción, para que nadie la edite mientras se firma (ni al revés). */
  private async bloquearConFirma(tx: Prisma.TransactionClient, id: number) {
    await tx.$queryRaw`SELECT "id" FROM "ordenes_trabajo" WHERE "id" = ${id} FOR UPDATE`;
    const orden = await tx.ordenTrabajo.findUnique({ where: { id }, include: INCLUIR_DETALLE });
    if (!orden) throw new NotFoundException('Orden no encontrada');
    return { orden, firma: orden.firmas.at(0) };
  }

  /** El cliente firma en pantalla cómo deja el vehículo. Desde ahí la recepción queda bloqueada. */
  async firmar(id: number, dto: FirmarOrdenDto, usuario: UsuarioSesion) {
    const error = validarFirma(dto.trazos);
    if (error) throw new BadRequestException(error);
    return this.prisma.$transaction(async (tx) => {
      const { orden, firma } = await this.bloquearConFirma(tx, id);
      if (orden.estado !== 'ABIERTA') throw new BadRequestException('Solo se firma una orden con el vehículo en el taller');
      if (firma) throw new ConflictException('La orden ya está firmada');
      if (orden.actualizadoEn.getTime() !== new Date(dto.actualizadoEn).getTime()) {
        throw new ConflictException('La orden cambió mientras el cliente firmaba. Cierre, revise los datos con el cliente y firme de nuevo.');
      }
      const cliente = orden.cliente ?? orden.vehiculo.cliente;
      await tx.firmaOrden.create({
        data: { ordenId: id, nombre: cliente.nombre, cedulaRuc: cliente.cedulaRuc, trazos: dto.trazos, tomadaPorId: usuario.id },
      });
      return tx.ordenTrabajo.findUniqueOrThrow({ where: { id }, include: INCLUIR_DETALLE });
    });
  }

  /** Quita la firma para corregir la recepción. No se borra: queda quién la anuló y cuándo. */
  async anularFirma(id: number, usuario: UsuarioSesion) {
    return this.prisma.$transaction(async (tx) => {
      const { orden, firma } = await this.bloquearConFirma(tx, id);
      if (orden.estado !== 'ABIERTA') throw new BadRequestException('Solo se anula la firma con el vehículo en el taller');
      if (!firma) throw new BadRequestException('La orden no está firmada');
      await tx.firmaOrden.update({ where: { id: firma.id }, data: { anuladaEn: new Date(), anuladaPorId: usuario.id } });
      return tx.ordenTrabajo.findUniqueOrThrow({ where: { id }, include: INCLUIR_DETALLE });
    });
  }

  /** Entrega el vehículo: la orden se cierra y queda en el historial. */
  async entregar(id: number, conIva?: boolean) {
    return this.prisma.$transaction(async (tx) => {
      const { orden: o } = await this.bloquearConFirma(tx, id);
      if (o.estado !== 'ABIERTA') throw new BadRequestException('Solo se puede entregar una orden abierta');
      if (o.items.length === 0) {
        throw new BadRequestException('Agregue al menos un repuesto o trabajo de mano de obra antes de entregar');
      }
      if (o.ivaPorcentaje === null && conIva == null) {
        throw new BadRequestException('Antes de entregar, elija si la orden se cobra con IVA o sin IVA');
      }
      return tx.ordenTrabajo.update({
        where: { id },
        data: { estado: 'CERRADA', fechaEntrega: o.fechaEntrega ?? new Date(), ...(conIva == null ? {} : valoresOrden({ conIva }, o)) },
        include: INCLUIR_DETALLE,
      });
    });
  }

  async reabrir(id: number) {
    const o = await this.obtener(id);
    if (o.estado !== 'CERRADA') throw new BadRequestException('Solo se puede reabrir una orden entregada');
    return this.prisma.ordenTrabajo.update({ where: { id }, data: { estado: 'ABIERTA' }, include: INCLUIR_DETALLE });
  }

  async anular(id: number, usuarioId?: number) {
    const o = await this.obtener(id);
    if (o.estado === 'ANULADA') throw new BadRequestException('La orden ya está anulada');
    return this.prisma.$transaction(async (tx) => {
      const anulada = await tx.ordenTrabajo.update({ where: { id }, data: { estado: 'ANULADA' } });
      // Los repuestos de bodega de una orden anulada vuelven a la estantería.
      await this.bodega.aplicarOrden(tx, o, o.items, [], usuarioId);
      await this.actualizarKmVehiculo(tx, o.vehiculoId);
      return anulada;
    });
  }
}

@ApiTags('órdenes de trabajo')
@ApiBearerAuth()
@Controller('ordenes')
class OrdenesController {
  constructor(
    private readonly ordenes: OrdenesService,
    private readonly prisma: PrismaService,
  ) {}

  /** Lista órdenes. `?estado=ABIERTA` = carros que están ahora en el taller. */
  @Get()
  listar(@Query() filtros: ListarOrdenesDto) {
    return this.ordenes.listar(filtros);
  }

  @Roles('DUENO', 'RECEPCION')
  @Post()
  crear(@Body() dto: CrearOrdenDto, @UsuarioActual() usuario: UsuarioSesion) {
    return this.ordenes.crear(dto, usuario);
  }

  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.ordenes.obtener(id);
  }

  @Roles('DUENO', 'RECEPCION')
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() dto: ActualizarOrdenDto, @UsuarioActual() u: UsuarioSesion) {
    return this.ordenes.actualizar(id, dto, u);
  }

  @Roles('DUENO', 'RECEPCION')
  @Post(':id/entregar')
  entregar(@Param('id', ParseIntPipe) id: number, @Body() dto?: EntregarOrdenDto) {
    return this.ordenes.entregar(id, dto?.conIva);
  }

  @Roles('DUENO', 'RECEPCION')
  @Post(':id/firma')
  firmar(@Param('id', ParseIntPipe) id: number, @Body() dto: FirmarOrdenDto, @UsuarioActual() u: UsuarioSesion) {
    return this.ordenes.firmar(id, dto, u);
  }

  @Roles('DUENO')
  @Post(':id/anular-firma')
  anularFirma(@Param('id', ParseIntPipe) id: number, @UsuarioActual() u: UsuarioSesion) {
    return this.ordenes.anularFirma(id, u);
  }

  @Roles('DUENO')
  @Post(':id/reabrir')
  reabrir(@Param('id', ParseIntPipe) id: number) {
    return this.ordenes.reabrir(id);
  }

  /** Las órdenes no se borran: se anulan, para no perder historial. */
  @Roles('DUENO')
  @Post(':id/anular')
  anular(@Param('id', ParseIntPipe) id: number, @UsuarioActual() u: UsuarioSesion) {
    return this.ordenes.anular(id, u.id);
  }

  /**
   * Orden de trabajo en PDF. Si el cliente firmó en pantalla, sale con su firma;
   * `?original=1` la da con las líneas en blanco, para firmar en papel.
   */
  @ApiProduces('application/pdf')
  @Get(':id/orden.pdf')
  async pdf(@Param('id', ParseIntPipe) id: number, @Res() res: Response, @Query('original') original?: string) {
    const orden = await this.ordenes.obtener(id);
    const sinFirma = original === '1';
    const sufijo = orden.firmas.length ? (sinFirma ? '_original' : '_firmada') : '';
    const pdf = generarPdfOrden(sinFirma ? { ...orden, firmas: [] } : orden, await logoParaPdf(this.prisma));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Orden_${formatoNumeroOrden(orden.numero)}_${orden.vehiculo.placa}${sufijo}.pdf"`);
    pdf.pipe(res);
    pdf.end();
  }
}

// BodegaService va como proveedor directo (no se importa BodegaModule) para no publicar las rutas de
// bodega mientras está apagada. Sin repuestos de bodega en la orden, no toca el stock.
@Module({ controllers: [OrdenesController, FotosOrdenController], providers: [OrdenesService, BodegaService, FotosOrdenService] })
export class OrdenesModule {}
