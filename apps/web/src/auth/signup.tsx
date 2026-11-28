import { useState, type FormEvent } from 'react';
import AuthLayout, { type AuthView } from './AuthLayout';
import { apiRequest, type AuthUser } from '../api';

type SignUpProps = {
  onHome: () => void;
  onNavigate: (mode: AuthView) => void;
  onAuthenticated: (user: AuthUser) => void;
};

export default function SignUp({ onHome, onNavigate, onAuthenticated }: SignUpProps) {
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice('');
    setIsSubmitting(true);
    const formData = new FormData(event.currentTarget);
    try {
      const { user } = await apiRequest<{ user: AuthUser }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          name: formData.get('name'),
          email: formData.get('email'),
          password: formData.get('password'),
        }),
      });
      onAuthenticated(user);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Account creation failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      mode="signup"
      title="Make room for order."
      description="Create an account to keep your document workspace together."
      notice={notice}
      isSubmitting={isSubmitting}
      onSubmit={handleSubmit}
      onHome={onHome}
      onNavigate={onNavigate}
    >
      <label className="auth-field">
        <span>Your name</span>
        <input type="text" name="name" placeholder="Full name" autoComplete="name" required />
      </label>
      <label className="auth-field">
        <span>Email address</span>
        <input type="email" name="email" placeholder="you@example.com" autoComplete="email" required />
      </label>
      <label className="auth-field">
        <span>Password</span>
        <input type="password" name="password" placeholder="At least 10 characters" autoComplete="new-password" required minLength={10} />
      </label>
    </AuthLayout>
  );
}