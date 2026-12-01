// Parcours complet avec PAYMENT_PROVIDER=saspay contre le faux serveur SasPay (test/saspay-mock.mjs).
// API lancée avec SASPAY_BASE_URL=http://localhost:4010/api/v1, SASPAY_SECRET_KEY=sk_test_kashflow_mock,
// SASPAY_WEBHOOK_SECRET=whsec_test et logs dans api.log.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

const API = process.env.API_URL ?? 'http://localhost:3000/v1';
const MOCK = 'http://localhost:4010/api/v1';
const SECRET = 'whsec_test';
const LOG = process.env.LOG_FILE ?? 'api.log';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, body, token, headers = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
  const text = await res.text();
  try { return { status: res.status, body: JSON.parse(text) }; } catch { return { status: res.status, body: text }; }
}

function webhook(event, data, { secret = SECRET, ts = Math.floor(Date.now() / 1000) } = {}) {
  const raw = JSON.stringify({ event, data });
  const sig = createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex');
  return call('POST', '/webhooks/saspay', raw, null, { 'x-webhook-signature': sig, 'x-webhook-timestamp': String(ts), 'x-webhook-event': event });
}

const mockLog = async () => (await (await fetch(`${MOCK}/__last`)).json());
const last = async (url) => (await mockLog()).findLast((r) => r.url === url);

async function user() {
  const rnd = Math.floor(Math.random() * 1e8).toString().padStart(8, '0');
  const phone = `+3367${rnd}`;
  const reg = await call('POST', '/auth/register', { firstName: 'Awa', lastName: 'Sossou', email: `sas${rnd}@kashflow.dev`, phone, country: 'FR', password: 'Kashflow2026' });
  await sleep(200);
  const code = [...readFileSync(LOG, 'utf8').matchAll(new RegExp(`E-mail vers ${`sas${rnd}@kashflow.dev`.replace(/[.+]/g, (c) => '\\' + c)} : .*?Code : (\\d{6})`, 'g'))].at(-1)[1];
  const v = await call('POST', '/auth/verify-phone', { userId: reg.body.userId, code });
  await call('POST', '/auth/pin', { pin: '2580' }, v.body.accessToken);
  return v.body.accessToken;
}

async function waitStatus(tk, id, wanted) {
  for (let i = 0; i < 20; i++) {
    const t = await call('GET', `/transfers/${id}`, null, tk);
    if (t.body.status === wanted) return t.body;
    await sleep(200);
  }
  assert.fail(`statut ${wanted} jamais atteint`);
}

test('SasPay : Mobile Money push → webhook signé → versement automatique → livré', async () => {
  const tk = await user();
  const b = await call('POST', '/beneficiaries', { firstName: 'Mariette', lastName: 'Hounsou', country: 'BJ', method: 'MOBILE_MONEY', operator: 'MTN', phone: '+2290197454512' }, tk);
  const t = await call('POST', '/transfers', { beneficiaryId: b.body.id, sendAmount: 100, fundingMethod: 'MOBILE_MONEY', payerPhone: '+2290146972565' }, tk);

  const before = (await mockLog()).length;
  const c = await call('POST', `/transfers/${t.body.id}/confirm`, { pin: '2580', fundingMethod: 'MOBILE_MONEY', payerPhone: '+2290146972565', payerOperator: 'MTN' }, tk);
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.equal(c.body.payment.checkoutUrl, null, 'MTN Bénin = push, pas de redirection');

  const sp = await last('/payments/softpay/');
  // 100 € + 2,50 € de commission + frais Mobile Money Bénin (2,2 % + 0,20 €) = 105,02 € → F CFA arrondis au supérieur
  assert.equal(t.body.total, 105.02);
  assert.equal(sp.body.amount, `${Math.ceil(10502 * 655.957 / 100)}.00`);
  assert.equal(sp.body.currency, 'XOF');
  assert.equal(sp.body.country, 'BJ');
  assert.equal(sp.body.network, 'mtn_bj');
  assert.equal(sp.body.customer.phone, '+2290146972565');
  assert.equal(sp.headers.authorization, 'Bearer sk_test_kashflow_mock');
  assert.equal(sp.headers['idempotency-key'], c.body.payment.id);

  // Webhooks invalides rejetés, sans effet
  const data = { id: sp.resId, status: 'SUCCESS', currency: 'XOF', network: 'mtn_bj' };
  assert.equal((await webhook('transaction.success', data, { secret: 'mauvais' })).status, 401);
  assert.equal((await webhook('transaction.success', data, { ts: Math.floor(Date.now() / 1000) - 600 })).status, 401);
  assert.equal((await call('GET', `/transfers/${t.body.id}`, null, tk)).body.status, 'AWAITING_PAYMENT');

  // Webhook valide (envoyé deux fois) → payé → versement SasPay lancé.
  // Le serveur reconfirme le statut auprès de SasPay avant de créditer : un webhook seul ne suffit pas.
  assert.equal((await webhook('transaction.success', data)).status, 200);
  assert.equal((await call('GET', `/transfers/${t.body.id}`, null, tk)).body.status, 'AWAITING_PAYMENT', 'non confirmé par SasPay → ignoré');
  await fetch(`${MOCK}/__set/${sp.resId}/SUCCESS`);
  assert.equal((await webhook('transaction.success', data)).status, 200);
  assert.equal((await webhook('transaction.success', data)).status, 200);
  await waitStatus(tk, t.body.id, 'PAYOUT_PENDING');
  const payouts = (await mockLog()).slice(before).filter((r) => r.url === '/payouts/initialize/');
  assert.equal(payouts.length, 1, 'un seul versement malgré le webhook en double');
  const po = payouts[0];
  assert.deepEqual(
    { amount: po.body.amount, currency: po.body.currency, country: po.body.country, method: po.body.method, msisdn: po.body.recipient.msisdn, fee: po.body.fee_charge_mode },
    { amount: '65596.00', currency: 'XOF', country: 'BJ', method: 'mtn_bj', msisdn: '0197454512', fee: 'ADD_ON' },
  );

  // Versement confirmé par webhook → livré
  await fetch(`${MOCK}/__set/${po.resId}/SUCCESS`);
  assert.equal((await webhook('transaction.success', { id: po.resId, status: 'SUCCESS' })).status, 200);
  await waitStatus(tk, t.body.id, 'DELIVERED');
});

