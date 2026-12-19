import { BadRequestException, Body, Controller, Get, Injectable, Module, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { prepararCartera, normalizarNombre, type ClienteCartera, type FilaCartera, type VehiculoCartera } from '@taller/shared';
import { IsString, MaxLength } from 'class-validator';
import ExcelJS from 'exceljs';
import type { Response } from 'express';
import { Roles } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

/** Columnas de la plantilla de cartera (clientes y vehículos). Son las mismas de la hoja "Clientes y vehículos" del Excel de verificación. */
export const COLUMNAS_PLANTILLA = [
  { header: 'Cliente', key: 'nombre', width: 30 },
  { header: 'C.I. / RUC', key: 'cedulaRuc', width: 16 },
  { header: 'Teléfono', key: 'telefono', width: 14 },
  { header: 'Correo', key: 'email', width: 26 },
  { header: 'Dirección', key: 'direccion', width: 26 },
  { header: 'Placa', key: 'placa', width: 11 },
  { header: 'Marca', key: 'marca', width: 14 },
  { header: 'Modelo', key: 'modelo', width: 14 },
  { header: 'Año', key: 'anio', width: 7 },
  { header: 'Color', key: 'color', width: 10 },
  { header: 'Cilindraje', key: 'cilindraje', width: 10 },
  { header: 'Km', key: 'km', width: 10 },
];

class ArchivoDto {
  /** El .xlsx en base64. */
  @IsString() @MaxLength(12_000_000) archivo: string;
}

type Campo = keyof Omit<FilaCartera, 'fila'> | 'telefonoConfirmado';
/** Encabezado (normalizado) → campo. Se ubican por nombre, no por posición. */
const ENCABEZADOS: [RegExp, Campo][] = [
  [/^CLIENTE/, 'nombre'],
  [/\bRUC\b|CEDULA/, 'cedulaRuc'],
  [/^TELEFONO CONFIRMADO/, 'telefonoConfirmado'],
  [/^(TELEFONO|CELULAR|CONTACTO)$/, 'telefono'],
  [/^(CORREO|EMAIL|E MAIL)/, 'email'],
  [/^DIRECCION/, 'direccion'],
  [/^PLACA$/, 'placa'],
  [/^MARCA$/, 'marca'],
  [/^MODELO$/, 'modelo'],
  [/^ANO$/, 'anio'],
  [/^COLOR$/, 'color'],
  [/^CILINDRAJE$/, 'cilindraje'],
  [/^(ULTIMO KM|KM|KILOMETRAJE)$/, 'km'],
  [/^ESTADO$/, 'estado'],
];

function valorCelda(c: ExcelJS.Cell): unknown {
  const v = c.value as unknown;
  if (v == null) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
    return o.result ?? o.text ?? (Array.isArray(o.richText) ? o.richText.map((t) => t.text).join('') : null);
  }
  return v;
}

/** Lee la hoja de cartera: "Clientes y vehículos" o la primera con columnas Cliente y Placa. */
async function leerExcel(base64: string) {
  const libro = new ExcelJS.Workbook();
  try {
    await libro.xlsx.load(Buffer.from(base64, 'base64') as unknown as ArrayBuffer);
  } catch {
    throw new BadRequestException('No se pudo leer el archivo. ¿Es un Excel (.xlsx)?');
  }
  const hojas = [...libro.worksheets].sort((a, b) => Number(/CLIENTES Y VEHICULOS/.test(normalizarNombre(b.name))) - Number(/CLIENTES Y VEHICULOS/.test(normalizarNombre(a.name))));
  for (const hoja of hojas) {
    for (let filaEnc = 1; filaEnc <= 5; filaEnc++) {
      const columnas = new Map<Campo, number>();
      hoja.getRow(filaEnc).eachCell((celda, col) => {
        const enc = normalizarNombre(valorCelda(celda));
        const campo = ENCABEZADOS.find(([re]) => re.test(enc))?.[1];
        if (campo && !columnas.has(campo)) columnas.set(campo, col);
      });
      if (!columnas.has('nombre') || !columnas.has('placa')) continue;

      const filas: FilaCartera[] = [];
      hoja.eachRow((r, n) => {
        if (n <= filaEnc) return;
        const v = (campo: Campo) => (columnas.has(campo) ? valorCelda(r.getCell(columnas.get(campo)!)) : null);
        const f: FilaCartera = { fila: n };
        for (const campo of columnas.keys()) if (campo !== 'telefonoConfirmado') f[campo] = v(campo);
        // En el Excel de verificación, el "Teléfono confirmado" gana sobre el sugerido.
        if (v('telefonoConfirmado')) f.telefono = v('telefonoConfirmado');
        if (Object.entries(f).some(([k, x]) => k !== 'fila' && k !== 'estado' && x != null && String(x).trim() !== '')) filas.push(f);
      });
      return { hoja: hoja.name, filas, conEstado: columnas.has('estado') };
    }
  }
  throw new BadRequestException('No encontré una hoja con las columnas "Cliente" y "Placa". Descargue la plantilla y use esas columnas.');
}

