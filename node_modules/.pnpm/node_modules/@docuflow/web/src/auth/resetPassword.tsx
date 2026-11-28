import { useState, type FormEvent } from 'react';
import AuthLayout, { type AuthView } from './AuthLayout';
import { apiRequest } from '../api';

type ResetPasswordProps = {
  token: string;
  onHome: () => void;
  onNavigate: (mode: AuthView) => void;
};

export default function ResetPassword({ token, onHome, onNavigate }: ResetPasswordProps) {
  const [notice, setNotice] = useState(token ? '' : 'This reset link is invalid or expired.');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isComplete, setIsComplete] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) {
      setNotice('This reset link is invalid or expired.');
      return;
    }

    setNotice('');
    setIsSubmitting(true);
    const formData = new FormData(event.currentTarget);
    const password = String(formData.get('password') ?? '');
    if (password !== formData.get('confirmPassword')) {
      setNotice('The passwords do not match.');
      setIsSubmitting(false);
      return;
    }

    try {
      const { message } = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setNotice(message);
      setIsComplete(true);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Password reset failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      mode="reset"
      title="Choose a new password."
      description="Use a new password with at least 10 characters."
      notice={notice}
      isSubmitting={isSubmitting}
      onSubmit={handleSubmit}
      onHome={onHome}
      onNavigate={onNavigate}
    >
      <label className="auth-field">
        <span>New password</span>
        <input type="password" name="password" autoComplete="new-password" required minLength={10} maxLength={128} disabled={!token || isComplete} />
      </label>
      <label className="auth-field">
        <span>Confirm new password</span>
        <input type="password" name="confirmPassword" autoComplete="new-password" required minLength={10} maxLength={128} disabled={!token || isComplete} />
      </label>
      {isComplete && (
        <button className="auth-help-link" type="button" onClick={() => onNavigate('signin')}>
          Continue to sign in
        </button>
      )}
    </AuthLayout>
  );
}
