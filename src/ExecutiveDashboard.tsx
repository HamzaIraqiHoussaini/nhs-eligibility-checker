import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  XCircle,
  Download,
  Copy,
  Check,
  Search,
  Award,
  RotateCcw,
} from 'lucide-react';
import type { BatchResult, StudentResult } from './parser';
import { CandidateDrawer } from './CandidateDrawer';
import { useDebounce } from './hooks/useDebounce';
import { MetricRing, SegmentedControl, StatusPill, StudioHeader } from './components/ui/StudioPrimitives';

interface ExecutiveDashboardProps {
  result: BatchResult;
  onReset: () => void;
}

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({ result, onReset }) => {
  const [copied, setCopied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebounce(searchQuery, 300);
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'eligible' | 'ineligible'>('all');
  const [sortKey, setSortKey] = useState<'name' | 'grade' | 'average' | 'status'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [selectedCandidate, setSelectedCandidate] = useState<StudentResult | null>(null);

  const eligibleCount = result.eligibleStudents.length;
  const ineligibleCount = result.ineligibleStudents.length;
  const totalCount = result.totalStudents;
  const passRate = totalCount > 0 ? Math.round((eligibleCount / totalCount) * 100) : 0;

  const filteredCandidates = useMemo(() => {
    return result.students.filter((student) => {
      if (debouncedSearchQuery.trim()) {
        const query = debouncedSearchQuery.toLowerCase();
        if (!student.studentName.toLowerCase().includes(query)) return false;
      }
      if (statusFilter === 'eligible' && !student.isEligible) return false;
      if (statusFilter === 'ineligible' && student.isEligible) return false;
      if (gradeFilter !== 'all' && student.gradeLevel.toString() !== gradeFilter) return false;
      return true;
    });
  }, [result.students, debouncedSearchQuery, statusFilter, gradeFilter]);

  const sortedCandidates = useMemo(() => {
    return [...filteredCandidates].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = a.studentName.localeCompare(b.studentName);
      else if (sortKey === 'grade') cmp = a.gradeLevel - b.gradeLevel;
      else if (sortKey === 'average') cmp = a.average - b.average;
      else if (sortKey === 'status') cmp = Number(b.isEligible) - Number(a.isEligible);
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filteredCandidates, sortKey, sortDir]);

  const handleSort = (key: 'name' | 'grade' | 'average' | 'status') => {
    if (sortKey === key) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const copyEligibleNames = () => {
    const names = result.eligibleStudents.map((s) => s.studentName).join('\n');
    navigator.clipboard.writeText(names).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  };

  const downloadCSV = () => {
    const headers = [
      'Candidate Name',
      'Grade Level',
      'Calculated GPA',
      'Conduct AE/BE Flag',
      'Grades <= 3 Flag',
      'NHS Status',
      'Course Grades',
      'Disqualification Reasons',
    ];
    const rows = result.students.map((s) => [
      s.studentName,
      s.gradeLevel > 0 ? `Grade ${s.gradeLevel}` : 'Not Specified',
      s.average.toFixed(2),
      s.hasAEorBE ? 'Flagged (AE/BE)' : 'Clean (EE/ME)',
      s.has3OrLower ? 'Flagged (<=3)' : 'Pass (All >= 4)',
      s.isEligible ? 'Eligible' : 'Ineligible',
      s.grades.join('; '),
      s.failReasons.join('; '),
    ]);

    const sanitizeCSVCell = (val: unknown): string => {
      const str = (val ?? '').toString();
      const safeStr = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safeStr.replace(/"/g, '""')}"`;
    };

    const csvContent = [headers, ...rows].map((row) => row.map(sanitizeCSVCell).join(',')).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `CAS_NHS_Audit_Semester_${result.semester}_Report.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="studio-enter">
      <StudioHeader
        eyebrow={`Semester ${result.semester} Cohort Audit · ${result.semester === 1 ? 'Grade 10+ Track' : 'Grade 9+ Track'}`}
        title="Batch Academic Eligibility Screener"
        subtitle="Audit extracted report cards against CAS NHS GPA, subject floor, and conduct requirements."
        actions={
          <>
            <button type="button" className="studio-btn-secondary" onClick={onReset}>
              <RotateCcw size={14} /> New Upload
            </button>
            <button type="button" className="studio-btn-secondary" onClick={copyEligibleNames}>
              {copied ? <Check size={14} style={{ color: 'var(--sig-emerald-text)' }} /> : <Copy size={14} />}
              {copied ? 'Copied' : `Copy Eligible (${eligibleCount})`}
            </button>
            <button type="button" className="studio-btn-primary" onClick={downloadCSV}>
              <Download size={14} /> Export CSV
            </button>
          </>
        }
      />

      {/* Bento Telemetry Summary Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div className="studio-card" style={{ padding: '1.15rem 1.25rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <MetricRing
            percent={passRate}
            size={68}
            strokeWidth={7}
            color="var(--sig-emerald)"
            centerLabel={`${passRate}%`}
          />
          <div>
            <div className="studio-label">Cohort Pass Rate</div>
            <div className="font-display tabular-nums" style={{ fontSize: '1.45rem', fontWeight: 700 }}>
              {eligibleCount} <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>of {totalCount}</span>
            </div>
          </div>
        </div>

        <div className="studio-card" style={{ padding: '1.15rem 1.25rem' }}>
          <div className="studio-label">Disqualified</div>
          <div className="font-display tabular-nums" style={{ fontSize: '1.85rem', fontWeight: 700, color: 'var(--sig-rose-text)', marginTop: 4 }}>
            {ineligibleCount}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>GPA, ≤ 3 floor, or conduct flag</div>
        </div>

        <div className="studio-card" style={{ padding: '1.15rem 1.25rem' }}>
          <div className="studio-label">Active Criteria</div>
          <div className="font-mono tabular-nums" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--accent-text)', marginTop: 6 }}>
            5.80 <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>(5.60 4-HL)</span>
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>All grades ≥ 4 · Clean EE/ME</div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div
        className="studio-card"
        style={{
          padding: '0.9rem 1rem',
          marginBottom: '1rem',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.65rem' }}>
          <SegmentedControl
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'all', label: 'All', count: totalCount },
              { value: 'eligible', label: 'Eligible', count: eligibleCount },
              { value: 'ineligible', label: 'Ineligible', count: ineligibleCount },
            ]}
          />
          <SegmentedControl
            value={gradeFilter}
            onChange={setGradeFilter}
            options={[
              { value: 'all', label: 'All Grades' },
              { value: '10', label: 'Gr 10' },
              { value: '11', label: 'Gr 11' },
              { value: '12', label: 'Gr 12' },
              { value: '9', label: 'Gr 9' },
            ]}
          />
        </div>

        <div style={{ position: 'relative', minWidth: '240px', flex: '0 1 280px' }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            className="studio-input"
            placeholder="Search candidate..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: '2.35rem', paddingTop: '0.45rem', paddingBottom: '0.45rem' }}
          />
        </div>
      </div>

      {/* Candidate Table */}
      <div className="studio-card" style={{ overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="studio-table">
            <thead>
              <tr>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('name')}>
                  Candidate {sortKey === 'name' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('grade')}>
                  Grade {sortKey === 'grade' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('average')}>
                  GPA {sortKey === 'average' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th>Conduct</th>
                <th>Floor</th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('status')}>
                  Standing {sortKey === 'status' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th style={{ textAlign: 'right' }}>Dossier</th>
              </tr>
            </thead>
            <tbody>
              {sortedCandidates.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
                    No candidates matched the current search or filter criteria.
                  </td>
                </tr>
              ) : (
                sortedCandidates.map((candidate, idx) => (
                  <tr
                    key={`${candidate.studentName}-${idx}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSelectedCandidate(candidate)}
                  >
                    <td>
                      <div style={{ fontWeight: 600 }}>{candidate.studentName}</div>
                      {candidate.failReasons.length > 0 && (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {candidate.failReasons.join(' • ')}
                        </div>
                      )}
                    </td>
                    <td>
                      <StatusPill tone="neutral" style={{ fontFamily: 'var(--font-mono)' }}>
                        {candidate.gradeLevel > 0 ? `Gr ${candidate.gradeLevel}` : '—'}
                      </StatusPill>
                    </td>
                    <td className="tabular-nums">
                      <span
                        className="font-mono"
                        style={{
                          fontWeight: 700,
                          color: candidate.average >= 5.8 ? 'var(--sig-emerald-text)' : 'var(--sig-rose-text)',
                        }}
                      >
                        {candidate.average.toFixed(2)}
                      </span>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginLeft: 4 }}>/ 7.00</span>
                    </td>
                    <td>
                      {candidate.hasAEorBE ? (
                        <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--sig-rose-text)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <XCircle size={14} /> AE/BE
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--sig-emerald-text)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <CheckCircle2 size={14} /> EE/ME
                        </span>
                      )}
                    </td>
                    <td>
                      <span style={{ fontSize: '0.78rem', fontWeight: 600, color: candidate.has3OrLower ? 'var(--sig-rose-text)' : 'var(--sig-emerald-text)' }}>
                        {candidate.has3OrLower ? 'Has ≤ 3' : 'All ≥ 4'}
                      </span>
                    </td>
                    <td>
                      <StatusPill tone={candidate.isEligible ? 'emerald' : 'rose'}>
                        {candidate.isEligible ? (
                          <>
                            <Award size={12} /> Eligible
                          </>
                        ) : (
                          <>
                            <XCircle size={12} /> Ineligible
                          </>
                        )}
                      </StatusPill>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="studio-btn-secondary"
                        style={{ fontSize: '0.76rem', padding: '0.35rem 0.72rem' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCandidate(candidate);
                        }}
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <CandidateDrawer
        candidate={selectedCandidate}
        semester={result.semester}
        onClose={() => setSelectedCandidate(null)}
      />
    </div>
  );
};
