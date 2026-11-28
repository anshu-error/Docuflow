import { useState, type FormEvent } from 'react';
import AuthLayout, { type AuthView } from './AuthLayout';
import { apiRequest } from '../api';

type ForgotPasswordProps = {
  onHome: () => void;
  onNavigate: (mode: AuthView) => void;
};

export default function ForgotPassword({ onHome, onNavigate }: ForgotPasswordProps) {
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice('');
    setIsSubmitting(true);
    const formData = new FormData(event.currentTarget);
    try {
      const { message } = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: formData.get('email') }),
      });
      setNotice(message);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Password reset could not be started.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      mode="forgot"
      title="Forgot your password?"
      description="Enter your account email and we’ll send a secure reset link."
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
    </AuthLayout>
  );
}
