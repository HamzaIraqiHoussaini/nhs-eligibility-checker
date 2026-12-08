import React from 'react';
import { Lock, CheckCircle2, ArrowLeft, ArrowRight, AlertTriangle } from 'lucide-react';
import { StudioHeader } from '../ui/StudioPrimitives';

interface TermsOfUsePageProps {
  onBack?: () => void;
  onNavigate?: (tab: 'terms' | 'privacy') => void;
}

export const TermsOfUsePage: React.FC<TermsOfUsePageProps> = ({
  onBack,
  onNavigate,
}) => {
  const handlePrivacyLink = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0 && onNavigate) {
      e.preventDefault();
      onNavigate('privacy');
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
        title="Terms of Use"
        subtitle="Official governance standards and credential accountability governing use of the Casablanca American School National Honor Society Chapter Portal."
        actions={
          <a
            href="/privacy"
            onClick={handlePrivacyLink}
            className="studio-btn-secondary"
            style={{ textDecoration: 'none', fontSize: '0.82rem', padding: '0.46rem 0.9rem' }}
          >
            Privacy Policy <ArrowRight size={14} />
          </a>
        }
      />

      <div
        style={{
          backgroundColor: 'var(--sig-amber-bg)',
          border: '1px solid var(--sig-amber-border)',
          borderRadius: '14px',
          padding: '1rem 1.25rem',
          marginBottom: '1.5rem',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.75rem',
        }}
      >
        <AlertTriangle size={18} style={{ color: 'var(--sig-amber-text)', flexShrink: 0, marginTop: '2px' }} />
        <div>
          <strong style={{ color: 'var(--text-primary)', fontSize: '0.92rem', display: 'block', marginBottom: '0.2rem' }}>
            Automatic Acceptance of Terms Upon Platform Usage
          </strong>
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.6, maxWidth: '58ch' }}>
            By accessing, browsing, logging into, or using any functionality of this platform, you automatically,
            explicitly, and unconditionally agree to and are legally bound by these Terms of Use and the{' '}
            <a
              href="/privacy"
              onClick={handlePrivacyLink}
              style={{ color: 'var(--accent-text)', fontWeight: 600, textDecoration: 'underline' }}
            >
              Privacy Policy
            </a>
            . If you do not accept these terms, you must discontinue use immediately and notify Chapter{'\u00A0'}Leadership.
          </p>
        </div>
      </div>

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
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          <section>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.85rem' }}>
              <Lock size={18} style={{ color: 'var(--accent-text)' }} />
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                1. Absolute Account Holder Liability &amp; Credential Security
              </h2>
            </div>

            <div
              style={{
                margin: '0 -1.85rem 1.15rem',
                padding: '1rem 1.85rem',
                backgroundColor: 'var(--sig-rose-bg)',
                borderTop: '1px solid var(--sig-rose-border)',
                borderBottom: '1px solid var(--sig-rose-border)',
              }}
            >
              <strong style={{ color: 'var(--sig-rose-text)', display: 'block', marginBottom: '0.3rem', fontSize: '0.92rem' }}>
                Holder Responsibility for All Executed Actions
              </strong>
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-primary)', lineHeight: 1.65, maxWidth: '58ch' }}>
                Whichever account performs any operation, submission, grade inquiry, volunteer acceptance, or vote on this portal,
                the individual holder or verified representative linked to that account will be held solely and strictly accountable.
                Unauthorized or illicit activities conducted through your credentials are your legal and institutional{'\u00A0'}responsibility.
              </p>
            </div>

            <ul style={{ margin: 0, paddingLeft: '1.4rem', display: 'flex', flexDirection: 'column', gap: '0.7rem', color: 'var(--text-secondary)', maxWidth: '58ch' }}>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Strict Prohibition of Credential Sharing:</strong> You must never share, lend, or transfer your chapter access code,
                password, or authentication session with another student, peer, or external third party.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Obligation to Maintain Confidentiality:</strong> Account holders must ensure passwords remain secret and
                change any temporary one-time passcode immediately upon initial sign in via the portal header.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Immediate Duty to Report Compromise:</strong> If you suspect that your password, access code, or account has been
                compromised, accessed without authorization, or leaked, you have an affirmative obligation to immediately report the
                incident to Chapter Leadership or Faculty Supervisors so the account can be secured or reset.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Presumption of Authenticity:</strong> All actions taken from an authenticated session are legally and
                institutionally presumed to have been taken directly by the registered account holder, unless a timely compromise
                report was submitted before the action{'\u00A0'}occurred.
              </li>
            </ul>
          </section>

          <section>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.75rem' }}>
              <CheckCircle2 size={18} style={{ color: 'var(--accent-text)' }} />
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                2. Standards Governing Every Portal Feature
              </h2>
            </div>
            <p style={{ margin: '0 0 1rem', color: 'var(--text-secondary)', maxWidth: '58ch' }}>
              The CAS National Honor Society platform provides specific administrative modules. Your utilization of each feature
              is subject to rigorous institutional standards:
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', borderTop: '1px solid var(--border-subtle)' }}>
              {[
                {
                  title: 'A. Access Control & Account Provisioning (Allowlist)',
                  text: 'Only students and faculty authorized on the official chapter allowlist may hold an account. Any attempt to exploit endpoints, bypass allowlist verification, or escalate permissions constitutes a major disciplinary offense under CAS policies.',
                },
                {
                  title: 'B. Project Proposals, Co-Leadership & Quota Enforcement (Opportunities & Projects)',
                  text: 'Members are limited to a maximum of two approved projects per semester (four per academic year). Co-leadership invitations must be extended only with prior student agreement. Proposals must be complete, truthful, and accompanied by verified Project Supervisor sponsorship.',
                },
                {
                  title: 'C. Annual Chapter Projects (Semester 2 Applications)',
                  text: "Ranked options (1st, 2nd, 3rd) and reflective essays submitted for leadership assignments must reflect the applicant's own work. Once assigned, project leaders cannot delete or abandon their project without faculty determination.",
                },
                {
                  title: 'D. Volunteer Rostering & Service Verification',
                  text: 'Applying as a volunteer establishes an institutional commitment. Project leaders must truthfully confirm or dispute volunteer attendance after projects conclude. Misrepresenting volunteer participation is grounds for immediate membership revocation.',
                },
                {
                  title: 'E. Attendance Records, Probation & Dismissal Architecture',
                  text: 'Official roll calls logged by leadership are final. Accumulating more than one unexcused absence in a semester triggers automatic chapter probation. Incurring two probations across an academic year results in dismissal from the National Honor Society.',
                },
                {
                  title: 'F. Financial Declarations & Proof of Purchase (Treasury Ledger)',
                  text: 'All financial activity, expenses, or ticket proceeds must be declared in the Chapter Treasury ledger with legitimate receipts. Fictitious budgets or unverified cash handling will result in an immediate financial audit.',
                },
                {
                  title: 'G. Review Feedback & Comments Threads',
                  text: 'Comments on proposal revision threads are logged with author names and timestamps. All communications must remain respectful and conform to the CAS Student Handbook.',
                },
              ].map((mod) => (
                <div key={mod.title} style={{ padding: '0.95rem 0', borderBottom: '1px solid var(--border-subtle)' }}>
                  <strong style={{ color: 'var(--text-primary)', fontSize: '0.92rem', display: 'block', marginBottom: '0.25rem' }}>
                    {mod.title}
                  </strong>
                  <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)', maxWidth: '58ch', lineHeight: 1.6 }}>{mod.text}</p>
                </div>
              ))}
            </div>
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
            href="/privacy"
            onClick={handlePrivacyLink}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              color: 'var(--accent-text)',
              fontWeight: 600,
              textDecoration: 'underline',
            }}
          >
            Read the Privacy Policy <ArrowRight size={14} />
          </a>
        </div>
      </div>
    </div>
  );
};
