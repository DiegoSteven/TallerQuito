import { Body, Controller, Delete, Get, HttpCode, Injectable, Logger, Module, Post } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, ScheduleModule } from '@nestjs/schedule';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { mensajeAlertaTaller, notificacionTaller, type NovedadTaller } from '@taller/shared';
import { IsString, MaxLength } from 'class-validator';
import { Roles, UsuarioActual, UsuarioSesion } from '../common/decorators';
import { PendientesModule, PendientesService } from '../pendientes/pendientes.module';
import { RecordatoriosModule } from '../recordatorios/recordatorios.module';
import { RecordatoriosService } from '../recordatorios/recordatorios.service';
import { PushService } from './push.service';

class EquipoDto {
  @IsString() @MaxLength(1000) endpoint: string;
}

class SuscripcionDto extends EquipoDto {
  @IsString() @MaxLength(200) p256dh: string;
  @IsString() @MaxLength(100) auth: string;
}

/**
 * Alerta diaria al taller con todo lo que sigue por avisar (se repite cada día hasta resolverse): notificación del navegador en los equipos que la activaron y,
 * si está configurado, Telegram. Al cliente le escribe una persona, desde el sistema. Ver README → Alertas al taller.
 */
@Injectable()
export class AvisosService {
  private readonly log = new Logger(AvisosService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly recordatorios: RecordatoriosService,
    private readonly pendientes: PendientesService,
    private readonly push: PushService,
  ) {}

  @Cron('0 8 * * *', { timeZone: 'America/Guayaquil' })
  async alertaDiaria() {
    try {
      await this.enviar(new Date());
    } catch (e) {
      this.log.error(`No se pudo enviar la alerta diaria: ${(e as Error).message}`);
    }
  }

  /** Devuelve cuántos trabajos se avisaron: 0 si no hay nada o no llegó a nadie. */
  async enviar(hoy: Date): Promise<number> {
    const lista = await this.porAvisar(hoy);
    if (!lista.length) return 0;
    const [equipos, chats] = await Promise.all([this.push.enviarATodos(notificacionTaller(lista)), this.enviarTelegram(lista)]);
    this.log.log(`Alerta diaria: ${lista.length} por avisar, ${equipos} equipos y ${chats} chats de Telegram`);
    return equipos || chats ? lista.length : 0;
  }

  private async porAvisar(hoy: Date): Promise<NovedadTaller[]> {
    const [mantenimientos, pendientes] = await Promise.all([this.recordatorios.listar(hoy), this.pendientes.listar()]);
    return [
      ...mantenimientos.map((m) => ({
        tipo: m.recordatorio!.estado === 'LE_TOCA' ? ('LE_TOCA' as const) : ('PRONTO' as const),
        vehiculo: m.vehiculo,
        trabajo: m.tipoServicio.nombre,
      })),
      // Con el carro todavía en el taller no hay a quién avisar: puede que se haga en esta misma visita.
      ...pendientes.flatMap(({ vehiculo, trabajos }) =>
        trabajos
          .filter((t) => t.orden.estado === 'CERRADA')
          .map((t) => ({ tipo: 'PENDIENTE' as const, vehiculo, trabajo: t.descripcion })),
      ),
    ];
  }

  /** Opcional: sin TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_IDS no hace nada. Devuelve a cuántos chats llegó. */
  private async enviarTelegram(lista: NovedadTaller[]): Promise<number> {
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN')?.trim();
    const chats = (this.config.get<string>('TELEGRAM_CHAT_IDS') ?? '').split(',').map((c) => c.trim()).filter(Boolean);
    if (!token || !chats.length) return 0;
    const mensaje = mensajeAlertaTaller(lista, this.config.get<string>('APP_URL'));
    const resultados = await Promise.allSettled(chats.map((chat) => this.escribirChat(token, chat, mensaje)));
    for (const r of resultados) if (r.status === 'rejected') this.log.warn(`Telegram: ${(r.reason as Error).message}`);
    return resultados.filter((r) => r.status === 'fulfilled').length;
  }

  private async escribirChat(token: string, chat: string, text: string) {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, link_preview_options: { is_disabled: true } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const { description } = (await res.json().catch(() => ({}))) as { description?: string };
      throw new Error(`chat ${chat}: ${res.status} ${description ?? ''}`);
    }
  }
}

@ApiTags('avisos')
@ApiBearerAuth()
@Roles('DUENO', 'RECEPCION')
@Controller('avisos')
class AvisosController {
  constructor(private readonly push: PushService) {}

  @Get('clave')
  clave() {
    return this.push.clavePublica();
  }

  @HttpCode(204)
  @Post('suscripcion')
  suscribir(@Body() dto: SuscripcionDto, @UsuarioActual() u: UsuarioSesion) {
    return this.push.suscribir(dto, u.id);
  }

  @HttpCode(204)
  @Delete('suscripcion')
  quitar(@Body() dto: EquipoDto, @UsuarioActual() u: UsuarioSesion) {
    return this.push.quitar(dto.endpoint, u.id);
  }

  @HttpCode(204)
  @Post('prueba')
  probar(@Body() dto: EquipoDto, @UsuarioActual() u: UsuarioSesion) {
    return this.push.probar(dto.endpoint, u.id);
  }
}

@Module({
  imports: [ScheduleModule.forRoot(), RecordatoriosModule, PendientesModule],
  controllers: [AvisosController],
  providers: [AvisosService, PushService],
})
export class AvisosModule {}
