import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { BusquedaDto } from '../common/paginacion.dto';

export class CrearProductoDto {
  @IsOptional() @IsString() codigo?: string;
  @IsString() @MinLength(2) nombre: string;
  @IsOptional() @IsString() marca?: string;
  @IsOptional() @IsString() categoria?: string;
  @IsOptional() @IsString() @MinLength(1) unidad?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) precioVenta?: number;
  /** Debajo de este stock aparece en "Comprar pronto". */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) stockMinimo?: number;
  @IsOptional() @IsString() ubicacion?: string;
  @IsOptional() @IsBoolean() activo?: boolean;
}
export class ActualizarProductoDto extends PartialType(CrearProductoDto) {}

export class ListarProductosDto extends BusquedaDto {
  /** BAJO = en el mínimo o debajo (incluye agotados y negativos). NEGATIVO = solo los que quedaron en negativo. */
  @IsOptional() @IsIn(['BAJO', 'NEGATIVO']) estado?: 'BAJO' | 'NEGATIVO';
  /** true = incluir los desactivados. */
  @IsOptional() @IsIn(['true', 'false']) todos?: string;
}

export class CrearProveedorDto {
  @IsString() @MinLength(2) nombre: string;
  @IsOptional() @IsString() ruc?: string;
  @IsOptional() @IsString() telefono?: string;
  @IsOptional() @IsString() notas?: string;
}
export class ActualizarProveedorDto extends PartialType(CrearProveedorDto) {}

export class ItemCompraDto {
  @IsInt() productoId: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) cantidad: number;
  /** Costo por unidad según la factura. */
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) costoUnitario: number;
}

export class CrearCompraDto {
  @IsInt() proveedorId: number;
  @IsOptional() @IsString() numeroFactura?: string;
  @IsDateString() fecha: string;
  @IsOptional() @IsString() notas?: string;
  @IsArray()
  @ArrayMinSize(1, { message: 'Agregue al menos un repuesto a la compra' })
  @ValidateNested({ each: true })
  @Type(() => ItemCompraDto)
  items: ItemCompraDto[];
}

export class ItemConteoDto {
  @IsInt() productoId: number;
  /** null = no contado todavía. */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) contado: number | null;
}

export class GuardarConteoDto {
  @IsOptional() @IsString() nota?: string;
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemConteoDto)
  items: ItemConteoDto[];
}

export class RangoFechasDto {
  @IsOptional() @IsDateString() desde?: string;
  @IsOptional() @IsDateString() hasta?: string;
}
