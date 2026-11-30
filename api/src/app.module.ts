import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { HealthController } from './health.controller';
import { UpdatesController } from './updates.controller';
import { AdminModule } from './admin/admin.module';
import { KycModule } from './kyc/kyc.module';
import { MoneyModule } from './money/money.module';
import { NotificationsModule } from './notifications/notifications.module';
import { DbModule } from './db/db.module';
import { RatesModule } from './rates/rates.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 60 }],
      // Uniquement pour les tests automatisés en local : jamais en production.
      skipIf: () => process.env.DISABLE_THROTTLE === 'true' && process.env.NODE_ENV !== 'production',
    }),
    DbModule,
    AuthModule,
    UsersModule,
    RatesModule,
    NotificationsModule,
    MoneyModule,
    KycModule,
    AdminModule,
  ],
  controllers: [HealthController, UpdatesController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