type Accion = 'NUEVO' | 'COMPLETA' | 'CAMBIA_DUENO' | 'IGUAL';

interface Cambio {
  tipo: 'CLIENTE' | 'VEHICULO';
  accion: Accion;
  titulo: string;
  detalle: string;
  filas: number[];
}

@Injectable()
class ImportacionesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Compara el Excel con lo que ya hay en el sistema. No escribe nada. */
  async analizar(base64: string) {
    const excel = await leerExcel(base64);
    const cartera = prepararCartera(excel.filas, excel.conEstado);
    const [clientesBd, vehiculosBd] = await Promise.all([
      this.prisma.cliente.findMany(),
      this.prisma.vehiculo.findMany({ include: { cliente: { select: { nombre: true } } } }),
    ]);
    const porCedula = new Map(clientesBd.filter((c) => c.cedulaRuc).map((c) => [c.cedulaRuc!, c]));
    const porNombre = new Map<string, (typeof clientesBd)[number]>();
    for (const c of clientesBd) if (!porNombre.has(normalizarNombre(c.nombre))) porNombre.set(normalizarNombre(c.nombre), c);
    const porPlaca = new Map(vehiculosBd.map((v) => [v.placa, v]));

    const cambios: Cambio[] = [];
    const avisos = [...cartera.avisos];

    // Clientes: solo se completan los datos vacíos, nunca se pisa lo que ya está.
    const planClientes = cartera.clientes.map((c) => {
      const bd = (c.cedulaRuc && porCedula.get(c.cedulaRuc)) || porNombre.get(normalizarNombre(c.nombre)) || null;
      const datos: Partial<Pick<ClienteCartera, 'cedulaRuc' | 'telefono' | 'email' | 'direccion'>> = {};
      for (const k of ['cedulaRuc', 'telefono', 'email', 'direccion'] as const) {
        if (c[k] && !bd?.[k]) datos[k] = c[k];
      }
      if (datos.cedulaRuc && porCedula.has(datos.cedulaRuc) && porCedula.get(datos.cedulaRuc)!.id !== bd?.id) {
        avisos.push({ fila: c.filas[0], tipo: 'AVISO', texto: `La cédula ${datos.cedulaRuc} ya es de "${porCedula.get(datos.cedulaRuc)!.nombre}": no se le pone a "${c.nombre}"` });
        delete datos.cedulaRuc;
      }
      const accion: Accion = !bd ? 'NUEVO' : Object.keys(datos).length ? 'COMPLETA' : 'IGUAL';
      cambios.push({
        tipo: 'CLIENTE',
        accion,
        titulo: bd?.nombre ?? c.nombre,
        detalle: !bd ? [c.cedulaRuc, c.telefono, c.email].filter(Boolean).join(' · ') : nombresCampos(Object.keys(datos)),
        filas: c.filas,
      });
      return { c, bd, datos, accion };
    });
    const planPorClave = new Map(planClientes.map((p) => [p.c.clave, p]));

    // Vehículos: nuevos se crean; existentes se completan; si el Excel dice otro dueño, se cambia (queda a la vista).
    const planVehiculos = cartera.vehiculos.map((v) => {
      const bd = porPlaca.get(v.placa) ?? null;
      const cliente = planPorClave.get(v.clienteClave)!;
      const datos: Partial<Pick<VehiculoCartera, 'marca' | 'modelo' | 'anio' | 'color' | 'cilindraje' | 'kmActual'>> = {};
      for (const k of ['marca', 'modelo', 'anio', 'color', 'cilindraje'] as const) if (v[k] != null && bd?.[k] == null) (datos as Record<string, unknown>)[k] = v[k];
      if (v.kmActual && (bd?.kmActual ?? 0) < v.kmActual) datos.kmActual = v.kmActual;
      const cambiaDueno = !!bd && !!cliente.bd && bd.clienteId !== cliente.bd.id;
      const cambiaANuevo = !!bd && !cliente.bd;
      const accion: Accion = !bd ? 'NUEVO' : cambiaDueno || cambiaANuevo ? 'CAMBIA_DUENO' : Object.keys(datos).length ? 'COMPLETA' : 'IGUAL';
      cambios.push({
        tipo: 'VEHICULO',
        accion,
        titulo: `${v.placa}${v.marca || bd?.marca ? ` · ${[bd?.marca ?? v.marca, bd?.modelo ?? v.modelo].filter(Boolean).join(' ')}` : ''}`,
        detalle:
          accion === 'CAMBIA_DUENO'
            ? `de "${bd!.cliente.nombre}" a "${cliente.bd?.nombre ?? cliente.c.nombre}"`
            : accion === 'NUEVO'
              ? `de ${cliente.bd?.nombre ?? cliente.c.nombre}`
              : nombresCampos(Object.keys(datos)),
        filas: v.filas,
      });
      return { v, bd, datos, clienteClave: v.clienteClave, accion };
    });

    const contar = (tipo: Cambio['tipo'], accion: Accion) => cambios.filter((c) => c.tipo === tipo && c.accion === accion).length;
    return {
      hoja: excel.hoja,
      filasLeidas: excel.filas.length,
      soloVerificadas: excel.conEstado,
      resumen: {
        clientesNuevos: contar('CLIENTE', 'NUEVO'),
        clientesCompletados: contar('CLIENTE', 'COMPLETA'),
        clientesIguales: contar('CLIENTE', 'IGUAL'),
        vehiculosNuevos: contar('VEHICULO', 'NUEVO'),
        vehiculosCompletados: contar('VEHICULO', 'COMPLETA'),
        cambiosDueno: contar('VEHICULO', 'CAMBIA_DUENO'),
        vehiculosIguales: contar('VEHICULO', 'IGUAL'),
        omitidas: avisos.filter((a) => a.tipo === 'OMITIDA').length,
        errores: avisos.filter((a) => a.tipo === 'ERROR').length,
        avisos: avisos.filter((a) => a.tipo === 'AVISO').length,
      },
      cambios: cambios.filter((c) => c.accion !== 'IGUAL'),
      avisos: avisos.sort((a, b) => a.fila - b.fila),
      plan: { planClientes, planVehiculos },
    };
  }

  /** Vuelve a analizar el mismo archivo y lo carga todo en una sola transacción. */
  async aplicar(base64: string) {
    const { plan, resumen } = await this.analizar(base64);
    await this.prisma.$transaction(
      async (tx) => {
        const idPorClave = new Map<string, number>();
        for (const p of plan.planClientes) {
          if (!p.bd) {
            const nuevo = await tx.cliente.create({
              data: {
                nombre: p.c.nombre,
                cedulaRuc: p.datos.cedulaRuc ?? null,
                telefono: p.c.telefono,
                email: p.c.email,
                direccion: p.c.direccion,
                notas: 'Importado desde Excel.',
              },
            });
            idPorClave.set(p.c.clave, nuevo.id);
          } else {
            if (p.accion === 'COMPLETA') await tx.cliente.update({ where: { id: p.bd.id }, data: p.datos });
            idPorClave.set(p.c.clave, p.bd.id);
          }
        }
        for (const p of plan.planVehiculos) {
          const clienteId = idPorClave.get(p.clienteClave)!;
          if (!p.bd) {
            const { placa, marca, modelo, anio, color, cilindraje, kmActual } = p.v;
            await tx.vehiculo.create({ data: { placa, marca, modelo, anio, color, cilindraje, kmActual, clienteId } });
          } else if (p.accion !== 'IGUAL') {
            await tx.vehiculo.update({ where: { id: p.bd.id }, data: { ...p.datos, clienteId } });
          }
        }
      },
      { timeout: 120_000 },
    );
    return resumen;
  }
}

