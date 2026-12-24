import { OmitType, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { EstadoOrden, TipoItem } from '@prisma/client';
import { CARROCERIAS, COMBUSTIBLE_MAX, PENDIENTE_LARGO_MAX, PENDIENTES_MAX, type ChecklistRecepcion, type MarcaDanio, type TrazosFirma } from '@taller/shared';
import { BusquedaDto } from '../common/paginacion.dto';

export class ItemOrdenDto {
  /** Tipo de servicio del catálogo. Es lo que permite buscar y calcular recordatorios. */
  @IsOptional() @IsInt() tipoServicioId?: number;
  /** Repuesto de bodega: mueve stock. Sin él, el repuesto es escrito a mano (como siempre) y no toca la bodega. */
  @IsOptional() @IsInt() productoId?: number | null;
  @IsEnum(TipoItem) tipo: TipoItem;
  @IsString() @MinLength(1) descripcion: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) cantidad: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) precioUnitario: number;
  /** Próximo cambio de este trabajo según el carro / lo que se puso (null = usar el catálogo). */
  @IsOptional() @IsInt() @Min(1) intervaloKm?: number | null;
  @IsOptional() @IsInt() @Min(1) intervaloMeses?: number | null;
}

export class PendienteOrdenDto {
  /** Sin id = pendiente nuevo. */
  @IsOptional() @IsInt() id?: number;
  @IsString()
  @Matches(/\S/, { message: 'Escriba el trabajo pendiente' })
  @MaxLength(PENDIENTE_LARGO_MAX, { message: `Cada trabajo pendiente puede tener hasta ${PENDIENTE_LARGO_MAX} letras` })
  descripcion: string;
}

export class CrearOrdenDto {
  @IsInt() vehiculoId: number;
  /** Día de la orden. Si no se envía, se toma el de la llegada o el de hoy. */
  @IsOptional() @IsDateString() fecha?: string;
  @IsInt() @Min(0) kilometraje: number;
  @IsOptional() @IsInt() mecanicoId?: number;
  /** Lo que pide el cliente ("suena el motor", "mantenimiento 100 mil"). */
  @IsOptional() @IsString() motivo?: string;
  @IsOptional() @IsString() observaciones?: string;

  /** Lo que el vehículo necesita y no se hizo en esta orden. Al editar: la lista completa de los que siguen pendientes. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PENDIENTES_MAX, { message: `Máximo ${PENDIENTES_MAX} trabajos pendientes por orden` })
  @ValidateNested({ each: true })
  @Type(() => PendienteOrdenDto)
  pendientes?: PendienteOrdenDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemOrdenDto)
  items?: ItemOrdenDto[];

  /** Descuento en dólares a toda la orden (antes del IVA). */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) descuento?: number;
  /** true = al total se le aumenta el IVA; false = sin IVA. Sin enviar = todavía no se pregunta (o no cambia). */
  @IsOptional() @IsBoolean() conIva?: boolean;

  // Hitos (fecha y hora)
  @IsOptional() @IsDateString() fechaLlegada?: string;
  @IsOptional() @IsDateString() fechaPedidoRepuestos?: string;
  @IsOptional() @IsDateString() fechaLlegadaRepuestos?: string;
  @IsOptional() @IsDateString() fechaEntrega?: string;

  // Recepción
  @IsOptional()
  @IsInt({ message: 'El combustible va en octavos: de 0 (vacío) a 8 (lleno)' })
  @Min(0, { message: 'El combustible va en octavos: de 0 (vacío) a 8 (lleno)' })
  @Max(COMBUSTIBLE_MAX, { message: 'El combustible va en octavos: de 0 (vacío) a 8 (lleno)' })
  combustible?: number;
  /** Checklist SÍ/NO. Claves en @taller/shared → CHECKLIST_RECEPCION. */
  @IsOptional() @IsObject() recepcion?: ChecklistRecepcion;
  @IsOptional() @IsIn(CARROCERIAS.map((c) => c.clave)) carroceria?: string;
  /** Marcas de golpes sobre el dibujo. */
  @IsOptional() @IsArray() danios?: MarcaDanio[];

  /**
   * true = se registra un trabajo ya terminado (p. ej. pasar órdenes viejas de papel): entra CERRADA.
   * false/omitido = recepción de un carro que se queda en el taller: entra ABIERTA.
   */
  @IsOptional() @IsBoolean() entregada?: boolean;

  /** Permite guardar un km menor al último registrado (p. ej. cambio de odómetro). */
  @IsOptional() @IsBoolean() forzarKm?: boolean;
}

export class ActualizarOrdenDto extends PartialType(OmitType(CrearOrdenDto, ['vehiculoId', 'entregada'] as const)) {}

export class EntregarOrdenDto {
  /** Respuesta a "¿con IVA o sin IVA?", si no se eligió antes en la orden. */
  @IsOptional() @IsBoolean() conIva?: boolean;
}

export class FirmarOrdenDto {
  /** Trazos del dedo sobre el recuadro de firma. Forma y límites en @taller/shared → validarFirma. */
  @IsArray() trazos: TrazosFirma;
  /** Versión de la orden (`actualizadoEn`) que el cliente vio en pantalla: si cambió mientras firmaba, se rechaza. */
  @IsDateString() actualizadoEn: string;
}

export class ListarOrdenesDto extends BusquedaDto {
  @IsOptional() @IsEnum(EstadoOrden) estado?: EstadoOrden;
  @IsOptional() @Type(() => Number) @IsInt() vehiculoId?: number;
}
