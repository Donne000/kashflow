import { Controller, Get, Module, UseGuards } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { AuthUser, CurrentUser, JwtAuthGuard } from '../auth/jwt.guard';

@Controller('me')
@UseGuards(JwtAuthGuard)
export class MeController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  me(@CurrentUser() u: AuthUser) {
    return this.auth.me(u.sub);
  }
}

@Module({ controllers: [MeController] })
export class UsersModule {}
