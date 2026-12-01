// Liens de paiement des vendeurs, page publique, retraits (mode sandbox). Nécessite psql.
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


async function adminSession(email) {
  execSync(`psql "${process.env.DATABASE_URL}" -c "update users set is_admin=true where email='${email}'"`);
  const al = await call('POST', '/auth/admin/login', { identifier: email, password: 'Kashflow2026' });
  await sleep(200);
  const code = [...readFileSync(LOG, 'utf8').matchAll(new RegExp(`E-mail vers ${email.replace(/[.+]/g, (c) => '\\' + c)} : .*?administrateur.*?Code : (\\d{6})`, 'g'))].at(-1)[1];
  return (await call('POST', '/auth/admin/verify', { userId: al.body.userId, code })).body.accessToken;
}

test('lien de paiement : création, paiement par le client, crédit du vendeur, retrait', async () => {
  const m = await user('vendeur');
  const other = await user('autre');
  const adminUser = await user('admin');
  const admin = await adminSession(adminUser.email);

  // Identité non vérifiée : pas de lien
  assert.equal((await call('POST', '/payment-requests', { amount: 45, description: 'Robe wax' }, m.token)).status, 403);
  execSync(`psql "${process.env.DATABASE_URL}" -c "update users set kyc_status='VERIFIED' where email='${m.email}'"`);

  const q = await call('GET', '/payment-requests/quote?amount=100', null, m.token);
  assert.deepEqual(q.body, { amount: 100, commission: 2.5, net: 97.5 });
  assert.equal((await call('POST', '/payment-requests', { amount: 4, description: 'Trop petit' }, m.token)).status, 400);
  const r = await call('POST', '/payment-requests', { amount: 100, description: 'Robe wax <b>taille M</b>' }, m.token);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.net, 97.5);
  assert.ok(r.body.url.endsWith(`/pay/${r.body.id}`));
  assert.equal((await call('GET', '/payment-requests', null, other.token)).body.length, 0, 'isolation');

  // Page publique : accessible sans compte, texte échappé, total avec frais de carte
  const page = await fetch(`${API}/pay/${r.body.id}`).then((x) => x.text());
  assert.ok(page.includes('Robe wax &lt;b&gt;taille M&lt;/b&gt;'), 'description échappée');
  assert.ok(page.includes('Awa D.'), 'nom du vendeur abrégé');
  assert.ok(/105,27\s€/.test(page), 'total = prix + frais carte');
  assert.ok(!page.includes(adminUser.email) && !page.includes('+3368'), 'aucune donnée privée du vendeur');
  assert.ok((await fetch(`${API}/pay/inconnu123456`).then((x) => x.text())).includes('Lien introuvable'));

  // Le client paie
  assert.equal((await call('POST', `/pay/${r.body.id}/checkout`, { name: 'Claire Martin', email: 'pas-un-mail' })).status, 400);
  const co = await call('POST', `/pay/${r.body.id}/checkout`, { name: 'Claire Martin', email: 'claire@example.fr' });
  assert.equal(co.status, 200, JSON.stringify(co.body));
  const paymentId = co.body.checkoutUrl.split('/sandbox/pay/')[1];
  await fetch(`${API}/sandbox/pay/${paymentId}/succeed`, { method: 'POST' });
  await sleep(300);

  const after = (await call('GET', '/payment-requests', null, m.token)).body[0];
  assert.equal(after.status, 'PAID');
  assert.equal(after.payerName, 'Claire Martin');
  assert.equal((await call('GET', '/wallet', null, m.token)).body.balance, 97.5, 'vendeur crédité du prix moins la commission');
  assert.ok((await fetch(`${API}/pay/${r.body.id}`).then((x) => x.text())).includes('bien été reçu'));
  assert.equal((await call('POST', `/pay/${r.body.id}/checkout`, { name: 'Claire Martin', email: 'claire@example.fr' })).status, 400, 'déjà payé');
  // Un webhook rejoué ne crédite pas deux fois
  await fetch(`${API}/sandbox/pay/${paymentId}/succeed`, { method: 'POST' });
  assert.equal((await call('GET', '/wallet', null, m.token)).body.balance, 97.5);

  // Annulation d'un autre lien
  const r2 = await call('POST', '/payment-requests', { amount: 20, description: 'Sac' }, m.token);
  assert.equal((await call('POST', `/payment-requests/${r2.body.id}/cancel`, null, other.token)).status, 400, 'pas le sien');
  assert.equal((await call('POST', `/payment-requests/${r2.body.id}/cancel`, null, m.token)).body.status, 'CANCELLED');
  assert.equal((await call('POST', `/pay/${r2.body.id}/checkout`, { name: 'Jean Dupont', email: 'j@example.fr' })).status, 400);

  // Retraits
  const w0 = { amount: 50, phone: '+2290197454512', operator: 'MTN', pin: '2580' };
  assert.equal((await call('POST', '/wallet/withdraw', w0, other.token)).status, 403, 'identité non vérifiée');
  assert.equal((await call('POST', '/wallet/withdraw', { ...w0, amount: 500 }, m.token)).status, 400, 'solde insuffisant');
  assert.equal((await call('POST', '/wallet/withdraw', { ...w0, operator: 'ORANGE' }, m.token)).status, 400, 'opérateur');
  assert.equal((await call('POST', '/wallet/withdraw', { ...w0, pin: '1111' }, m.token)).status, 401, 'mauvais PIN');
  const w = await call('POST', '/wallet/withdraw', w0, m.token);
  assert.equal(w.status, 201, JSON.stringify(w.body));
  assert.equal(w.body.localAmount, 32798);
  assert.equal((await call('GET', '/wallet', null, m.token)).body.balance, 47.5);
  const w2 = await call('POST', '/wallet/withdraw', { ...w0, amount: 40 }, m.token);

  // Admin : liste, versé, refusé (remboursé)
  assert.equal((await call('GET', '/admin/withdrawals', null, m.token)).status, 403);
  const pend = (await call('GET', '/admin/withdrawals', null, admin)).body;
  assert.ok(pend.some((x) => x.id === w.body.id && x.localAmount === 32798));
  assert.equal((await call('POST', `/admin/withdrawals/${w.body.id}/done`, null, admin)).status, 200);
  assert.equal((await call('POST', `/admin/withdrawals/${w.body.id}/done`, null, admin)).status, 400, 'déjà traité');
  assert.equal((await call('POST', `/admin/withdrawals/${w2.body.id}/reject`, { reason: 'Numéro injoignable' }, admin)).status, 200);
  assert.equal((await call('GET', '/wallet', null, m.token)).body.balance, 47.5, 'refus remboursé');
  const mine = (await call('GET', '/wallet/withdrawals', null, m.token)).body;
  assert.deepEqual(mine.map((x) => x.status).sort(), ['DONE', 'REJECTED']);

  // Dépôt resté en attente : l'admin le voit et peut le confirmer à la main (vu chez SasPay)
  const top = await call('POST', '/wallet/topup', { amount: 10, method: 'MOBILE_MONEY', phone: '+2290197454512', operator: 'MTN' }, other.token);
  assert.equal(top.status, 201, JSON.stringify(top.body));
  assert.equal((await call('GET', '/wallet', null, other.token)).body.pending[0].amount, 10);
  assert.equal((await call('GET', '/admin/collections', null, m.token)).status, 403);
  const cols = (await call('GET', '/admin/collections', null, admin)).body;
  assert.ok(cols.some((c) => c.id === top.body.id && c.status === 'PENDING' && c.credit === 10));
  assert.equal((await call('POST', `/admin/collections/${top.body.id}/confirm`, null, admin)).status, 200);
  assert.equal((await call('POST', `/admin/collections/${top.body.id}/confirm`, null, admin)).status, 400, 'pas deux fois');
  const ow = (await call('GET', '/wallet', null, other.token)).body;
  assert.equal(ow.balance, 10);
  assert.equal(ow.pending.length, 0);

  const earn = (await call('GET', '/admin/earnings', null, admin)).body;
  assert.ok(earn.allTime.salesCommission >= 2.5);
  assert.ok((await call('GET', '/admin/payment-requests', null, admin)).body.some((x) => x.id === r.body.id && x.status === 'PAID'));
});
