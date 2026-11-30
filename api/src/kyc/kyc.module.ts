import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { looksLikeImage } from '../common/image';
import { Transform } from 'class-transformer';
import { IsIn, IsISO31661Alpha2, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { desc, eq } from 'drizzle-orm';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt.guard';
import { Db, InjectDb } from '../db/db.module';
import { kycSubmissions, users } from '../db/schema';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Image en data URL base64, 4 Mo max une fois décodée. */
const IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = Math.ceil((4 * 1024 * 1024 * 4) / 3) + 40;

export class KycDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(80) legalLastName: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) firstNames: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Date de naissance au format AAAA-MM-JJ' }) birthDate: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(60) nationality: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(160) address: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(12) postalCode?: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(80) city: string;
  @IsIn(['PASSPORT', 'ID_CARD', 'RESIDENCE_PERMIT']) docType: 'PASSPORT' | 'ID_CARD' | 'RESIDENCE_PERMIT';
  @Matches(IMAGE_RE, { message: 'Photo du document invalide' }) @MaxLength(MAX_IMAGE_CHARS) frontImage: string;
  @IsOptional() @Matches(IMAGE_RE, { message: 'Photo du verso invalide' }) @MaxLength(MAX_IMAGE_CHARS) backImage?: string;
  @Matches(IMAGE_RE, { message: 'Selfie invalide' }) @MaxLength(MAX_IMAGE_CHARS) selfieImage: string;
}

function age(birth: string) {
  const d = new Date(birth + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return -1;
  const now = new Date();
  let a = now.getUTCFullYear() - d.getUTCFullYear();
  if (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate())) a--;
  return a;
}

/** Écrans 22 à 29 : vérification d'identité. La décision est prise par un administrateur. */
@Controller('kyc')
@UseGuards(JwtAuthGuard)
export class KycController {
  constructor(@InjectDb() private readonly db: Db) {}

  @Get()
  async status(@CurrentUser() u: AuthUser) {
    const [user] = await this.db.select({ kycStatus: users.kycStatus }).from(users).where(eq(users.id, u.sub));
    const [last] = await this.db
      .select({ status: kycSubmissions.status, rejectReason: kycSubmissions.rejectReason, createdAt: kycSubmissions.createdAt })
      .from(kycSubmissions)
      .where(eq(kycSubmissions.userId, u.sub))
      .orderBy(desc(kycSubmissions.createdAt))
      .limit(1);
    return { status: user.kycStatus, lastSubmission: last ?? null };
  }

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async submit(@CurrentUser() u: AuthUser, @Body() dto: KycDto) {
    const [user] = await this.db.select().from(users).where(eq(users.id, u.sub));
    if (user.kycStatus === 'VERIFIED') throw new BadRequestException('Identité déjà vérifiée');
    if (user.kycStatus === 'PENDING') throw new BadRequestException('Une vérification est déjà en cours');
    const a = age(dto.birthDate);
    if (a < 18 || a > 120) throw new BadRequestException('Il faut avoir au moins 18 ans pour utiliser KASHFLOW');
    if (dto.docType !== 'PASSPORT' && !dto.backImage) throw new BadRequestException('Le verso du document est requis');
    for (const img of [dto.frontImage, dto.backImage, dto.selfieImage]) {
      if (img && !looksLikeImage(img)) throw new BadRequestException("Une des photos n'est pas une image valide");
    }

    await this.db.transaction(async (tx) => {
      await tx.insert(kycSubmissions).values({ userId: u.sub, ...dto, postalCode: dto.postalCode ?? '', backImage: dto.backImage ?? null });
      await tx.update(users).set({ kycStatus: 'PENDING' }).where(eq(users.id, u.sub));
    });
    return { status: 'PENDING' };
  }
}

@Module({ controllers: [KycController] })
export class KycModule {}
