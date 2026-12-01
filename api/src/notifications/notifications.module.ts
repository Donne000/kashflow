import { Controller, Get, Global, HttpCode, Injectable, Logger, Module, Param, Post, UseGuards } from '@nestjs/common';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt.guard';
import { Db, InjectDb } from '../db/db.module';
import { notifications } from '../db/schema';

type Kind = 'TRANSFER' | 'WALLET' | 'KYC' | 'SECURITY' | 'SUPPORT';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger('Notifications');
  constructor(@InjectDb() private readonly db: Db) {}

  /** N'échoue jamais : une notification ratée ne doit pas bloquer un paiement. */
  async notify(userId: string, kind: Kind, title: string, body: string, transferId?: string) {
    try {
      await this.db.insert(notifications).values({ userId, kind, title, body, transferId });
    } catch (e: any) {
      this.logger.warn(`Notification non enregistrée : ${e?.message}`);
    }
  }
}

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(@InjectDb() private readonly db: Db) {}

  @Get()
  async list(@CurrentUser() u: AuthUser) {
    const items = await this.db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, u.sub))
      .orderBy(desc(notifications.createdAt))
      .limit(100);
    const [{ unread }] = await this.db
      .select({ unread: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, u.sub), isNull(notifications.readAt)));
    return { unread, items };
  }

  @Post('read-all')
  @HttpCode(200)
  async readAll(@CurrentUser() u: AuthUser) {
    await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, u.sub), isNull(notifications.readAt)));
    return { ok: true };
  }

  @Post(':id/read')
  @HttpCode(200)
  async read(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, id), eq(notifications.userId, u.sub)));
    return { ok: true };
  }
}

@Global()
@Module({ controllers: [NotificationsController], providers: [NotificationsService], exports: [NotificationsService] })
export class NotificationsModule {}
