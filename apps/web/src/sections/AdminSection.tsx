import { useEffect, useState } from 'react';
import { ArrowLeft, BarChart3, FileText, HardDrive, LogOut, RefreshCw, Users } from 'lucide-react';
import { apiRequest, type AdminAnalyticsData } from '../api';

type AdminSectionProps = {
  email: string;
  onHome: () => void;
  onSignOut: () => void;
};

function formatSize(bytes: string): string {
  const size = Number(bytes);
  if (!Number.isFinite(size)) return 'Unknown size';
  return size < 1024 * 1024 * 1024
    ? `${(size / (1024 * 1024)).toFixed(1)} MB`
    : `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDay(value: string): string {
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString(undefined, {
    weekday: 'short',
    timeZone: 'UTC',
  });
}

export default function AdminSection({ email, onHome, onSignOut }: AdminSectionProps) {
  const [analytics, setAnalytics] = useState<AdminAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const loadAnalytics = async () => {
    setLoading(true);
    setNotice('');
    try {
      setAnalytics(await apiRequest<AdminAnalyticsData>('/api/admin/analytics'));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Website analytics could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAnalytics();
  }, []);

  const handleSignOut = async () => {
    setBusy(true);
    setNotice('');
    try {
      await apiRequest<void>('/api/auth/signout', { method: 'POST' });
      onSignOut();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Sign-out failed.');
      setBusy(false);
    }
  };

  const weeklySignups = analytics?.weeklySignups ?? [];
  const largestDay = Math.max(1, ...weeklySignups.map((day) => day.count));
  const stats = [
    { label: 'TOTAL ACCOUNTS', value: analytics?.totalUsers.toLocaleString() ?? '—', icon: Users },
    { label: 'ACTIVE SESSIONS', value: analytics?.activeSessions.toLocaleString() ?? '—', icon: BarChart3 },
    { label: 'SAVED DOCUMENTS', value: analytics?.totalDocuments.toLocaleString() ?? '—', icon: FileText },
    { label: 'STORAGE IN USE', value: analytics ? formatSize(analytics.totalStorageBytes) : '—', icon: HardDrive },
  ];

  return (
    <main className="library-page dashboard-page">
      <header className="workspace-topbar">
        <button className="workspace-back" type="button" onClick={onHome}><ArrowLeft size={16} /> Back to DocuFlow</button>
        <span className="workspace-brand"><span className="brand-mark">&gt;_</span> docuflow / admin</span>
        <button className="library-signout" type="button" disabled={busy} onClick={() => void handleSignOut()}>
          <LogOut size={15} /> sign out
        </button>
      </header>

      <section className="library-container dashboard-container">
        <div className="section-kicker"><span>$</span> docuflow admin --analytics</div>
        <div className="library-heading">
          <div>
            <h1>Website analytics.</h1>
            <p>Administrator session: <strong>{email}</strong></p>
          </div>
          <button className="button button-outline" type="button" onClick={() => void loadAnalytics()} disabled={loading}>
            <RefreshCw size={14} /> refresh data
          </button>
        </div>

        {notice && <p className="workspace-notice" role="status">{notice}</p>}

        {loading && !analytics ? (
          <div className="library-empty">Loading website analytics...</div>
        ) : (
          <>
            <div className="admin-stats">
              {stats.map(({ label, value, icon: Icon }) => (
                <article className="dashboard-card admin-stat" key={label}>
                  <div className="dashboard-card-heading">
                    <span>{label}</span>
                    <Icon size={17} />
                  </div>
                  <strong>{value}</strong>
                </article>
              ))}
            </div>

            <article className="dashboard-card admin-signups">
              <div className="dashboard-card-heading">
                <div><span>LAST 7 DAYS</span><h2>New accounts</h2></div>
                <Users size={17} />
              </div>
              <div className="dashboard-week-chart" role="img" aria-label="New user accounts each day during the last seven days">
                {weeklySignups.map((day) => {
                  const height = day.count === 0 ? 2 : Math.max(10, day.count / largestDay * 100);
                  return (
                    <div className="dashboard-day" key={day.date} title={`${day.count} new accounts on ${day.date}`}>
                      <span>{day.count}</span>
                      <div className="dashboard-bar-track"><i style={{ height: `${height}%` }} /></div>
                      <small>{formatDay(day.date)}</small>
                    </div>
                  );
                })}
              </div>
            </article>
          </>
        )}
      </section>
    </main>
  );
}
