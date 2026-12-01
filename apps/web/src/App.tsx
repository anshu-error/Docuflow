import { useEffect, useRef, useState, type ComponentType } from 'react';
import {
  ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronRight,
  FileImage, FilePlus2, FileText, Files, FolderOpen, LockKeyhole,
  Menu, Moon, MoveUpRight, Scissors, ShieldCheck, Sparkles, Sun, Zap, X,
} from 'lucide-react';
import SignIn from './auth/signin';
import SignUp from './auth/signup';
import ForgotPassword from './auth/forgotPassword';
import ResetPassword from './auth/resetPassword';
import type { AuthView } from './auth/AuthLayout';
import { apiRequest, ApiError, type AuthUser } from './api';
import CompressSection from './sections/compress';
import ExtractSection from './sections/extract';
import ImageToPdfSection from './sections/imageToPdf';
import MergeSection from './sections/merge';
import OrganizeSection from './sections/organize';
import PdfToImageSection from './sections/pdfToImage';
import SplitSection from './sections/split';
import LibrarySection from './sections/LibrarySection';
import DeveloperSection from './sections/devloper';
import AdminSection from './sections/AdminSection';

type SectionProps = { onBack: () => void; onSignIn: () => void; isAuthenticated?: boolean };

const toolPages: Record<string, ComponentType<SectionProps>> = {
  merge: MergeSection,
  compress: CompressSection,
  split: SplitSection,
  organize: OrganizeSection,
  image: ImageToPdfSection,
  extract: ExtractSection,
  convert: PdfToImageSection,
};

const tools = [
  { id: 'merge', name: 'Merge PDF', description: 'Preview selected PDFs before combining them.', icon: Files, command: 'merge' },
  { id: 'compress', name: 'Compress PDF', description: 'Reduce file size privately in your browser.', icon: Zap, command: 'compress' },
  { id: 'split', name: 'Split PDF', description: 'Preview pages to identify split ranges.', icon: Scissors, command: 'split' },
  { id: 'organize', name: 'Organize pages', description: 'Preview pages and move them into the order you want.', icon: FolderOpen, command: 'organize' },
  { id: 'image', name: 'Image to PDF', description: 'Turn JPG and PNG images into a PDF.', icon: FileImage, command: 'image-to-pdf' },
  { id: 'extract', name: 'Extract pages', description: 'Preview pages before choosing which to keep.', icon: FilePlus2, command: 'extract' },
  { id: 'convert', name: 'PDF to images', description: 'Export pages as individual image files.', icon: FileImage, command: 'pdf-to-image' },
  { id: 'library', name: 'Dashboard', description: 'Review recent PDFs, storage usage and weekly activity.', icon: FileText, command: 'library' },
];

const faqs = [
  { q: 'Are my documents private?', a: 'Every PDF tool processes your files in your browser; original files are never uploaded for processing. If you are signed in, only the finished output is uploaded to your private Backblaze B2 library. Guest outputs stay on your device.' },
  { q: 'How long are stored documents kept?', a: 'Signed-in PDFs count toward a 50 MB per-account limit and are automatically deleted after three days.' },
  { q: 'Can I share a PDF?', a: "Create a share link from your dashboard. Anyone with the link can download the PDF until it expires, no later than three days after sharing or the document's retention deadline, whichever comes first." },
  { q: 'Do I need to install anything?', a: 'No. DocuFlow is designed to work in a modern browser on desktop, tablet and mobile.' },
  { q: 'Can I organize pages before downloading?', a: 'Yes. Preview each page, select it, and move it left or right before saving the generated PDF.' },
  { q: 'Is there a free plan?', a: 'The initial launch will include a free tier with sensible file-size and usage limits. Paid plans can be introduced after we understand real user needs.' },
];

type Theme = 'dark' | 'light';

