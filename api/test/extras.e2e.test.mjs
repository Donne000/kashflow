// Écrans Figma 35-51 : bénéficiaire, reçu, stats, envoi entre utilisateurs, support, sécurité (sandbox). Nécessite psql.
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
  const phone = `+3369${rnd}`;
  const email = `${tag}${rnd}@kashflow.dev`;
  const reg = await call('POST', '/auth/register', { firstName: 'Kofi', lastName: 'Mensah', email, phone, country: 'FR', password: 'Kashflow2026' });
  await sleep(200);
  const code = [...readFileSync(LOG, 'utf8').matchAll(new RegExp(`E-mail vers ${email.replace(/[.+]/g, (c) => '\\' + c)} : .*?Code : (\\d{6})`, 'g'))].at(-1)[1];
  const v = await call('POST', '/auth/verify-phone', { userId: reg.body.userId, code });
  await call('POST', '/auth/pin', { pin: '2580' }, v.body.accessToken);
  return { token: v.body.accessToken, refresh: v.body.refreshToken, email, phone, id: v.body.user.id };
}
const psql = (q) => execSync(`psql "${process.env.DATABASE_URL}" -tAc "${q}"`).toString().trim();
async function adminSession(email) {
  psql(`update users set is_admin=true where email='${email}'`);
  const al = await call('POST', '/auth/admin/login', { identifier: email, password: 'Kashflow2026' });
  await sleep(200);
  const code = [...readFileSync(LOG, 'utf8').matchAll(new RegExp(`E-mail vers ${email.replace(/[.+]/g, (c) => '\\' + c)} : .*?administrateur.*?Code : (\\d{6})`, 'g'))].at(-1)[1];
  return (await call('POST', '/auth/admin/verify', { userId: al.body.userId, code })).body.accessToken;
}
async function credit(u, euros) {
  const top = await call('POST', '/wallet/topup', { amount: euros, method: 'CARD' }, u.token);
  await fetch(`${API}/sandbox/pay/${top.body.id}/succeed`, { method: 'POST' });
  await sleep(200);
}

test('bénéficiaire, reçu PDF, filtres, statistiques et relevé', async () => {
  const a = await user('ben');
  psql(`update users set kyc_status='VERIFIED' where email='${a.email}'`);
  await credit(a, 100);
  const b = await call('POST', '/beneficiaries', { firstName: 'Mariette', lastName: 'Hounsou', country: 'BJ', method: 'MOBILE_MONEY', operator: 'MTN', phone: '+2290197454512' }, a.token);
  const t = await call('POST', '/transfers', { beneficiaryId: b.body.id, sendAmount: 20, fundingMethod: 'WALLET' }, a.token);
  assert.equal((await call('POST', `/transfers/${t.body.id}/confirm`, { pin: '2580', fundingMethod: 'WALLET' }, a.token)).status, 200);

  const d = (await call('GET', `/beneficiaries/${b.body.id}`, null, a.token)).body;
  assert.equal(d.stats.transfers, 1);
  assert.equal(d.stats.totalSent, 20);
  assert.equal(d.transfers.length, 1);
  const other = await user('autre');
  assert.equal((await call('GET', `/beneficiaries/${b.body.id}`, null, other.token)).status, 404, 'isolation');

  assert.equal((await call('GET', '/transfers?country=BJ&days=7', null, a.token)).body.length, 1);
  assert.equal((await call('GET', '/transfers?country=SN', null, a.token)).body.length, 0);
  assert.equal((await call('GET', `/transfers?beneficiaryId=${b.body.id}`, null, a.token)).body.length, 1);

  const link = (await call('POST', `/transfers/${t.body.id}/receipt-link`, null, a.token)).body.url;
  assert.equal((await call('POST', `/transfers/${t.body.id}/receipt-link`, null, other.token)).status, 404);
  const html = await fetch(link.replace(/^https?:\/\/[^/]+\/v1/, API)).then((r) => r.text());
  assert.ok(html.includes(t.body.reference) && html.includes('Mariette') && html.includes('Télécharger en PDF'));
  const forged = await fetch(link.replace(/^https?:\/\/[^/]+\/v1/, API).replace(/sig=[^&]+/, 'sig=faux')).then((r) => r.text());
  assert.ok(forged.includes('Lien expiré'), 'signature vérifiée');

  const st = (await call('GET', '/me/stats?period=week', null, a.token)).body;
  assert.equal(st.totalSent, 20);
  assert.equal(st.transfers, 1);
  assert.equal(st.series.length, 7);
  assert.equal(st.topBeneficiaries[0].name, 'Mariette Hounsou');
  assert.equal((await call('GET', '/me/stats?period=year', null, a.token)).body.series.length, 12);
  const sl = (await call('POST', '/me/statement-link', { days: 30 }, a.token)).body.url;
  assert.ok((await fetch(sl.replace(/^https?:\/\/[^/]+\/v1/, API)).then((r) => r.text())).includes(t.body.reference));
});

