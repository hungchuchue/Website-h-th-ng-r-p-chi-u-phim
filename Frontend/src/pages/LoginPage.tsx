import type { FormEvent } from 'react';
import { ArrowRight, BookOpenCheck, LockKeyhole, ShieldCheck } from 'lucide-react';
import type { Toast } from '../utils/cms';
import { ToastMessage } from '../components/ToastMessage';

export function LoginPage({
  email,
  password,
  toast,
  isLoading,
  onEmailChange,
  onPasswordChange,
  onSubmit,
  onCloseToast,
}: {
  email: string;
  password: string;
  toast: Toast;
  isLoading: boolean;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onCloseToast: () => void;
}) {
  return (
    <main className="login-shell" id="main-content">
      <a className="skip-link" href="#login-form">Skip to sign in</a>
      <section className="login-story">
        <div className="brand-lockup">
          <span><BookOpenCheck size={21} /></span>
          <strong>AI Learning English</strong>
        </div>
        <div className="story-copy">
          <p className="eyebrow">Content command center</p>
          <h1>Shape every lesson from one calm workspace.</h1>
          <p>Manage speaking, reading, and vocabulary content without losing the thread.</p>
        </div>
        <div className="security-note">
          <ShieldCheck size={18} />
          <span>Restricted to the configured administrator account.</span>
        </div>
      </section>

      <section className="login-form-wrap">
        <form className="login-card" id="login-form" onSubmit={onSubmit}>
          <span className="login-icon"><LockKeyhole size={20} /></span>
          <div>
            <p className="eyebrow">Admin access</p>
            <h2>Welcome back</h2>
            <p className="form-intro">Sign in with the credentials configured by the backend.</p>
          </div>
          <label>
            Admin account
            <input
              value={email}
              onChange={(event) => onEmailChange(event.target.value)}
              type="text"
              inputMode="email"
              autoComplete="email"
              placeholder="Admin email or account"
              required
              autoFocus
            />
          </label>
          <label>
            Password
            <input
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              required
            />
          </label>
          <button className="primary-button login-submit" disabled={isLoading}>
            {isLoading ? 'Signing in…' : 'Enter workspace'}
            {!isLoading && <ArrowRight size={17} />}
          </button>
        </form>
        <ToastMessage toast={toast} onClose={onCloseToast} />
      </section>
    </main>
  );
}
