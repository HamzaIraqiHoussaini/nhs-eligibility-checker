import React from 'react';
import { Award, ExternalLink } from 'lucide-react';
import type { ProjectProposal } from '../../types/nhs';
import { formatProposalContent } from '../../utils/proposalFormatter';

function renderTextWithLinks(text: string): React.ReactNode {
  if (!text) return null;
  const urlRegex = /(https?:\/\/[^\s)]+)/g;
  const parts = text.split(urlRegex);
  return parts.map((part, idx) => {
    if (/^https?:\/\/[^\s)]+$/.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          style={{
            color: 'var(--accent-text)',
            textDecoration: 'underline',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            wordBreak: 'break-all',
            fontWeight: 500,
          }}
        >
          {part} <ExternalLink size={12} />
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

interface FormattedProposalSectionsProps {
  project: Partial<ProjectProposal>;
  showInternalLogistics?: boolean;
}

export const FormattedProposalSections: React.FC<FormattedProposalSectionsProps> = ({
  project,
  showInternalLogistics = false,
}) => {
  const formatted = formatProposalContent(project);

  const labelStyle: React.CSSProperties = {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.68rem',
    fontWeight: 600,
    color: 'var(--text-muted)',
    textTransform: 'uppercase',
    letterSpacing: '0.07em',
    display: 'block',
    marginBottom: '0.45rem',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div>
        <span style={labelStyle}>Overview &amp; Background</span>
        <div
          style={{
            margin: 0,
            fontSize: '0.9rem',
            lineHeight: 1.65,
            color: 'var(--text-primary)',
            whiteSpace: 'pre-wrap',
          }}
        >
          {renderTextWithLinks(formatted.overview)}
        </div>
      </div>

      {formatted.objectives.length > 0 && (
        <div>
          <span style={labelStyle}>Objectives</span>
          <ul
            style={{
              margin: 0,
              paddingLeft: '1.25rem',
              fontSize: '0.88rem',
              lineHeight: 1.65,
              color: 'var(--text-primary)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.28rem',
            }}
          >
            {formatted.objectives.map((obj, i) => (
              <li key={i}>{renderTextWithLinks(obj)}</li>
            ))}
          </ul>
        </div>
      )}

      {formatted.eventDetails.length > 0 && (
        <div>
          <span style={labelStyle}>Event Details &amp; Execution Plan</span>
          <ol
            style={{
              margin: 0,
              paddingLeft: '1.25rem',
              fontSize: '0.88rem',
              lineHeight: 1.65,
              color: 'var(--text-primary)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
            }}
          >
            {formatted.eventDetails.map((det, i) => (
              <li key={i}>{renderTextWithLinks(det)}</li>
            ))}
          </ol>
        </div>
      )}

      {formatted.roles.length > 0 && (
        <div>
          <span style={labelStyle}>Volunteer &amp; Judge Roles</span>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '0.7rem',
            }}
          >
            {formatted.roles.map((r, i) => (
              <div key={i} className="studio-well" style={{ padding: '0.8rem 0.95rem' }}>
                <div
                  className="font-mono"
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    color: 'var(--accent-text)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    marginBottom: '0.25rem',
                  }}
                >
                  {r.label}
                </div>
                <div style={{ fontSize: '0.83rem', lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                  {renderTextWithLinks(r.description)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {formatted.rubric && formatted.rubric.criteria.length > 0 && (
        <div>
          <span style={labelStyle}>
            Judging &amp; Evaluation Rubric{formatted.rubric.totalPoints ? ` (${formatted.rubric.totalPoints})` : ''}
          </span>
          {formatted.rubric.note && (
            <p style={{ margin: '0 0 0.5rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              {formatted.rubric.note}
            </p>
          )}
          <div className="studio-well" style={{ overflowX: 'auto' }}>
            <table className="studio-table" style={{ fontSize: '0.78rem' }}>
              <thead>
                <tr>
                  <th style={{ width: '18%' }}>Criteria</th>
                  <th style={{ color: 'var(--sig-emerald-text)', width: '20.5%' }}>Excellent</th>
                  <th style={{ color: 'var(--accent-text)', width: '20.5%' }}>Good</th>
                  <th style={{ color: 'var(--sig-amber-text)', width: '20.5%' }}>Satisfactory</th>
                  <th style={{ color: 'var(--sig-rose-text)', width: '20.5%' }}>Needs Improvement</th>
                </tr>
              </thead>
              <tbody>
                {formatted.rubric.criteria.map((row, idx) => (
                  <tr key={idx} style={{ verticalAlign: 'top' }}>
                    <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      <div>{row.category}</div>
                      {row.points && (
                        <div className="font-mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {row.points}
                        </div>
                      )}
                    </td>
                    {[0, 1, 2, 3].map((tierIdx) => {
                      const tier = row.tiers[tierIdx];
                      return (
                        <td key={tierIdx} style={{ color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                          {tier ? (
                            <div>
                              <strong
                                className="font-mono"
                                style={{ color: 'var(--text-primary)', fontSize: '0.72rem', display: 'block', marginBottom: '0.15rem' }}
                              >
                                {tier.score} pts
                              </strong>
                              <span>{tier.description}</span>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showInternalLogistics && (
        <div>
          <span style={labelStyle}>Budget &amp; Anticipated Costs</span>
          <div className="studio-well" style={{ padding: '0.85rem 1.05rem' }}>
            {formatted.costs.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: '1.15rem', fontSize: '0.85rem', lineHeight: 1.6, color: 'var(--text-primary)' }}>
                {formatted.costs.map((c, i) => (
                  <li key={i} style={{ fontFamily: /\d+/.test(c) ? 'var(--font-mono)' : 'inherit' }}>
                    {c}
                  </li>
                ))}
              </ul>
            ) : (
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                No monetary costs expected.
              </span>
            )}
          </div>
        </div>
      )}

      {showInternalLogistics && formatted.needsFromSchool.length > 0 && (
        <div>
          <span style={labelStyle}>School Facilities &amp; Support Needed</span>
          <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.85rem', lineHeight: 1.6, color: 'var(--text-primary)' }}>
            {formatted.needsFromSchool.map((need, i) => (
              <li key={i}>{renderTextWithLinks(need)}</li>
            ))}
          </ul>
        </div>
      )}

      {formatted.awards && (
        <div>
          <span style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Award size={13} /> Recognition &amp; Awards
          </span>
          <div style={{ fontSize: '0.85rem', color: 'var(--text-primary)', lineHeight: 1.55 }}>
            {renderTextWithLinks(formatted.awards)}
          </div>
        </div>
      )}
    </div>
  );
};
