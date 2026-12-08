import React, { useEffect } from 'react';
import { CheckCircle2, XCircle, X, Award, AlertTriangle } from 'lucide-react';
import type { StudentResult } from './parser';
import { MetricRing, StatusPill } from './components/ui/StudioPrimitives';

interface CandidateDrawerProps {
  candidate: StudentResult | null;
  semester: 1 | 2;
  onClose: () => void;
}

export const CandidateDrawer: React.FC<CandidateDrawerProps> = ({ candidate, semester, onClose }) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!candidate) return null;

  const minGrade = semester === 1 ? 10 : 9;
  const gradeEligible = candidate.gradeLevel === 0 || candidate.gradeLevel >= minGrade;

  return (
    <div className="studio-sheet-backdrop" onClick={onClose}>
      <div className="studio-sheet" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            padding: '1.35rem 1.5rem',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '1rem',
          }}
        >
          <div>
            <span className="studio-eyebrow">Candidate Telemetry</span>
            <h2 className="font-display" style={{ margin: '0.2rem 0 0', fontSize: '1.45rem', fontWeight: 700 }}>
              {candidate.studentName}
            </h2>
            <div className="font-mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>
              {candidate.gradeLevel > 0 ? `Grade ${candidate.gradeLevel}` : 'Grade Unspecified'} · Semester {semester}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dossier"
            className="studio-btn-ghost"
            style={{ padding: '0.35rem' }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '1.35rem 1.5rem', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Verdict Hero */}
          <div
            className="studio-well"
            style={{
              padding: '1.1rem',
              borderColor: candidate.isEligible ? 'var(--sig-emerald-border)' : 'var(--sig-rose-border)',
              backgroundColor: candidate.isEligible ? 'var(--sig-emerald-bg)' : 'var(--sig-rose-bg)',
              display: 'flex',
              alignItems: 'center',
              gap: '1rem',
            }}
          >
            <MetricRing
              percent={Math.min(100, Math.max(0, (candidate.average / 7) * 100))}
              size={76}
              strokeWidth={7}
              color={candidate.isEligible ? 'var(--sig-emerald)' : 'var(--sig-rose)'}
              centerLabel={candidate.average.toFixed(2)}
            />
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, color: candidate.isEligible ? 'var(--sig-emerald-text)' : 'var(--sig-rose-text)', fontSize: '0.96rem' }}>
                {candidate.isEligible ? <Award size={18} /> : <AlertTriangle size={18} />}
                {candidate.isEligible ? 'Eligible for NHS Induction' : 'Ineligible for NHS Induction'}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>
                {candidate.isEligible
                  ? 'Candidate satisfies all academic, conduct, and grade-level prerequisites.'
                  : candidate.failReasons.join(' • ') || 'Did not meet all required standards.'}
              </div>
            </div>
          </div>

          {/* 4-Point Criteria Checklist */}
          <section>
            <div className="studio-label" style={{ marginBottom: '0.6rem' }}>Eligibility Criteria</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {[
                {
                  title: 'Academic Average Threshold (≥ 5.80)',
                  desc: `Calculated average: ${candidate.average.toFixed(2)} / 7.00`,
                  ok: candidate.average >= 5.8,
                },
                {
                  title: 'Behavioral & Conduct Standing',
                  desc: candidate.hasAEorBE ? 'Flagged: AE or BE detected' : 'Clear: EE/ME only',
                  ok: !candidate.hasAEorBE,
                },
                {
                  title: 'No Grades ≤ 3 (Course Floor)',
                  desc: candidate.has3OrLower ? 'Flagged: Grade ≤ 3 found' : 'Clear: All subjects ≥ 4',
                  ok: !candidate.has3OrLower,
                },
                {
                  title: `Grade Level Standing (${minGrade}+ Required)`,
                  desc: gradeEligible ? `Grade ${candidate.gradeLevel || 'N/A'} qualifies` : `Grade ${candidate.gradeLevel} below Semester ${semester} minimum`,
                  ok: gradeEligible,
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="studio-well"
                  style={{
                    padding: '0.75rem 0.9rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>{item.title}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 2 }}>{item.desc}</div>
                  </div>
                  {item.ok ? (
                    <CheckCircle2 size={17} style={{ color: 'var(--sig-emerald-text)', flexShrink: 0 }} />
                  ) : (
                    <XCircle size={17} style={{ color: 'var(--sig-rose-text)', flexShrink: 0 }} />
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Course Grades */}
          <section>
            <div className="studio-label" style={{ marginBottom: '0.6rem' }}>Extracted Subject Grades</div>
            {candidate.grades.length > 0 ? (
              <div className="studio-well" style={{ overflow: 'hidden' }}>
                <table className="studio-table">
                  <thead>
                    <tr>
                      <th>Subject</th>
                      <th style={{ textAlign: 'right' }}>Grade</th>
                      <th style={{ textAlign: 'right' }}>Band</th>
                    </tr>
                  </thead>
                  <tbody>
                    {candidate.grades.map((grade, idx) => (
                      <tr key={idx}>
                        <td>Course #{idx + 1}</td>
                        <td
                          className="font-mono tabular-nums"
                          style={{
                            textAlign: 'right',
                            fontWeight: 700,
                            color: grade <= 3 ? 'var(--sig-rose-text)' : 'var(--text-primary)',
                          }}
                        >
                          {grade}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <StatusPill tone={grade >= 6 ? 'emerald' : grade >= 4 ? 'cobalt' : 'rose'}>
                            {grade === 7
                              ? 'Extraordinary'
                              : grade === 6
                              ? 'Proficient'
                              : grade === 5
                              ? 'Approaching'
                              : grade === 4
                              ? 'Meets'
                              : 'Below Floor'}
                          </StatusPill>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="studio-well" style={{ padding: '1rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                No numeric grades recorded.
              </div>
            )}
          </section>
        </div>

        <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border-subtle)', textAlign: 'right' }}>
          <button type="button" className="studio-btn-secondary" onClick={onClose}>
            Close Sheet
          </button>
        </div>
      </div>
    </div>
  );
};
