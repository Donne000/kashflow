import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsISO31661Alpha2,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const normalizePhone = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/[\s.-]/g, '') : value;

// Format E.164 : +33612345621, +2290197454512
const PHONE_RE = /^\+[1-9]\d{7,14}$/;
// Au moins 8 caractères, une lettre et un chiffre
const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;

export class RegisterDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(60) firstName: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(60) lastName: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  email: string;
  @Transform(normalizePhone)
  @Matches(PHONE_RE, { message: 'Numéro de téléphone invalide (format international +33…)' })
  phone: string;
  @IsISO31661Alpha2() country: string;
  @Matches(PASSWORD_RE, {
    message: 'Le mot de passe doit contenir au moins 8 caractères, dont une lettre et un chiffre',
  })
  password: string;
}

export class LoginDto {
  /** Email ou numéro de téléphone */
  @Transform(trim) @IsString() @IsNotEmpty() identifier: string;
  @IsString() @IsNotEmpty() password: string;
}

export class VerifyPhoneDto {
  @IsString() @IsNotEmpty() userId: string;
  @Matches(/^\d{6}$/) code: string;
}

export class ResendOtpDto {
  @IsString() @IsNotEmpty() userId: string;
}

export class ForgotPasswordDto {
  @Transform(trim) @IsString() @IsNotEmpty() identifier: string;
}

export class ResetPasswordDto {
  @Transform(trim) @IsString() @IsNotEmpty() identifier: string;
  @Matches(/^\d{6}$/) code: string;
  @Matches(PASSWORD_RE, {
    message: 'Le mot de passe doit contenir au moins 8 caractères, dont une lettre et un chiffre',
  })
  newPassword: string;
}

export class RefreshDto {
  @IsString() @MinLength(20) refreshToken: string;
}

export class SetPinDto {
  @Length(4, 4) @Matches(/^\d{4}$/) pin: string;
  /** Obligatoire pour changer un code PIN déjà défini. */
  @IsOptional() @Matches(/^\d{4}$/) currentPin?: string;
}

export class ChangePasswordDto {
  @IsString() @IsNotEmpty() currentPassword: string;
  @Matches(PASSWORD_RE, {
    message: 'Le mot de passe doit contenir au moins 8 caractères, dont une lettre et un chiffre',
  })
  newPassword: string;
}

export class DeleteAccountDto {
  @IsString() @IsNotEmpty() password: string;
}

export class RevokeOthersDto {
  @IsString() @IsNotEmpty() refreshToken: string;
}

export class VerifyPinDto {
  @Matches(/^\d{4}$/) pin: string;
}
