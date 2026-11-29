import { useCallback, useEffect, useState } from 'react';
import { api, type AdminTransfer, type AdminUser, type KycDetail, type KycRow, type Stats } from './api';
import { Badge, DOC, KYC_STATUS, METHOD, Modal, TRANSFER_STATUS, dateTime, eur, fcfa } from './ui';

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
          <div className="label">Frais encaissés · 30 jours</div>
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
            <td className="right">{t.receiveCurrency === 'XOF' ? fcfa(t.receiveAmount) : `${t.receiveAmount} ${t.receiveCurrency}`}</td>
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
              <b>{fcfa(open.receiveAmount)}</b>
            </dd>
            <dt>Payé par l'expéditeur</dt>
            <dd>
              {eur(open.total)} (dont frais {eur(open.fee)}) · {open.fundingMethod ?? '—'}
            </dd>
            <dt>Créé · payé · livré</dt>
            <dd>
              {dateTime(open.createdAt)} · {dateTime(open.paidAt)} · {dateTime(open.deliveredAt)}
            </dd>
          </dl>
          {open.status === 'PAID' ? (
            <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="muted" style={{ fontSize: 14 }}>
                Effectuez le versement de <b>{fcfa(open.receiveAmount)}</b> sur <span className="mono">{payoutTarget(open)}</span>, puis
                confirmez ici. En cas d'impossibilité, l'expéditeur est remboursé automatiquement sur son wallet.
              </div>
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
