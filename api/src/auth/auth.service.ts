import {
  Logger,
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHmac, randomBytes, randomInt } from 'crypto';
import { and, desc, eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { Db, InjectDb } from '../db/db.module';
import { OtpPurpose, otps, refreshTokens, transfers, User, users, walletEntries } from '../db/schema';
import { RegisterDto } from './dto';
import { SmsService } from './sms.service';
import { codeEmail, EmailService, maskEmail } from './email.service';

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_DELAY_MS = 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const BCRYPT_COST = 12;
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCK_MS = 15 * 60 * 1000;
const DUMMY_HASH = bcrypt.hashSync('kashflow-dummy', BCRYPT_COST);

export type PublicUser = Omit<User, 'passwordHash' | 'pinHash' | 'pinFailedAttempts' | 'pinLockedUntil' | 'loginFailedAttempts' | 'loginLockedUntil' | 'deletedAt'> & { hasPin: boolean };

export function toPublicUser(u: User): PublicUser {
  const { passwordHash, pinHash, pinFailedAttempts, pinLockedUntil, loginFailedAttempts, loginLockedUntil, deletedAt, ...rest } = u;
  return { ...rest, hasPin: !!pinHash };
}

/** +33612345621 → +336 •• •• 56 21 */
/** Canal des codes de vérification : e-mail (gratuit, par défaut) ou SMS. */
export function otpChannel(): 'email' | 'sms' {
  return process.env.OTP_CHANNEL === 'sms' ? 'sms' : 'email';
}

export function maskPhone(phone: string): string {
  return `${phone.slice(0, 4)} •• •• ${phone.slice(-4, -2)} ${phone.slice(-2)}`;
}

const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_LOCK_MS = 15 * 60_000;
const ADMIN_REFRESH_TTL_MS = 12 * 3600_000;

function normalizeIdentifier(identifier: string) {
  const id = identifier.trim();
  return id.includes('@')
    ? ({ kind: 'email', value: id.toLowerCase() } as const)
    : ({ kind: 'phone', value: id.replace(/[\s.-]/g, '') } as const);
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly jwt: JwtService,
    private readonly sms: SmsService,
    private readonly email: EmailService,
  ) {}

  private hmac(value: string) {
    return createHmac('sha256', process.env.JWT_SECRET!).update(value).digest('hex');
  }

  private async findUserById(id: string) {
    const [u] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return u as User | undefined;
  }

  private async findByIdentifier(identifier: string) {
    const n = normalizeIdentifier(identifier);
    const [u] = await this.db
      .select()
      .from(users)
      .where(n.kind === 'email' ? eq(users.email, n.value) : eq(users.phone, n.value))
      .limit(1);
    return u as User | undefined;
  }

  // ---------- OTP ----------

  private async issueOtp(user: User, purpose: OtpPurpose) {
    const [last] = await this.db
      .select()
      .from(otps)
      .where(and(eq(otps.userId, user.id), eq(otps.purpose, purpose)))
      .orderBy(desc(otps.createdAt))
      .limit(1);
    if (last && Date.now() - last.createdAt.getTime() < OTP_RESEND_DELAY_MS) {
      throw new HttpException(
        'Veuillez patienter avant de demander un nouveau code',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.db.transaction(async (tx) => {
      await tx
        .update(otps)
        .set({ usedAt: new Date() })
        .where(and(eq(otps.userId, user.id), eq(otps.purpose, purpose), isNull(otps.usedAt)));
      await tx.insert(otps).values({
        userId: user.id,
        purpose,
        codeHash: this.hmac(`${user.id}:${code}`),
        expiresAt: new Date(Date.now() + OTP_TTL_MS),
      });
    });
    if (otpChannel() === 'sms' && purpose !== 'ADMIN_LOGIN') {
      await this.sms.send(user.phone, `KASHFLOW : votre code est ${code}. Il expire dans 10 minutes.`);
      return;
    }
    const intro =
      purpose === 'RESET_PASSWORD'
        ? 'Voici votre code pour choisir un nouveau mot de passe KASHFLOW :'
        : purpose === 'ADMIN_LOGIN'
          ? "Quelqu'un (vous, normalement) se connecte au tableau de bord administrateur KASHFLOW. Voici le code :"
          : 'Bienvenue sur KASHFLOW ! Voici votre code pour activer votre compte :';
    const { html, text } = codeEmail(user.firstName, intro, code);
    try {
      await this.email.send(
        { email: user.email, name: `${user.firstName} ${user.lastName}` },
        purpose === 'RESET_PASSWORD'
        ? `${code} — votre code de réinitialisation KASHFLOW`
        : purpose === 'ADMIN_LOGIN'
          ? `${code} — connexion administrateur KASHFLOW`
          : `${code} — votre code de vérification KASHFLOW`,
        html,
        text,
      );
    } catch (e: any) {
      // Secours : l'inscription ne doit pas bloquer si l'e-mail échoue ; l'admin retrouve le code dans les journaux.
      this.logger.error(`[SECOURS] E-mail non envoyé à ${user.email} (${e?.message}) — code ${code}`);
    }
  }

  /** Où le code a été envoyé, masqué (« ma••••@gmail.com » ou « +229 •• •• 30 57 »). */
  private destination(user: User) {
    return otpChannel() === 'sms'
      ? { channel: 'sms' as const, phoneMasked: maskPhone(user.phone), destinationMasked: maskPhone(user.phone) }
      : { channel: 'email' as const, phoneMasked: maskEmail(user.email), destinationMasked: maskEmail(user.email) };
  }

  private async consumeOtp(userId: string, purpose: OtpPurpose, code: string) {
    const [otp] = await this.db
      .select()
      .from(otps)
      .where(and(eq(otps.userId, userId), eq(otps.purpose, purpose), isNull(otps.usedAt)))
      .orderBy(desc(otps.createdAt))
      .limit(1);
    if (!otp || otp.expiresAt < new Date() || otp.attempts >= OTP_MAX_ATTEMPTS) {
      throw new BadRequestException('Code expiré, demandez-en un nouveau');
    }
    if (otp.codeHash !== this.hmac(`${userId}:${code}`)) {
      await this.db
        .update(otps)
        .set({ attempts: sql`${otps.attempts} + 1` })
        .where(eq(otps.id, otp.id));
      throw new BadRequestException('Code incorrect');
    }
    // Marquage conditionnel : empêche deux requêtes simultanées d'utiliser le même code.
    const used = await this.db
      .update(otps)
      .set({ usedAt: new Date() })
      .where(and(eq(otps.id, otp.id), isNull(otps.usedAt)))
      .returning({ id: otps.id });
    if (used.length === 0) throw new BadRequestException('Code déjà utilisé');
  }

  // ---------- Jetons ----------

  /**
   * Droits administrateur pour les numéros listés dans ADMIN_PHONES (format +229…, séparés par des virgules).
   * On se fonde sur le téléphone, vérifié par code SMS, et non sur l'e-mail (non vérifié).
   */
  private async ensureAdmin(user: User): Promise<User> {
    const list = (v?: string) => (v ?? '').split(',').map((p) => p.trim().toLowerCase().replace(/[\s.-]/g, '')).filter(Boolean);
    // On ne fait confiance qu'au moyen réellement vérifié par code : l'e-mail (mode e-mail) ou le téléphone (mode SMS).
    const match =
      otpChannel() === 'sms'
        ? list(process.env.ADMIN_PHONES).includes(user.phone)
        : list(process.env.ADMIN_EMAILS).includes(user.email.toLowerCase().replace(/[\s]/g, ''));
    if (user.isAdmin || !user.phoneVerified || !match) return user;
    const [u] = await this.db.update(users).set({ isAdmin: true }).where(eq(users.id, user.id)).returning();
    return u;
  }

  private async issueTokens(input: User, admin = false) {
    const user = await this.ensureAdmin(input);
    const isAdminSession = admin && user.isAdmin;
    const accessToken = this.jwt.sign(isAdminSession ? { sub: user.id, adm: true } : { sub: user.id });
    const refreshToken = randomBytes(48).toString('base64url');
    await this.db.insert(refreshTokens).values({
      userId: user.id,
      tokenHash: this.hmac(refreshToken),
      admin: isAdminSession,
      // Une session admin dure au plus 12 h ; une session de l'app 30 jours.
      expiresAt: new Date(Date.now() + (isAdminSession ? ADMIN_REFRESH_TTL_MS : REFRESH_TTL_MS)),
    });
    return { accessToken, refreshToken, user: toPublicUser(user) };
  }

  // ---------- Parcours ----------

  async register(dto: RegisterDto) {
    const [existing] = await this.db
      .select({ email: users.email })
      .from(users)
      .where(or(eq(users.email, dto.email), eq(users.phone, dto.phone)))
      .limit(1);
    if (existing) {
      throw new ConflictException(
        existing.email === dto.email
          ? 'Un compte existe déjà avec cet email'
          : 'Un compte existe déjà avec ce numéro',
      );
    }
    let user: User;
    try {
      [user] = await this.db
        .insert(users)
        .values({
          firstName: dto.firstName,
          lastName: dto.lastName,
          email: dto.email,
          phone: dto.phone,
          country: dto.country.toUpperCase(),
          passwordHash: await bcrypt.hash(dto.password, BCRYPT_COST),
        })
        .returning();
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Un compte existe déjà');
      throw e;
    }
    await this.issueOtp(user, 'VERIFY_PHONE');
    return { userId: user.id, ...this.destination(user) };
  }

  async verifyPhone(userId: string, code: string) {
    const user = await this.findUserById(userId);
    if (!user) throw new NotFoundException('Compte introuvable');
    await this.consumeOtp(userId, 'VERIFY_PHONE', code);
    const [updated] = await this.db
      .update(users)
      .set({ phoneVerified: true })
      .where(eq(users.id, userId))
      .returning();
    return this.issueTokens(updated);
  }

  async resendPhoneOtp(userId: string) {
    const user = await this.findUserById(userId);
    if (!user || user.phoneVerified) throw new BadRequestException('Aucune vérification en attente');
    await this.issueOtp(user, 'VERIFY_PHONE');
    return this.destination(user);
  }

  /**
   * Vérifie le mot de passe avec verrou anti force brute :
   * 10 échecs d'affilée → compte bloqué 15 minutes (même si l'attaquant change d'adresse IP).
   */
  private async checkPassword(identifier: string, password: string): Promise<User> {
    const user = await this.findByIdentifier(identifier);
    if (user?.loginLockedUntil && user.loginLockedUntil > new Date()) {
      const min = Math.ceil((user.loginLockedUntil.getTime() - Date.now()) / 60_000);
      throw new HttpException(`Trop de tentatives. Réessayez dans ${min} min ou réinitialisez votre mot de passe.`, HttpStatus.TOO_MANY_REQUESTS);
    }
    // On compare toujours un hash pour ne pas révéler (par le temps de réponse) si le compte existe.
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      if (user) {
        const attempts = user.loginFailedAttempts + 1;
        await this.db
          .update(users)
          .set(
            attempts >= LOGIN_MAX_ATTEMPTS
              ? { loginFailedAttempts: 0, loginLockedUntil: new Date(Date.now() + LOGIN_LOCK_MS) }
              : { loginFailedAttempts: attempts },
          )
          .where(eq(users.id, user.id));
        if (attempts >= LOGIN_MAX_ATTEMPTS) this.logger.warn(`Compte ${user.id} bloqué 15 min après ${attempts} mots de passe erronés`);
      }
      throw new UnauthorizedException('Identifiants incorrects');
    }
    if (user.loginFailedAttempts || user.loginLockedUntil) {
      await this.db.update(users).set({ loginFailedAttempts: 0, loginLockedUntil: null }).where(eq(users.id, user.id));
    }
    return user;
  }

  async login(identifier: string, password: string) {
    const user = await this.checkPassword(identifier, password);
    if (!user.phoneVerified) {
      await this.issueOtp(user, 'VERIFY_PHONE').catch(() => undefined);
      return {
        status: 'PHONE_NOT_VERIFIED' as const,
        userId: user.id,
        ...this.destination(user),
      };
    }
    return { status: 'OK' as const, ...(await this.issueTokens(user)) };
  }

  // ---------- Tableau de bord admin : mot de passe + code e-mail ----------

  /** Étape 1 : mot de passe d'un compte administrateur → code à 6 chiffres envoyé par e-mail. */
  async adminLogin(identifier: string, password: string) {
    const user = await this.checkPassword(identifier, password);
    // Réponse volontairement vague : ne révèle pas quels comptes sont administrateurs.
    if (!user.isAdmin || !user.phoneVerified) throw new UnauthorizedException('Identifiants incorrects');
    await this.issueOtp(user, 'ADMIN_LOGIN');
    this.logger.log(`Connexion admin demandée pour ${user.id}`);
    return { status: 'CODE_SENT' as const, userId: user.id, destinationMasked: maskEmail(user.email) };
  }

  /** Étape 2 : code reçu par e-mail → session admin (jetons marqués admin). */
  async adminVerify(userId: string, code: string) {
    const user = await this.findUserById(userId);
    if (!user || !user.isAdmin) throw new UnauthorizedException('Code incorrect');
    await this.consumeOtp(userId, 'ADMIN_LOGIN', code);
    this.logger.log(`Session admin ouverte pour ${user.id}`);
    return this.issueTokens(user, true);
  }

  async forgotPassword(identifier: string) {
    const user = await this.findByIdentifier(identifier);
    if (user) await this.issueOtp(user, 'RESET_PASSWORD').catch(() => undefined);
    // Réponse identique que le compte existe ou non.
    return { ok: true };
  }

  async resetPassword(identifier: string, code: string, newPassword: string) {
    const user = await this.findByIdentifier(identifier);
    if (!user) throw new BadRequestException('Code expiré, demandez-en un nouveau');
    await this.consumeOtp(user.id, 'RESET_PASSWORD', code);
    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ passwordHash }).where(eq(users.id, user.id));
      await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.userId, user.id), isNull(refreshTokens.revokedAt)));
    });
    return { ok: true };
  }

  async refresh(refreshToken: string) {
    // Révocation atomique : un même jeton ne peut être échangé qu'une fois.
    const [revoked] = await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(refreshTokens.tokenHash, this.hmac(refreshToken)),
          isNull(refreshTokens.revokedAt),
          sql`${refreshTokens.expiresAt} > now()`,
        ),
      )
      .returning({ userId: refreshTokens.userId, admin: refreshTokens.admin, expiresAt: refreshTokens.expiresAt });
    if (!revoked) throw new UnauthorizedException('Session expirée');
    const user = await this.findUserById(revoked.userId);
    if (!user) throw new UnauthorizedException('Session expirée');
    if (revoked.admin) {
      // Une session admin ne se prolonge pas au-delà de sa durée initiale.
      if (!user.isAdmin) throw new UnauthorizedException('Session expirée');
      const accessToken = this.jwt.sign({ sub: user.id, adm: true });
      const next = randomBytes(48).toString('base64url');
      await this.db.insert(refreshTokens).values({ userId: user.id, tokenHash: this.hmac(next), admin: true, expiresAt: revoked.expiresAt });
      return { accessToken, refreshToken: next, user: toPublicUser(user) };
    }
    return this.issueTokens(user);
  }

  // ---------- Sécurité du compte (écran 48) ----------

  async changePassword(userId: string, current: string, next: string) {
    const user = await this.findUserById(userId);
    if (!user || !(await bcrypt.compare(current, user.passwordHash))) {
      throw new UnauthorizedException('Mot de passe actuel incorrect');
    }
    if (current === next) throw new BadRequestException('Choisissez un mot de passe différent');
    await this.db
      .update(users)
      .set({ passwordHash: await bcrypt.hash(next, BCRYPT_COST), loginFailedAttempts: 0, loginLockedUntil: null })
      .where(eq(users.id, userId));
    return { ok: true };
  }

  /** Sessions de l'app encore ouvertes (une par appareil connecté). */
  async sessions(userId: string, currentRefresh?: string) {
    const rows = await this.db
      .select({ id: refreshTokens.id, tokenHash: refreshTokens.tokenHash, createdAt: refreshTokens.createdAt, expiresAt: refreshTokens.expiresAt })
      .from(refreshTokens)
      .where(
        and(
          eq(refreshTokens.userId, userId),
          eq(refreshTokens.admin, false),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(refreshTokens.createdAt));
    const cur = currentRefresh ? this.hmac(currentRefresh) : null;
    return rows.map((r) => ({ id: r.id, lastActive: r.createdAt, current: r.tokenHash === cur }));
  }

  async revokeOtherSessions(userId: string, keepRefresh: string) {
    const keep = this.hmac(keepRefresh);
    const res = await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.userId, userId), ne(refreshTokens.tokenHash, keep), isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id });
    return { revoked: res.length };
  }

  /**
   * Suppression du compte à la demande de l'utilisateur : refusée tant qu'il reste de l'argent ou un envoi en cours.
   * Les données personnelles sont effacées ; l'historique des transactions reste (obligation comptable).
   */
  async deleteAccount(userId: string, password: string) {
    const user = await this.findUserById(userId);
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new UnauthorizedException('Mot de passe incorrect');
    const [{ balance }] = await this.db
      .select({ balance: sql<number>`coalesce(sum(${walletEntries.amountCents}),0)::int` })
      .from(walletEntries)
      .where(eq(walletEntries.userId, userId));
    if (balance > 0) throw new BadRequestException('Retirez d’abord le solde de votre wallet avant de supprimer le compte.');
    const [pending] = await this.db
      .select({ id: transfers.id })
      .from(transfers)
      .where(and(eq(transfers.userId, userId), inArray(transfers.status, ['PAID', 'PAYOUT_PENDING'])))
      .limit(1);
    if (pending) throw new BadRequestException('Un envoi est en cours : attendez qu’il soit livré.');
    await this.db
      .update(users)
      .set({
        firstName: 'Compte',
        lastName: 'supprimé',
        email: `supprime-${user.id}@kashflow.invalid`,
        phone: `+000${user.id}`,
        passwordHash: await bcrypt.hash(randomBytes(24).toString('hex'), 4),
        pinHash: null,
        avatar: null,
        isAdmin: false,
        deletedAt: new Date(),
      })
      .where(eq(users.id, userId));
    await this.db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.userId, userId));
    return { ok: true };
  }

  async logout(refreshToken: string) {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.tokenHash, this.hmac(refreshToken)), isNull(refreshTokens.revokedAt)));
    return { ok: true };
  }

  // ---------- Code PIN (confirmation des transferts) ----------

  async setPin(userId: string, pin: string, currentPin?: string) {
    const existing = await this.findUserById(userId);
    // Un code PIN déjà défini ne peut être changé qu'en donnant l'ancien (un jeton volé ne suffit pas).
    if (existing?.pinHash) {
      if (!currentPin) throw new BadRequestException('Entrez votre code PIN actuel');
      await this.verifyPin(userId, currentPin);
    }
    if (/^(\d)\1{3}$/.test(pin) || ['1234', '4321', '0123', '9876'].includes(pin)) {
      throw new BadRequestException('Code PIN trop simple');
    }
    await this.db
      .update(users)
      .set({ pinHash: await bcrypt.hash(pin, BCRYPT_COST) })
      .where(eq(users.id, userId));
    return { ok: true };
  }

  async verifyPin(userId: string, pin: string) {
    const user = await this.findUserById(userId);
    if (!user?.pinHash) throw new BadRequestException('Aucun code PIN défini');
    if (user.pinLockedUntil && user.pinLockedUntil > new Date()) {
      const min = Math.ceil((user.pinLockedUntil.getTime() - Date.now()) / 60000);
      throw new HttpException(`Trop d'essais. Réessayez dans ${min} min.`, HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!(await bcrypt.compare(pin, user.pinHash))) {
      // Compteur incrémenté en SQL : pas de perte d'essai si deux requêtes arrivent ensemble.
      const [u] = await this.db
        .update(users)
        .set({ pinFailedAttempts: sql`${users.pinFailedAttempts} + 1` })
        .where(eq(users.id, userId))
        .returning({ attempts: users.pinFailedAttempts });
      if (u.attempts >= PIN_MAX_ATTEMPTS) {
        await this.db
          .update(users)
          .set({ pinFailedAttempts: 0, pinLockedUntil: new Date(Date.now() + PIN_LOCK_MS) })
          .where(eq(users.id, userId));
        throw new HttpException('Code PIN bloqué pendant 15 minutes', HttpStatus.TOO_MANY_REQUESTS);
      }
      throw new UnauthorizedException(`Code PIN incorrect (${PIN_MAX_ATTEMPTS - u.attempts} essai(s) restant(s))`);
    }
    if (user.pinFailedAttempts > 0) {
      await this.db.update(users).set({ pinFailedAttempts: 0 }).where(eq(users.id, userId));
    }
    return { ok: true };
  }

  async me(userId: string) {
    const user = await this.findUserById(userId);
    if (!user) throw new NotFoundException();
    return toPublicUser(user);
  }
}
