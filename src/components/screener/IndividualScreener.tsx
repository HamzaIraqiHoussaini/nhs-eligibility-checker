import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  UploadCloud,
  AlertTriangle,
  RotateCcw,
  Calculator,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  Award,
  ShieldCheck,
  FileText,
} from 'lucide-react';
import { parseFile, parseBatchFile, extractGradeLevel, type BatchResult } from '../../parser';
import { MetricRing, SegmentedControl, StatusPill, StudioHeader } from '../ui/StudioPrimitives';

export interface IndividualStudentData {
  studentName: string;
  gradeLevel: number;
  average: number;
  threshold: number;
  hlCount: number;
  hasAEorBE: boolean;
  has3OrLower: boolean;
  isEligible: boolean;
  grades: number[];
  failReasons: string[];
}

interface IndividualScreenerProps {
  canAuditBatch?: boolean;
  onBatchDetected?: (result: BatchResult) => void;
  initialFile?: File | null;
  onInitialFileConsumed?: () => void;
}

export const IndividualScreener: React.FC<IndividualScreenerProps> = ({
  canAuditBatch = false,
  onBatchDetected,
  initialFile,
  onInitialFileConsumed,
}) => {
  const [activeMode, setActiveMode] = useState<'upload' | 'calculator'>('upload');
  const [isParsing, setIsParsing] = useState(false);
  const [progressMessage, setProgressMessage] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IndividualStudentData | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [manualStudentName, setManualStudentName] = useState('');
  const [manualGradeLevel, setManualGradeLevel] = useState<number>(11);
  const [manualIs4HL, setManualIs4HL] = useState<boolean>(false);
  const [manualCourses, setManualCourses] = useState<
    { id: string; name: string; grade: number; isHL: boolean; isExcluded: boolean }[]
  >([
    { id: '1', name: 'English Literature', grade: 6, isHL: true, isExcluded: false },
    { id: '2', name: 'Mathematics', grade: 6, isHL: true, isExcluded: false },
    { id: '3', name: 'Science (Bio / Chem / Phys)', grade: 6, isHL: true, isExcluded: false },
    { id: '4', name: 'History / Individuals & Societies', grade: 6, isHL: false, isExcluded: false },
    { id: '5', name: 'French / Arabic / Spanish', grade: 6, isHL: false, isExcluded: false },
    { id: '6', name: 'Arts / Elective', grade: 6, isHL: false, isExcluded: false },
  ]);
  const [manualHasAEorBE, setManualHasAEorBE] = useState(false);

  const buildEvaluation = (params: {
    studentName: string;
    gradeLevel: number;
    grades: number[];
    average: number;
    hlCount: number;
    threshold: number;
    hasAEorBE: boolean;
    has3OrLower: boolean;
  }): IndividualStudentData => {
    const failReasons: string[] = [];
    if (params.average < params.threshold) {
      failReasons.push(
        `Average GPA of ${params.average.toFixed(2)} is below the required ${params.threshold.toFixed(2)} threshold.`
      );
    }
    if (params.hasAEorBE) {
      failReasons.push(
        'Report card contains an Approaching Expectations (AE) or Beginning Expectations (BE) mark.'
      );
    }
    if (params.has3OrLower) {
      failReasons.push('Report card contains a course grade of 3 or lower.');
    }

    const isEligible = params.average >= params.threshold && !params.hasAEorBE && !params.has3OrLower;

    return {
      ...params,
      isEligible,
      failReasons,
    };
  };

  const handleFileSelect = async (file: File) => {
    if (file.size > 25 * 1024 * 1024) {
      setError('File is too large (maximum allowed size is 25MB). Please upload a standard report card PDF or image.');
      return;
    }

    setActiveMode('upload');
    setIsParsing(true);
    setError(null);
    setResult(null);
    setProgressMessage('Reading CAS report card and extracting academic marks...');

    try {
      if (canAuditBatch && onBatchDetected && file.type === 'application/pdf') {
        setProgressMessage('Extracting document contents and checking chapter criteria...');
        const batchRes = await parseBatchFile(file, (_current, _total, status) => {
          setProgressMessage(status);
        });

        const totalStudentsFound = batchRes.students.length + batchRes.studentsSkipped;
        if (batchRes.students.length > 1 || totalStudentsFound > 1) {
          onBatchDetected(batchRes);
          return;
        }

        if (batchRes.students.length === 1) {
          const singleStudent = batchRes.students[0];
          const parsed = await parseFile(file);
          const gradeLevel = singleStudent.gradeLevel || extractGradeLevel(parsed.fullText) || 10;
          const hlMatches = parsed.fullText.match(/\bHL\b|Higher\s+Level/gi);
          const hlCount = hlMatches ? Math.floor(hlMatches.length / 2) : 0;
          const threshold = gradeLevel >= 11 && hlCount >= 4 ? 5.6 : 5.8;
          const average = singleStudent.average || parsed.average;

          setResult(
            buildEvaluation({
              studentName: singleStudent.studentName || parsed.studentName || 'Student Candidate',
              gradeLevel,
              average,
              threshold,
              hlCount,
              hasAEorBE: singleStudent.hasAEorBE,
              has3OrLower: singleStudent.has3OrLower,
              grades: singleStudent.grades?.length ? singleStudent.grades : parsed.grades,
            })
          );
          return;
        }
      }

      const parsed = await parseFile(file);

      if (parsed.error) {
        setError(parsed.error);
        return;
      }

      if (parsed.grades.length === 0) {
        setError('No academic grades were detected in this document. Please ensure you upload an official Casablanca American School semester report card.');
        return;
      }

      const gradeLevel = extractGradeLevel(parsed.fullText) || 10;
      const hlMatches = parsed.fullText.match(/\bHL\b|Higher\s+Level/gi);
      const hlCount = hlMatches ? Math.floor(hlMatches.length / 2) : 0;
      const threshold = gradeLevel >= 11 && hlCount >= 4 ? 5.6 : 5.8;

      setResult(
        buildEvaluation({
          studentName: parsed.studentName || 'Student Candidate',
          gradeLevel,
          average: parsed.average,
          threshold,
          hlCount,
          hasAEorBE: parsed.hasAEorBE,
          has3OrLower: parsed.has3OrLower,
          grades: parsed.grades,
        })
      );
    } catch (err) {
      console.error('Individual report card parse error:', err);
      setError('Failed to process report card. Please ensure the file is an authentic PDF format.');
    } finally {
      setIsParsing(false);
      setProgressMessage('');
    }
  };

  useEffect(() => {
    if (initialFile) {
      handleFileSelect(initialFile);
      if (onInitialFileConsumed) {
        onInitialFileConsumed();
      }
    }
  }, [initialFile]);

  const computeManualEvaluation = (): IndividualStudentData | null => {
    const eligibleCourses = manualCourses.filter((c) => {
      if (manualGradeLevel === 10 && c.isExcluded) return false;
      return true;
    });

    if (eligibleCourses.length === 0) return null;

    const total = eligibleCourses.reduce((sum, c) => sum + Number(c.grade), 0);
    const average = total / eligibleCourses.length;
    const threshold = manualGradeLevel >= 11 && manualIs4HL ? 5.6 : 5.8;
    const has3OrLower = eligibleCourses.some((c) => Number(c.grade) <= 3);

    return buildEvaluation({
      studentName: manualStudentName.trim() || 'Student Candidate',
      gradeLevel: manualGradeLevel,
      average,
      threshold,
      hlCount: manualIs4HL ? 4 : 3,
      hasAEorBE: manualHasAEorBE,
      has3OrLower,
      grades: eligibleCourses.map((c) => Number(c.grade)),
    });
  };

  const liveManualPreview = useMemo(
    () => computeManualEvaluation(),
    [manualCourses, manualGradeLevel, manualIs4HL, manualHasAEorBE, manualStudentName]
  );

  const activeDossier: IndividualStudentData | null =
    activeMode === 'upload' ? result : liveManualPreview;

  const addCourse = () => {
    setManualCourses([
      ...manualCourses,
      {
        id: Date.now().toString(),
        name: 'Elective Subject',
        grade: 6,
        isHL: false,
        isExcluded: false,
      },
    ]);
  };

  const removeCourse = (id: string) => {
    if (manualCourses.length <= 1) return;
    setManualCourses(manualCourses.filter((c) => c.id !== id));
  };

  const activeSum = activeDossier
    ? activeDossier.grades.reduce((acc, g) => acc + Number(g), 0)
    : 0;

  return (
    <div className="studio-enter">
      <StudioHeader
        eyebrow="Academic Eligibility"
        title="Academic Eligibility Screener"
        subtitle={
          canAuditBatch
            ? 'Scan a single student report card, drop a multi-student batch PDF for cohort auditing, or run live manual calculations.'
            : 'Scan your official CAS semester report card PDF/image or test your grades with the live IB calculator.'
        }
        actions={
          <SegmentedControl
            value={activeMode}
            onChange={(m) => {
              setActiveMode(m);
              setError(null);
            }}
            options={[
              { value: 'upload', label: 'Report Card Scanner', icon: <UploadCloud size={14} /> },
              { value: 'calculator', label: 'Interactive Calculator', icon: <Calculator size={14} /> },
            ]}
          />
        }
      />

      {error && (
        <div
          style={{
            padding: '0.85rem 1.05rem',
            backgroundColor: 'var(--sig-rose-bg)',
            border: '1px solid var(--sig-rose-border)',
            borderRadius: '14px',
            color: 'var(--sig-rose-text)',
            fontSize: '0.84rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.55rem',
          }}
        >
          <AlertTriangle size={16} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))',
          gap: '1.5rem',
          alignItems: 'start',
        }}
      >
        {/* LEFT LAB STAGE */}
        <div>
          {activeMode === 'upload' ? (
            <div className="studio-card" style={{ padding: '1.5rem', overflow: 'hidden' }}>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0]);
                }}
                onClick={() => !isParsing && fileInputRef.current?.click()}
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  margin: '-1.5rem -1.5rem 0',
                  padding: '2.75rem 1.5rem',
                  borderBottom: '1.5px dashed',
                  borderColor: isDragOver ? 'var(--accent)' : 'var(--border-strong)',
                  backgroundColor: isDragOver ? 'var(--accent-soft)' : 'var(--bg-well)',
                  textAlign: 'center',
                  cursor: isParsing ? 'wait' : 'pointer',
                  transition: 'all 0.16s ease',
                }}
              >
                {isParsing && <div className="cas-scan-beam" aria-hidden="true" />}

                <h2
                  className="font-display"
                  style={{
                    margin: '0 0 0.5rem',
                    fontSize: '1.25rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.55rem',
                    color: 'var(--text-primary)',
                  }}
                >
                  {isParsing ? (
                    <span className="spinner" style={{ width: 20, height: 20 }} />
                  ) : (
                    <UploadCloud size={21} style={{ color: 'var(--accent-text)', flexShrink: 0 }} />
                  )}
                  <span>{isParsing ? 'Analyzing Report Card...' : 'Drop CAS Report Card Here'}</span>
                </h2>
                <p style={{ margin: '0 auto 1.25rem', fontSize: '0.88rem', color: 'var(--text-secondary)', maxWidth: '42ch', lineHeight: 1.55 }}>
                  {isParsing
                    ? progressMessage
                    : canAuditBatch
                    ? 'Supports single-student PDFs, screenshots, or multi-student executive batch PDFs (max 25MB).'
                    : 'Supports official CAS semester PDF report cards or crisp screenshots (max 25MB).'}
                </p>

                {!isParsing && (
                  <button type="button" className="studio-btn-primary">
                    <FileText size={15} /> Select File
                  </button>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    if (e.target.files?.[0]) handleFileSelect(e.target.files[0]);
                  }}
                />
              </div>

              {/* Scanning Spec Strip (Flat Hairline Columns) */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: '1rem',
                  marginTop: '1.25rem',
                }}
              >
                {[
                  { label: 'Client-Side OCR', desc: 'Files stay inside your browser session' },
                  { label: '4-HL Recognition', desc: 'Automatically lowers cutoff to 5.60' },
                  { label: 'Floor Detection', desc: 'Flags any grade ≤ 3 or AE/BE mark' },
                ].map((spec) => (
                  <div key={spec.label} style={{ paddingTop: '0.15rem' }}>
                    <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary)' }}>{spec.label}</div>
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: 3, lineHeight: 1.45 }}>{spec.desc}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="studio-card" style={{ padding: '1.5rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '0.75rem', alignItems: 'end', marginBottom: '1rem' }}>
                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.35rem' }}>
                    Candidate Name (Optional)
                  </label>
                  <input
                    type="text"
                    className="studio-input"
                    placeholder="e.g. Amina Benali"
                    value={manualStudentName}
                    onChange={(e) => setManualStudentName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.35rem' }}>
                    Grade
                  </label>
                  <div className="studio-segmented" style={{ padding: '0.2rem' }}>
                    {[10, 11, 12].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => {
                          setManualGradeLevel(g);
                          if (g === 10) setManualIs4HL(false);
                        }}
                        className={`studio-segmented-btn ${manualGradeLevel === g ? 'active' : ''}`}
                        style={{ padding: '0.35rem 0.7rem', fontSize: '0.78rem' }}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Track Flags */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '1.15rem' }}>
                <button
                  type="button"
                  onClick={() => manualGradeLevel >= 11 && setManualIs4HL((p) => !p)}
                  disabled={manualGradeLevel < 11}
                  style={{
                    padding: '0.45rem 0.8rem',
                    borderRadius: '10px',
                    border: '1px solid',
                    borderColor: manualIs4HL ? 'var(--accent-border)' : 'var(--border-subtle)',
                    backgroundColor: manualIs4HL ? 'var(--accent-soft)' : 'var(--bg-well)',
                    color: manualIs4HL ? 'var(--accent-text)' : 'var(--text-secondary)',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: manualGradeLevel >= 11 ? 'pointer' : 'not-allowed',
                    opacity: manualGradeLevel < 11 ? 0.45 : 1,
                  }}
                >
                  4 IB HL Courses (5.60 Cutoff)
                </button>

                <button
                  type="button"
                  onClick={() => setManualHasAEorBE((p) => !p)}
                  style={{
                    padding: '0.45rem 0.8rem',
                    borderRadius: '10px',
                    border: '1px solid',
                    borderColor: manualHasAEorBE ? 'var(--sig-rose-border)' : 'var(--border-subtle)',
                    backgroundColor: manualHasAEorBE ? 'var(--sig-rose-bg)' : 'var(--bg-well)',
                    color: manualHasAEorBE ? 'var(--sig-rose-text)' : 'var(--text-secondary)',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {manualHasAEorBE ? 'AE/BE Conduct Flagged' : 'Clean Conduct (EE/ME)'}
                </button>
              </div>

              {/* Course Matrix */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginBottom: '1rem' }}>
                {manualCourses.map((course, idx) => {
                  const excluded = manualGradeLevel === 10 && course.isExcluded;
                  return (
                    <div
                      key={course.id}
                      className="studio-well"
                      style={{
                        padding: '0.75rem 0.9rem',
                        opacity: excluded ? 0.5 : 1,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.55rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <input
                          type="text"
                          value={course.name}
                          onChange={(e) => {
                            const updated = [...manualCourses];
                            updated[idx].name = e.target.value;
                            setManualCourses(updated);
                          }}
                          style={{
                            flex: 1,
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-primary)',
                            fontSize: '0.86rem',
                            fontWeight: 600,
                            outline: 'none',
                          }}
                        />

                        {manualGradeLevel === 10 && (
                          <button
                            type="button"
                            onClick={() => {
                              const updated = [...manualCourses];
                              updated[idx].isExcluded = !updated[idx].isExcluded;
                              setManualCourses(updated);
                            }}
                            className="studio-btn-ghost"
                            style={{ fontSize: '0.72rem', padding: '0.2rem 0.5rem' }}
                          >
                            {course.isExcluded ? 'Excluded' : 'PE/DT Exclude'}
                          </button>
                        )}

                        {manualCourses.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeCourse(course.id)}
                            className="studio-btn-ghost"
                            style={{ padding: '0.25rem', color: 'var(--sig-rose-text)' }}
                            title="Remove subject"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>

                      {/* Tactile 1-7 Pill Strip */}
                      <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                        {[1, 2, 3, 4, 5, 6, 7].map((val) => {
                          const active = course.grade === val;
                          const isFail = val <= 3;
                          return (
                            <button
                              key={val}
                              type="button"
                              onClick={() => {
                                const updated = [...manualCourses];
                                updated[idx].grade = val;
                                setManualCourses(updated);
                              }}
                              className="font-mono tabular-nums"
                              style={{
                                flex: 1,
                                minWidth: 32,
                                padding: '0.34rem 0',
                                borderRadius: '8px',
                                border: '1px solid',
                                borderColor: active
                                  ? isFail
                                    ? 'var(--sig-rose-border)'
                                    : 'var(--accent-border)'
                                  : 'var(--border-subtle)',
                                backgroundColor: active
                                  ? isFail
                                    ? 'var(--sig-rose)'
                                    : 'var(--accent)'
                                  : 'var(--bg-surface)',
                                color: active ? '#ffffff' : isFail ? 'var(--sig-rose-text)' : 'var(--text-secondary)',
                                fontSize: '0.8rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                transition: 'all 0.12s ease',
                              }}
                            >
                              {val}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <button type="button" className="studio-btn-secondary w-full" onClick={addCourse}>
                <Plus size={14} /> Add Subject
              </button>
            </div>
          )}
        </div>

        {/* RIGHT STICKY LIVE VERDICT PANEL */}
        <div className="studio-card" style={{ padding: '1.5rem', position: 'sticky', top: '82px' }}>
          {activeDossier ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div>
                  <h2 className="font-display" style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700 }}>
                    {activeDossier.studentName}
                  </h2>
                  <div className="font-mono" style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 4 }}>
                    Grade {activeDossier.gradeLevel} · {activeDossier.hlCount >= 4 && activeDossier.gradeLevel >= 11 ? '4 HL (5.60)' : 'Standard (5.80)'}
                  </div>
                </div>
                <StatusPill tone={activeDossier.isEligible ? 'emerald' : 'rose'} dot>
                  {activeDossier.isEligible ? 'Eligible for Induction' : 'Ineligible'}
                </StatusPill>
              </div>

              <div
                style={{
                  padding: '1.1rem 0',
                  borderTop: '1px solid var(--border-subtle)',
                  borderBottom: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1.25rem',
                  flexWrap: 'wrap',
                }}
              >
                <MetricRing
                  percent={Math.min(100, Math.max(0, (activeDossier.average / 7) * 100))}
                  size={108}
                  strokeWidth={9}
                  color={activeDossier.isEligible ? 'var(--sig-emerald)' : 'var(--sig-rose)'}
                  centerLabel={activeDossier.average.toFixed(2)}
                  centerSublabel={`≥ ${activeDossier.threshold.toFixed(2)}`}
                />
                <div style={{ flex: 1, minWidth: 160 }}>
                  <div className="studio-label">Calculated GPA</div>
                  <div className="font-display tabular-nums" style={{ fontSize: '1.45rem', fontWeight: 700, marginTop: 2 }}>
                    {activeSum} / {activeDossier.grades.length} courses
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                    {activeDossier.isEligible
                      ? 'Meets all academic, floor, and conduct standards.'
                      : activeDossier.failReasons[0] || 'Review flagged criteria below.'}
                  </div>
                </div>
              </div>

              {/* 3-Point Breakdown */}
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {[
                  {
                    label: `GPA Threshold (≥ ${activeDossier.threshold.toFixed(2)})`,
                    val: activeDossier.average.toFixed(2),
                    ok: activeDossier.average >= activeDossier.threshold,
                  },
                  {
                    label: 'Minimum Subject Floor (All ≥ 4)',
                    val: activeDossier.has3OrLower ? 'Grade ≤ 3 Detected' : 'Pass',
                    ok: !activeDossier.has3OrLower,
                  },
                  {
                    label: 'Conduct & Effort Standing',
                    val: activeDossier.hasAEorBE ? 'AE/BE Flagged' : 'Clean (EE/ME)',
                    ok: !activeDossier.hasAEorBE,
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    style={{
                      padding: '0.78rem 0',
                      borderBottom: '1px solid var(--border-subtle)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.75rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {row.ok ? (
                        <CheckCircle2 size={16} style={{ color: 'var(--sig-emerald-text)' }} />
                      ) : (
                        <XCircle size={16} style={{ color: 'var(--sig-rose-text)' }} />
                      )}
                      <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>{row.label}</span>
                    </div>
                    <span
                      className="font-mono"
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        color: row.ok ? 'var(--sig-emerald-text)' : 'var(--sig-rose-text)',
                      }}
                    >
                      {row.val}
                    </span>
                  </div>
                ))}
              </div>

              {activeMode === 'upload' && result && (
                <button
                  type="button"
                  className="studio-btn-secondary w-full"
                  onClick={() => {
                    setResult(null);
                    setError(null);
                  }}
                >
                  <RotateCcw size={14} /> Scan Another Report Card
                </button>
              )}
            </div>
          ) : (
            <div style={{ padding: '2.25rem 0.75rem', textAlign: 'center' }}>
              <h3
                className="font-display"
                style={{
                  margin: '0 0 0.55rem',
                  fontSize: '1.15rem',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  color: 'var(--text-primary)',
                }}
              >
                <span style={{ color: 'var(--accent-text)', display: 'inline-flex' }}>
                  {canAuditBatch ? <ShieldCheck size={20} /> : <Award size={20} />}
                </span>
                <span>Ready for Verification</span>
              </h3>
              <p style={{ margin: '0 auto', fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.55, maxWidth: '38ch' }}>
                Upload a CAS semester report card on the left or switch to the Interactive Calculator to compute live IB GPA standing.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
