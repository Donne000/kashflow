import { useCallback, useEffect, useState } from 'react';
import { api, API_URL, hasSession, setSession, type Me, type Stats } from './api';
import { Earnings, Kyc, Overview, Transfers, Users } from './pages';
import { Logo } from './ui';

const PAGES = [
  { id: 'overview', label: "Vue d'ensemble", title: "Vue d'ensemble", sub: 'Activité des 30 derniers jours' },
  { id: 'kyc', label: 'Identités', title: "Vérifications d'identité", sub: 'Examinez les pièces et le selfie avant de valider' },
  { id: 'transfers', label: 'Transferts', title: 'Transferts', sub: 'Suivi des envois et versements manuels' },
  { id: 'users', label: 'Utilisateurs', title: 'Utilisateurs', sub: 'Comptes inscrits' },
  { id: 'earnings', label: 'Mes gains', title: 'Mes gains', sub: 'Commissions, retrait et réglage des frais' },
] as const;
type PageId = (typeof PAGES)[number]['id'];

function Login({ onLogged }: { onLogged: (me: Me) => void }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await api<any>('/auth/login', { body: { identifier, password } });
      if (r.status !== 'OK') throw new Error("Vérifiez d'abord votre numéro dans l'application mobile.");
      setSession({ accessToken: r.accessToken, refreshToken: r.refreshToken });
      if (!r.user.isAdmin) {
        setSession(null);
        throw new Error("Ce compte n'a pas les droits administrateur.");
      }
      onLogged(r.user);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <form className="box" onSubmit={submit}>
        <div className="row">
          <Logo size={40} />
          <div>
            <h1 style={{ fontSize: 22 }}>KASHFLOW</h1>
            <div className="muted" style={{ fontSize: 13 }}>
              Administration
            </div>
          </div>
        </div>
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
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
        <div className="muted" style={{ fontSize: 12 }}>
          Accès réservé aux comptes administrateurs KASHFLOW. API : {API_URL.replace(/^https?:\/\//, '')}
        </div>
      </form>
    </div>
  );
}

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [checking, setChecking] = useState(hasSession());
  const [page, setPage] = useState<PageId>('overview');
  const [counts, setCounts] = useState<{ kyc: number; payout: number }>({ kyc: 0, payout: 0 });

  useEffect(() => {
    if (!hasSession()) return;
    api<Me>('/me')
      .then((u) => (u.isAdmin ? setMe(u) : setSession(null)))
      .catch(() => setSession(null))
      .finally(() => setChecking(false));
  }, []);

  const refreshCounts = useCallback(() => {
    api<Stats>('/admin/stats')
      .then((s) => setCounts({ kyc: s.kycPending, payout: s.toPayout }))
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
        {page === 'users' ? <Users /> : null}
        {page === 'earnings' ? <Earnings /> : null}
      </main>
    </div>
  );
}
