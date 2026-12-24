import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { TALLER, type NotificacionTaller } from '@taller/shared';
import * as webpush from 'web-push';
import { PrismaService } from '../prisma/prisma.service';

export interface Suscripcion {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Servidores de notificaciones de los navegadores. La API solo escribe ahí, no a cualquier dirección que le manden. */
const SERVIDORES_PUSH = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;

function esServidorPush(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && SERVIDORES_PUSH.test(u.hostname);
  } catch {
    return false;
  }
}

/** Notificaciones del navegador. Cada equipo que las activa queda guardado como una suscripción. */
@Injectable()
export class PushService {
  private readonly log = new Logger(PushService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Las claves se crean solas la primera vez: así no hay nada que configurar en el servidor. */
  private async claves() {
    const actuales = await this.prisma.clavePush.findUnique({ where: { id: 1 } });
    if (actuales) return actuales;
    const { publicKey, privateKey } = webpush.generateVAPIDKeys();
    await this.prisma.clavePush.createMany({ data: { id: 1, publica: publicKey, privada: privateKey }, skipDuplicates: true });
    return this.prisma.clavePush.findUniqueOrThrow({ where: { id: 1 } });
  }

  async clavePublica() {
    return { clave: (await this.claves()).publica };
  }

  async suscribir(s: Suscripcion, usuarioId: number) {
    if (!esServidorPush(s.endpoint)) throw new BadRequestException('Este navegador no permite recibir notificaciones');
    await this.prisma.suscripcionPush.upsert({ where: { endpoint: s.endpoint }, update: { ...s, usuarioId }, create: { ...s, usuarioId } });
  }

  async quitar(endpoint: string, usuarioId: number) {
    await this.prisma.suscripcionPush.deleteMany({ where: { endpoint, usuarioId } });
  }

  async probar(endpoint: string, usuarioId: number) {
    const s = await this.prisma.suscripcionPush.findFirst({ where: { endpoint, usuarioId } });
    if (!s) throw new BadRequestException('Active primero las notificaciones en este equipo');
    const aviso = { titulo: 'Notificaciones activadas', cuerpo: 'Cada mañana a las 8:00 le recordaremos a qué clientes avisar.', url: '/' };
    // Recién creada, Google a veces responde 410 ("ya no existe") durante unos segundos: se reintenta antes de darla por perdida.
    for (const espera of [0, 1500, 3000, 5000]) {
      await new Promise((listo) => setTimeout(listo, espera));
      if (await this.enviar([s], aviso, false)) return;
    }
    throw new BadRequestException('No se pudo enviar la prueba. Intente de nuevo en unos minutos.');
  }

  /** A todos los equipos de usuarios activos. Devuelve a cuántos llegó. */
  async enviarATodos(aviso: NotificacionTaller): Promise<number> {
    return this.enviar(await this.prisma.suscripcionPush.findMany({ where: { usuario: { activo: true, rol: { in: ['DUENO', 'RECEPCION'] } } } }), aviso);
  }

  private async enviar(suscripciones: Suscripcion[], aviso: NotificacionTaller, borrarCaducadas = true): Promise<number> {
    if (!suscripciones.length) return 0;
    const { publica, privada } = await this.claves();
    const opciones: webpush.RequestOptions = {
      vapidDetails: { subject: TALLER.web, publicKey: publica, privateKey: privada },
      // Con el equipo apagado, el navegador la entrega al encenderlo ese mismo día; al siguiente ya sale otra.
      TTL: 23 * 3600,
      timeout: 15_000,
    };
    const resultados = await Promise.all(
      suscripciones.map(async ({ endpoint, p256dh, auth }) => {
        try {
          await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(aviso), opciones);
          return true;
        } catch (e) {
          const estado = (e as webpush.WebPushError).statusCode;
          // 404 / 410: la persona quitó el permiso o borró el navegador; ese equipo ya no existe.
          if (borrarCaducadas && (estado === 404 || estado === 410)) await this.prisma.suscripcionPush.deleteMany({ where: { endpoint } });
          else this.log.warn(`Notificación web: ${estado ?? (e as Error).message}`);
          return false;
        }
      }),
    );
    return resultados.filter(Boolean).length;
  }
}
