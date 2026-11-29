import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { desc, eq } from 'drizzle-orm';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt.guard';
import { Db, InjectDb } from '../db/db.module';
import { walletEntries } from '../db/schema';
import { PaymentsService, publicPayment } from '../payments/payments.service';
import { MAX_CENTS, MIN_CENTS, toEuroCents } from '../rates/rates.module';
import { BadRequestException } from '@nestjs/common';
import { TopupDto } from './dto';

@Controller()
@UseGuards(JwtAuthGuard)
export class WalletController {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly paymentsService: PaymentsService,
  ) {}

  @Get('wallet')
  async wallet(@CurrentUser() u: AuthUser) {
    const balanceCents = await this.paymentsService.balanceCents(u.sub);
    const entries = await this.db
      .select()
      .from(walletEntries)
      .where(eq(walletEntries.userId, u.sub))
      .orderBy(desc(walletEntries.createdAt))
      .limit(50);
    return {
      balance: balanceCents / 100,
      currency: 'EUR',
      entries: entries.map((e) => ({ ...e, amount: e.amountCents / 100 })),
    };
  }

  @Post('wallet/topup')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async topup(@CurrentUser() u: AuthUser, @Body() dto: TopupDto) {
    const cents = toEuroCents(dto.amount);
    if (cents < MIN_CENTS || cents > MAX_CENTS) {
      throw new BadRequestException(`Montant entre ${MIN_CENTS / 100} € et ${MAX_CENTS / 100} €`);
    }
    const p = await this.paymentsService.startCollection({
      userId: u.sub,
      kind: 'WALLET_TOPUP',
      amountCents: cents,
      method: dto.method,
      phone: dto.phone,
      operator: dto.operator,
      description: 'Recharge wallet KASHFLOW',
    });
    return publicPayment(p);
  }

  @Get('payments/:id')
  payment(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.paymentsService.getPaymentForUser(id, u.sub);
  }
}
