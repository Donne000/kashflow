import { useCallback, useEffect, useState } from 'react';
import { api, hasSession, setSession, type Me, type Stats } from './api';
import { Earnings, Kyc, Overview, Support, Transfers, Users, Withdrawals } from './pages';
import { Logo } from './ui';

const PAGES = [
  { id: 'overview', label: "Vue d'ensemble", title: "Vue d'ensemble", sub: 'Activité des 30 derniers jours' },
  { id: 'kyc', label: 'Identités', title: "Vérifications d'identité", sub: 'Examinez les pièces et le selfie avant de valider' },
  { id: 'transfers', label: 'Transferts', title: 'Transferts', sub: 'Suivi des envois et versements manuels' },
  { id: 'withdrawals', label: 'Paiements & retraits', title: 'Paiements & retraits', sub: 'Paiements clients à confirmer, retraits Mobile Money à verser, ventes par lien' },
  { id: 'support', label: 'Support', title: 'Support', sub: 'Messages des utilisateurs envoyés depuis l’application' },
  { id: 'users', label: 'Utilisateurs', title: 'Utilisateurs', sub: 'Comptes inscrits' },
  { id: 'earnings', label: 'Mes gains', title: 'Mes gains', sub: 'Commissions, retrait et réglage des frais' },
] as const;
type PageId = (typeof PAGES)[number]['id'];

function Login({ onLogged }: { onLogged: (me: Me) => void }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<{ userId: string; to: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Étape 1 : mot de passe → un code est envoyé par e-mail
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await api<any>('/auth/admin/login', { body: { identifier, password } });
      setPassword('');
      setStep({ userId: r.userId, to: r.destinationMasked });
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Étape 2 : code reçu par e-mail → session admin
  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await api<any>('/auth/admin/verify', { body: { userId: step!.userId, code } });
      setSession({ accessToken: r.accessToken, refreshToken: r.refreshToken });
      onLogged(r.user);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const header = (
    <div className="row">
      <Logo size={40} />
      <div>
        <h1 style={{ fontSize: 22 }}>KASHFLOW</h1>
        <div className="muted" style={{ fontSize: 13 }}>
          Administration
        </div>
      </div>
    </div>
  );

  if (step) {
    return (
      <div className="login">
        <form className="box" onSubmit={verify}>
          {header}
          <div className="muted" style={{ fontSize: 14 }}>
            Un code à 6 chiffres vient d'être envoyé à <b>{step.to}</b>. Il expire dans 10 minutes.
          </div>
          <div className="field">
            <label htmlFor="code">Code de connexion</label>
            <input
              id="code"
              className="input"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
            />
          </div>
          {error ? <div className="error">{error}</div> : null}
          <button className="btn" disabled={busy || code.length !== 6}>
            {busy ? 'Vérification…' : 'Valider'}
          </button>
          <button type="button" className="btn secondary" onClick={() => { setStep(null); setCode(''); setError(null); }}>
            Retour
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="login">
      <form className="box" onSubmit={submit}>
        {header}
        <div className="field">
          <label htmlFor="id">E-mail ou téléphone</label>
          <input id="id" className="input" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" />
        </div>
        <div className="field">
          <label htmlFor="pw">Mot de passe</label>
          <input id="pw" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </div>
        {error ? <div className="error">{error}</div> : null}
        <button className="btn" disabled={busy || !identifier || !password}>
          {busy ? 'Connexion…' : 'Continuer'}
        </button>
        <div className="muted" style={{ fontSize: 12 }}>
          Accès réservé aux administrateurs KASHFLOW. Un code de confirmation est envoyé par e-mail à chaque connexion.
        </div>
      </form>
    </div>
  );
}

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [checking, setChecking] = useState(hasSession());
  const [page, setPage] = useState<PageId>('overview');
  const [counts, setCounts] = useState<{ kyc: number; payout: number; withdrawals: number; support: number }>({ kyc: 0, payout: 0, withdrawals: 0, support: 0 });

  useEffect(() => {
    if (!hasSession()) return;
    api<Me>('/me')
      .then((u) => (u.isAdmin ? setMe(u) : setSession(null)))
      .catch(() => setSession(null))
      .finally(() => setChecking(false));
  }, []);

  const refreshCounts = useCallback(() => {
    api<Stats>('/admin/stats')
      .then((s) => setCounts({ kyc: s.kycPending, payout: s.toPayout, withdrawals: s.withdrawalsPending ?? 0, support: s.supportUnread ?? 0 }))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (me) refreshCounts();
  }, [me, refreshCounts, page]);

  if (checking) return <div className="login" />;
  if (!me) return <Login onLogged={setMe} />;

  const current = PAGES.find((p) => p.id === page)!;
  const logout = () => {
    setSession(null);
    setMe(null);
  };

  return (
    <div className="layout">
      <aside className="side">
        <div className="brand">
          <Logo />
          <div>
            kashflow
            <small>Administration</small>
          </div>
        </div>
        {PAGES.map((p) => (
          <button key={p.id} className={`nav ${page === p.id ? 'on' : ''}`} onClick={() => setPage(p.id)}>
            {p.label}
            {p.id === 'kyc' && counts.kyc ? <span className="count">{counts.kyc}</span> : null}
            {p.id === 'transfers' && counts.payout ? <span className="count">{counts.payout}</span> : null}
            {p.id === 'withdrawals' && counts.withdrawals ? <span className="count">{counts.withdrawals}</span> : null}
            {p.id === 'support' && counts.support ? <span className="count">{counts.support}</span> : null}
          </button>
        ))}
        <div className="spacer" />
        <div className="who">
          {me.firstName} {me.lastName}
        </div>
        <button className="btn ghost" onClick={logout}>
          Se déconnecter
        </button>
      </aside>
      <main className="main">
        <div className="top">
          <div>
            <h1>{current.title}</h1>
            <div className="sub">{current.sub}</div>
          </div>
        </div>
        {page === 'overview' ? <Overview go={(p) => setPage(p as PageId)} /> : null}
        {page === 'kyc' ? <Kyc onChange={refreshCounts} /> : null}
        {page === 'transfers' ? <Transfers onChange={refreshCounts} /> : null}
        {page === 'withdrawals' ? <Withdrawals onChange={refreshCounts} /> : null}
        {page === 'support' ? <Support onChange={refreshCounts} /> : null}
        {page === 'users' ? <Users /> : null}
        {page === 'earnings' ? <Earnings /> : null}
      </main>
    </div>
  );
}
