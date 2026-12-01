import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import {
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResendOtpDto,
  ResetPasswordDto,
  SetPinDto,
  VerifyPhoneDto,
  VerifyPinDto, ChangePasswordDto, DeleteAccountDto, RevokeOthersDto } from './dto';
import { AuthUser, CurrentUser, JwtAuthGuard } from './jwt.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('verify-phone')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verifyPhone(@Body() dto: VerifyPhoneDto) {
    return this.auth.verifyPhone(dto.userId, dto.code);
  }

  @Post('resend-otp')
  @HttpCode(200)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  resend(@Body() dto: ResendOtpDto) {
    return this.auth.resendPhoneOtp(dto.userId);
  }

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.identifier, dto.password);
  }

  @Post('admin/login')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  adminLogin(@Body() dto: LoginDto) {
    return this.auth.adminLogin(dto.identifier, dto.password);
  }

  @Post('admin/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  adminVerify(@Body() dto: VerifyPhoneDto) {
    return this.auth.adminVerify(dto.userId, dto.code);
  }

  @Post('forgot-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  forgot(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto.identifier);
  }

  @Post('reset-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  reset(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto.identifier, dto.code, dto.newPassword);
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Body() dto: RefreshDto) {
    return this.auth.logout(dto.refreshToken);
  }

  @Post('pin')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  setPin(@CurrentUser() u: AuthUser, @Body() dto: SetPinDto) {
    return this.auth.setPin(u.sub, dto.pin, dto.currentPin);
  }

  @Post('change-password')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  changePassword(@CurrentUser() u: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(u.sub, dto.currentPassword, dto.newPassword);
  }

  /** L'app envoie son jeton de rafraîchissement pour reconnaître « cet appareil ». */
  @Post('sessions')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  sessions(@CurrentUser() u: AuthUser, @Body() body: { refreshToken?: string }) {
    return this.auth.sessions(u.sub, typeof body?.refreshToken === 'string' ? body.refreshToken : undefined);
  }

  @Post('sessions/revoke-others')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  revokeOthers(@CurrentUser() u: AuthUser, @Body() dto: RevokeOthersDto) {
    return this.auth.revokeOtherSessions(u.sub, dto.refreshToken);
  }

  @Post('delete-account')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  deleteAccount(@CurrentUser() u: AuthUser, @Body() dto: DeleteAccountDto) {
    return this.auth.deleteAccount(u.sub, dto.password);
  }

  @Post('pin/verify')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verifyPin(@CurrentUser() u: AuthUser, @Body() dto: VerifyPinDto) {
    return this.auth.verifyPin(u.sub, dto.pin);
  }
}
