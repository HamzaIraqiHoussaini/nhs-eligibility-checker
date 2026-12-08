import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { X, Lock, Mail, AlertCircle, Eye, EyeOff, ArrowRight } from 'lucide-react';
import type { UserRole } from '../../types/nhs';
import { recordLoginEvent } from '../../lib/authTracking';
import { StatusPill } from '../ui/StudioPrimitives';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (role?: UserRole) => void;
  onNavigate?: (tab: 'terms' | 'privacy') => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onSuccess, onNavigate }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { refreshProfile } = useAuth();

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    const cleanEmail = email.trim().toLowerCase();

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: password.trim(),
      });

      if (error) {
        let raw = (error.message || '').trim();
        const status = (error as any)?.status;

        if (raw === '{}' || raw === '[]' || raw === 'null' || raw === 'undefined') {
          raw = '';
        }

        const lower = raw.toLowerCase();
        if (!raw || lower.includes('invalid login credentials') || lower.includes('invalid email or password')) {
          setErrorMsg('Invalid email or access code. Please verify your credentials or contact leadership.');
        } else if (lower.includes('email not confirmed')) {
          setErrorMsg('Your account email has not been confirmed. Contact chapter leadership.');
        } else if (status === 500 || lower.includes('database error') || lower.includes('unexpected_failure')) {
          setErrorMsg('Authentication server is experiencing issues. Please try again or notify leadership.');
        } else {
          setErrorMsg(raw);
        }
        return;
      }

      if (data?.user) {
        recordLoginEvent(data.user.id, cleanEmail).catch((telemetryErr) => {
          console.warn('[CAS NHS] Non-blocking login event logging notice:', telemetryErr);
        });

        const loadedProfile = await refreshProfile(data.user);

        const resolvedRole: UserRole =
          loadedProfile?.role ||
          (data.user.user_metadata?.role as UserRole) ||
          (cleanEmail === 'hiraqihoussaini@cas.ac.ma' ? 'leadership' : 'member');

        setEmail('');
        setPassword('');
        onClose();

        if (onSuccess) {
          onSuccess(resolvedRole);
        }
      }
    } catch (err: unknown) {
      let message = 'An unexpected error occurred. Please try again.';
      if (err instanceof Error) {
        const msg = (err.message || '').trim();
        if (msg && msg !== '{}' && msg !== '[]') {
          message = msg;
        }
      } else if (typeof err === 'string' && err.trim() && err.trim() !== '{}' && err.trim() !== '[]') {
        message = err.trim();
      }
      setErrorMsg(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="studio-modal-backdrop" onClick={onClose}>
      <div
        className="studio-modal"
        style={{ maxWidth: '450px', padding: '1.85rem', position: 'relative' }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="studio-btn-ghost"
          style={{ position: 'absolute', top: '1rem', right: '1rem', padding: '0.35rem' }}
        >
          <X size={17} />
        </button>

        <div style={{ marginBottom: '1.35rem' }}>
          <StatusPill tone="cobalt" dot style={{ marginBottom: '0.75rem' }}>
            CAS NHS Member Portal
          </StatusPill>
          <h2 className="font-display" style={{ margin: '0 0 0.3rem', fontSize: '1.6rem', fontWeight: 700 }}>
            Sign In to Chapter Portal
          </h2>
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
            Enter your CAS email and chapter access code to continue.
          </p>
        </div>

        {errorMsg && (
          <div
            style={{
              padding: '0.75rem 0.9rem',
              backgroundColor: 'var(--sig-rose-bg)',
              border: '1px solid var(--sig-rose-border)',
              borderRadius: '12px',
              color: 'var(--sig-rose-text)',
              fontSize: '0.82rem',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label className="studio-label" style={{ display: 'block', marginBottom: '0.4rem' }}>
              CAS Email
            </label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Mail size={15} style={{ position: 'absolute', left: '0.85rem', color: 'var(--text-muted)' }} />
              <input
                type="email"
                required
                className="studio-input"
                placeholder="username@cas.ac.ma"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{ paddingLeft: '2.35rem' }}
              />
            </div>
          </div>

          <div>
            <label className="studio-label" style={{ display: 'block', marginBottom: '0.4rem' }}>
              Chapter Access Code
            </label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Lock size={15} style={{ position: 'absolute', left: '0.85rem', color: 'var(--text-muted)' }} />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                className="studio-input font-mono"
                placeholder="Enter your access code..."
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{ paddingLeft: '2.35rem', paddingRight: '2.5rem' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide access code' : 'Show access code'}
                className="studio-btn-ghost"
                style={{ position: 'absolute', right: '0.35rem', padding: '0.3rem' }}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <div
            className="studio-well"
            style={{
              padding: '0.78rem 0.95rem',
              fontSize: '0.76rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.5,
            }}
          >
            <div style={{ marginBottom: '0.35rem' }}>
              <strong style={{ color: 'var(--text-primary)' }}>Invitation-only workspace:</strong> Access codes are provisioned by Chapter Leadership and can be personalized anytime.
            </div>
            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.4rem' }}>
              By signing in, you accept the{' '}
              <a
                href="/terms"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    onClose();
                    if (onNavigate) {
                      onNavigate('terms');
                    } else {
                      window.history.pushState({ tab: 'terms' }, '', '/terms');
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }
                  }
                }}
                style={{
                  color: 'var(--accent-text)',
                  textDecoration: 'underline',
                  fontSize: 'inherit',
                  fontWeight: 600,
                }}
              >
                Terms of Use
              </a>{' '}
              and{' '}
              <a
                href="/privacy"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    onClose();
                    if (onNavigate) {
                      onNavigate('privacy');
                    } else {
                      window.history.pushState({ tab: 'privacy' }, '', '/privacy');
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }
                  }
                }}
                style={{
                  color: 'var(--accent-text)',
                  textDecoration: 'underline',
                  fontSize: 'inherit',
                  fontWeight: 600,
                }}
              >
                Privacy Policy
              </a>
              . Account holders are held accountable for all activity performed under their credentials.
            </div>
          </div>

          <button type="submit" className="studio-btn-primary w-full" disabled={loading} style={{ padding: '0.72rem 1rem' }}>
            <span>{loading ? 'Authenticating...' : 'Sign In to Portal'}</span>
            {!loading && <ArrowRight size={15} />}
          </button>
        </form>
      </div>
    </div>
  );
};
