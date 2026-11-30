import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsISO31661Alpha2,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const phone = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(/[\s.-]/g, '') : value);
const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const PHONE_RE = /^\+[1-9]\d{7,14}$/;

export class CreateBeneficiaryDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(60) firstName: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(60) lastName: string;
  @Transform(upper) @IsISO31661Alpha2() country: string;
  @IsIn(['MOBILE_MONEY', 'BANK', 'CASH']) method: 'MOBILE_MONEY' | 'BANK' | 'CASH';

  @ValidateIf((o) => o.method === 'MOBILE_MONEY')
  @Transform(upper)
  @IsString()
  @IsNotEmpty()
  operator?: string;

  @ValidateIf((o) => o.method !== 'BANK')
  @Transform(phone)
  @Matches(PHONE_RE, { message: 'Numéro invalide (format international +229…)' })
  phone?: string;

  @ValidateIf((o) => o.method === 'BANK') @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(80) bankName?: string;
  @ValidateIf((o) => o.method === 'BANK') @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(40) accountNumber?: string;

  @IsOptional() @IsBoolean() favorite?: boolean;
}

export class CreateTransferDto {
  @IsString() @IsNotEmpty() beneficiaryId: string;
  /** Montant envoyé, en euros (ex. 100 ou 100.5) */
  @IsNumber({ maxDecimalPlaces: 2 }) sendAmount: number;
  /** Moyen de paiement prévu : les frais en dépendent (défaut Mobile Money). */
  @IsOptional() @IsIn(['MOBILE_MONEY', 'CARD', 'WALLET']) fundingMethod?: 'MOBILE_MONEY' | 'CARD' | 'WALLET';
  @IsOptional() @Transform(phone) @Matches(PHONE_RE, { message: 'Numéro Mobile Money invalide' }) payerPhone?: string;
}

export class ConfirmTransferDto {
  @Matches(/^\d{4}$/) pin: string;
  @IsIn(['MOBILE_MONEY', 'CARD', 'WALLET']) fundingMethod: 'MOBILE_MONEY' | 'CARD' | 'WALLET';
  @ValidateIf((o) => o.fundingMethod === 'MOBILE_MONEY')
  @Transform(phone)
  @Matches(PHONE_RE, { message: 'Numéro Mobile Money invalide' })
  payerPhone?: string;
  @ValidateIf((o) => o.fundingMethod === 'MOBILE_MONEY') @Transform(upper) @IsString() @IsNotEmpty() payerOperator?: string;
}

export class TopupDto {
  @IsNumber({ maxDecimalPlaces: 2 }) amount: number;
  @IsIn(['MOBILE_MONEY', 'CARD']) method: 'MOBILE_MONEY' | 'CARD';
  @ValidateIf((o) => o.method === 'MOBILE_MONEY')
  @Transform(phone)
  @Matches(PHONE_RE, { message: 'Numéro Mobile Money invalide' })
  phone?: string;
  @ValidateIf((o) => o.method === 'MOBILE_MONEY') @Transform(upper) @IsString() @IsNotEmpty() operator?: string;
}
