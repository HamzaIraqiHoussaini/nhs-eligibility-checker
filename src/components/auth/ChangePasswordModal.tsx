import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { X, Key, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({ isOpen, onClose }) => {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (newPassword.length < 12) {
      setErrorMsg('Access code must be at least 12 characters.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMsg('Codes do not match. Please verify.');
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) throw error;

      setSuccessMsg('Your access code has been successfully updated!');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        onClose();
        setSuccessMsg(null);
      }, 2000);
    } catch (err: any) {
      let msg = (err?.message || '').trim();
      if (!msg || msg === '{}' || msg === '[]') {
        msg = 'Failed to update access code. Please try again.';
      }
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="studio-modal-backdrop" onClick={onClose}>
      <div
        className="studio-modal"
        style={{ maxWidth: '430px', padding: '1.85rem', position: 'relative' }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="studio-btn-ghost"
          style={{ position: 'absolute', top: '1rem', right: '1rem', padding: '0.35rem' }}
        >
          <X size={17} />
        </button>

        <div style={{ textAlign: 'center', marginBottom: '1.4rem' }}>
          <div
            style={{
              display: 'inline-flex',
              width: 44,
              height: 44,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'var(--accent-soft)',
              border: '1px solid var(--accent-border)',
              borderRadius: '12px',
              marginBottom: '0.75rem',
            }}
          >
            <Key size={20} style={{ color: 'var(--accent-text)' }} />
          </div>
          <h2 className="font-display" style={{ margin: '0 0 0.25rem', fontSize: '1.35rem', fontWeight: 700 }}>
            Change Access Code
          </h2>
          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            Set a new custom password or code (12+ characters, 20–30 recommended).
          </p>
        </div>

        {errorMsg && (
          <div
            style={{
              padding: '0.68rem 0.85rem',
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
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div
            style={{
              padding: '0.68rem 0.85rem',
              backgroundColor: 'var(--sig-emerald-bg)',
              border: '1px solid var(--sig-emerald-border)',
              borderRadius: '12px',
              color: 'var(--sig-emerald-text)',
              fontSize: '0.82rem',
              marginBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleUpdate} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label className="studio-label" style={{ display: 'block', marginBottom: '0.35rem' }}>
              New Access Code / Password
            </label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                type={showNew ? 'text' : 'password'}
                required
                className="studio-input font-mono"
                placeholder="Enter new code..."
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                style={{ paddingRight: '2.4rem' }}
              />
              <button
                type="button"
                onClick={() => setShowNew((p) => !p)}
                className="studio-btn-ghost"
                style={{ position: 'absolute', right: '0.35rem', padding: '0.3rem' }}
              >
                {showNew ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <div>
            <label className="studio-label" style={{ display: 'block', marginBottom: '0.35rem' }}>
              Confirm New Code
            </label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                type={showConfirm ? 'text' : 'password'}
                required
                className="studio-input font-mono"
                placeholder="Re-type new code..."
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                style={{ paddingRight: '2.4rem' }}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((p) => !p)}
                className="studio-btn-ghost"
                style={{ position: 'absolute', right: '0.35rem', padding: '0.3rem' }}
              >
                {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.5rem' }}>
            <button type="button" className="studio-btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="studio-btn-primary" disabled={loading}>
              {loading ? 'Updating...' : 'Save New Code'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
