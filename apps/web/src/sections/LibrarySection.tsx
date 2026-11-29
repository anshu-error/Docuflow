import { useEffect, useState } from 'react';
import {
  ArrowDownToLine, ArrowLeft, CalendarDays, Copy, FileText, FolderOpen,
  HardDrive, LogOut, RefreshCw, Share2, Trash2,
} from 'lucide-react';
import {
  API_BASE_URL,
  apiRequest,
  type AuthUser,
  type DashboardData,
  type DocumentRecord,
  type ShareLinkResponse,
} from '../api';

type LibrarySectionProps = {
  user: AuthUser;
  onHome: () => void;
  onSignOut: () => void;
  onOpenTool: () => void;
};

type ShareLink = {
  url: string;
  expiresAt: string;
};

const storageLimitBytes = 50 * 1024 * 1024;
const retentionDays = 3;
const operationLabels: Record<string, string> = {
  merge: 'Merge PDF',
  compress: 'Compress PDF',
  split: 'Split PDF',
  extract: 'Extract pages',
  organize: 'Organize pages',
  'image-to-pdf': 'Image to PDF',
  'pdf-to-image': 'PDF to images',
};

function formatSize(bytes: string | number): string {
  const size = Number(bytes);
  if (!Number.isFinite(size)) return 'Unknown size';
  return size < 1024 * 1024
    ? `${(size / 1024).toFixed(1)} KB`
    : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function formatDay(value: string): string {
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString(undefined, {
    weekday: 'short',
    timeZone: 'UTC',
  });
}

function LibrarySection({ user, onHome, onSignOut, onOpenTool }: LibrarySectionProps) {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [shareLinks, setShareLinks] = useState<Record<string, ShareLink>>({});
  const [loading, setLoading] = useState(true);
  const [busyDocumentId, setBusyDocumentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    setNotice('');
    try {
      setDashboard(await apiRequest<DashboardData>('/api/dashboard'));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Your dashboard could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const handleDelete = async (document: DocumentRecord) => {
    if (!window.confirm(`Permanently delete "${document.name}" from your library?`)) return;
    setBusyDocumentId(document.id);
    setNotice('');
    try {
      await apiRequest<void>(`/api/documents/${document.id}`, { method: 'DELETE' });
      setShareLinks((current) => {
        const next = { ...current };
        delete next[document.id];
        return next;
      });
      await loadDashboard();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The document could not be deleted.');
    } finally {
      setBusyDocumentId(null);
    }
  };

  const handleShare = async (document: DocumentRecord) => {
    setBusyDocumentId(document.id);
    setNotice('');
    try {
      const response = await apiRequest<ShareLinkResponse>(`/api/documents/${document.id}/share`, {
        method: 'POST',
      });
      const shareLink = {
        url: `${API_BASE_URL}${response.downloadUrl}`,
        expiresAt: response.expiresAt,
      };
      setShareLinks((current) => ({ ...current, [document.id]: shareLink }));
      try {
        await navigator.clipboard.writeText(shareLink.url);
        setNotice(`Share link copied. It expires ${formatDateTime(shareLink.expiresAt)}.`);
      } catch {
        setNotice('Share link created. Copy it from the field below; clipboard access is unavailable.');
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'A share link could not be created.');
    } finally {
      setBusyDocumentId(null);
    }
  };

  const handleCopyLink = async (link: ShareLink) => {
    try {
      await navigator.clipboard.writeText(link.url);
      setNotice('Share link copied to clipboard.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Clipboard access is unavailable; select and copy the link.');
    }
  };

  const handleDownload = async (document: DocumentRecord) => {
    setBusyDocumentId(document.id);
    setNotice('');
    try {
      const { downloadUrl } = await apiRequest<{ downloadUrl: string }>(
        `/api/documents/${document.id}/download-url`,
      );
      window.location.assign(downloadUrl);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The document could not be downloaded.');
    } finally {
      setBusyDocumentId(null);
    }
  };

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

  const usedBytes = Number(dashboard?.storageUsedBytes ?? '0');
  const limitBytes = Number(dashboard?.storageLimitBytes ?? storageLimitBytes);
  const usagePercent = limitBytes > 0 ? Math.min(100, usedBytes / limitBytes * 100) : 0;
  const remainingBytes = Math.max(0, limitBytes - usedBytes);
  const weeklyCreated = dashboard?.weeklyCreated ?? [];
  const largestDay = Math.max(1, ...weeklyCreated.map((day) => day.count));
  const documents = dashboard?.recentDocuments ?? [];

  return (
    <main className="library-page dashboard-page">
      <header className="workspace-topbar">
        <button className="workspace-back" type="button" onClick={onHome}><ArrowLeft size={16} /> Back to DocuFlow</button>
        <span className="workspace-brand"><span className="brand-mark">&gt;_</span> docuflow</span>
        <button className="library-signout" type="button" disabled={busy} onClick={handleSignOut}>
          <LogOut size={15} /> sign out
        </button>
      </header>

      <section className="library-container dashboard-container">
        <div className="section-kicker"><span>$</span> docuflow dashboard</div>
        <div className="library-heading">
          <div>
            <h1>Your dashboard.</h1>
            <p>Signed in as <strong>{user.email}</strong></p>
          </div>
          <button className="button button-acid" type="button" onClick={onOpenTool}>open PDF tools <FolderOpen size={16} /></button>
        </div>

        {notice && <p className="workspace-notice" role="status">{notice}</p>}

        <div className="dashboard-analytics">
          <article className="dashboard-card">
            <div className="dashboard-card-heading">
              <div><span>ACCOUNT STORAGE</span><h2>Storage used</h2></div>
              <HardDrive size={17} />
            </div>
            <div className="dashboard-storage-chart">
              <svg viewBox="0 0 120 120" role="img" aria-label={`${Math.round(usagePercent)} percent of the 50 MB storage limit used`}>
                <circle className="dashboard-chart-track" cx="60" cy="60" r="44" />
                <circle
                  className={usagePercent === 0 ? 'dashboard-chart-value is-empty' : 'dashboard-chart-value'}
                  cx="60"
                  cy="60"
                  r="44"
                  strokeDasharray={`${(2 * Math.PI * 44 * usagePercent) / 100} ${2 * Math.PI * 44}`}
                  transform="rotate(-90 60 60)"
                />
                <text className="dashboard-chart-percent" x="60" y="58">{Math.round(usagePercent)}%</text>
                <text className="dashboard-chart-caption" x="60" y="74">USED</text>
              </svg>
              <div>
                <strong>{formatSize(usedBytes)}</strong>
                <span>of {formatSize(limitBytes)}</span>
                <small>{formatSize(remainingBytes)} remaining</small>
              </div>
            </div>
            <div className="dashboard-storage-note">PDFs are kept in your private storage for 3 days, then deleted.</div>
          </article>

          <article className="dashboard-card dashboard-week-card">
            <div className="dashboard-card-heading">
              <div><span>LAST 7 DAYS</span><h2>PDFs created</h2></div>
              <CalendarDays size={17} />
            </div>
            <div className="dashboard-week-chart" role="img" aria-label="PDFs created each day during the last seven days">
              {weeklyCreated.map((day) => {
                const height = day.count === 0 ? 2 : Math.max(10, day.count / largestDay * 100);
                return (
                  <div className="dashboard-day" key={day.date} title={`${day.count} PDFs on ${day.date}`}>
                    <span>{day.count}</span>
                    <div className="dashboard-bar-track"><i style={{ height: `${height}%` }} /></div>
                    <small>{formatDay(day.date)}</small>
                  </div>
                );
              })}
            </div>
          </article>
        </div>

        <div className="library-list-header dashboard-list-header">
          <span>RECENT PDFs <b>{documents.length}</b></span>
          <button type="button" onClick={() => void loadDashboard()} disabled={loading}><RefreshCw size={14} /> refresh</button>
        </div>

        {loading ? (
          <div className="library-empty">Loading your dashboard...</div>
        ) : documents.length === 0 ? (
          <div className="library-empty">
            <span className="library-empty-icon"><FileText size={22} /></span>
            <h2>Your dashboard is ready.</h2>
            <p>Sign in to store processed PDFs in Backblaze B2. Your files count toward a 50 MB quota and expire after 3 days.</p>
            <button className="button button-outline" type="button" onClick={onOpenTool}>browse PDF tools</button>
          </div>
        ) : (
          <div className="library-documents">
            {documents.map((document) => {
              const shareLink = shareLinks[document.id];
              const operation = document.operation
                ? operationLabels[document.operation] ?? document.operation
                : 'Operation unavailable';
              return (
                <article className="library-document dashboard-document" key={document.id}>
                  <span className="library-document-icon"><FileText size={19} /></span>
                  <div className="library-document-info">
                    <strong>{document.name}</strong>
                    <small>{operation} · {formatSize(document.fileSize)} · {document.pageCount === null ? 'archive' : `${document.pageCount} pages`}</small>
                    <small>Created {formatDateTime(document.createdAt)} · expires {formatDateTime(new Date(new Date(document.createdAt).getTime() + retentionDays * 24 * 60 * 60 * 1000).toISOString())}</small>
                    {shareLink && (
                      <div className="dashboard-share-link">
                        <input aria-label={`Share link for ${document.name}`} readOnly value={shareLink.url} onFocus={(event) => event.currentTarget.select()} />
                        <button className="library-action" type="button" onClick={() => void handleCopyLink(shareLink)} aria-label={`Copy share link for ${document.name}`}>
                          <Copy size={15} />
                        </button>
                        <small>Anyone with this link can download until {formatDateTime(shareLink.expiresAt)}.</small>
                      </div>
                    )}
                  </div>
                  <div className="dashboard-document-actions">
                    <button
                      className="library-action"
                      type="button"
                      disabled={busyDocumentId === document.id}
                      aria-label={`Download ${document.name}`}
                      onClick={() => void handleDownload(document)}
                    >
                      <ArrowDownToLine size={17} />
                    </button>
                    <button className="library-action" type="button" disabled={busyDocumentId === document.id} onClick={() => void handleShare(document)} aria-label={`Create share link for ${document.name}`}>
                      <Share2 size={16} />
                    </button>
                    <button className="library-action" type="button" disabled={busyDocumentId === document.id} onClick={() => void handleDelete(document)} aria-label={`Delete ${document.name}`}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}

export default LibrarySection;
