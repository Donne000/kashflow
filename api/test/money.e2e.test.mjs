// Test de bout en bout : bénéficiaires, transferts, paiement (sandbox), versement, wallet.
// API lancée avec PAYMENT_PROVIDER=sandbox, SANDBOX_PAYOUT_DELAY_MS=800 et logs dans api.log.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const API = process.env.API_URL ?? 'http://localhost:3000/v1';
const LOG = process.env.LOG_FILE ?? 'api.log';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, body, token) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, body: json ?? text };
}

async function newUser() {
  const rnd = Math.floor(Math.random() * 1e8).toString().padStart(8, '0');
  const phone = `+3364${rnd}`;
  const reg = await call('POST', '/auth/register', {
    firstName: 'Samuel', lastName: 'Adjovi', email: `money${rnd}@kashflow.dev`, phone, country: 'FR', password: 'Kashflow2026',
  });
  assert.equal(reg.status, 201, JSON.stringify(reg.body));
  await sleep(200);
  const code = [...readFileSync(LOG, 'utf8').matchAll(new RegExp(`E-mail vers ${`money${rnd}@kashflow.dev`.replace(/[.+]/g, (c) => '\\' + c)} : .*?Code : (\\d{6})`, 'g'))].at(-1)[1];
  const v = await call('POST', '/auth/verify-phone', { userId: reg.body.userId, code });
  await call('POST', '/auth/pin', { pin: '2580' }, v.body.accessToken);
  return v.body.accessToken;
}

async function waitStatus(token, id, wanted, tries = 20) {
  for (let i = 0; i < tries; i++) {
    const t = await call('GET', `/transfers/${id}`, null, token);
    if (t.body.status === wanted) return t.body;
    await sleep(250);
  }
  assert.fail(`statut ${wanted} jamais atteint`);
}

