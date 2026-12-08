import React from 'react';
import { Shield, Lock, Scale, ArrowLeft, ArrowRight } from 'lucide-react';
import { StudioHeader } from '../ui/StudioPrimitives';

interface PrivacyPolicyPageProps {
  onBack?: () => void;
  onNavigate?: (tab: 'terms' | 'privacy') => void;
}

export const PrivacyPolicyPage: React.FC<PrivacyPolicyPageProps> = ({
  onBack,
  onNavigate,
}) => {
  const handleTermsLink = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0 && onNavigate) {
      e.preventDefault();
      onNavigate('terms');
    }
  };

  return (
    <div style={{ maxWidth: '880px', margin: '0 auto' }} className="studio-enter">
      {onBack && (
        <button
          type="button"
          className="studio-btn-secondary"
          onClick={onBack}
          style={{ marginBottom: '1.25rem', fontSize: '0.82rem', padding: '0.42rem 0.85rem' }}
        >
          <ArrowLeft size={14} /> Back
        </button>
      )}

      <StudioHeader
        title="Privacy Policy"
        subtitle="Institutional data boundaries, local report-card screening privacy, and security safeguards governing the Casablanca American School National Honor Society Chapter Portal."
        actions={
          <a
            href="/terms"
            onClick={handleTermsLink}
            className="studio-btn-secondary"
            style={{ textDecoration: 'none', fontSize: '0.82rem', padding: '0.46rem 0.9rem' }}
          >
            Terms of Use <ArrowRight size={14} />
          </a>
        }
      />

      <div
        className="studio-card"
        style={{
          padding: '1.85rem',
          fontSize: '0.92rem',
          lineHeight: 1.68,
          color: 'var(--text-primary)',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', maxWidth: '58ch' }}>
          <section>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.75rem' }}>
              <Shield size={18} style={{ color: 'var(--accent-text)' }} />
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                1. Information Collected &amp; Institutional Purpose
              </h2>
            </div>
            <p style={{ margin: '0 0 1rem', color: 'var(--text-secondary)', maxWidth: '58ch' }}>
              The CAS NHS Chapter Portal processes member information exclusively for legitimate chapter governance and academic auditing:
            </p>
            <ul style={{ margin: 0, paddingLeft: '1.4rem', display: 'flex', flexDirection: 'column', gap: '0.7rem', color: 'var(--text-secondary)', maxWidth: '58ch' }}>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Member Identification:</strong> Official CAS email addresses (<code>@cas.ac.ma</code>), full legal names,
                assigned student grade levels, and cryptographic access credentials.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Academic &amp; Attendance Records:</strong> Meeting attendance roll calls, unexcused absence tallies, probation status,
                and semester completion{'\u00A0'}metrics.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Client-Side Eligibility Screening:</strong> Report card PDFs and images checked through the Instant Eligibility Check or Academic Eligibility Screener are parsed strictly inside your browser session and are never uploaded or stored on any server.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Project Operations:</strong> Proposals, co-leader assignments, volunteer hours, receipt documents, and supervisor review{'\u00A0'}notes.
              </li>
            </ul>
          </section>

          <section style={{ paddingTop: '1.5rem', borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.75rem' }}>
              <Lock size={18} style={{ color: 'var(--accent-text)' }} />
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                2. Data Security &amp; Confidentiality Boundaries
              </h2>
            </div>
            <ul style={{ margin: 0, paddingLeft: '1.4rem', display: 'flex', flexDirection: 'column', gap: '0.7rem', color: 'var(--text-secondary)', maxWidth: '58ch' }}>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Database Isolation:</strong> Data is secured using PostgreSQL Row-Level Security (RLS) policies. Only authorized
                Chapter Leadership, Faculty Supervisors, and Upper School Administration have role-scoped access to chapter{'\u00A0'}records.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>No Commercial Sharing:</strong> Member data is strictly internal to Casablanca American School and is never sold,
                transferred, or utilized for external{'\u00A0'}marketing.
              </li>
            </ul>
          </section>

          <section style={{ paddingTop: '1.5rem', borderTop: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.75rem' }}>
              <Scale size={18} style={{ color: 'var(--accent-text)' }} />
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                3. Inquiries &amp; Corrections
              </h2>
            </div>
            <p style={{ margin: 0, color: 'var(--text-secondary)', maxWidth: '58ch' }}>
              Members may request corrections to historical attendance or project records at any time by contacting Chapter Leadership
              or the designated NHS Faculty Supervisor. Access and conduct obligations are detailed in the{' '}
              <a
                href="/terms"
                onClick={handleTermsLink}
                style={{ color: 'var(--accent-text)', fontWeight: 600, textDecoration: 'underline' }}
              >
                Terms of Use
              </a>
              .
            </p>
          </section>
        </div>

        <div
          style={{
            marginTop: '1.75rem',
            paddingTop: '1.15rem',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            fontSize: '0.86rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>Casablanca American School · National Honor Society</span>
          <a
            href="/terms"
            onClick={handleTermsLink}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              color: 'var(--accent-text)',
              fontWeight: 600,
              textDecoration: 'underline',
            }}
          >
            Read the Terms of Use <ArrowRight size={14} />
          </a>
        </div>
      </div>
    </div>
  );
};