test('envoi entre utilisateurs KASHFLOW (QR / numéro)', async () => {
  const a = await user('p2pa');
  const b = await user('p2pb');
  await credit(a, 30);
  const look = await call('GET', `/users/lookup?q=${encodeURIComponent(b.phone)}`, null, a.token);
  assert.equal(look.status, 200);
  assert.equal(look.body.name, 'Kofi M.');
  assert.ok(!('phone' in look.body) && !('email' in look.body), 'pas de données privées');
  assert.equal((await call('GET', `/users/lookup?q=${encodeURIComponent(a.phone)}`, null, a.token)).status, 404, 'pas soi-même');

  const send = { to: b.id, amount: 12.5, pin: '2580', note: 'Pour le marché' };
  assert.equal((await call('POST', '/wallet/send-to-user', send, a.token)).status, 403, 'identité non vérifiée');
  psql(`update users set kyc_status='VERIFIED' where email='${a.email}'`);
  assert.equal((await call('POST', '/wallet/send-to-user', { ...send, pin: '1111' }, a.token)).status, 401);
  assert.equal((await call('POST', '/wallet/send-to-user', { ...send, amount: 100 }, a.token)).status, 400, 'solde insuffisant');
  assert.equal((await call('POST', '/wallet/send-to-user', { ...send, to: a.id }, a.token)).status, 400, 'pas à soi-même');
  const r = await call('POST', '/wallet/send-to-user', send, a.token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await call('GET', '/wallet', null, a.token)).body.balance, 17.5);
  assert.equal((await call('GET', '/wallet', null, b.token)).body.balance, 12.5);
  const notif = (await call('GET', '/notifications', null, b.token)).body.items[0];
  assert.match(notif.body, /12,50\s€.*Pour le marché/);
  // Par numéro aussi
  assert.equal((await call('POST', '/wallet/send-to-user', { ...send, to: b.phone, amount: 5 }, a.token)).status, 201);
  assert.equal((await call('GET', '/wallet', null, b.token)).body.balance, 17.5);

  const page = await fetch(`${API}/u/${b.id}`).then((x) => x.text());
  assert.ok(page.includes('Kofi M.') && page.includes(`kashflow://p2p?to=${b.id}`));
});

test('chat support et sécurité du compte', async () => {
  const a = await user('sup');
  const admUser = await user('adm');
  const admin = await adminSession(admUser.email);

  assert.equal((await call('POST', '/support/messages', { body: 'Bonjour, mon dépôt n’arrive pas' }, a.token)).status, 201);
  assert.ok((await call('GET', '/admin/stats', null, admin)).body.supportUnread >= 1);
  const convs = (await call('GET', '/admin/support', null, admin)).body;
  assert.ok(convs.some((c) => c.userId === a.id && c.unread === 1));
  const th = (await call('GET', `/admin/support/${a.id}`, null, admin)).body;
  assert.equal(th.messages.length, 1);
  assert.equal((await call('GET', '/admin/support', null, a.token)).status, 403);
  assert.equal((await call('POST', `/admin/support/${a.id}`, { body: 'Bonjour ! Nous vérifions.' }, admin)).status, 201);
  const msgs = (await call('GET', '/support/messages', null, a.token)).body;
  assert.deepEqual(msgs.map((m) => m.fromAdmin), [false, true]);
  assert.equal((await call('GET', '/notifications', null, a.token)).body.items[0].kind, 'SUPPORT');

  // Code PIN : l'ancien est obligatoire pour le changer
  assert.equal((await call('POST', '/auth/pin', { pin: '1357' }, a.token)).status, 400);
  assert.equal((await call('POST', '/auth/pin', { pin: '1357', currentPin: '1111' }, a.token)).status, 401);
  assert.equal((await call('POST', '/auth/pin', { pin: '1357', currentPin: '2580' }, a.token)).status, 200);

  // Mot de passe
  assert.equal((await call('POST', '/auth/change-password', { currentPassword: 'faux', newPassword: 'Nouveau2026' }, a.token)).status, 401);
  assert.equal((await call('POST', '/auth/change-password', { currentPassword: 'Kashflow2026', newPassword: 'court' }, a.token)).status, 400);
  assert.equal((await call('POST', '/auth/change-password', { currentPassword: 'Kashflow2026', newPassword: 'Nouveau2026' }, a.token)).status, 200);
  assert.equal((await call('POST', '/auth/login', { identifier: a.email, password: 'Kashflow2026' })).status, 401);
  const l2 = await call('POST', '/auth/login', { identifier: a.email, password: 'Nouveau2026' });
  assert.equal(l2.status, 200);

  // Appareils connectés
  const ss = (await call('POST', '/auth/sessions', { refreshToken: l2.body.refreshToken }, a.token)).body;
  assert.ok(ss.length >= 2 && ss.filter((s) => s.current).length === 1);
  assert.ok((await call('POST', '/auth/sessions/revoke-others', { refreshToken: l2.body.refreshToken }, a.token)).body.revoked >= 1);
  assert.equal((await call('POST', '/auth/refresh', { refreshToken: a.refresh })).status, 401, 'autre appareil déconnecté');
  assert.equal((await call('POST', '/auth/refresh', { refreshToken: l2.body.refreshToken })).status, 200);

  // Suppression du compte : refusée avec un solde, puis acceptée
  await credit(a, 10);
  assert.equal((await call('POST', '/auth/delete-account', { password: 'Nouveau2026' }, a.token)).status, 400, 'solde à retirer');
  psql(`delete from wallet_entries where user_id='${a.id}'`);
  assert.equal((await call('POST', '/auth/delete-account', { password: 'faux' }, a.token)).status, 401);
  assert.equal((await call('POST', '/auth/delete-account', { password: 'Nouveau2026' }, a.token)).status, 200);
  assert.equal((await call('POST', '/auth/login', { identifier: a.email, password: 'Nouveau2026' })).status, 401);
  assert.equal(psql(`select first_name from users where id='${a.id}'`), 'Compte');
});
