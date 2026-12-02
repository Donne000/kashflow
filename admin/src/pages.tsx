import { useCallback, useEffect, useState } from 'react';
import { api, type SupportConversation, type SupportThread, type AdminCollection, type AdminPaymentRequest, type AdminTransfer, type AdminWithdrawal, type AdminUser, type Earnings as EarningsT, type KycDetail, type KycRow, type Stats } from './api';
import { Badge, DOC, KYC_STATUS, METHOD, Modal, TRANSFER_STATUS, dateTime, eur, money } from './ui';

function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    setError(null);
    fn()
      .then(setData)
      .catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(reload, [reload]);
  return { data, error, reload };
}

// ---------------- Vue d'ensemble ----------------

export function Overview({ go }: { go: (p: string) => void }) {
  const { data: s, error } = useLoad(() => api<Stats>('/admin/stats'), []);
  const { data: recent } = useLoad(() => api<AdminTransfer[]>('/admin/transfers'), []);
  if (error) return <div className="error">{error}</div>;
  if (!s) return <div className="muted">Chargement…</div>;
  const max = Math.max(1, ...s.daily.map((d) => d.volume));
  return (
    <>
      <div className="cards">
        <div className="card dark">
          <div className="label">Volume envoyé · 30 jours</div>
          <div className="value">{eur(s.last30.volume)}</div>
          <div className="hint">{s.last30.transfers} transferts payés</div>
        </div>
        <div className="card">
          <div className="label">Mes gains (commissions) · 30 jours</div>
          <div className="value">{eur(s.last30.fees)}</div>
          <div className="hint">Aujourd'hui : {eur(s.today.volume)} envoyés</div>
        </div>
        <div className={`card ${s.kycPending ? 'alert' : ''}`} onClick={() => go('kyc')} style={{ cursor: 'pointer' }}>
          <div className="label">Identités à vérifier</div>
          <div className="value">{s.kycPending}</div>
          <div className="hint">Ouvrir la file →</div>
        </div>
        <div className={`card ${s.toPayout ? 'alert' : ''}`} onClick={() => go('transfers')} style={{ cursor: 'pointer' }}>
          <div className="label">Versements manuels en attente</div>
          <div className="value">{s.toPayout}</div>
          <div className="hint">{s.users} utilisateurs inscrits</div>
        </div>
      </div>

      <div className="panel">
        <h2>Volume quotidien (30 jours)</h2>
        {s.daily.length === 0 ? (
          <div className="empty">Aucun transfert payé sur la période.</div>
        ) : (
          <>
            <div className="chart">
              {s.daily.map((d) => (
                <div
                  key={d.day}
                  className="bar"
                  style={{ height: `${(d.volume / max) * 100}%` }}
                  title={`${new Date(d.day).toLocaleDateString('fr-FR')} : ${eur(d.volume)} · ${d.transfers} transfert(s)`}
                />
              ))}
            </div>
            <div className="chart-x">
              <span>{new Date(s.daily[0].day).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
              <span>{new Date(s.daily[s.daily.length - 1].day).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
            </div>
          </>
        )}
      </div>

      <div className="panel">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>Derniers transferts</h2>
          <button className="btn secondary sm" onClick={() => go('transfers')}>
            Tout voir
          </button>
        </div>
        <TransferTable rows={(recent ?? []).slice(0, 8)} />
      </div>
    </>
  );
}

// ---------------- Vérifications d'identité ----------------

export function Kyc({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState('PENDING');
  const { data, error, reload } = useLoad(() => api<KycRow[]>(`/admin/kyc?status=${status}`), [status]);
  const [open, setOpen] = useState<string | null>(null);

  return (
    <>
      <div className="tabs">
        {[
          ['PENDING', 'À examiner'],
          ['VERIFIED', 'Validés'],
          ['REJECTED', 'Refusés'],
        ].map(([k, l]) => (
          <button key={k} className={`chip ${status === k ? 'on' : ''}`} onClick={() => setStatus(k)}>
            {l}
          </button>
        ))}
      </div>
      {error ? <div className="error">{error}</div> : null}
      <div className="panel">
        {!data ? (
          <div className="muted">Chargement…</div>
        ) : data.length === 0 ? (
          <div className="empty">Aucun dossier.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Nom légal</th>
                <th>Contact</th>
                <th>Document</th>
                <th>Né(e) le</th>
                <th>Reçu le</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {data.map((k) => (
                <tr key={k.id} className="click" onClick={() => setOpen(k.id)}>
                  <td>
                    <b>{k.legalLastName}</b> {k.firstNames}
                    <div className="muted" style={{ fontSize: 12 }}>
                      {k.nationality} · {k.city}
                    </div>
                  </td>
                  <td>
                    {k.email}
                    <div className="muted mono">{k.phone}</div>
                  </td>
                  <td>{DOC[k.docType]}</td>
                  <td>{new Date(k.birthDate).toLocaleDateString('fr-FR')}</td>
                  <td>{dateTime(k.createdAt)}</td>
                  <td>
                    <Badge map={KYC_STATUS} value={k.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {open ? (
        <KycModal
          id={open}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            reload();
            onChange();
          }}
        />
      ) : null}
    </>
  );
}

function KycModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const { data: k, error } = useLoad(() => api<KycDetail>(`/admin/kyc/${id}`), [id]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);

  const decide = async (approve: boolean) => {
    setErr(null);
    setBusy(true);
    try {
      await api(`/admin/kyc/${id}/${approve ? 'approve' : 'reject'}`, { method: 'POST', body: approve ? {} : { reason } });
      onDone();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>Dossier d'identité</h2>
        <button className="btn secondary sm" onClick={onClose}>
          Fermer
        </button>
      </div>
      {error ? <div className="error">{error}</div> : null}
      {!k ? (
        <div className="muted">Chargement des photos…</div>
      ) : (
        <>
          <div className="imgs">
            {[
              ['Document (recto)', k.frontImage],
              ['Document (verso)', k.backImage],
              ['Selfie', k.selfieImage],
            ].map(([label, src]) => (
              <figure key={label}>
                {src ? <img src={src} alt={label!} onClick={() => setZoom(src)} /> : <div className="empty">Non fourni</div>}
                <figcaption>{label}</figcaption>
              </figure>
            ))}
          </div>
          <dl className="kv">
            <dt>Nom légal</dt>
            <dd>{k.legalLastName}</dd>
            <dt>Prénom(s)</dt>
            <dd>{k.firstNames}</dd>
            <dt>Nom sur le compte</dt>
            <dd>
              {k.accountFirstName} {k.accountLastName}
              {k.accountLastName.toUpperCase() !== k.legalLastName.toUpperCase() ? (
                <span className="badge b-warning" style={{ marginLeft: 8 }}>
                  Différent du nom légal
                </span>
              ) : null}
            </dd>
            <dt>Date de naissance</dt>
            <dd>{new Date(k.birthDate).toLocaleDateString('fr-FR')}</dd>
            <dt>Nationalité</dt>
            <dd>{k.nationality}</dd>
            <dt>Adresse</dt>
            <dd>
              {k.address}, {[k.postalCode, k.city].filter(Boolean).join(' ')}
            </dd>
            <dt>Document</dt>
            <dd>{DOC[k.docType]}</dd>
            <dt>Contact</dt>
            <dd>
              {k.email} · <span className="mono">{k.phone}</span>
            </dd>
            <dt>Statut</dt>
            <dd>
              <Badge map={KYC_STATUS} value={k.status} /> {k.rejectReason ? <span className="muted">— {k.rejectReason}</span> : null}
            </dd>
          </dl>
          {zoom ? (
            <div className="modal-bg" onClick={() => setZoom(null)} style={{ cursor: 'zoom-out' }}>
              <img src={zoom} alt="Agrandissement" style={{ maxWidth: '95vw', maxHeight: '92vh', borderRadius: 12 }} />
            </div>
          ) : null}
          {k.status === 'PENDING' ? (
            <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <label htmlFor="reason">Motif en cas de refus (visible par l'utilisateur)</label>
                <textarea
                  id="reason"
                  className="input"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Ex. : photo floue, document expiré, le selfie ne correspond pas…"
                />
              </div>
              {err ? <div className="error">{err}</div> : null}
              <div className="row">
                <button className="btn success" disabled={busy} onClick={() => decide(true)}>
                  Valider l'identité
                </button>
                <button className="btn danger" disabled={busy || reason.trim().length < 3} onClick={() => decide(false)}>
                  Refuser
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </Modal>
  );
}

// ---------------- Transferts ----------------

function payoutTarget(t: AdminTransfer) {
  const b = t.beneficiarySnapshot;
  if (b.method === 'BANK') return `${b.bankName} · ${b.accountNumber}`;
  return `${b.operator ?? METHOD[b.method]} · ${b.phone}`;
}

function TransferTable({ rows, onOpen }: { rows: AdminTransfer[]; onOpen?: (t: AdminTransfer) => void }) {
  if (rows.length === 0) return <div className="empty">Aucun transfert.</div>;
  return (
    <table>
      <thead>
        <tr>
          <th>Référence</th>
          <th>Expéditeur</th>
          <th>Bénéficiaire</th>
          <th className="right">Envoyé</th>
          <th className="right">Reçu</th>
          <th>Date</th>
          <th>Statut</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((t) => (
          <tr key={t.id} className={onOpen ? 'click' : ''} onClick={() => onOpen?.(t)}>
            <td className="mono">{t.reference}</td>
            <td>
              {t.senderName}
              <div className="muted" style={{ fontSize: 12 }}>
                {t.senderEmail}
              </div>
            </td>
            <td>
              {t.beneficiarySnapshot.firstName} {t.beneficiarySnapshot.lastName} · {t.beneficiarySnapshot.country}
              <div className="muted" style={{ fontSize: 12 }}>
                {METHOD[t.beneficiarySnapshot.method]}
              </div>
            </td>
            <td className="right">{eur(t.sendAmount)}</td>
            <td className="right">{money(t.receiveAmount, t.receiveCurrency)}</td>
            <td>{dateTime(t.createdAt)}</td>
            <td>
              <Badge map={TRANSFER_STATUS} value={t.status} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Transfers({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState<string>('PAID');
  const { data, error, reload } = useLoad(() => api<AdminTransfer[]>(`/admin/transfers${status ? `?status=${status}` : ''}`), [status]);
  const [open, setOpen] = useState<AdminTransfer | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const close = async (ok: boolean) => {
    if (!open) return;
    setErr(null);
    setBusy(true);
    try {
      await api(`/admin/transfers/${open.id}/${ok ? 'delivered' : 'failed'}`, { method: 'POST', body: ok ? {} : { reason } });
      setOpen(null);
      setReason('');
      reload();
      onChange();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="tabs">
        {[
          ['PAID', 'À verser manuellement'],
          ['PAYOUT_PENDING', 'Versement en cours'],
          ['DELIVERED', 'Livrés'],
          ['FAILED', 'Échoués'],
          ['AWAITING_PAYMENT', 'Attente paiement'],
          ['', 'Tous'],
        ].map(([k, l]) => (
          <button key={k} className={`chip ${status === k ? 'on' : ''}`} onClick={() => setStatus(k)}>
            {l}
          </button>
        ))}
      </div>
      {error ? <div className="error">{error}</div> : null}
      <div className="panel">{!data ? <div className="muted">Chargement…</div> : <TransferTable rows={data} onOpen={setOpen} />}</div>

      {open ? (
        <Modal onClose={() => setOpen(null)}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2>
              Transfert <span className="mono">{open.reference}</span>
            </h2>
            <button className="btn secondary sm" onClick={() => setOpen(null)}>
              Fermer
            </button>
          </div>
          <dl className="kv">
            <dt>Statut</dt>
            <dd>
              <Badge map={TRANSFER_STATUS} value={open.status} /> {open.failureReason ? <span className="muted">— {open.failureReason}</span> : null}
            </dd>
            <dt>Expéditeur</dt>
            <dd>
              {open.senderName} · {open.senderEmail}
            </dd>
            <dt>Bénéficiaire</dt>
            <dd>
              {open.beneficiarySnapshot.firstName} {open.beneficiarySnapshot.lastName} ({open.beneficiarySnapshot.country})
            </dd>
            <dt>À verser sur</dt>
            <dd className="mono">{payoutTarget(open)}</dd>
            <dt>Montant à verser</dt>
            <dd>
              <b>{money(open.receiveAmount, open.receiveCurrency)}</b>
            </dd>
            <dt>Payé par l'expéditeur</dt>
            <dd>
              {eur(open.total)} (dont commission {eur(open.commission ?? 0)} + frais de paiement {eur(open.processingFee ?? 0)}) · {open.fundingMethod ?? '—'}
            </dd>
            <dt>Créé · payé · livré</dt>
            <dd>
              {dateTime(open.createdAt)} · {dateTime(open.paidAt)} · {dateTime(open.deliveredAt)}
            </dd>
          </dl>
          {open.status === 'PAID' ? (
            <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="muted" style={{ fontSize: 14 }}>
                Effectuez le versement de <b>{money(open.receiveAmount, open.receiveCurrency)}</b> sur <span className="mono">{payoutTarget(open)}</span>, puis
                confirmez ici. En cas d'impossibilité, l'expéditeur est remboursé automatiquement sur son wallet.
              </div>
              {open.beneficiarySnapshot.method === 'BANK' && open.receiveCurrency === 'EUR' ? (
                <div style={{ background: '#EEF6F6', borderRadius: 12, padding: 12, fontSize: 14 }}>
                  <b>Virement vers l'Europe depuis ton Mobile Money :</b>
                  <ol style={{ paddingLeft: 20, margin: '6px 0 0', lineHeight: 1.7 }}>
                    <li>
                      Ouvre <a href="https://www.movipay.io/" target="_blank" rel="noreferrer">moviPay</a> (conseillé : virement SEPA en quelques
                      minutes, remboursement automatique si échec). Sinon <a href="https://akwabacash.com/" target="_blank" rel="noreferrer">AkwabaCash</a>{' '}
                      ou <a href="https://www.wura-pay.com/" target="_blank" rel="noreferrer">Wura</a>. Paiement par MTN MoMo, Moov, Orange Money ou Wave.
                    </li>
                    <li>
                      Bénéficiaire : <b>{open.beneficiarySnapshot.firstName} {open.beneficiarySnapshot.lastName}</b> · IBAN{' '}
                      <span className="mono">{open.beneficiarySnapshot.accountNumber}</span>
                    </li>
                    <li>
                      Montant à faire recevoir : <b>{money(open.receiveAmount, 'EUR')}</b> (le service te dira combien de F CFA payer).
                    </li>
                    <li>
                      Vérifie dans le devis que les frais du service restent sous la commission KASHFLOW de ce transfert ({eur(open.commission ?? 0)}).
                    </li>
                    <li>Une fois le virement confirmé par le service (garde la référence SEPA), clique sur « Marquer comme livré ».</li>
                  </ol>
                </div>
              ) : null}
              <div className="field">
                <label htmlFor="why">Motif en cas d'échec</label>
                <input id="why" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. : numéro injoignable" />
              </div>
              {err ? <div className="error">{err}</div> : null}
              <div className="row">
                <button className="btn success" disabled={busy} onClick={() => close(true)}>
                  Marquer comme livré
                </button>
                <button className="btn danger" disabled={busy || reason.trim().length < 3} onClick={() => close(false)}>
                  Échec — rembourser l'expéditeur
                </button>
              </div>
            </div>
          ) : null}
        </Modal>
      ) : null}
    </>
  );
}

// ---------------- Utilisateurs ----------------

export function Users() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { data, error } = useLoad(() => api<AdminUser[]>(`/admin/users${query ? `?q=${encodeURIComponent(query)}` : ''}`), [query]);
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <>
      <input className="input" style={{ maxWidth: 420 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher : nom, e-mail, téléphone…" />
      {error ? <div className="error">{error}</div> : null}
      <div className="panel">
        {!data ? (
          <div className="muted">Chargement…</div>
        ) : data.length === 0 ? (
          <div className="empty">Aucun utilisateur.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Nom</th>
                <th>E-mail</th>
                <th>Téléphone</th>
                <th>Pays</th>
                <th>Identité</th>
                <th>Inscrit le</th>
              </tr>
            </thead>
            <tbody>
              {data.map((u) => (
                <tr key={u.id}>
                  <td>
                    {u.firstName} {u.lastName} {u.isAdmin ? <span className="badge b-info">Admin</span> : null}
                  </td>
                  <td>{u.email}</td>
                  <td className="mono">
                    {u.phone} {u.phoneVerified ? '' : <span className="badge b-muted">non vérifié</span>}
                  </td>
                  <td>{u.country}</td>
                  <td>
                    <Badge map={KYC_STATUS} value={u.kycStatus} />
                  </td>
                  <td>{dateTime(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

// ---------------- Vendeurs : retraits et liens de paiement ----------------

const W_STATUS = {
  PENDING: { label: 'À verser', cls: 'b-warning' },
  DONE: { label: 'Versé', cls: 'b-success' },
  REJECTED: { label: 'Refusé (remboursé)', cls: 'b-error' },
} as const;
const R_STATUS = {
  OPEN: { label: 'En attente', cls: 'b-info' },
  PAID: { label: 'Payé', cls: 'b-success' },
  CANCELLED: { label: 'Annulé', cls: 'b-muted' },
} as const;

export function Withdrawals({ onChange }: { onChange: () => void }) {
  const [tab, setTab] = useState<'PENDING' | 'DONE' | 'REJECTED'>('PENDING');
  const { data, error, reload } = useLoad(() => api<AdminWithdrawal[]>(`/admin/withdrawals?status=${tab}`), [tab]);
  const { data: reqs } = useLoad(() => api<AdminPaymentRequest[]>('/admin/payment-requests'), []);
  const [open, setOpen] = useState<AdminWithdrawal | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const decide = async (ok: boolean) => {
    if (!open) return;
    setBusy(true);
    setMsg(null);
    try {
      await api(`/admin/withdrawals/${open.id}/${ok ? 'done' : 'reject'}`, { method: 'POST', body: ok ? undefined : { reason } });
      setOpen(null);
      setReason('');
      reload();
      onChange();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div style={{ display: 'flex', gap: 8 }}>
        {(Object.keys(W_STATUS) as (keyof typeof W_STATUS)[]).map((k) => (
          <button key={k} className={`btn ${tab === k ? '' : 'secondary'} sm`} onClick={() => setTab(k)}>
            {W_STATUS[k].label}
          </button>
        ))}
      </div>
      {error ? <div className="error">{error}</div> : null}
      <Collections />

      <div className="panel">
        <h2>Retraits vers Mobile Money</h2>
        {!data ? (
          <div className="muted">Chargement…</div>
        ) : data.length === 0 ? (
          <div className="empty">{tab === 'PENDING' ? 'Aucun retrait à verser 🎉' : 'Rien ici.'}</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Vendeur</th>
                <th>Montant à envoyer</th>
                <th>Numéro</th>
                <th>Demandé le</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {data.map((w) => (
                <tr key={w.id} className={w.status === 'PENDING' ? 'click' : ''} onClick={() => w.status === 'PENDING' && setOpen(w)}>
                  <td>
                    {w.name}
                    <div className="muted">{w.email}</div>
                  </td>
                  <td>
                    <b>{money(w.localAmount, w.localCurrency)}</b>
                    <div className="muted">{eur(w.amount)}</div>
                  </td>
                  <td className="mono">
                    {w.phone} · {w.operator}
                  </td>
                  <td>{dateTime(w.createdAt)}</td>
                  <td>
                    <Badge map={W_STATUS} value={w.status} />
                    {w.adminNote ? <div className="muted">{w.adminNote}</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="panel">
        <h2>Ventes par lien de paiement</h2>
        {!reqs ? (
          <div className="muted">Chargement…</div>
        ) : reqs.length === 0 ? (
          <div className="empty">Aucun lien de paiement pour l'instant.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Vendeur</th>
                <th>Article</th>
                <th>Prix</th>
                <th>Ma commission</th>
                <th>Client</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {reqs.map((r) => (
                <tr key={r.id}>
                  <td>{r.merchant}</td>
                  <td>{r.description}</td>
                  <td>{eur(r.amount)}</td>
                  <td>{eur(r.commission)}</td>
                  <td>
                    {r.payerName ?? '—'}
                    {r.payerEmail ? <div className="muted">{r.payerEmail}</div> : null}
                  </td>
                  <td>
                    <Badge map={R_STATUS} value={r.status} />
                    <div className="muted">{dateTime(r.paidAt ?? r.createdAt)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {open ? (
        <Modal onClose={() => setOpen(null)}>
          <h2>Verser le retrait</h2>
          <ol style={{ paddingLeft: 20, lineHeight: 1.7, fontSize: 14 }}>
            <li>
              Ouvre SasPay → <b>Retirer / Envoyer</b> vers Mobile Money.
            </li>
            <li>
              Envoie <b>{money(open.localAmount, open.localCurrency)}</b> au <b className="mono">{open.phone}</b> ({open.operator}) — {open.name}.
            </li>
            <li>Une fois l'argent parti, clique sur « C'est versé ». Le vendeur est prévenu.</li>
          </ol>
          {msg ? <div className="error">{msg}</div> : null}
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motif si refus (ex. numéro injoignable)" />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button className="btn success" disabled={busy} onClick={() => decide(true)}>
              C'est versé
            </button>
            <button className="btn danger" disabled={busy || reason.trim().length < 3} onClick={() => decide(false)}>
              Refuser et rembourser
            </button>
            <button className="btn secondary" onClick={() => setOpen(null)}>
              Fermer
            </button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

const KIND_LABEL = { WALLET_TOPUP: 'Dépôt (recharge)', TRANSFER: 'Paiement d’un envoi', PAYMENT_REQUEST: 'Lien de paiement' } as const;

/** Paiements clients pas encore confirmés : vérifiés chaque minute auprès de SasPay, confirmables à la main. */
function Collections() {
  const { data, error, reload } = useLoad(() => api<AdminCollection[]>('/admin/collections'), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const confirm = async (c: AdminCollection) => {
    if (!window.confirm(`Confirmer que ${money(c.amount, c.currency)} de ${c.name} est bien arrivé sur SasPay ?`)) return;
    setBusy(c.id);
    setMsg(null);
    try {
      await api(`/admin/collections/${c.id}/confirm`, { method: 'POST' });
      reload();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="panel">
      <h2>Paiements clients non confirmés (7 derniers jours)</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Le serveur redemande leur état à SasPay chaque minute. Si un paiement apparaît bien comme reçu dans ton tableau de bord SasPay
        mais reste ici, clique sur « Confirmer » : le client est crédité tout de suite.
      </p>
      {error || msg ? <div className="error">{error ?? msg}</div> : null}
      {!data ? (
        <div className="muted">Chargement…</div>
      ) : data.length === 0 ? (
        <div className="empty">Tout est à jour 🎉</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Client</th>
              <th>Type</th>
              <th>Montant payé</th>
              <th>Statut chez nous</th>
              <th>Statut SasPay</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.map((c) => (
              <tr key={c.id}>
                <td>
                  {c.name}
                  <div className="muted">{c.email}</div>
                </td>
                <td>
                  {KIND_LABEL[c.kind] ?? c.kind}
                  <div className="muted">
                    {c.method === 'CARD' ? 'Carte' : 'Mobile Money'} · {dateTime(c.createdAt)}
                  </div>
                </td>
                <td>
                  <b>{money(c.amount, c.currency)}</b>
                  {c.credit != null ? <div className="muted">à créditer : {eur(c.credit)}</div> : null}
                </td>
                <td>
                  <span className={`badge ${c.status === 'PENDING' ? 'b-warning' : 'b-error'}`}>{c.status === 'PENDING' ? 'En attente' : 'Refusé'}</span>
                  {c.failureReason ? <div className="muted">{c.failureReason}</div> : null}
                </td>
                <td className="mono">{c.providerStatus || '—'}</td>
                <td>
                  {c.status === 'PENDING' || c.kind !== 'TRANSFER' ? (
                    <button className="btn sm success" disabled={busy === c.id} onClick={() => confirm(c)}>
                      Confirmer
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ---------------- Mes gains et commission ----------------

export function Earnings() {
  const { data: g, error, reload } = useLoad(() => api<EarningsT>('/admin/earnings'), []);
  const [pct, setPct] = useState('');
  const [min, setMin] = useState('');
  const [europe, setEurope] = useState('');
  const [europeOn, setEuropeOn] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (g) {
      setEurope(String(g.settings.europePct ?? 4).replace('.', ','));
      setEuropeOn(!!g.settings.europeEnabled);
      setPct(String(g.settings.commissionPct).replace('.', ','));
      setMin((g.settings.commissionMinCents / 100).toFixed(2).replace('.', ','));
    }
  }, [g]);

  const save = async () => {
    setMsg(null);
    setBusy(true);
    try {
      await api('/admin/settings', {
        method: 'PUT',
        body: {
          commissionPct: Number(pct.replace(',', '.')),
          commissionMinCents: Math.round(Number(min.replace(',', '.')) * 100),
          europePct: Number(europe.replace(',', '.')),
          europeEnabled: europeOn,
        },
      });
      setMsg('Commission enregistrée. Elle s’applique aux nouveaux envois.');
      reload();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div className="error">{error}</div>;
  if (!g) return <div className="muted">Chargement…</div>;
  const example = Math.max((100 * Number(pct.replace(',', '.') || 0)) / 100, Number(min.replace(',', '.') || 0));

  return (
    <>
      <div className="cards">
        <div className="card dark">
          <div className="label">Mes gains aujourd'hui</div>
          <div className="value">{eur(g.today.commission)}</div>
          <div className="hint">{g.today.transfers} transferts · {g.today.sales} ventes</div>
        </div>
        <div className="card">
          <div className="label">Mes gains ce mois-ci</div>
          <div className="value">{eur(g.month.commission)}</div>
          <div className="hint">sur {eur(g.month.volume)} envoyés</div>
        </div>
        <div className="card">
          <div className="label">Mes gains depuis le début</div>
          <div className="value">{eur(g.allTime.commission)}</div>
          <div className="hint">
            transferts {eur(g.allTime.transferCommission)} · ventes vendeurs {eur(g.allTime.salesCommission)}
          </div>
        </div>
        <div className={`card ${g.owedToBeneficiaries.transfers ? 'alert' : ''}`}>
          <div className="label">Encore dû aux bénéficiaires</div>
          <div className="value">{eur(g.owedToBeneficiaries.amount)}</div>
          <div className="hint">{g.owedToBeneficiaries.transfers} versements manuels à faire · ne pas retirer</div>
        </div>
        <div className={`card ${g.owedWithdrawals.count ? 'alert' : ''}`}>
          <div className="label">Argent des clients chez toi</div>
          <div className="value">{eur(g.clientBalances + g.owedWithdrawals.amount)}</div>
          <div className="hint">soldes KASHFLOW + {g.owedWithdrawals.count} retraits à verser · ne pas retirer</div>
        </div>
      </div>

      <div className="panel">
        <h2>Où est mon argent et comment le retirer ?</h2>
        <ol style={{ paddingLeft: 20, lineHeight: 1.7, fontSize: 14 }}>
          <li>
            Tout ce que paient les clients (envois + frais) arrive sur le <b>solde de l'application KASHFLOW dans SasPay</b> (
            <a href="https://app.saspay.me/dashboard" target="_blank" rel="noreferrer">app.saspay.me</a> → Wallet).
          </li>
          <li>
            Sur ce solde, une partie appartient encore aux clients : les envois à verser à la main et l'argent des vendeurs (soldes et
            retraits). Garde toujours au moins ces montants (cases ci-dessus).
          </li>
          <li>
            Le reste, c'est <b>ta commission</b> (moins les frais de versement SasPay). Pour la retirer : SasPay → <b>Retirer</b> → vers ton
            Mobile Money <b>+229 01 67 34 30 57</b>.
          </li>
          <li>Les frais de paiement (Mobile Money, carte) payés par les clients couvrent ce que SasPay prélève : ta commission reste nette.</li>
        </ol>
      </div>

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 560 }}>
        <h2>Ma commission</h2>
        <div className="field">
          <label htmlFor="pct">Pourcentage prélevé sur chaque envoi vers l'Afrique et le reste du monde (%)</label>
          <input id="pct" className="input" value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" />
        </div>
        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 14 }}>
          <input type="checkbox" checked={europeOn} onChange={(e) => setEuropeOn(e.target.checked)} style={{ marginTop: 3 }} />
          <span>
            <b>Envois vers l'Europe activés</b>
            <br />
            <span className="muted">
              Laisse décoché tant que tu n'as pas de moyen de verser des euros (compte en euros ou service Mobile Money → IBAN). Décoché, les
              pays d'Europe n'apparaissent plus comme destination dans l'appli.
            </span>
          </span>
        </label>
        <div className="field">
          <label htmlFor="europe">Pourcentage pour les envois vers l'Europe (%)</label>
          <input id="europe" className="input" value={europe} onChange={(e) => setEurope(e.target.value)} inputMode="decimal" />
          <div className="muted" style={{ fontSize: 12 }}>
            Plus élevé car le versement passe par un virement vers l'IBAN du bénéficiaire (service Mobile Money → IBAN : environ 2,4 % de
            frais et de change). À 4 %, il te reste environ 1,6 %.
          </div>
        </div>
        <div className="field">
          <label htmlFor="min">Minimum par envoi (€)</label>
          <input id="min" className="input" value={min} onChange={(e) => setMin(e.target.value)} inputMode="decimal" />
        </div>
        <div className="muted" style={{ fontSize: 13 }}>
          Exemple : pour 100 € envoyés, tu gagnes {eur(Number.isFinite(example) ? example : 0)}. Repère marché : les grands acteurs prennent
          en général 1 à 3 % + frais ; 2 à 2,5 % reste attractif pour les clients.
        </div>
        <div>
          <button className="btn" disabled={busy} onClick={save}>
            Enregistrer
          </button>
        </div>
        {msg ? <div className="muted">{msg}</div> : null}
      </div>
    </>
  );
}

// ---------------- Support (chat avec les utilisateurs) ----------------

export function Support({ onChange }: { onChange: () => void }) {
  const [list, setList] = useState<SupportConversation[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(() => {
    api<SupportConversation[]>('/admin/support')
      .then(setList)
      .catch((e) => setError(e.message));
  }, []);
  const loadThread = useCallback(() => {
    if (!sel) return;
    api<SupportThread>(`/admin/support/${sel}`)
      .then((t) => {
        setThread(t);
        onChange();
      })
      .catch((e) => setError(e.message));
  }, [sel, onChange]);

  useEffect(() => {
    loadList();
    const t = setInterval(loadList, 15000);
    return () => clearInterval(t);
  }, [loadList]);
  useEffect(() => {
    setThread(null);
    loadThread();
    const t = setInterval(loadThread, 10000);
    return () => clearInterval(t);
  }, [loadThread]);

  const reply = async () => {
    if (!sel || !text.trim()) return;
    setBusy(true);
    try {
      await api(`/admin/support/${sel}`, { method: 'POST', body: { body: text.trim() } });
      setText('');
      loadThread();
      loadList();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 320px) 1fr', gap: 16, alignItems: 'start' }}>
      <div className="panel" style={{ padding: 8 }}>
        {error ? <div className="error">{error}</div> : null}
        {!list ? (
          <div className="muted" style={{ padding: 12 }}>
            Chargement…
          </div>
        ) : list.length === 0 ? (
          <div className="empty">Aucun message pour l'instant.</div>
        ) : (
          list.map((c) => (
            <button
              key={c.userId}
              onClick={() => setSel(c.userId)}
              className={`nav ${sel === c.userId ? 'on' : ''}`}
              style={{ display: 'block', width: '100%', textAlign: 'left', height: 'auto', padding: '10px 12px', color: 'inherit' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <b>
                  {c.firstName} {c.lastName}
                </b>
                {c.unread ? <span className="count">{c.unread}</span> : null}
              </div>
              <div className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {c.lastFromAdmin ? 'Vous : ' : ''}
                {c.lastBody}
              </div>
            </button>
          ))
        )}
      </div>
      <div className="panel">
        {!sel ? (
          <div className="empty">Choisissez une conversation.</div>
        ) : !thread ? (
          <div className="muted">Chargement…</div>
        ) : (
          <>
            <h2 style={{ marginBottom: 4 }}>
              {thread.user.firstName} {thread.user.lastName}
            </h2>
            <div className="muted" style={{ marginBottom: 14 }}>
              {thread.user.email} · {thread.user.phone} · identité {thread.user.kycStatus === 'VERIFIED' ? 'vérifiée' : 'non vérifiée'}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 460, overflowY: 'auto', marginBottom: 12 }}>
              {thread.messages.map((m) => (
                <div
                  key={m.id}
                  style={{
                    alignSelf: m.fromAdmin ? 'flex-end' : 'flex-start',
                    maxWidth: '75%',
                    background: m.fromAdmin ? 'var(--primary)' : 'var(--bg, #F5F6F2)',
                    color: m.fromAdmin ? '#fff' : 'inherit',
                    border: m.fromAdmin ? 'none' : '1px solid var(--border)',
                    borderRadius: 12,
                    padding: '8px 12px',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {m.body}
                  <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4, textAlign: 'right' }}>{dateTime(m.createdAt)}</div>
                </div>
              ))}
            </div>
            <textarea className="input" style={{ width: '100%' }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Votre réponse… (l'utilisateur reçoit une notification)" />
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
              <button className="btn" disabled={busy || !text.trim()} onClick={reply}>
                Envoyer la réponse
              </button>
            </div>
            <p className="muted" style={{ fontSize: 12 }}>
              Ne demandez jamais de code PIN, de mot de passe ou de code de vérification à un utilisateur.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
