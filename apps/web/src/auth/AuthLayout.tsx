import type { FormEvent, ReactNode } from 'react';
import { ArrowLeft, ArrowRight, LockKeyhole } from 'lucide-react';

export type AuthView = 'signin' | 'admin' | 'signup' | 'forgot' | 'reset';

type AuthLayoutProps = {
  mode: AuthView;
  title: string;
  description: string;
  children: ReactNode;
  notice: string;
  isSubmitting: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onHome: () => void;
  onNavigate: (mode: AuthView) => void;
};

function AuthLayout({ mode, title, description, children, notice, isSubmitting, onSubmit, onHome, onNavigate }: AuthLayoutProps) {
  const submitLabel = mode === 'signin'
    ? 'sign in'
    : mode === 'admin'
      ? 'admin sign in'
    : mode === 'signup'
      ? 'create account'
      : mode === 'forgot'
        ? 'send reset link'
        : 'reset password';
  const switchPrompt = mode === 'signin'
    ? 'New to DocuFlow?'
    : mode === 'admin'
      ? 'Not an administrator?'
    : mode === 'signup'
      ? 'Already have an account?'
      : 'Remember your password?';
  const switchLabel = mode === 'signin' ? 'Create account' : mode === 'admin' ? 'User sign in' : 'Sign in';
  const switchTarget: AuthView = mode === 'signin' ? 'signup' : 'signin';

  return (
    <main className="auth-page grid-bg">
      <header className="auth-topbar">
        <button className="auth-back" type="button" onClick={onHome}><ArrowLeft size={16} /> Back to DocuFlow</button>
        <a className="brand" href="#top" onClick={(event) => { event.preventDefault(); onHome(); }}>
          <span className="brand-mark">&gt;_</span><span>docuflow<span className="brand-dot">.</span></span>
        </a>
        <span className="auth-private"><LockKeyhole size={13} /> PRIVATE BY DEFAULT</span>
      </header>

      <section className="auth-card">
        <div className="section-kicker"><span>$</span> docuflow auth --{mode}</div>
        <span className="auth-icon"><LockKeyhole size={19} /></span>
        <h1>{title}</h1>
        <p className="auth-description">{description}</p>
        <form className="auth-form" onSubmit={onSubmit}>
          {children}
          <button className="button button-acid auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'please wait...' : submitLabel} <ArrowRight size={15} />
          </button>
        </form>
        {notice && <p className="auth-notice" role="status">{notice}</p>}
        <p className="auth-switch">
          {switchPrompt}
          <button type="button" onClick={() => onNavigate(switchTarget)}>{switchLabel}</button>
        </p>
        <p className="auth-footnote">EMAIL + PASSWORD / PRIVATE SERVER SESSION</p>
      </section>
    </main>
  );
}

export default AuthLayout;
