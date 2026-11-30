import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Module, Put, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString, Matches, MaxLength } from 'class-validator';
import { eq } from 'drizzle-orm';
import { AuthService } from '../auth/auth.service';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt.guard';
import { Db, InjectDb } from '../db/db.module';
import { users } from '../db/schema';
import { looksLikeImage } from '../common/image';

/** Photo de profil : JPEG/PNG/WebP en data URL, 600 Ko maximum (l'app la réduit à ~512 px). */
const AVATAR_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const AVATAR_MAX_CHARS = 800_000;

class AvatarDto {
  @IsString()
  @MaxLength(AVATAR_MAX_CHARS, { message: 'Photo trop lourde (600 Ko maximum)' })
  @Matches(AVATAR_RE, { message: 'Format de photo non accepté (JPEG, PNG ou WebP)' })
  image: string;
}

@Controller('me')
@UseGuards(JwtAuthGuard)
export class MeController {
  constructor(
    private readonly auth: AuthService,
    @InjectDb() private readonly db: Db,
  ) {}

  @Get()
  me(@CurrentUser() u: AuthUser) {
    return this.auth.me(u.sub);
  }

  @Put('avatar')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async setAvatar(@CurrentUser() u: AuthUser, @Body() dto: AvatarDto) {
    if (!looksLikeImage(dto.image)) throw new BadRequestException("Ce fichier n'est pas une image valide");
    await this.db.update(users).set({ avatar: dto.image }).where(eq(users.id, u.sub));
    return this.auth.me(u.sub);
  }

  @Delete('avatar')
  @HttpCode(200)
  async deleteAvatar(@CurrentUser() u: AuthUser) {
    await this.db.update(users).set({ avatar: null }).where(eq(users.id, u.sub));
    return this.auth.me(u.sub);
  }
}

@Module({ controllers: [MeController] })
export class UsersModule {}