test('envoi complet par carte, puis par wallet, échec de versement remboursé', async () => {
  const tk = await newUser();
  const other = await newUser();

  // --- Bénéficiaires ---
  assert.equal((await call('POST', '/beneficiaries', { firstName: 'X', lastName: 'Y', country: 'BJ', method: 'MOBILE_MONEY', operator: 'ORANGE', phone: '+2290197454512' }, tk)).status, 400, 'opérateur non dispo au Bénin');
  assert.equal((await call('POST', '/beneficiaries', { firstName: 'X', lastName: 'Y', country: 'BJ', method: 'MOBILE_MONEY', operator: 'MTN', phone: '+2250700000000' }, tk)).status, 400, 'mauvais indicatif');
  const b = await call('POST', '/beneficiaries', { firstName: 'Mariette', lastName: 'Hounsou', country: 'BJ', method: 'MOBILE_MONEY', operator: 'mtn', phone: '+229 01 97 45 45 12' }, tk);
  assert.equal(b.status, 201, JSON.stringify(b.body));
  assert.equal(b.body.operator, 'MTN');
  const list = await call('GET', '/beneficiaries?country=BJ', null, tk);
  assert.equal(list.body.length, 1);
  assert.equal((await call('GET', '/beneficiaries', null, other)).body.length, 0, 'isolation entre utilisateurs');

  // --- Transfert + paiement carte ---
  assert.equal((await call('POST', '/transfers', { beneficiaryId: b.body.id, sendAmount: 4 }, tk)).status, 400);
  const t = await call('POST', '/transfers', { beneficiaryId: b.body.id, sendAmount: 100, fundingMethod: 'CARD' }, tk);
  assert.equal(t.status, 201, JSON.stringify(t.body));
  assert.equal(t.body.receiveAmount, 65596);
  const qCard = (await call('GET', '/quote?amount=100&currency=XOF&funding=CARD')).body;
  assert.equal(t.body.total, qCard.totalDebited, 'devis = transfert');
  // Commission 2,5 % (min 0,50 €) + frais carte 5 % calculés pour que la commission reste nette.
  assert.equal(t.body.commission, 2.5);
  assert.equal(t.body.total, 107.9);
  assert.equal((await call('POST', `/transfers/${t.body.id}/confirm`, { pin: '2580', fundingMethod: 'WALLET' }, tk)).status, 400, 'moyen de paiement changé');
  assert.match(t.body.reference, /^KF-\d{6}-[A-Z0-9]{6}$/);
  assert.equal((await call('GET', `/transfers/${t.body.id}`, null, other)).status, 404, 'transfert d’un autre');

  assert.equal((await call('POST', `/transfers/${t.body.id}/confirm`, { pin: '1111', fundingMethod: 'CARD' }, tk)).status, 401, 'mauvais PIN');
  const c = await call('POST', `/transfers/${t.body.id}/confirm`, { pin: '2580', fundingMethod: 'CARD' }, tk);
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.equal(c.body.payment.status, 'PENDING');
  assert.ok(c.body.payment.checkoutUrl.includes('/sandbox/pay/'));
  assert.equal(c.body.payment.raw, undefined);

  // Page de paiement simulée : succès, puis double notification (idempotence)
  const pid = c.body.payment.id;
  assert.equal((await call('POST', `/sandbox/pay/${pid}/succeed`)).status, 201);
  assert.equal((await call('POST', `/sandbox/pay/${pid}/succeed`)).status, 201);
  const delivered = await waitStatus(tk, t.body.id, 'DELIVERED');
  assert.ok(delivered.paidAt && delivered.deliveredAt);
  assert.equal((await call('POST', `/transfers/${t.body.id}/confirm`, { pin: '2580', fundingMethod: 'CARD' }, tk)).status, 400, 'pas de double paiement');
  assert.equal((await call('POST', `/transfers/${t.body.id}/cancel`, null, tk)).status, 400);

  // --- Paiement refusé : le transfert reste payable ---
  const t2 = await call('POST', '/transfers', { beneficiaryId: b.body.id, sendAmount: 20, fundingMethod: 'MOBILE_MONEY', payerPhone: '+2290161000000' }, tk);
  assert.equal(
    (await call('POST', `/transfers/${t2.body.id}/confirm`, { pin: '2580', fundingMethod: 'MOBILE_MONEY', payerPhone: '+33612345678', payerOperator: 'ORANGE' }, tk)).status,
    400,
    'pas de Mobile Money en France',
  );
  const c2 = await call('POST', `/transfers/${t2.body.id}/confirm`, { pin: '2580', fundingMethod: 'MOBILE_MONEY', payerPhone: '+2290161000000', payerOperator: 'MTN' }, tk);
  assert.equal(c2.body.payment.currency, 'XOF');
  assert.equal(c2.body.payment.amount, Math.ceil(Math.round(t2.body.total * 100) * 655.957 / 100));
  await call('POST', `/sandbox/pay/${c2.body.payment.id}/fail`);
  assert.equal((await call('GET', `/transfers/${t2.body.id}`, null, tk)).body.status, 'AWAITING_PAYMENT');
  assert.equal((await call('POST', `/transfers/${t2.body.id}/cancel`, null, tk)).body.status, 'CANCELLED');

  // --- Wallet ---
  assert.equal((await call('POST', '/transfers', { beneficiaryId: b.body.id, sendAmount: 30 }, tk)).status, 201);
  const t3 = await call('POST', '/transfers', { beneficiaryId: b.body.id, sendAmount: 30, fundingMethod: 'WALLET' }, tk);
  assert.equal(t3.body.total, 30.75, 'wallet : commission seule (2,5 %), sans frais de paiement');
  assert.equal((await call('POST', `/transfers/${t3.body.id}/confirm`, { pin: '2580', fundingMethod: 'WALLET' }, tk)).status, 400, 'solde insuffisant');

  const top = await call('POST', '/wallet/topup', { amount: 50, method: 'CARD' }, tk);
  assert.equal(top.status, 201, JSON.stringify(top.body));
  await call('POST', `/sandbox/pay/${top.body.id}/succeed`);
  await call('POST', `/sandbox/pay/${top.body.id}/succeed`);
  assert.equal((await call('GET', '/wallet', null, tk)).body.balance, 50, 'crédité une seule fois');

  // Deux confirmations simultanées : un seul débit
  const [r1, r2] = await Promise.all([
    call('POST', `/transfers/${t3.body.id}/confirm`, { pin: '2580', fundingMethod: 'WALLET' }, tk),
    call('POST', `/transfers/${t3.body.id}/confirm`, { pin: '2580', fundingMethod: 'WALLET' }, tk),
  ]);
  assert.ok([r1.status, r2.status].includes(200));
  await waitStatus(tk, t3.body.id, 'DELIVERED');
  assert.equal((await call('GET', '/wallet', null, tk)).body.balance, 19.25);

  // --- Échec de versement (numéro finissant par 0000) → remboursement wallet ---
  const bad = await call('POST', '/beneficiaries', { firstName: 'Koffi', lastName: 'Mensah', country: 'BJ', method: 'MOBILE_MONEY', operator: 'MOOV', phone: '+2290190000000' }, tk);
  const t4 = await call('POST', '/transfers', { beneficiaryId: bad.body.id, sendAmount: 10, fundingMethod: 'CARD' }, tk);
  const c4 = await call('POST', `/transfers/${t4.body.id}/confirm`, { pin: '2580', fundingMethod: 'CARD' }, tk);
  await call('POST', `/sandbox/pay/${c4.body.payment.id}/succeed`);
  const failed = await waitStatus(tk, t4.body.id, 'FAILED');
  assert.ok(failed.failureReason);
  assert.equal((await call('GET', '/wallet', null, tk)).body.balance, Math.round((19.25 + t4.body.total) * 100) / 100, 'total remboursé');

  // --- Virement bancaire : reste à verser manuellement ---
  const bank = await call('POST', '/beneficiaries', { firstName: 'Rachida', lastName: 'Dossou', country: 'BJ', method: 'BANK', bankName: 'Ecobank', accountNumber: 'BJ0610100100000012344440' }, tk);
  assert.equal(bank.status, 201, JSON.stringify(bank.body));
  const t5 = await call('POST', '/transfers', { beneficiaryId: bank.body.id, sendAmount: 10 }, tk);
  await call('POST', `/transfers/${t5.body.id}/confirm`, { pin: '2580', fundingMethod: 'WALLET' }, tk);
  await sleep(1200);
  assert.equal((await call('GET', `/transfers/${t5.body.id}`, null, tk)).body.status, 'PAID');

  const hist = await call('GET', '/transfers?status=DELIVERED', null, tk);
  assert.equal(hist.body.length, 2);

  // --- Webhook non signé refusé ---
  assert.equal((await call('POST', '/webhooks/ikeepay', { status: 'success' })).status, 404);
});

