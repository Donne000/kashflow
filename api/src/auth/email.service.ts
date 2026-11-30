import { Injectable, Logger } from '@nestjs/common';

/**
 * Envoi des e-mails (codes de vérification, mot de passe oublié).
 * - EMAIL_PROVIDER=console (par défaut) : le message est affiché dans les logs du serveur.
 * - EMAIL_PROVIDER=resend : API Resend (RESEND_API_KEY), expéditeur EMAIL_FROM (ex. noreply@kashflow.pro).
 * - EMAIL_PROVIDER=brevo : API Brevo (BREVO_API_KEY).
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger('E-mail');

  async send(to: { email: string; name?: string }, subject: string, html: string, text: string): Promise<void> {
    const provider = process.env.EMAIL_PROVIDER ?? 'console';
    if (provider === 'console') {
      this.logger.log(`[DEV] E-mail vers ${to.email} : ${text}`);
      return;
    }
    const fromEmail = process.env.EMAIL_FROM || 'noreply@kashflow.pro';
    const fromName = process.env.EMAIL_FROM_NAME || 'KASHFLOW';
    if (provider === 'resend') {
      const key = process.env.RESEND_API_KEY;
      if (!key) throw new Error('RESEND_API_KEY manquante');
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: `${fromName} <${fromEmail}>`, to: [to.email], subject, html, text }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        this.logger.error(`Resend ${res.status} : ${body.slice(0, 300)}`);
        throw new Error("L'e-mail n'a pas pu être envoyé");
      }
      this.logger.log(`E-mail envoyé à ${maskEmail(to.email)}`);
      return;
    }
    if (provider !== 'brevo') throw new Error(`Fournisseur e-mail "${provider}" non configuré`);
    const key = process.env.BREVO_API_KEY;
    if (!key) throw new Error('BREVO_API_KEY manquante');
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        to: [{ email: to.email, ...(to.name ? { name: to.name } : {}) }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      this.logger.error(`Brevo ${res.status} : ${body.slice(0, 300)}`);
      throw new Error("L'e-mail n'a pas pu être envoyé");
    }
    this.logger.log(`E-mail envoyé à ${maskEmail(to.email)}`);
  }
}

export function maskEmail(email: string) {
  const [user, domain] = email.split('@');
  if (!domain) return email;
  const visible = user.slice(0, Math.min(2, user.length));
  return `${visible}${'•'.repeat(Math.max(1, Math.min(6, user.length - visible.length)))}@${domain}`;
}

/** Gabarit HTML simple aux couleurs de KASHFLOW. */
export function codeEmail(firstName: string, intro: string, code: string) {
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#F5F6F2;font-family:Arial,Helvetica,sans-serif;color:#0B1B1C">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E2E6E1">
<tr><td style="background:#0F3D3E;padding:20px 28px;color:#FFFFFF;font-size:20px;font-weight:bold;letter-spacing:1px">KASH<span style="color:#F5B841">FLOW</span></td></tr>
<tr><td style="padding:28px">
<p style="margin:0 0 12px;font-size:16px">Bonjour ${escapeHtml(firstName)},</p>
<p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#5E6B6C">${intro}</p>
<div style="font-size:34px;font-weight:bold;letter-spacing:10px;text-align:center;background:#F5F6F2;border-radius:12px;padding:18px 0;color:#0F3D3E">${code}</div>
<p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#5E6B6C">Ce code expire dans 10 minutes. Ne le communiquez à personne, même à un conseiller KASHFLOW.<br>Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p>
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #E2E6E1;font-size:12px;color:#5E6B6C">KASHFLOW · Transferts d’argent simples et sécurisés</td></tr>
</table></td></tr></table></body></html>`;
  const text = `Bonjour ${firstName}, ${intro} Code : ${code}. Il expire dans 10 minutes. Ne le communiquez à personne.`;
  return { html, text };
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
