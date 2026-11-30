// KYC, administration et notifications (mode sandbox). Nécessite psql pour promouvoir l'admin de test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const API = process.env.API_URL ?? 'http://localhost:3000/v1';
const LOG = process.env.LOG_FILE ?? 'api.log';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function call(method, path, body, token) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  try { return { status: res.status, body: JSON.parse(text) }; } catch { return { status: res.status, body: text }; }
}

async function user(tag) {
  const rnd = Math.floor(Math.random() * 1e8).toString().padStart(8, '0');
  const phone = `+3368${rnd}`;
  const email = `${tag}${rnd}@kashflow.dev`;
  const reg = await call('POST', '/auth/register', { firstName: 'Awa', lastName: 'Diop', email, phone, country: 'FR', password: 'Kashflow2026' });
  await sleep(200);
  const code = [...readFileSync(LOG, 'utf8').matchAll(new RegExp(`E-mail vers ${email.replace(/[.+]/g, (c) => '\\' + c)} : .*?Code : (\\d{6})`, 'g'))].at(-1)[1];
  const v = await call('POST', '/auth/verify-phone', { userId: reg.body.userId, code });
  await call('POST', '/auth/pin', { pin: '2580' }, v.body.accessToken);
  return { token: v.body.accessToken, email };
}

test('KYC, décision admin, versement manuel, notifications', async () => {
  const u = await user('kyc');
  const admin = await user('admin');
  execSync(`psql "${process.env.DATABASE_URL}" -c "update users set is_admin=true where email='${admin.email}'"`);

  // Un utilisateur normal n'accède pas à l'admin
  assert.equal((await call('GET', '/admin/stats', null, u.token)).status, 403);
  // Un admin connecté depuis l'app (sans code e-mail) non plus : il faut une session admin
  assert.equal((await call('GET', '/admin/stats', null, admin.token)).status, 403, 'jeton app refusé');
  // Connexion admin : mot de passe puis code e-mail
  assert.equal((await call('POST', '/auth/admin/login', { identifier: u.email, password: 'Kashflow2026' })).status, 401, 'non-admin refusé');
  const al = await call('POST', '/auth/admin/login', { identifier: admin.email, password: 'Kashflow2026' });
  assert.equal(al.body.status, 'CODE_SENT', JSON.stringify(al.body));
  await sleep(200);
  const acode = [...readFileSync(LOG, 'utf8').matchAll(new RegExp(`E-mail vers ${admin.email.replace(/[.+]/g, (c) => '\\' + c)} : .*?administrateur.*?Code : (\\d{6})`, 'g'))].at(-1)[1];
  assert.equal((await call('POST', '/auth/admin/verify', { userId: al.body.userId, code: '000000' === acode ? '111111' : '000000' })).status, 400);
  const av = await call('POST', '/auth/admin/verify', { userId: al.body.userId, code: acode });
  assert.equal(av.status, 200, JSON.stringify(av.body));
  admin.token = av.body.accessToken;
  // La session admin se renouvelle en restant admin
  const ar = await call('POST', '/auth/refresh', { refreshToken: av.body.refreshToken });
  assert.equal((await call('GET', '/admin/stats', null, ar.body.accessToken)).status, 200, 'refresh admin');

  // --- KYC ---
  const base = { legalLastName: 'DIOP', firstNames: 'Awa', birthDate: '1995-04-12', nationality: 'Sénégalaise', address: '12 rue des Lilas', postalCode: '69003', city: 'Lyon', docType: 'ID_CARD', frontImage: IMG, selfieImage: IMG };
  assert.equal((await call('POST', '/kyc', base, u.token)).status, 400, 'verso obligatoire pour une carte');
  assert.equal((await call('POST', '/kyc', { ...base, birthDate: '2015-01-01', backImage: IMG }, u.token)).status, 400, 'mineur refusé');
  assert.equal((await call('POST', '/kyc', { ...base, frontImage: 'pas une image' }, u.token)).status, 400);
  assert.equal((await call('POST', '/kyc', { ...base, backImage: IMG }, u.token)).status, 201);
  assert.equal((await call('GET', '/kyc', null, u.token)).body.status, 'PENDING');
  assert.equal((await call('POST', '/kyc', { ...base, backImage: IMG }, u.token)).status, 400, 'pas de double dossier');

  const pending = await call('GET', '/admin/kyc', null, admin.token);
  const mine = pending.body.find((k) => k.email === u.email);
  assert.ok(mine);
  assert.equal(mine.frontImage, undefined, 'la liste ne transporte pas les photos');
  const detail = await call('GET', `/admin/kyc/${mine.id}`, null, admin.token);
  assert.equal(detail.body.frontImage, IMG);
  assert.equal((await call('POST', `/admin/kyc/${mine.id}/reject`, { reason: '' }, admin.token)).status, 400);
  assert.equal((await call('POST', `/admin/kyc/${mine.id}/approve`, null, admin.token)).status, 200);
  assert.equal((await call('POST', `/admin/kyc/${mine.id}/approve`, null, admin.token)).status, 400, 'déjà traité');
  assert.equal((await call('GET', '/me', null, u.token)).body.kycStatus, 'VERIFIED');

  // --- Virement bancaire payé par wallet → versement manuel par l'admin ---
  const top = await call('POST', '/wallet/topup', { amount: 50, method: 'CARD' }, u.token);
  await call('POST', `/sandbox/pay/${top.body.id}/succeed`);
  const b = await call('POST', '/beneficiaries', { firstName: 'Rachida', lastName: 'Dossou', country: 'BJ', method: 'BANK', bankName: 'Ecobank', accountNumber: 'BJ0610100100000012344440' }, u.token);
  const t = await call('POST', '/transfers', { beneficiaryId: b.body.id, sendAmount: 20 }, u.token);
  await call('POST', `/transfers/${t.body.id}/confirm`, { pin: '2580', fundingMethod: 'WALLET' }, u.token);
  assert.equal((await call('GET', `/transfers/${t.body.id}`, null, u.token)).body.status, 'PAID');

  const toPay = await call('GET', '/admin/transfers?status=PAID', null, admin.token);
  assert.ok(toPay.body.some((x) => x.id === t.body.id && x.senderEmail === u.email));
  assert.equal((await call('POST', `/admin/transfers/${t.body.id}/delivered`, null, admin.token)).status, 200);
  assert.equal((await call('GET', `/transfers/${t.body.id}`, null, u.token)).body.status, 'DELIVERED');
  assert.equal((await call('POST', `/admin/transfers/${t.body.id}/delivered`, null, admin.token)).status, 400, 'déjà livré');

  // Échec manuel → remboursement
  const t2 = await call('POST', '/transfers', { beneficiaryId: b.body.id, sendAmount: 10, fundingMethod: 'WALLET' }, u.token);
  await call('POST', `/transfers/${t2.body.id}/confirm`, { pin: '2580', fundingMethod: 'WALLET' }, u.token);
  const afterT2 = Math.round((50 - t.body.total - t2.body.total) * 100) / 100;
  assert.equal((await call('GET', '/wallet', null, u.token)).body.balance, afterT2);
  await call('POST', `/admin/transfers/${t2.body.id}/failed`, { reason: 'Compte bancaire clôturé' }, admin.token);
  assert.equal((await call('GET', '/wallet', null, u.token)).body.balance, Math.round((afterT2 + t2.body.total) * 100) / 100);

  // --- Commission réglable et gains ---
  assert.equal((await call('PUT', '/admin/settings', { commissionPct: 99, commissionMinCents: 99 }, admin.token)).status, 400);
  assert.equal((await call('PUT', '/admin/settings', { commissionPct: 2.5, commissionMinCents: 99 }, u.token)).status, 403);
  const gains = (await call('GET', '/admin/earnings', null, admin.token)).body;
  assert.ok(gains.allTime.commission >= 0.99, JSON.stringify(gains));
  assert.equal(gains.settings.commissionPct, 2.5);

  // --- Notifications ---
  const n = await call('GET', '/notifications', null, u.token);
  const titles = n.body.items.map((i) => i.title);
  assert.ok(titles.includes('Identité vérifiée'));
  assert.ok(titles.includes('Wallet rechargé'));
  assert.ok(titles.includes("Rachida a reçu l'argent"));
  assert.ok(titles.includes('Transfert échoué'));
  assert.ok(n.body.unread >= 4);
  await call('POST', '/notifications/read-all', null, u.token);
  assert.equal((await call('GET', '/notifications', null, u.token)).body.unread, 0);
  assert.equal((await call('GET', '/notifications', null, admin.token)).body.items.length, 0, 'isolation');

  // --- Statistiques ---
  const s = await call('GET', '/admin/stats', null, admin.token);
  assert.ok(s.body.users >= 2);
  assert.ok(s.body.last30.transfers >= 1);
  assert.ok(Array.isArray(s.body.daily));
});