const NOMBRES: Record<string, string> = {
  cedulaRuc: 'cédula',
  telefono: 'teléfono',
  email: 'correo',
  direccion: 'dirección',
  marca: 'marca',
  modelo: 'modelo',
  anio: 'año',
  color: 'color',
  cilindraje: 'cilindraje',
  kmActual: 'km',
};
const nombresCampos = (campos: string[]) => (campos.length ? `agrega ${campos.map((c) => NOMBRES[c] ?? c).join(', ')}` : '');

@ApiTags('importación')
@ApiBearerAuth()
@Roles('DUENO')
@Controller('importaciones')
class ImportacionesController {
  constructor(private readonly importaciones: ImportacionesService) {}

  /** Plantilla vacía con las columnas que entiende la importación. */
  @Get('plantilla')
  async plantilla(@Res() res: Response) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Clientes y vehículos');
    ws.columns = COLUMNAS_PLANTILLA;
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC8102E' } };
    ws.addRow({ nombre: 'Carlos Andrade', cedulaRuc: '1712345678', telefono: '0991234567', placa: 'PBA-1234', marca: 'Chevrolet', modelo: 'Aveo', anio: 2015, km: 85000 });
    ws.addRow({ nombre: 'Carlos Andrade', placa: 'PCQ-5985', marca: 'Kia', modelo: 'Sportage', anio: 2019 });
    ws.addRow({ nombre: 'Ana Ruiz', telefono: '0987654321' });
    ws.getColumn('cedulaRuc').numFmt = '@';
    ws.getColumn('telefono').numFmt = '@';

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="plantilla_clientes_vehiculos.xlsx"');
    await wb.xlsx.write(res);
    res.end();
  }

  /** Vista previa: qué se crearía y qué se completaría. No escribe nada. */
  @Post('vista-previa')
  async vistaPrevia(@Body() { archivo }: ArchivoDto) {
    const { plan: _plan, ...vista } = await this.importaciones.analizar(archivo);
    return vista;
  }

  /** Carga el archivo (después de ver la vista previa). */
  @Post()
  importar(@Body() { archivo }: ArchivoDto) {
    return this.importaciones.aplicar(archivo);
  }
}

@Module({ controllers: [ImportacionesController], providers: [ImportacionesService] })
export class ImportacionesModule {}
