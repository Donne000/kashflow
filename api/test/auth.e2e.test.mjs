// Test de bout en bout du parcours d'authentification.
// Lancer l'API (npm run dev) avec SMS_PROVIDER=console, puis : API_URL=http://localhost:3000/v1 LOG_FILE=api.log npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const API = process.env.API_URL ?? 'http://localhost:3000/v1';
const LOG = process.env.LOG_FILE ?? 'api.log';
const rnd = Math.floor(Math.random() * 1e8).toString().padStart(8, '0');
const email = `test${rnd}@kashflow.dev`;
const phone = `+3361${rnd}`;

async function call(method, path, body, token) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const lastCode = () => {
  const m = [...readFileSync(LOG, 'utf8').matchAll(new RegExp(`E-mail vers ${email.replace(/[.+]/g, (c) => '\\' + c)} : .*?Code : (\\d{6})`, 'g'))];
  return m.at(-1)?.[1];
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('parcours complet', async () => {
  const bad = await call('POST', '/auth/register', { firstName: 'A', lastName: 'B', email: 'x', phone: '12', country: 'FR', password: 'court' });
  assert.equal(bad.status, 400);

  const reg = await call('POST', '/auth/register', { firstName: 'Samuel', lastName: 'Adjovi', email, phone, country: 'FR', password: 'Kashflow2026' });
  assert.equal(reg.status, 201, JSON.stringify(reg.body));
  const { userId } = reg.body;

  const dup = await call('POST', '/auth/register', { firstName: 'S', lastName: 'A', email, phone: '+33700000000', country: 'FR', password: 'Kashflow2026' });
  assert.equal(dup.status, 409);

  const notVerified = await call('POST', '/auth/login', { identifier: email, password: 'Kashflow2026' });
  assert.equal(notVerified.body.status, 'PHONE_NOT_VERIFIED');

  await sleep(300);
  const wrong = await call('POST', '/auth/verify-phone', { userId, code: '000000' === lastCode() ? '111111' : '000000' });
  assert.equal(wrong.status, 400);

  const ok = await call('POST', '/auth/verify-phone', { userId, code: lastCode() });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.ok(ok.body.accessToken && ok.body.refreshToken);
  assert.equal(ok.body.user.passwordHash, undefined);

  const reuse = await call('POST', '/auth/verify-phone', { userId, code: lastCode() });
  assert.equal(reuse.status, 400);

  const login = await call('POST', '/auth/login', { identifier: phone.replace('+336', '+33 6 '), password: 'Kashflow2026' });
  assert.equal(login.body.status, 'OK');
  const badLogin = await call('POST', '/auth/login', { identifier: email, password: 'mauvais123' });
  assert.equal(badLogin.status, 401);

  const me = await call('GET', '/me', null, login.body.accessToken);
  assert.equal(me.body.email, email);
  assert.equal(me.body.hasPin, false);
  assert.equal((await call('GET', '/me')).status, 401);

  assert.equal((await call('POST', '/auth/pin', { pin: '1111' }, login.body.accessToken)).status, 400);
  assert.equal((await call('POST', '/auth/pin', { pin: '2580' }, login.body.accessToken)).status, 200);
  assert.equal((await call('POST', '/auth/pin/verify', { pin: '2580' }, login.body.accessToken)).status, 200);
  assert.equal((await call('POST', '/auth/pin/verify', { pin: '2581' }, login.body.accessToken)).status, 401);

  for (let i = 0; i < 3; i++) await call('POST', '/auth/pin/verify', { pin: '0000' }, login.body.accessToken);
  assert.equal((await call('POST', '/auth/pin/verify', { pin: '0000' }, login.body.accessToken)).status, 429, 'PIN bloqué au 5e échec');
  assert.equal((await call('POST', '/auth/pin/verify', { pin: '2580' }, login.body.accessToken)).status, 429, 'même le bon PIN est refusé pendant le blocage');

  const r1 = await call('POST', '/auth/refresh', { refreshToken: login.body.refreshToken });
  assert.equal(r1.status, 200);
  const r2 = await call('POST', '/auth/refresh', { refreshToken: login.body.refreshToken });
  assert.equal(r2.status, 401, 'un refresh token ne doit servir qu\'une fois');

  assert.equal((await call('POST', '/auth/forgot-password', { identifier: 'inconnu@x.fr' })).status, 200);
  assert.equal((await call('POST', '/auth/forgot-password', { identifier: email })).status, 200);
  await sleep(300);
  const reset = await call('POST', '/auth/reset-password', { identifier: email, code: lastCode(), newPassword: 'Nouveau2026' });
  assert.equal(reset.status, 200, JSON.stringify(reset.body));
  assert.equal((await call('POST', '/auth/refresh', { refreshToken: r1.body.refreshToken })).status, 401, 'sessions révoquées après reset');
  assert.equal((await call('POST', '/auth/login', { identifier: email, password: 'Nouveau2026' })).body.status, 'OK');

  const q = await call('GET', '/quote?amount=100&currency=XOF');
  assert.equal(q.body.receiveAmount, 65596);
  assert.equal(q.body.totalDebited, 105.88, '100 € + 2,50 € de commission + frais Mobile Money');
  assert.equal(q.body.commission, 2.5);
  assert.equal((await call('GET', '/quote?amount=4')).status, 400);
});

test('sécurité : verrou mot de passe, photo de profil, en-têtes, corps trop gros', async () => {
  const rnd = Math.floor(Math.random() * 1e8).toString().padStart(8, '0');
  const em = `lock${rnd}@kashflow.dev`;
  const reg = await call('POST', '/auth/register', { firstName: 'Léa', lastName: 'Test', email: em, phone: `+3365${rnd}`, country: 'FR', password: 'Kashflow2026' });
  await sleep(200);
  const code = [...readFileSync(LOG, 'utf8').matchAll(new RegExp(`E-mail vers ${em.replace(/[.+]/g, (c) => '\\' + c)} : .*?Code : (\\d{6})`, 'g'))].at(-1)[1];
  const v = await call('POST', '/auth/verify-phone', { userId: reg.body.userId, code });
  const tk = v.body.accessToken;
  assert.equal(v.body.user.loginFailedAttempts, undefined, 'champs sensibles masqués');

  // Photo de profil
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const fake = 'data:image/png;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64');
  assert.equal((await call('PUT', '/me/avatar', { image: fake }, tk)).status, 400, 'faux fichier image refusé');
  assert.equal((await call('PUT', '/me/avatar', { image: 'javascript:alert(1)' }, tk)).status, 400);
  const up = await call('PUT', '/me/avatar', { image: PNG }, tk);
  assert.equal(up.status, 200, JSON.stringify(up.body));
  assert.equal(up.body.avatar, PNG);
  assert.equal((await call('DELETE', '/me/avatar', null, tk)).body.avatar, null);

  // 10 mauvais mots de passe → compte bloqué, même avec le bon mot de passe ensuite
  for (let i = 0; i < 10; i++) await call('POST', '/auth/login', { identifier: em, password: 'Mauvais123' });
  const blocked = await call('POST', '/auth/login', { identifier: em, password: 'Kashflow2026' });
  assert.equal(blocked.status, 429, JSON.stringify(blocked.body));

  // En-têtes de sécurité et corps trop gros
  const h = await fetch(API + '/health');
  assert.equal(h.headers.get('x-powered-by'), null);
  assert.ok(h.headers.get('strict-transport-security'));
  assert.equal(h.headers.get('x-frame-options'), 'SAMEORIGIN');
  const big = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: 'x'.repeat(200_000), password: 'y' }) });
  assert.equal(big.status, 413);
  // CORS : un site inconnu n'est pas autorisé
  const c = await fetch(API + '/health', { headers: { origin: 'https://site-pirate.example' } });
  assert.equal(c.headers.get('access-control-allow-origin'), null);
});

