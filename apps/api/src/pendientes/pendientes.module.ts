import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, ParseIntPipe, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { limpiarPlaca, normalizarPlaca } from '@taller/shared';
import { IsBoolean } from 'class-validator';
import { Publico, Roles, UsuarioActual, UsuarioSesion } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { RecordatoriosModule } from '../recordatorios/recordatorios.module';
import { RecordatoriosService } from '../recordatorios/recordatorios.service';

class MarcarPendienteDto {
  /** true = ya se hizo; false = deshacer (vuelve a la lista). */
  @IsBoolean() hecho: boolean;
}

@Injectable()
export class PendientesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recordatorios: RecordatoriosService,
  ) {}

  /** Lo que sigue pendiente, agrupado por vehículo para avisar todo en un solo mensaje. Primero lo más reciente. */
  async listar() {
    const pendientes = await this.prisma.trabajoPendiente.findMany({
      where: { hechoEn: null, orden: { estado: { not: 'ANULADA' } } },
      orderBy: [{ orden: { fecha: 'desc' } }, { ordenId: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        descripcion: true,
        orden: {
          select: {
            id: true,
            numero: true,
            fecha: true,
            estado: true,
            vehiculo: {
              select: { id: true, placa: true, marca: true, modelo: true, anio: true, cliente: { select: { id: true, nombre: true, telefono: true } } },
            },
          },
        },
      },
    });

    type Pendiente = (typeof pendientes)[number];
    type Trabajo = { id: number; descripcion: string; orden: Omit<Pendiente['orden'], 'vehiculo'> };
    const porVehiculo = new Map<number, { vehiculo: Pendiente['orden']['vehiculo']; trabajos: Trabajo[] }>();
    for (const { id, descripcion, orden: { vehiculo, ...orden } } of pendientes) {
      const grupo = porVehiculo.get(vehiculo.id) ?? { vehiculo, trabajos: [] };
      grupo.trabajos.push({ id, descripcion, orden });
      porVehiculo.set(vehiculo.id, grupo);
    }
    return [...porVehiculo.values()];
  }

  /** Se puede marcar aunque la orden ya esté entregada: normalmente se hace en una visita posterior. */
  async marcar(id: number, hecho: boolean, usuarioId: number) {
    const p = await this.prisma.trabajoPendiente.findUnique({ where: { id }, select: { hechoEn: true, orden: { select: { estado: true } } } });
    if (!p) throw new NotFoundException('Ese trabajo pendiente ya no existe');
    if (p.orden.estado === 'ANULADA') throw new BadRequestException('La orden está anulada');
    // Condicionado: si dos personas lo marcan a la vez, queda quién lo hizo primero.
    await this.prisma.trabajoPendiente.updateMany({
      where: { id, hechoEn: hecho ? null : { not: null } },
      data: hecho ? { hechoEn: new Date(), hechoPorId: usuarioId } : { hechoEn: null, hechoPorId: null },
    });
    return this.prisma.trabajoPendiente.findUniqueOrThrow({ where: { id }, select: { id: true, descripcion: true, hechoEn: true } });
  }

  /**
   * Lo que ve el cliente en la web con solo su placa. Como una placa la puede leer cualquiera en la calle,
   * aquí NO sale nada personal: ni dueño, ni teléfono, ni valores, ni kilometraje. Tampoco se distingue
   * una placa desconocida de una sin pendientes, para no revelar quién es cliente del taller.
   */
  async consultar(texto: string) {
    const placa = normalizarPlaca(texto);
    if (!/^[A-Z0-9-]{5,8}$/.test(placa)) throw new BadRequestException('Escriba la placa completa, por ejemplo PBA-1234');
    // Las placas viejas de 3 números pueden estar guardadas completadas con 0 (PBA-123 → PBA-0123).
    const v = await this.prisma.vehiculo.findFirst({
      where: { placa: { in: [placa, limpiarPlaca(placa).placa ?? placa] } },
      select: {
        marca: true,
        modelo: true,
        ordenes: {
          where: { estado: { not: 'ANULADA' } },
          orderBy: { fecha: 'desc' },
          select: {
            fecha: true,
            kilometraje: true,
            items: { select: { tipoServicio: true, intervaloKm: true, intervaloMeses: true } },
            pendientes: { where: { hechoEn: null }, orderBy: { id: 'asc' }, select: { descripcion: true } },
          },
        },
      },
    });

    const pendientes = v?.ordenes.flatMap((o) => o.pendientes.map((p) => p.descripcion)) ?? [];
    const mantenimientos = (v ? this.recordatorios.porVehiculo(v.ordenes, new Date()).servicios : []).flatMap(({ tipoServicio, recordatorio: r }) =>
      r && r.estado !== 'AL_DIA' ? [{ servicio: tipoServicio.nombre, estado: r.estado, fecha: r.proximaFecha }] : [],
    );
    const hay = pendientes.length + mantenimientos.length > 0;
    return { placa, vehiculo: (hay && [v?.marca, v?.modelo].filter(Boolean).join(' ')) || null, pendientes, mantenimientos };
  }
}

@ApiTags('trabajos pendientes')
@ApiBearerAuth()
@Controller('pendientes')
class PendientesController {
  constructor(private readonly pendientes: PendientesService) {}

  @Get()
  listar() {
    return this.pendientes.listar();
  }

  @Roles('DUENO', 'RECEPCION')
  @Patch(':id')
  marcar(@Param('id', ParseIntPipe) id: number, @Body() dto: MarcarPendienteDto, @UsuarioActual() u: UsuarioSesion) {
    return this.pendientes.marcar(id, dto.hecho, u.id);
  }
}

@ApiTags('consulta pública')
@Controller('consulta')
class ConsultaController {
  constructor(private readonly pendientes: PendientesService) {}

  /** Público: la landing lo usa en "Consultar Vehículo". Límite bajo para que nadie recorra placas. */
  @Publico()
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Get(':placa')
  consultar(@Param('placa') placa: string) {
    return this.pendientes.consultar(placa);
  }
}

@Module({
  imports: [RecordatoriosModule],
  controllers: [PendientesController, ConsultaController],
  providers: [PendientesService],
  exports: [PendientesService],
})
export class PendientesModule {}