test('SasPay : carte via page hébergée, confirmation par vérification de statut (webhook perdu)', async () => {
  const tk = await user();
  const top = await call('POST', '/wallet/topup', { amount: 20, method: 'CARD' }, tk);
  assert.equal(top.status, 201, JSON.stringify(top.body));
  assert.match(top.body.checkoutUrl, /^https:\/\/checkout\.saspay\.test\//);
  const cs = await last('/checkout-sessions/');
  // 20 € + frais carte 5 % = 21,06 € ; le wallet est crédité de 20 €
  assert.equal(cs.body.amount, `${Math.ceil(2106 * 655.957 / 100)}.00`);
  assert.equal(cs.body.currency, 'XOF');
  assert.ok(cs.body.return_url.endsWith('/payment-return'));

  // Le client paie, mais aucun webhook n'arrive : la vérification de statut prend le relais.
  await fetch(`${MOCK}/__set/${cs.resId}/SUCCESS`);
  assert.equal((await call('GET', `/payments/${top.body.id}`, null, tk)).body.status, 'PENDING', 'pas de vérification avant 15 s');
  await sleep(15_500);
  assert.equal((await call('GET', `/payments/${top.body.id}`, null, tk)).body.status, 'SUCCEEDED');
  assert.equal((await call('GET', '/wallet', null, tk)).body.balance, 20);
});

test('SasPay : versement refusé → transfert échoué et remboursé', async () => {
  const tk = await user();
  const b = await call('POST', '/beneficiaries', { firstName: 'Koffi', lastName: 'Mensah', country: 'BJ', method: 'MOBILE_MONEY', operator: 'MOOV', phone: '+2290190000001' }, tk);
  const t = await call('POST', '/transfers', { beneficiaryId: b.body.id, sendAmount: 10, fundingMethod: 'MOBILE_MONEY', payerPhone: '+2290146972565' }, tk);
  const c = await call('POST', `/transfers/${t.body.id}/confirm`, { pin: '2580', fundingMethod: 'MOBILE_MONEY', payerPhone: '+2290146972565', payerOperator: 'MOOV' }, tk);
  const sp = await last('/payments/softpay/');
  assert.equal(sp.body.network, 'moov_bj');
  await fetch(`${MOCK}/__set/${sp.resId}/SUCCESS`);
  await webhook('transaction.success', { id: sp.resId, status: 'SUCCESS' });
  await waitStatus(tk, t.body.id, 'PAYOUT_PENDING');
  const po = await last('/payouts/initialize/');
  await webhook('transaction.failed', { id: po.resId, status: 'FAILED' });
  const f = await waitStatus(tk, t.body.id, 'FAILED');
  assert.ok(f.failureReason);
  assert.equal((await call('GET', '/wallet', null, tk)).body.balance, t.body.total);
  assert.ok(c.body.payment);
});

test('SasPay : dépôt Mobile Money payé sans webhook → crédité à l’ouverture du solde', async () => {
  const tk = await user();
  const top = await call('POST', '/wallet/topup', { amount: 10, method: 'MOBILE_MONEY', phone: '+2290197000011', operator: 'MTN' }, tk);
  assert.equal(top.status, 201, JSON.stringify(top.body));
  const w0 = (await call('GET', '/wallet', null, tk)).body;
  assert.equal(w0.balance, 0);
  assert.deepEqual(w0.pending.map((p) => p.amount), [10], 'dépôt affiché « en attente »');
  const sp = await last('/payments/softpay/');
  await fetch(`${MOCK}/__set/${sp.resId}/SUCCESS`);
  await sleep(15_500);
  const w1 = (await call('GET', '/wallet', null, tk)).body;
  assert.equal(w1.balance, 10, 'crédité grâce à la vérification auprès de SasPay');
  assert.equal(w1.pending.length, 0);
});
