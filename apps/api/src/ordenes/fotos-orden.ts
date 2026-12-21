/**
 * Fotos del vehículo en una orden (golpes, tablero, piezas…).
 * El navegador ya las manda reducidas (≈1600 px y una miniatura de ≈400 px), así que pesan poco.
 * NO son públicas como las de la landing: se guardan en otra carpeta y solo se ven con sesión iniciada.
 */
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { UsuarioActual, UsuarioSesion } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

/** En Docker es el volumen `fotos_ordenes` (fuera de la carpeta pública de la landing). */
export const carpetaFotosOrdenes = () => path.resolve(process.env.FOTOS_ORDENES_DIR ?? path.join(process.cwd(), 'fotos-ordenes'));

export const MAX_FOTOS_POR_ORDEN = 20;
const MAX_FOTO = 2 * 1024 * 1024;
const MAX_MINIATURA = 300 * 1024;

const rutaArchivo = (archivo: string, miniatura: boolean) => path.join(carpetaFotosOrdenes(), `${archivo}${miniatura ? '-min' : ''}.jpg`);

/** data URL → JPEG validado por sus primeros bytes (no se confía en lo que diga el navegador). */
function jpeg(base64: string, max: number, que: string): Buffer {
  const b = Buffer.from(base64.replace(/^data:image\/jpeg;base64,/, ''), 'base64');
  if (!(b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) throw new BadRequestException(`La ${que} no es una imagen JPG`);
  if (b.length > max) throw new BadRequestException(`La ${que} pesa demasiado (máx. ${Math.round(max / 1024)} KB)`);
  return b;
}

export class SubirFotoDto {
  /** Foto reducida en el navegador, como data URL JPEG. */
  @IsString() imagen: string;
  @IsString() miniatura: string;
}

@Injectable()
export class FotosOrdenService {
  constructor(private readonly prisma: PrismaService) {}

  async subir(ordenId: number, dto: SubirFotoDto, usuario: UsuarioSesion) {
    const foto = jpeg(dto.imagen, MAX_FOTO, 'foto');
    const mini = jpeg(dto.miniatura, MAX_MINIATURA, 'miniatura');
    const archivo = `${ordenId}-${randomUUID()}`;
    await fs.mkdir(carpetaFotosOrdenes(), { recursive: true });
    await Promise.all([fs.writeFile(rutaArchivo(archivo, false), foto), fs.writeFile(rutaArchivo(archivo, true), mini)]);
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Reserva la orden: dos subidas a la vez no pasan del máximo.
        const [orden] = await tx.$queryRaw<{ estado: string }[]>`SELECT "estado"::text FROM "ordenes_trabajo" WHERE "id" = ${ordenId} FOR UPDATE`;
        if (!orden) throw new NotFoundException('Orden no encontrada');
        if (orden.estado === 'ANULADA') throw new BadRequestException('La orden está anulada');
        if ((await tx.fotoOrden.count({ where: { ordenId } })) >= MAX_FOTOS_POR_ORDEN) {
          throw new BadRequestException(`Máximo ${MAX_FOTOS_POR_ORDEN} fotos por orden`);
        }
        return tx.fotoOrden.create({
          data: { ordenId, archivo, bytes: foto.length + mini.length, subidaPorId: usuario.id },
          select: { id: true, creadoEn: true, subidaPorId: true, subidaPor: { select: { nombre: true } } },
        });
      });
    } catch (e) {
      await this.borrarArchivos(archivo);
      throw e;
    }
  }

  private async buscar(ordenId: number, fotoId: number) {
    const foto = await this.prisma.fotoOrden.findFirst({
      where: { id: fotoId, ordenId },
      include: { orden: { select: { estado: true, firmas: { where: { anuladaEn: null }, select: { firmadaEn: true } } } } },
    });
    if (!foto) throw new NotFoundException('Foto no encontrada');
    return foto;
  }

  async archivo(ordenId: number, fotoId: number, miniatura: boolean) {
    return rutaArchivo((await this.buscar(ordenId, fotoId)).archivo, miniatura);
  }

  /**
   * El dueño borra cualquiera. Los demás, solo las que subieron ellos, con el carro en el taller,
   * y no las que el cliente ya vio al firmar (son parte de cómo dejó el vehículo).
   */
  async borrar(ordenId: number, fotoId: number, usuario: UsuarioSesion) {
    const foto = await this.buscar(ordenId, fotoId);
    if (usuario.rol !== 'DUENO') {
      const firma = foto.orden.firmas.at(0);
      if (foto.subidaPorId !== usuario.id) throw new ForbiddenException('Solo puede borrar las fotos que usted subió');
      if (foto.orden.estado !== 'ABIERTA') throw new ForbiddenException('La orden ya fue entregada: solo el dueño puede borrar fotos');
      if (firma && foto.creadoEn <= firma.firmadaEn) throw new ForbiddenException('El cliente firmó con esta foto: solo el dueño puede borrarla');
    }
    await this.prisma.fotoOrden.delete({ where: { id: foto.id } });
    await this.borrarArchivos(foto.archivo);
  }

  private async borrarArchivos(archivo: string) {
    await Promise.all([true, false].map((m) => fs.rm(rutaArchivo(archivo, m), { force: true })));
  }
}

@ApiTags('órdenes de trabajo')
@ApiBearerAuth()
@Controller('ordenes/:id/fotos')
export class FotosOrdenController {
  constructor(private readonly fotos: FotosOrdenService) {}

  /** Cualquier usuario del taller puede tomar fotos (también el mecánico, de lo que encuentra). */
  @Post()
  subir(@Param('id', ParseIntPipe) id: number, @Body() dto: SubirFotoDto, @UsuarioActual() u: UsuarioSesion) {
    return this.fotos.subir(id, dto, u);
  }

  /** La foto (o su miniatura con `?min=1`). Se pide con el token, por eso no sirve un enlace suelto. */
  @Get(':fotoId')
  async ver(
    @Param('id', ParseIntPipe) id: number,
    @Param('fotoId', ParseIntPipe) fotoId: number,
    @Query('min') min: string | undefined,
    @Res() res: Response,
  ) {
    const ruta = await this.fotos.archivo(id, fotoId, min === '1');
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    res.sendFile(ruta, { headers: { 'Content-Type': 'image/jpeg' } }, (err) => {
      if (err && !res.headersSent) res.status(404).json({ statusCode: 404, message: 'Archivo de la foto no encontrado' });
    });
  }

  @Delete(':fotoId')
  borrar(@Param('id', ParseIntPipe) id: number, @Param('fotoId', ParseIntPipe) fotoId: number, @UsuarioActual() u: UsuarioSesion) {
    return this.fotos.borrar(id, fotoId, u);
  }
}
