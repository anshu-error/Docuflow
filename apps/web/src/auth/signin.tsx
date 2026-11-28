import { useState, type FormEvent } from 'react';
import AuthLayout, { type AuthView } from './AuthLayout';
import { apiRequest, type AuthUser } from '../api';

type SignInProps = {
  onHome: () => void;
  onNavigate: (mode: AuthView) => void;
  onAuthenticated: (user: AuthUser) => void;
};

export default function SignIn({ onHome, onNavigate, onAuthenticated }: SignInProps) {
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice('');
    setIsSubmitting(true);
    const formData = new FormData(event.currentTarget);
    try {
      const { user } = await apiRequest<{ user: AuthUser }>('/api/auth/signin', {
        method: 'POST',
        body: JSON.stringify({
          email: formData.get('email'),
          password: formData.get('password'),
        }),
      });
      onAuthenticated(user);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Sign-in failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      mode="signin"
      title="Welcome back."
      description="Sign in to get back to your document workspace."
      notice={notice}
      isSubmitting={isSubmitting}
      onSubmit={handleSubmit}
      onHome={onHome}
      onNavigate={onNavigate}
    >
      <label className="auth-field">
        <span>Email address</span>
        <input type="email" name="email" placeholder="you@example.com" autoComplete="email" required />
      </label>
      <label className="auth-field">
        <span>Password</span>
        <input type="password" name="password" placeholder="Enter your password" autoComplete="current-password" required minLength={10} />
      </label>
      <button className="auth-help-link" type="button" onClick={() => onNavigate('forgot')}>
        Forgot password?
      </button>
    </AuthLayout>
  );
}