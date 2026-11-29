// Faux serveur SasPay pour les tests (formats de https://docs.saspay.me).
// Enregistre les requêtes reçues et expose /__last pour les inspecter.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.MOCK_PORT ?? 4010);
const KEY = 'sk_test_kashflow_mock';
const log = [];
const store = new Map(); // id -> objet

let current = null;
function send(res, code, data) {
  if (current && data?.id) current.resId = data.id;
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ success: code < 400, data, code }));
}

createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const json = body ? JSON.parse(body) : null;
  const url = req.url.replace(/^\/api\/v1/, '');
  if (url === '/__last') return res.end(JSON.stringify(log));
  if (url.startsWith('/__set/')) {
    const [, , id, status] = url.split('/');
    store.get(id).status = status;
    return res.end('ok');
  }
  current = { method: req.method, url, headers: req.headers, body: json };
  log.push(current);
  if (req.headers.authorization !== `Bearer ${KEY}`) return send(res, 401, { detail: 'bad key' });

  if (req.method === 'POST' && url === '/payments/softpay/') {
    const id = randomUUID();
    const redirect = /^(wave|orange)_/.test(json.network);
    store.set(id, { id, status: 'PENDING' });
    return send(res, 201, { message: 'Payment pushed successfully', id, status: 'PENDING', checkout_url: redirect ? `https://pay.saspay.test/${id}` : '' });
  }
  if (req.method === 'POST' && url === '/checkout-sessions/') {
    const id = randomUUID();
    store.set(id, { id, status: 'PENDING', transaction_id: randomUUID() });
    return send(res, 201, { id, slug: 'abc', checkout_url: `https://checkout.saspay.test/${id}`, status: 'PENDING' });
  }
  if (req.method === 'POST' && url === '/payouts/initialize/') {
    if (json.currency !== 'XOF') return send(res, 422, { code: 'currency_country_mismatch' });
    const id = randomUUID();
    store.set(id, { id, status: 'PENDING' });
    return send(res, 201, { message: 'Payout transaction initialized successfully', id });
  }
  let m;
  if ((m = url.match(/^\/payments\/([^/]+)\/verify\/$/)) || (m = url.match(/^\/payouts\/([^/]+)\/verify\/$/))) {
    const o = store.get(m[1]);
    return o ? send(res, 200, { id: o.id, status: o.status, currency: 'XOF' }) : send(res, 404, {});
  }
  if ((m = url.match(/^\/checkout-sessions\/([^/]+)\/status\/$/))) {
    const o = store.get(m[1]);
    return send(res, 200, { id: o.id, status: o.status === 'SUCCESS' ? 'PAID' : 'PENDING', transaction_id: o.transaction_id, transaction_status: o.status });
  }
  send(res, 404, { detail: 'not found' });
}).listen(PORT, () => console.log(`mock SasPay sur ${PORT}`));
