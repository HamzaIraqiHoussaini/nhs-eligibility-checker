import React from 'react';
import { Scale, FileText, Lock, ShieldCheck, AlertTriangle } from 'lucide-react';
import { useChapterRules } from '../../hooks/useChapterRules';
import { useAuth } from '../../context/AuthContext';
import { StatusPill, StudioHeader } from '../ui/StudioPrimitives';

interface ChapterRulesProps {
  onNavigate?: (tab: string) => void;
}

export const ChapterRules: React.FC<ChapterRulesProps> = ({ onNavigate }) => {
  const { isLeadership } = useAuth();
  const { rules } = useChapterRules();

  const scrollToArticle = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const hasCustomBylaws = Boolean(rules.custom_bylaws && rules.custom_bylaws.trim());

  const navIndex = [
    { id: 'art-01', num: '01', label: 'Academic Standing' },
    { id: 'art-02', num: '02', label: 'Participation & Quotas' },
    { id: 'art-03', num: '03', label: 'Probation Rules' },
    { id: 'art-04', num: '04', label: 'Dismissal Policy' },
    { id: 'art-05', num: '05', label: 'Leadership Selection' },
    { id: 'art-06', num: '06', label: 'Digital Governance' },
    ...(hasCustomBylaws ? [{ id: 'art-07', num: '07', label: 'Executive Amendments' }] : []),
    ...(rules.custom_sections || []).map((sec, idx) => {
      const num = String(6 + (hasCustomBylaws ? 1 : 0) + idx + 1).padStart(2, '0');
      return { id: `art-${num}`, num, label: sec.title };
    }),
  ];

  return (
    <div className="studio-enter">
      <StudioHeader
        eyebrow="Casablanca American School"
        title="Chapter Rules & Bylaws"
        subtitle="Official CAS National Honor Society academic standing thresholds, semester service quotas, attendance triggers, and dismissal policy."
        actions={
          isLeadership && onNavigate ? (
            <button
              type="button"
              className="studio-btn-primary"
              onClick={() => onNavigate('rules_management')}
            >
              <Scale size={14} /> Edit Rules &amp; Quotas
            </button>
          ) : undefined
        }
      />

      {/* Live Quick-Read Quota Bar */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: '0.85rem',
          marginBottom: '1.75rem',
        }}
      >
        <div className="studio-card" style={{ padding: '1.05rem 1.2rem' }}>
          <div className="studio-label">IB / Grade 10 GPA</div>
          <div className="font-display tabular-nums" style={{ fontSize: '1.45rem', fontWeight: 700, marginTop: 4 }}>
            5.80 <span className="font-mono" style={{ fontSize: '0.78rem', color: 'var(--accent-text)' }}>/ 5.60 (4 HL)</span>
          </div>
        </div>
        <div className="studio-card" style={{ padding: '1.05rem 1.2rem' }}>
          <div className="studio-label">Projects Led</div>
          <div className="font-display tabular-nums" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--accent-text)', marginTop: 4 }}>
            {rules.no_projects_led_required ? 'Waived' : `${rules.required_projects_led} / Term`}
          </div>
        </div>
        <div className="studio-card" style={{ padding: '1.05rem 1.2rem' }}>
          <div className="studio-label">Volunteering</div>
          <div className="font-display tabular-nums" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--sig-emerald-text)', marginTop: 4 }}>
            {rules.no_volunteering_required ? 'Waived' : `${rules.required_volunteering} / Term`}
          </div>
        </div>
        <div className="studio-card" style={{ padding: '1.05rem 1.2rem' }}>
          <div className="studio-label">Probation Trigger</div>
          <div className="font-display tabular-nums" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--sig-rose-text)', marginTop: 4 }}>
            {rules.absences_for_probation || 2} Absences
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sticky Left Index */}
        <aside className="hidden lg:block lg:col-span-3 lg:sticky lg:top-20">
          <div className="studio-card" style={{ padding: '1rem' }}>
            <div className="studio-label" style={{ marginBottom: '0.65rem', paddingLeft: '0.45rem' }}>
              Rules Index
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              {navIndex.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToArticle(item.id)}
                  className="studio-btn-ghost"
                  style={{ width: '100%', justifyContent: 'flex-start', padding: '0.45rem 0.55rem', fontSize: '0.8rem' }}
                >
                  <span className="font-mono" style={{ fontSize: '0.72rem', color: 'var(--accent-text)', fontWeight: 700 }}>
                    {item.num}
                  </span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Main Charter Articles */}
        <div className="lg:col-span-9" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          {/* Article 01 */}
          <section id="art-01" className="studio-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span className="font-mono" style={{ padding: '0.25rem 0.55rem', borderRadius: '8px', backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)', fontWeight: 700, fontSize: '0.8rem' }}>
                  01
                </span>
                <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                  Academic Standing Required to Maintain Membership
                </h2>
              </div>
              <StatusPill tone="cobalt">Every Semester Audit</StatusPill>
            </div>

            <p style={{ margin: '0 0 1rem', fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              Inducted members across <strong style={{ color: 'var(--text-primary)' }}>Grades 10, 11, and 12</strong> must maintain these academic standing thresholds on every semester report card audit. Failure on any semester audit triggers chapter probation.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
              <div className="studio-well" style={{ padding: '1rem' }}>
                <div className="studio-eyebrow" style={{ marginBottom: '0.25rem' }}>Grade 10 Cohort</div>
                <div className="font-display" style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem' }}>5.80 / 7.00 Average</div>
                <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.79rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  <li>Core courses only (English, Art, World Language, Science, Math, Social Science).</li>
                  <li><strong>Exclusions:</strong> PE &amp; Design Tech excluded.</li>
                  <li><strong>Conduct:</strong> Zero AE or BE marks.</li>
                </ul>
              </div>

              <div className="studio-well" style={{ padding: '1rem', borderColor: 'var(--accent-border)' }}>
                <div className="studio-eyebrow" style={{ marginBottom: '0.25rem' }}>Grades 11–12 IB DP</div>
                <div className="font-display" style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem' }}>5.80 / 5.60 HL</div>
                <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.79rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  <li>Minimum <strong>5.80</strong> unweighted average across assessed IB courses.</li>
                  <li><strong>4 HL Exception:</strong> Reduced to <strong>5.60</strong> for 4 IB HL loads.</li>
                  <li>Zero marks ≤ 3 and zero AE/BE marks.</li>
                </ul>
              </div>

              <div className="studio-well" style={{ padding: '1rem' }}>
                <div className="studio-eyebrow" style={{ marginBottom: '0.25rem' }}>Grade 12 Seniors</div>
                <div className="font-display" style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem' }}>Graduation Honors</div>
                <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.79rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  <li>Final audit takes place at end of Senior Semester 1.</li>
                  <li><strong>Prior + Senior S1 Probation:</strong> Results in Dismissal.</li>
                  <li><strong>First Probation in S1:</strong> Graduates with honors.</li>
                </ul>
              </div>
            </div>
          </section>

          {/* Article 02 */}
          <section id="art-02" className="studio-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span className="font-mono" style={{ padding: '0.25rem 0.55rem', borderRadius: '8px', backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)', fontWeight: 700, fontSize: '0.8rem' }}>
                  02
                </span>
                <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                  Participation &amp; Project Quotas
                </h2>
              </div>
              <StatusPill tone="emerald">Leadership &amp; Service</StatusPill>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
              <div className="studio-well" style={{ padding: '1rem' }}>
                <div className="studio-label" style={{ marginBottom: 4 }}>Initiative Leadership</div>
                <div className="font-display" style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 6 }}>
                  {rules.no_projects_led_required
                    ? 'Waived This Term'
                    : `Lead ${rules.required_projects_led} Project${rules.required_projects_led > 1 ? 's' : ''} / Term`}
                </div>
                <p style={{ margin: 0, fontSize: '0.79rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  {rules.no_projects_led_required
                    ? 'Chapter Leadership has waived the projects-led quota for the active semester.'
                    : `All members must propose and lead at least ${rules.required_projects_led} three-stage approved project${rules.required_projects_led > 1 ? 's' : ''} per semester.`}
                </p>
              </div>

              <div className="studio-well" style={{ padding: '1rem' }}>
                <div className="studio-label" style={{ marginBottom: 4 }}>Peer Service</div>
                <div className="font-display" style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 6 }}>
                  {rules.no_volunteering_required
                    ? 'Waived This Term'
                    : `Volunteer ${rules.required_volunteering}x / Term`}
                </div>
                <p style={{ margin: 0, fontSize: '0.79rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  {rules.no_volunteering_required
                    ? 'Chapter Leadership has waived the peer volunteering quota for the active semester.'
                    : `Volunteer in at least ${rules.required_volunteering} peer-led project${rules.required_volunteering > 1 ? 's' : ''} per semester (excluding yearly projects).`}
                </p>
              </div>

              <div className="studio-well" style={{ padding: '1rem' }}>
                <div className="studio-label" style={{ marginBottom: 4 }}>Semester Cap</div>
                <div className="font-display" style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 6 }}>
                  Max {rules.max_projects_per_semester} Projects
                </div>
                <p style={{ margin: 0, fontSize: '0.79rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  Members may lead at most <strong>{rules.max_projects_per_semester} projects per semester</strong>. At least one must be service-based.
                </p>
              </div>
            </div>
          </section>

          {/* Article 03 */}
          <section id="art-03" className="studio-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span className="font-mono" style={{ padding: '0.25rem 0.55rem', borderRadius: '8px', backgroundColor: 'var(--sig-amber-bg)', color: 'var(--sig-amber-text)', fontWeight: 700, fontSize: '0.8rem' }}>
                  03
                </span>
                <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                  Chapter Probation Rules
                </h2>
              </div>
              <StatusPill tone="amber">One-Semester Probation</StatusPill>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '0.85rem' }}>
              {[
                {
                  title: '01 · Academic Deficiency',
                  text: 'Falling below the cumulative IB GPA requirement (5.80 overall, or 5.60 for 4 IB HL candidates) or receiving any course grade of 3 or lower.',
                },
                {
                  title: '02 · Conduct & Effort Flags',
                  text: 'Receiving Approaching Expectations (AE) or Beginning Expectations (BE) on semester report cards.',
                },
                {
                  title: '03 · Semester Project Deficit',
                  text:
                    rules.no_projects_led_required && rules.no_volunteering_required
                      ? 'Semester participation quotas are currently waived by chapter leadership for this term.'
                      : `Failing to fulfill active semester quotas (${
                          rules.no_projects_led_required ? '' : `lead at least ${rules.required_projects_led} project(s)`
                        }${
                          !rules.no_projects_led_required && !rules.no_volunteering_required ? ' and ' : ''
                        }${rules.no_volunteering_required ? '' : `volunteer in at least ${rules.required_volunteering} project(s)`}).`,
                },
                {
                  title: `04 · General Assembly Absences (${rules.absences_for_probation || 2} Absences)`,
                  text: `Accumulating ${rules.absences_for_probation || 2} unexcused absences in a single semester. Every ${rules.tardies_per_absence || 3} tardies count as one (1) unexcused absence.`,
                },
              ].map((item) => (
                <div key={item.title} className="studio-well" style={{ padding: '1rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>{item.title}</div>
                  <p style={{ margin: 0, fontSize: '0.79rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>{item.text}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Article 04 */}
          <section id="art-04" className="studio-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span className="font-mono" style={{ padding: '0.25rem 0.55rem', borderRadius: '8px', backgroundColor: 'var(--sig-rose-bg)', color: 'var(--sig-rose-text)', fontWeight: 700, fontSize: '0.8rem' }}>
                  04
                </span>
                <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                  Dismissal &amp; Account Restriction
                </h2>
              </div>
              <StatusPill tone="rose">Chapter Dismissal</StatusPill>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '0.85rem' }}>
              <div style={{ padding: '1rem', borderRadius: '12px', backgroundColor: 'var(--sig-rose-bg)', border: '1px solid var(--sig-rose-border)' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--sig-rose-text)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle size={14} /> Multiple Probations (2x Rule)
                </div>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-primary)', lineHeight: 1.55 }}>
                  Being placed on probation more than once results in automatic chapter dismissal, revocation of chapter credentials, and loss of graduation honors (subject to a 7-day restoration review window).
                </p>
              </div>
              <div style={{ padding: '1rem', borderRadius: '12px', backgroundColor: 'var(--sig-rose-bg)', border: '1px solid var(--sig-rose-border)' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--sig-rose-text)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ShieldCheck size={14} /> Major Honor Code Violations
                </div>
                <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-primary)', lineHeight: 1.55 }}>
                  Breaking major school rules, including academic dishonesty (cheating or plagiarism), violence, controlled substances on campus, or severe disciplinary infractions.
                </p>
              </div>
            </div>
          </section>

          {/* Article 05 */}
          <section id="art-05" className="studio-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span className="font-mono" style={{ padding: '0.25rem 0.55rem', borderRadius: '8px', backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)', fontWeight: 700, fontSize: '0.8rem' }}>
                  05
                </span>
                <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                  Executive Leadership Selection
                </h2>
              </div>
              <StatusPill tone="neutral">Officer Candidacy</StatusPill>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
              {[
                {
                  title: 'Good Standing Prerequisite',
                  text: 'No member on probation may be chosen for Leadership. Only members in continuous Good Standing are eligible.',
                },
                {
                  title: 'Interview & 1-Minute Speech',
                  text: 'Formal interview with the NHS Supervisor and outgoing board, followed by a 1-minute speech before the General Assembly.',
                },
                {
                  title: 'Quality Over Quantity',
                  text: 'Proven quality of initiatives, genuine community impact, execution integrity, and consistently high IB academic standing.',
                },
              ].map((item) => (
                <div key={item.title} className="studio-well" style={{ padding: '1rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: 4 }}>{item.title}</div>
                  <p style={{ margin: 0, fontSize: '0.79rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>{item.text}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Article 06 */}
          <section id="art-06" className="studio-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <span className="font-mono" style={{ padding: '0.25rem 0.55rem', borderRadius: '8px', backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)', fontWeight: 700, fontSize: '0.8rem' }}>
                  06
                </span>
                <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                  Digital Portal Governance &amp; Liability
                </h2>
              </div>
              <StatusPill tone="neutral">Account Accountability</StatusPill>
            </div>

            <p style={{ margin: '0 0 1rem', fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              By accessing, logging into, or using this platform, members and representatives accept the official Terms of Use and Privacy Policy. Whichever account performs an operation on this portal, the assigned account holder is held strictly accountable. Sharing passcodes is strictly prohibited.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
              <a
                href="/terms"
                className="studio-btn-primary"
                style={{ textDecoration: 'none' }}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    if (onNavigate) {
                      onNavigate('terms');
                    } else {
                      window.history.pushState({ tab: 'terms' }, '', '/terms');
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }
                  }
                }}
              >
                <FileText size={13} /> View Full Terms of Use
              </a>
              <a
                href="/privacy"
                className="studio-btn-secondary"
                style={{ textDecoration: 'none' }}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    if (onNavigate) {
                      onNavigate('privacy');
                    } else {
                      window.history.pushState({ tab: 'privacy' }, '', '/privacy');
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }
                  }
                }}
              >
                <Lock size={13} /> View Privacy Policy
              </a>
            </div>
          </section>

          {/* Article 07+: Executive Amendments & Custom Sections */}
          {hasCustomBylaws && (
            <section id="art-07" className="studio-card" style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.9rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border-subtle)' }}>
                <span className="font-mono" style={{ padding: '0.25rem 0.55rem', borderRadius: '8px', backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)', fontWeight: 700, fontSize: '0.8rem' }}>
                  07
                </span>
                <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                  Executive Amendments &amp; Active Bylaws
                </h2>
              </div>
              <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.86rem', lineHeight: 1.65, color: 'var(--text-secondary)' }}>
                {rules.custom_bylaws}
              </div>
            </section>
          )}

          {rules.custom_sections &&
            rules.custom_sections.length > 0 &&
            rules.custom_sections.map((sec, idx) => {
              const sectionNumber = String(6 + (hasCustomBylaws ? 1 : 0) + idx + 1).padStart(2, '0');
              return (
                <section id={`art-${sectionNumber}`} key={sec.id || idx} className="studio-card" style={{ padding: '1.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.9rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border-subtle)' }}>
                    <span className="font-mono" style={{ padding: '0.25rem 0.55rem', borderRadius: '8px', backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)', fontWeight: 700, fontSize: '0.8rem' }}>
                      {sectionNumber}
                    </span>
                    <h2 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 700 }}>
                      {sec.title}
                    </h2>
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.86rem', lineHeight: 1.65, color: 'var(--text-secondary)' }}>
                    {sec.content}
                  </div>
                </section>
              );
            })}
        </div>
      </div>
    </div>
  );
};
