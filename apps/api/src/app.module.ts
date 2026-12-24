import { Module } from '@nestjs/common';
import { BODEGA_ACTIVA } from '@taller/shared';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validarEntorno } from './config/env.validation';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { RolesGuard } from './common/roles.guard';
import { HealthModule } from './health/health.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { ClientesModule } from './clientes/clientes.module';
import { VehiculosModule } from './vehiculos/vehiculos.module';
import { TiposServicioModule } from './tipos-servicio/tipos-servicio.module';
import { OrdenesModule } from './ordenes/ordenes.module';
import { RecordatoriosModule } from './recordatorios/recordatorios.module';
import { PendientesModule } from './pendientes/pendientes.module';
import { AvisosModule } from './avisos/avisos.module';
import { EstadisticasModule } from './estadisticas/estadisticas.module';
import { ReportesModule } from './reportes/reportes.module';
import { ImportacionesModule } from './importaciones/importaciones.module';
import { LandingModule } from './landing/landing.module';
import { BodegaModule } from './bodega/bodega.module';
import { OcultarCostosInterceptor } from './common/ocultar-costos.interceptor';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validarEntorno }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    HealthModule,
    AuthModule,
    UsuariosModule,
    ClientesModule,
    VehiculosModule,
    TiposServicioModule,
    OrdenesModule,
    RecordatoriosModule,
    PendientesModule,
    AvisosModule,
    EstadisticasModule,
    ReportesModule,
    ImportacionesModule,
    LandingModule,
    // Bodega apagada hasta integrarla (ver BODEGA_ACTIVA en packages/shared/src/bodega.ts).
    ...(BODEGA_ACTIVA ? [BodegaModule] : []),
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    // Costos y márgenes de bodega: solo los ve el dueño.
    { provide: APP_INTERCEPTOR, useClass: OcultarCostosInterceptor },
  ],
})
export class AppModule {}