function App() {
  const initialResetToken = new URLSearchParams(window.location.search).get('reset-token') ?? '';
  const [theme, setTheme] = useState<Theme>(() => (
    window.localStorage.getItem('docuflow-theme') === 'light' ? 'light' : 'dark'
  ));
  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [activeTool, setActiveTool] = useState<ComponentType<SectionProps> | null>(null);
  const [authView, setAuthView] = useState<AuthView | null>(initialResetToken ? 'reset' : null);
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [showLibrary, setShowLibrary] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [apiError, setApiError] = useState('');
  const siteVisitTracked = useRef(false);
  const closeMenu = () => setMenuOpen(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('docuflow-theme', theme);
  }, [theme]);

  useEffect(() => {
    let mounted = true;
    if (!siteVisitTracked.current) {
      siteVisitTracked.current = true;
      apiRequest<void>('/api/analytics/visit', { method: 'POST' }).catch((error: unknown) => {
        console.error('Site visit could not be recorded:', error);
      });
    }
    apiRequest<{ user: AuthUser }>('/api/auth/me')
      .then(({ user }) => {
        if (mounted) setCurrentUser(user);
      })
      .catch((error: unknown) => {
        if (mounted && (!(error instanceof ApiError) || error.status !== 401)) {
          setApiError(error instanceof Error ? error.message : 'The API could not be reached.');
        }
      });
    return () => { mounted = false; };
  }, []);

  const openTool = (id: string) => {
    if (id === 'library') {
      if (currentUser) setShowLibrary(true);
      else setAuthView('signin');
      return;
    }
    const page = toolPages[id];
    if (page) {
      setShowLibrary(false);
      setActiveTool(() => page);
    }
  };
  const openAuth = (view: AuthView) => {
    if (view === 'signin' && currentUser) {
      setShowLibrary(true);
      setMenuOpen(false);
      return;
    }
    setActiveTool(null);
    setShowLibrary(false);
    setShowAdmin(false);
    setAuthView(view);
    setMenuOpen(false);
  };
  const openAdminSignIn = () => {
    setActiveTool(null);
    setShowLibrary(false);
    setShowAdmin(false);
    setAuthView('admin');
    setMenuOpen(false);
  };
  const clearResetTokenFromUrl = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('reset-token');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    setResetToken('');
  };
  const navigateFromReset = (view: AuthView) => {
    if (view !== 'reset') clearResetTokenFromUrl();
    openAuth(view);
  };
  const toggleTheme = () => setTheme((current) => current === 'dark' ? 'light' : 'dark');
  const ThemeIcon = theme === 'dark' ? Sun : Moon;
  const themeLabel = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';

  if (activeTool) {
    const ActiveTool = activeTool;
    return (
      <ActiveTool
        onBack={() => setActiveTool(null)}
        onSignIn={() => openAuth('signin')}
        isAuthenticated={Boolean(currentUser)}
      />
    );
  }
  if (showLibrary && currentUser) {
    return (
      <LibrarySection
        user={currentUser}
        onHome={() => setShowLibrary(false)}
        onSignOut={() => { setCurrentUser(null); setShowLibrary(false); }}
        onOpenTool={() => openTool('merge')}
      />
    );
  }
  if (showAdmin && currentUser) {
    return (
      <AdminSection
        email={currentUser.email}
        onHome={() => setShowAdmin(false)}
        onSignOut={() => { setCurrentUser(null); setShowAdmin(false); }}
      />
    );
  }
  const onAuthenticated = (user: AuthUser) => {
    setCurrentUser(user);
    setApiError('');
    setAuthView(null);
    if (authView === 'admin') {
      setShowAdmin(true);
      return;
    }
    setShowLibrary(true);
  };
  if (authView === 'signin') return <SignIn onHome={() => setAuthView(null)} onNavigate={openAuth} onAuthenticated={onAuthenticated} />;
  if (authView === 'admin') return <SignIn admin onHome={() => setAuthView(null)} onNavigate={openAuth} onAuthenticated={onAuthenticated} />;
  if (authView === 'signup') return <SignUp onHome={() => setAuthView(null)} onNavigate={openAuth} onAuthenticated={onAuthenticated} />;
  if (authView === 'forgot') return <ForgotPassword onHome={() => setAuthView(null)} onNavigate={openAuth} />;
  if (authView === 'reset') {
    return (
      <ResetPassword
        token={resetToken}
        onHome={() => { clearResetTokenFromUrl(); setAuthView(null); }}
        onNavigate={navigateFromReset}
      />
    );
  }
  return (
    <div className="site-shell" id="top">
      {apiError && <p className="api-offline-notice" role="status">Backend connection failed: {apiError}</p>}
      <header className="topbar">
        <div className="container nav-wrap">
          <a className="brand" href="#top" aria-label="DocuFlow home"><span className="brand-mark">&gt;_</span><span>docuflow<span className="brand-dot">.</span></span></a>
          <nav className="desktop-nav" aria-label="Main navigation">
            <a href="#tools">/tools</a><a href="#workflow">/workflow</a><a href="#developers">/developers</a><a href="#pricing">/pricing</a>
          </nav>
          <div className="nav-actions"><button className="theme-toggle" type="button" onClick={toggleTheme} aria-label={themeLabel} title={themeLabel}><ThemeIcon size={16} /><span>{theme} mode</span></button><button className="sign-in" type="button" onClick={() => openAuth('signin')}>sign in</button><a className="button button-small button-acid" href="#tools">open workspace <ArrowUpRight size={15} /></a></div>
          <button className="mobile-toggle" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
        </div>
        {menuOpen && <nav className="mobile-nav" aria-label="Mobile navigation"><a onClick={closeMenu} href="#tools">/tools</a><a onClick={closeMenu} href="#workflow">/workflow</a><a onClick={closeMenu} href="#developers">/developers</a><a onClick={closeMenu} href="#pricing">/pricing</a><button className="theme-toggle" type="button" onClick={toggleTheme} aria-label={themeLabel}><ThemeIcon size={16} /><span>{themeLabel}</span></button><button type="button" onClick={() => openAuth('signin')}>sign in</button><button onClick={() => openAuth('signup')} className="mobile-cta" type="button">create account <ArrowUpRight size={15} /></button></nav>}
      </header>

      <main>
        <section className="hero grid-bg">
          <div className="container hero-inner">
            <div className="eyebrow"><span className="pulse" /> DOCUMENT WORKSPACE <span className="eyebrow-muted">/ VERSION 0.1</span></div>
            <p className="terminal-line"><span>$</span> docuflow init --your-workspace</p>
            <h1>Your PDFs.<br /><span className="accent-text">Under control.</span></h1>
            <p className="hero-copy">A calmer place to work with documents. Merge, split, compress and organize PDFs — then keep everything neatly arranged in your own workspace.</p>
            <div className="hero-actions"><a className="button button-acid" href="#tools">explore PDF tools <ArrowRight size={16} /></a><a className="button button-ghost" href="#workflow"><span className="mono">$</span> see how it works</a></div>
            <div className="hero-note"><LockKeyhole size={14} /><span>Private by default</span><i /> <span>Simple tools, one workspace</span><i /> <span>Built for everyday documents</span></div>
            <div className="status-grid">
              <div className="status-cell"><span className="status-label">workspace</span><strong><span className="status-dot" /> ready to build</strong></div>
              <div className="status-cell"><span className="status-label">pdf_tools</span><strong>08 planned tools</strong></div>
              <div className="status-cell"><span className="status-label">storage</span><strong>your private library</strong></div>
              <div className="status-cell"><span className="status-label">privacy</span><strong>access-controlled</strong></div>
            </div>
          </div>
          <div className="hero-decoration" aria-hidden="true">DOC / 001<br /><span>FLOW_STATE: READY</span></div>
        </section>

        <section className="section" id="tools">
          <div className="container">
            <div className="section-kicker"><span>$</span> docuflow ls /tools</div>
            <div className="section-heading-row"><div><h2>Everything your PDFs need.</h2><p className="section-copy">The everyday document operations, without the clutter.</p></div><a className="text-link" href="#tools">view all tools <ArrowUpRight size={15} /></a></div>
            <div className="tool-grid">{tools.map((tool, index) => { const Icon = tool.icon; return <a className="tool-card" href="#tools" onClick={(event) => { event.preventDefault(); openTool(tool.id); }} key={tool.id}><div className="tool-top"><span className="tool-index">0{index + 1} / {tool.command}</span><ArrowUpRight className="tool-arrow" size={17} /></div><div className="tool-icon"><Icon size={19} strokeWidth={1.7} /></div><h3>{tool.name}</h3><p>{tool.description}</p></a>; })}</div>
          </div>
        </section>

        <section className="workflow-section" id="workflow">
          <div className="container"><div className="section-kicker"><span>$</span> docuflow run ./your-workflow</div><div className="section-heading-row"><div><h2>Three steps. Less busywork.</h2><p className="section-copy">A straightforward flow from upload to finished document.</p></div></div>
            <div className="steps-grid"><article className="step-card"><span className="step-number">[01] / upload</span><div className="step-visual upload-visual"><div className="file-tile"><FileText size={23} /><span>report.pdf</span><small>2.4 MB</small></div><div className="upload-plus">+</div><div className="file-tile muted-tile"><FileText size={23} /><span>notes.pdf</span><small>1.1 MB</small></div></div><h3>Bring your files</h3><p>Choose documents from your device and add them to the task you want to complete.</p></article>
            <article className="step-card"><span className="step-number">[02] / process</span><div className="step-visual process-visual"><div className="process-window"><div className="window-dots"><i /><i /><i /></div><span className="mono-small">$ docuflow merge</span><div className="progress-track"><span /></div><div className="process-meta"><span>processing files</span><b>72%</b></div></div></div><h3>Make the changes</h3><p>Run a tool, arrange pages and review the result before saving it.</p></article>
            <article className="step-card"><span className="step-number">[03] / organize</span><div className="step-visual done-visual"><div className="done-file"><div className="done-file-icon"><FileText size={23} /></div><div><b>final-document.pdf</b><small>Ready for your library</small></div><Check size={17} className="done-check" /></div><div className="done-tag"><ShieldCheck size={14} /> saved to workspace</div></div><h3>Keep it together</h3><p>Save the finished file to your account library and download it when you need it.</p></article></div>
          </div>
        </section>

        <DeveloperSection />

        <section className="section pricing-section" id="pricing"><div className="container"><div className="section-kicker"><span>$</span> docuflow plans --list</div><div className="pricing-intro"><h2>Start free.<br /><span className="accent-text">Grow when you need.</span></h2><p className="section-copy">A useful free workspace first. Straightforward upgrades as your document needs grow.</p></div><div className="pricing-grid"><article className="price-card"><div className="plan-name">/ starter</div><p className="plan-description">For everyday document tasks.</p><div className="price">₹0 <small>/ forever</small></div><ul><li><Check size={15} /> Core PDF tools</li><li><Check size={15} /> Personal document library</li><li><Check size={15} /> Basic sharing</li><li><Check size={15} /> Fair usage limits</li></ul><button className="button button-outline" type="button" onClick={() => openAuth('signup')}>start for free <ArrowRight size={15} /></button></article><article className="price-card pro-card"><span className="plan-badge">-- coming later</span><div className="plan-name">/ pro</div><p className="plan-description">For people with bigger workflows.</p><div className="price">Soon <small>/ pricing to be announced</small></div><ul><li><Check size={15} /> Higher processing limits</li><li><Check size={15} /> More cloud storage</li><li><Check size={15} /> Batch processing</li><li><Check size={15} /> Priority processing</li></ul><button className="button button-acid" type="button" onClick={() => openAuth('signup')}>join the waitlist <ArrowRight size={15} /></button></article></div></div></section>

        <section className="faq-section" id="faq"><div className="container faq-container"><div className="section-kicker"><span>$</span> docuflow help --common</div><h2>Good questions.</h2><div className="faq-list">{faqs.map((faq, index) => <article className={`faq-item ${openFaq === index ? 'faq-open' : ''}`} key={faq.q}><button onClick={() => setOpenFaq(openFaq === index ? null : index)} aria-expanded={openFaq === index}><span>{faq.q}</span>{openFaq === index ? <ChevronDown size={18} /> : <ChevronRight size={18} />}</button>{openFaq === index && <p>{faq.a}</p>}</article>)}</div></div></section>

        <section className="final-cta grid-bg" id="get-started"><div className="container"><div className="section-kicker"><span>$</span> docuflow --make-it-simple</div><h2>Give your documents<br /><span className="accent-text">some breathing room.</span></h2><p>Less file chaos. More getting things done.</p><a className="button button-acid" href="mailto:hello@docuflow.app?subject=DocuFlow%20early%20access">get early access <ArrowUpRight size={16} /></a><span className="cta-footnote">EARLY PRODUCT PREVIEW / FEATURES IN DEVELOPMENT</span></div></section>
      </main>

      <footer className="footer"><div className="container footer-main"><div className="footer-brand"><a className="brand" href="#top"><span className="brand-mark">&gt;_</span><span>docuflow<span className="brand-dot">.</span></span></a><p>PDF tools and document organization,<br />in one focused workspace.</p></div><div className="footer-col"><b>TOOLS</b><a href="#tools">Merge PDF</a><a href="#tools">Compress PDF</a><a href="#tools">Organize pages</a></div><div className="footer-col"><b>PRODUCT</b><a href="#workflow">How it works</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a></div><div className="footer-col"><b>PROJECT</b><a href="#developers">Our approach</a><a href="mailto:hello@docuflow.app">Contact</a><a href="#top">Back to top <MoveUpRight size={13} /></a><a href="#admin" onClick={(event) => { event.preventDefault(); openAdminSignIn(); }}>Admin login</a></div></div><div className="container footer-bottom"><span>© {new Date().getFullYear()} DOCUFLOW. MADE FOR THE DOCUMENT-HEAVY DAYS.</span><span>BUILT TO KEEP THINGS IN ORDER <Sparkles size={13} /></span></div></footer>
    </div>
  );
}

export default App;
