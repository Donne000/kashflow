import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt.guard';
import { Db, InjectDb } from '../db/db.module';
import { beneficiaries } from '../db/schema';
import { corridorFor } from '../rates/rates.module';
import { CreateBeneficiaryDto } from './dto';

@Controller('beneficiaries')
@UseGuards(JwtAuthGuard)
export class BeneficiariesController {
  constructor(@InjectDb() private readonly db: Db) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query('country') country?: string) {
    const conds = [eq(beneficiaries.userId, u.sub), isNull(beneficiaries.deletedAt)];
    if (country) conds.push(eq(beneficiaries.country, country.toUpperCase()));
    return this.db
      .select()
      .from(beneficiaries)
      .where(and(...conds))
      .orderBy(desc(beneficiaries.favorite), desc(beneficiaries.createdAt));
  }

  @Post()
  async create(@CurrentUser() u: AuthUser, @Body() dto: CreateBeneficiaryDto) {
    const corridor = corridorFor(dto.country);
    if (!corridor) throw new BadRequestException('Pays de destination non desservi');
    if (!(corridor.methods as readonly string[]).includes(dto.method)) {
      throw new BadRequestException('Mode de réception indisponible pour ce pays');
    }
    if (dto.method === 'MOBILE_MONEY' && !(corridor.operators as readonly string[]).includes(dto.operator!)) {
      throw new BadRequestException('Opérateur indisponible pour ce pays');
    }
    if (dto.phone && !dto.phone.startsWith(corridor.dial)) {
      throw new BadRequestException(`Le numéro doit commencer par ${corridor.dial}`);
    }
    const [b] = await this.db
      .insert(beneficiaries)
      .values({
        userId: u.sub,
        firstName: dto.firstName,
        lastName: dto.lastName,
        country: dto.country,
        method: dto.method,
        operator: dto.method === 'MOBILE_MONEY' ? dto.operator : null,
        phone: dto.method === 'BANK' ? null : dto.phone,
        bankName: dto.method === 'BANK' ? dto.bankName : null,
        accountNumber: dto.method === 'BANK' ? dto.accountNumber : null,
        favorite: dto.favorite ?? false,
      })
      .returning();
    return b;
  }

  @Patch(':id/favorite')
  async favorite(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: { favorite?: boolean }) {
    const [b] = await this.db
      .update(beneficiaries)
      .set({ favorite: !!body?.favorite })
      .where(and(eq(beneficiaries.id, id), eq(beneficiaries.userId, u.sub), isNull(beneficiaries.deletedAt)))
      .returning();
    if (!b) throw new NotFoundException('Bénéficiaire introuvable');
    return b;
  }

  /** Suppression logique : les transferts passés gardent leur bénéficiaire. */
  @Delete(':id')
  @HttpCode(200)
  async remove(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const [b] = await this.db
      .update(beneficiaries)
      .set({ deletedAt: new Date() })
      .where(and(eq(beneficiaries.id, id), eq(beneficiaries.userId, u.sub), isNull(beneficiaries.deletedAt)))
      .returning({ id: beneficiaries.id });
    if (!b) throw new NotFoundException('Bénéficiaire introuvable');
    return { ok: true };
  }
}
