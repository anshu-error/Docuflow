import { useEffect, useState } from 'react';
import { ArrowLeft, BarChart3, Eye, FileText, HardDrive, LogOut, RefreshCw, Users } from 'lucide-react';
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
  const storageUsedBytes = Number(analytics?.totalStorageBytes ?? 0);
  const storageLimitBytes = Number(analytics?.backblazeStorageLimitBytes ?? 0);
  const storageUsedPercent = storageLimitBytes > 0
    ? Math.min(100, storageUsedBytes / storageLimitBytes * 100)
    : 0;
  const storageRemainingBytes = Math.max(0, storageLimitBytes - storageUsedBytes);
  const stats = [
    { label: 'TOTAL ACCOUNTS', value: analytics?.totalUsers.toLocaleString() ?? '—', icon: Users },
    { label: 'SITE VISITS', value: analytics ? BigInt(analytics.totalVisits).toLocaleString() : '—', icon: Eye },
    { label: 'ACTIVE SESSIONS', value: analytics?.activeSessions.toLocaleString() ?? '—', icon: BarChart3 },
    { label: 'SAVED DOCUMENTS', value: analytics?.totalDocuments.toLocaleString() ?? '—', icon: FileText },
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

            <div className="admin-charts">
              <article className="dashboard-card admin-storage">
                <div className="dashboard-card-heading">
                  <div><span>BACKBLAZE B2 / 10 GB</span><h2>Storage used</h2></div>
                  <HardDrive size={17} />
                </div>
                <div className="admin-storage-content">
                  <svg viewBox="0 0 120 120" role="img" aria-label={`${Math.round(storageUsedPercent)} percent of the 10 GB Backblaze B2 storage capacity used`}>
                    <circle className="dashboard-chart-track" cx="60" cy="60" r="44" />
                    <circle
                      className={storageUsedPercent === 0 ? 'dashboard-chart-value is-empty' : 'dashboard-chart-value'}
                      cx="60"
                      cy="60"
                      r="44"
                      strokeDasharray={`${(2 * Math.PI * 44 * storageUsedPercent) / 100} ${2 * Math.PI * 44}`}
                      transform="rotate(-90 60 60)"
                    />
                    <text className="dashboard-chart-percent" x="60" y="58">{Math.round(storageUsedPercent)}%</text>
                    <text className="dashboard-chart-caption" x="60" y="74">USED</text>
                  </svg>
                  <div className="admin-storage-summary">
                    <strong>{analytics ? formatSize(analytics.totalStorageBytes) : '—'}</strong>
                    <span>of {formatSize(analytics?.backblazeStorageLimitBytes ?? '0')}</span>
                    <small>{analytics ? `${formatSize(String(storageRemainingBytes))} remaining` : '—'}</small>
                  </div>
                </div>
                <p className="admin-storage-note">Calculated from documents tracked in your DocuFlow library.</p>
              </article>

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
            </div>
          </>
        )}
      </section>
    </main>
  );
}
