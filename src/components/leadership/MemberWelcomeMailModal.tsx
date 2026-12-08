import React, { useState } from 'react';
import type { UserRole } from '../../types/nhs';
import { generateMemberWelcomeEmailTemplate } from '../../lib/emailService';
import {
  Mail,
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  X,
  ShieldCheck,
  AlertCircle,
  Eye,
  FileText,
} from 'lucide-react';
import { SegmentedControl, StatusPill } from '../ui/StudioPrimitives';

interface MemberWelcomeMailModalProps {
  isOpen: boolean;
  onClose: () => void;
  recipientEmail: string;
  recipientName: string;
  role: UserRole;
  accessCode: string;
  isReset?: boolean;
  deliveryStatus: 'sending' | 'sent' | 'simulated' | 'failed';
  errorMessage?: string | null;
  gmailComposeUrl?: string;
  onResend?: (customNotes?: string) => Promise<void>;
  resending?: boolean;
}

export const MemberWelcomeMailModal: React.FC<MemberWelcomeMailModalProps> = ({
  isOpen,
  onClose,
  recipientEmail,
  recipientName,
  role,
  accessCode,
  isReset = false,
  deliveryStatus,
  errorMessage,
  gmailComposeUrl,
  onResend,
  resending = false,
}) => {
  const [activeView, setActiveView] = useState<'visual' | 'text'>('visual');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedBody, setCopiedBody] = useState(false);
  const [showCustomNoteInput, setShowCustomNoteInput] = useState(false);
  const [customNote, setCustomNote] = useState('');

  if (!isOpen) return null;

  const emailTemplate = generateMemberWelcomeEmailTemplate({
    fullName: recipientName,
    email: recipientEmail,
    role,
    code: accessCode,
    isReset,
    customNotes: customNote,
  });

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(accessCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2200);
    } catch {
      // Fallback
    }
  };

  const handleCopyBody = async () => {
    try {
      await navigator.clipboard.writeText(emailTemplate.plainText);
      setCopiedBody(true);
      setTimeout(() => setCopiedBody(false), 2200);
    } catch {
      // Fallback
    }
  };

  const handleTriggerResend = async () => {
    if (onResend) {
      await onResend(customNote.trim() || undefined);
    }
  };

  const roleLabel =
    role === 'administrator'
      ? 'Administrator'
      : role === 'supervisor'
      ? 'Faculty Supervisor'
      : role === 'leadership'
      ? 'Student Leadership'
      : 'Member';

  return (
    <div className="studio-modal-backdrop" style={{ zIndex: 9999 }} onClick={onClose}>
      <div
        className="studio-modal"
        style={{
          width: '100%',
          maxWidth: '780px',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Studio Modal Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            backgroundColor: 'var(--bg-elevated)',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '12px',
                backgroundColor: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--accent-text)',
                flexShrink: 0,
              }}
            >
              <Mail size={18} />
            </div>
            <div>
              <div className="studio-eyebrow" style={{ color: 'var(--accent-text)' }}>
                Automated Dispatch &amp; Credentials Center
              </div>
              <h2 className="font-display" style={{ fontSize: '1.3rem', fontWeight: 700, margin: '0.12rem 0 0', color: 'var(--text-primary)' }}>
                {isReset ? 'Access Code Reset Email' : 'Member Invitation Email'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="studio-btn-ghost"
            style={{ width: '36px', height: '36px', borderRadius: '9999px', padding: 0, border: '1px solid var(--border-subtle)' }}
            aria-label="Close modal"
          >
            <X size={17} />
          </button>
        </div>

        {/* Real-Time Transmission Status Banner */}
        <div
          style={{
            padding: '0.9rem 1.5rem',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            backgroundColor:
              deliveryStatus === 'sent'
                ? 'var(--sig-emerald-bg)'
                : deliveryStatus === 'sending'
                ? 'var(--sig-amber-bg)'
                : deliveryStatus === 'failed'
                ? 'var(--sig-rose-bg)'
                : 'var(--bg-well)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            {deliveryStatus === 'sending' ? (
              <RefreshCw size={18} className="animate-spin" color="var(--sig-amber-text)" />
            ) : deliveryStatus === 'sent' ? (
              <Check size={18} color="var(--sig-emerald-text)" />
            ) : deliveryStatus === 'failed' ? (
              <AlertCircle size={18} color="var(--sig-rose-text)" />
            ) : (
              <ShieldCheck size={18} color="var(--accent-text)" />
            )}

            <div>
              <span
                style={{
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  color:
                    deliveryStatus === 'sent'
                      ? 'var(--sig-emerald-text)'
                      : deliveryStatus === 'sending'
                      ? 'var(--sig-amber-text)'
                      : deliveryStatus === 'failed'
                      ? 'var(--sig-rose-text)'
                      : 'var(--text-primary)',
                }}
              >
                {deliveryStatus === 'sending' && 'Sending automated email via CAS Google Services...'}
                {deliveryStatus === 'sent' && 'Email Dispatched Successfully via Google Apps Script'}
                {deliveryStatus === 'simulated' && 'Automated Dispatch Logged & Available'}
                {deliveryStatus === 'failed' && (errorMessage || 'Email delivery failed')}
              </span>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                Recipient: <strong style={{ color: 'var(--text-primary)' }}>{recipientEmail}</strong> ({recipientName}) &bull; Role:{' '}
                <StatusPill tone="cobalt">{roleLabel}</StatusPill>
              </div>
            </div>
          </div>

          {gmailComposeUrl && (
            <a
              href={gmailComposeUrl}
              target="_blank"
              rel="noreferrer"
              className="studio-btn-secondary"
              style={{ fontSize: '0.76rem', padding: '0.38rem 0.75rem', textDecoration: 'none' }}
            >
              <ExternalLink size={12} /> Open in CAS Gmail
            </a>
          )}
        </div>

        {/* Passcode Quick Bar */}
        <div
          style={{
            padding: '0.9rem 1.5rem',
            backgroundColor: 'var(--bg-well)',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
            <span className="studio-label">One-Time Access Passcode:</span>
            <span
              className="font-mono tabular-nums"
              style={{
                fontSize: '1.18rem',
                fontWeight: 800,
                color: 'var(--accent-text)',
                letterSpacing: '0.08em',
                userSelect: 'all',
                padding: '0.2rem 0.65rem',
                borderRadius: '8px',
                backgroundColor: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
              }}
            >
              {accessCode}
            </span>
          </div>

          <button
            type="button"
            className="studio-btn-primary"
            style={{ fontSize: '0.78rem', padding: '0.4rem 0.85rem' }}
            onClick={handleCopyCode}
          >
            {copiedCode ? <Check size={13} /> : <Copy size={13} />}
            {copiedCode ? 'Copied Code!' : 'Copy Code'}
          </button>
        </div>

        {/* View Mode Toggle Bar */}
        <div
          style={{
            padding: '0.7rem 1.5rem',
            borderBottom: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <SegmentedControl
            options={[
              { value: 'visual', label: 'Rendered Email Preview', icon: <Eye size={13} /> },
              { value: 'text', label: 'Plain Text Source', icon: <FileText size={13} /> },
            ]}
            value={activeView}
            onChange={(val) => setActiveView(val)}
          />

          <button
            type="button"
            className="studio-btn-secondary"
            style={{ fontSize: '0.76rem', padding: '0.38rem 0.78rem' }}
            onClick={handleCopyBody}
          >
            {copiedBody ? <Check size={12} /> : <Copy size={12} />}
            {copiedBody ? 'Copied Content!' : 'Copy Email Text'}
          </button>
        </div>

        {/* Live Email Preview Body */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '1.25rem',
            backgroundColor: 'var(--bg-well)',
          }}
        >
          {activeView === 'visual' ? (
            <div
              style={{
                backgroundColor: '#FFFFFF',
                borderRadius: '12px',
                boxShadow: 'var(--shadow-card)',
                overflow: 'hidden',
                border: '1px solid var(--border-strong)',
              }}
            >
              <div
                style={{
                  padding: '0.75rem 1rem',
                  borderBottom: '1px solid #E2E8F0',
                  backgroundColor: '#F8FAFC',
                  fontSize: '0.75rem',
                  color: '#475569',
                  lineHeight: '1.6',
                }}
              >
                <div><strong>From:</strong> Casablanca American School NHS &lt;nhs@cas.ac.ma&gt;</div>
                <div><strong>To:</strong> {recipientName} &lt;{recipientEmail}&gt;</div>
                <div><strong>Subject:</strong> {emailTemplate.subject}</div>
              </div>

              <iframe
                title="Member Welcome Email Preview"
                srcDoc={emailTemplate.htmlBody}
                style={{
                  width: '100%',
                  height: '420px',
                  border: 'none',
                  backgroundColor: '#FFFFFF',
                }}
              />
            </div>
          ) : (
            <pre
              className="studio-card font-mono"
              style={{
                margin: 0,
                padding: '1.25rem',
                fontSize: '0.8rem',
                lineHeight: '1.6',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                maxHeight: '420px',
                overflowY: 'auto',
                color: 'var(--text-primary)',
              }}
            >
              {emailTemplate.plainText}
            </pre>
          )}

          {showCustomNoteInput && (
            <div className="studio-card" style={{ marginTop: '1rem', padding: '1rem' }}>
              <label className="studio-label" style={{ display: 'block', marginBottom: '0.35rem' }}>
                Add Custom Personal Note to Email:
              </label>
              <textarea
                rows={2}
                className="studio-input"
                placeholder="e.g. Welcome to the team! Looking forward to working with you on chapter projects this term."
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* Modal Bottom Actions */}
        <div
          style={{
            padding: '1rem 1.5rem',
            backgroundColor: 'var(--bg-elevated)',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <button
            type="button"
            className="studio-btn-secondary"
            style={{ fontSize: '0.78rem', padding: '0.45rem 0.9rem' }}
            onClick={() => setShowCustomNoteInput(!showCustomNoteInput)}
          >
            {showCustomNoteInput ? 'Hide Custom Note' : '+ Add Personal Note'}
          </button>

          <div style={{ display: 'flex', gap: '0.65rem' }}>
            {onResend && (
              <button
                type="button"
                className="studio-btn-secondary"
                disabled={resending}
                onClick={handleTriggerResend}
                style={{ fontSize: '0.82rem', padding: '0.48rem 1rem' }}
              >
                <RefreshCw size={13} className={resending ? 'animate-spin' : ''} />
                {resending ? 'Resending...' : 'Resend Email'}
              </button>
            )}

            <button type="button" className="studio-btn-primary" onClick={onClose} style={{ fontSize: '0.82rem', padding: '0.48rem 1.25rem' }}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