test('minimum 5 € et commission minimum 0,50 €', async () => {
  const q = (await call('GET', '/quote?amount=5&currency=XOF&funding=WALLET')).body;
  assert.equal(q.commission, 0.5);
  assert.equal(q.totalDebited, 5.5);
  assert.equal((await call('GET', '/quote?amount=4.99&currency=XOF&funding=WALLET')).status, 400);
});

test('commission dédiée pour les versements vers l’Europe (4 %), envois Europe en pause par défaut', async () => {
  const { execSync } = await import('node:child_process');
  const psql = (q) => execSync(`psql "${process.env.DATABASE_URL}" -tAc "${q}"`);
  psql("delete from settings where key='europe_enabled'");
  await new Promise((r) => setTimeout(r, 31_000)); // cache des réglages
  assert.equal((await call('GET', '/quote?amount=100&currency=EUR&funding=WALLET')).status, 400, 'Europe en pause');
  assert.ok(!(await call('GET', '/corridors')).body.some((c) => c.country === 'FR'), 'France masquée');
  assert.ok((await call('GET', '/corridors')).body.some((c) => c.country === 'BJ'));
  psql("insert into settings (key, value) values ('europe_enabled','1') on conflict (key) do update set value='1'");
  await new Promise((r) => setTimeout(r, 31_000));
  assert.ok((await call('GET', '/corridors')).body.some((c) => c.country === 'FR'));
  const eu = (await call('GET', '/quote?amount=100&currency=EUR&funding=WALLET')).body;
  assert.equal(eu.commission, 4);
  const xof = (await call('GET', '/quote?amount=100&currency=XOF&funding=WALLET')).body;
  assert.equal(xof.commission, 2.5);
  psql("delete from settings where key='europe_enabled'");
});
