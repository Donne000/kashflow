import {
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { PaymentsService } from './payments.service';

@Controller()
@SkipThrottle()
export class WebhooksController {
  constructor(private readonly payments: PaymentsService) {}

  /** Notifications des prestataires (signature vérifiée par le prestataire concerné). */
  @Post('webhooks/:provider')
  @HttpCode(200)
  webhook(@Param('provider') provider: string, @Req() req: Request & { rawBody?: Buffer }) {
    return this.payments.handleWebhook(provider, req.rawBody, req.headers);
  }

  /** Page de retour après paiement sur la page hébergée du prestataire. */
  @Get('payment-return')
  @Header('content-type', 'text/html; charset=utf-8')
  paymentReturn() {
    return `<!doctype html><html lang="fr"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>KASHFLOW</title>
<style>body{font-family:system-ui,sans-serif;background:#0F3D3E;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;padding:24px}</style></head>
<body><div><h1>Paiement terminé</h1><p>Merci ! Vous pouvez fermer cette page (sur iPhone : fermez cet onglet pour revenir à KASHFLOW).</p><p style="opacity:.8">Si vous payiez un vendeur, il est prévenu automatiquement.</p></div></body></html>`;
  }

  // ---------- Page de paiement simulée (PAYMENT_PROVIDER=sandbox uniquement) ----------

  private assertSandbox() {
    if (this.payments.provider.name !== 'sandbox') throw new ForbiddenException();
  }

  @Get('sandbox/pay/:id')
  @Header('content-type', 'text/html; charset=utf-8')
  async page(@Param('id') id: string) {
    this.assertSandbox();
    const p = await this.payments.getPayment(id);
    const amount =
      p.currency === 'EUR'
        ? (p.amount / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
        : `${p.amount.toLocaleString('fr-FR')} F CFA`;
    const done = p.status !== 'PENDING';
    return `<!doctype html><html lang="fr"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Paiement de test — KASHFLOW</title>
<style>body{font-family:system-ui,sans-serif;background:#F5F6F2;color:#0B1B1C;margin:0;padding:24px;display:flex;justify-content:center}
.card{background:#fff;border:1px solid #E2E6E1;border-radius:16px;padding:24px;max-width:380px;width:100%}
.tag{display:inline-block;background:#FBF0DC;color:#B7791F;font-weight:700;font-size:12px;padding:4px 8px;border-radius:999px}
h1{font-size:28px;margin:16px 0 4px}p{color:#5E6B6C}button{width:100%;height:50px;border-radius:14px;border:0;font-size:16px;font-weight:600;margin-top:12px;cursor:pointer}
.ok{background:#0F3D3E;color:#fff}.ko{background:#fff;color:#D64545;border:1.5px solid #E2E6E1}</style></head>
<body><div class="card"><span class="tag">MODE TEST — aucun argent réel</span>
<h1>${amount}</h1><p>${p.method === 'CARD' ? 'Paiement par carte' : 'Paiement Mobile Money'} · réf. ${p.id}</p>
${done ? `<p><b>Paiement ${p.status === 'SUCCEEDED' ? 'réussi ✅' : 'refusé ❌'}</b>. Vous pouvez revenir dans l'application.</p>` : `
<form method="post" action="${id}/succeed"><button class="ok">Simuler un paiement réussi</button></form>
<form method="post" action="${id}/fail"><button class="ko">Simuler un refus</button></form>`}
</div></body></html>`;
  }

  @Post('sandbox/pay/:id/:result')
  @Header('content-type', 'text/html; charset=utf-8')
  async simulate(@Param('id') id: string, @Param('result') result: string) {
    this.assertSandbox();
    await this.payments.settleCollection(id, result === 'succeed', 'Paiement refusé (simulation)');
    return `<!doctype html><meta http-equiv="refresh" content="0;url=../${id}">`;
  }
}
