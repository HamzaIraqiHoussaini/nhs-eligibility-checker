import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useConfirm } from '../../context/ConfirmContext';
import type { Semester, ProjectProposal } from '../../types/nhs';
import { Plus, Check, Calendar, BarChart3, X, FolderArchive, ArrowRight, Award, AlertTriangle, ShieldAlert, ShieldCheck, CheckCircle2, RotateCw, Trash2 } from 'lucide-react';
import { fetchManualParticipationLedger } from '../../lib/manualParticipationHelper';
import { StatusPill, EmptyCanvas } from '../ui/StudioPrimitives';

interface SemesterStats {
  projectsCompleted: number;
  totalProjects: number;
  totalVolunteers: number;
  totalReimbursed: number;
  proposals: ProjectProposal[];
}

function calculateDays(start: string, end: string): number {
  if (!start || !end) return 0;
  const s = new Date(start);
  const e = new Date(end);
  const diffTime = e.getTime() - s.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  return diffDays > 0 ? diffDays : 0;
}

export const SemesterSettings: React.FC = () => {
  const { confirm, alert } = useConfirm();
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [loading, setLoading] = useState(true);

  // Define New Semester State
  const [showModal, setShowModal] = useState(false);
  const [startYearInput, setStartYearInput] = useState('2026');
  const [selectedSemNum, setSelectedSemNum] = useState<1 | 2>(1);
  const [startDate, setStartDate] = useState('2026-09-01');
  const [endDate, setEndDate] = useState('2027-01-22');
  const [isActive, setIsActive] = useState(true);

  // Derived academic year: e.g. typing 2026 -> 2026-2027
  const parsedStartYear = parseInt(startYearInput.trim(), 10);
  const computedAcademicYear = !isNaN(parsedStartYear) && parsedStartYear > 1900
    ? `${parsedStartYear}-${parsedStartYear + 1}`
    : startYearInput.trim();

  // Past Semester Stats State
  const [selectedStatsSemester, setSelectedStatsSemester] = useState<Semester | null>(null);
  const [semesterStats, setSemesterStats] = useState<SemesterStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  // Purge receipts state
  const [purging, setPurging] = useState(false);
  const [purgeSuccess, setPurgeSuccess] = useState(false);

  // Semester Rollover & Transition State
  const [transitionModalOpen, setTransitionModalOpen] = useState(false);
  const [transitionConcludingSem, setTransitionConcludingSem] = useState<Semester | null>(null);
  const [transitionTargetSem, setTransitionTargetSem] = useState<Semester | null>(null);
  const [transitionPreviewLoading, setTransitionPreviewLoading] = useState(false);
  const [transitionPreviewData, setTransitionPreviewData] = useState<any | null>(null);
  const [executingTransition, setExecutingTransition] = useState(false);

  const loadSemesters = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('semesters')
        .select('*')
        .order('start_date', { ascending: false });
      if (error) throw error;
      setSemesters((data as Semester[]) || []);
    } catch (err) {
      console.error('Failed to load semesters:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSemesters();
  }, []);

  const derivedTitle = `Semester ${selectedSemNum} (${computedAcademicYear || startYearInput})`;
  const estDays = calculateDays(startDate, endDate);

  const activeSemester = semesters.find((s) => s.is_active);
  const pastSemesters = semesters.filter((s) => !s.is_active);

  const handleCreateSemester = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate) return;

    const targetYear = computedAcademicYear || startYearInput;

    // Check for existing duplicate semester
    const existingDuplicate = semesters.find(
      (s) =>
        (s.academic_year === targetYear && s.semester_number === selectedSemNum) ||
        s.name.trim().toLowerCase() === derivedTitle.trim().toLowerCase()
    );

    if (existingDuplicate) {
      await alert({
        title: 'Duplicate Semester Prohibited',
        message: `A record for "${derivedTitle}" already exists (${existingDuplicate.is_active ? 'Active' : 'Concluded'}). You cannot create duplicate semesters for the same academic cycle.`,
        variant: 'warning',
      });
      return;
    }

    try {
      if (isActive) {
        await supabase.from('semesters').update({ is_active: false }).neq('id', '00000000-0000-0000-0000-000000000000');
      }

      const { error } = await supabase.from('semesters').insert({
        name: derivedTitle,
        start_date: startDate,
        end_date: endDate,
        is_active: isActive,
        academic_year: targetYear,
        semester_number: selectedSemNum,
      });

      if (error) throw error;

      setShowModal(false);
      await loadSemesters();
    } catch (err: any) {
      await alert({
        title: 'Failed to Create Semester',
        message: err.message || 'An error occurred while creating the semester.',
        variant: 'danger',
      });
    }
  };

  const handleRequestTransition = async (concludedSem: Semester, targetSem: Semester) => {
    setTransitionConcludingSem(concludedSem);
    setTransitionTargetSem(targetSem);
    setTransitionModalOpen(true);
    setTransitionPreviewLoading(true);
    setTransitionPreviewData(null);
    try {
      const [{ data, error }, ledgerData, { data: rulesData }] = await Promise.all([
        supabase.rpc('preview_semester_rollover', {
          p_concluded_semester_id: concludedSem.id,
          p_target_semester_id: targetSem.id,
        }),
        fetchManualParticipationLedger(),
        supabase.from('chapter_rules').select('*').eq('id', 'current').maybeSingle(),
      ]);
      if (error) throw error;

      const reqLed = Number(rulesData?.required_projects_led ?? 1);
      const noLedReq = Boolean(rulesData?.no_projects_led_required);
      const reqVol = Number(rulesData?.required_volunteering ?? 2);
      const noVolReq = Boolean(rulesData?.no_volunteering_required);

      if (data && Array.isArray(data.members)) {
        const enrichedMembers = data.members.map((m: any) => {
          const emailLower = (m.email || '').toLowerCase().trim();
          const manualLedCount = ledgerData.entries.filter(
            (e) =>
              e.type === 'led' &&
              ((e.user_id && e.user_id === m.id) || (e.user_email && e.user_email.toLowerCase().trim() === emailLower)) &&
              (!e.semester_id || e.semester_id === concludedSem.id)
          ).length;
          const manualVolCount = ledgerData.entries.filter(
            (e) =>
              e.type === 'volunteered' &&
              ((e.user_id && e.user_id === m.id) || (e.user_email && e.user_email.toLowerCase().trim() === emailLower)) &&
              (!e.semester_id || e.semester_id === concludedSem.id)
          ).length;
          const adj = ledgerData.adjustments.find(
            (a) =>
              ((a.user_id && a.user_id === m.id) || (a.user_email && a.user_email.toLowerCase().trim() === emailLower)) &&
              (!a.semester_id || a.semester_id === concludedSem.id)
          );

          const effectiveLed = Math.max(0, Number(m.led_count || 0) + manualLedCount + Number(adj?.led_adjustment || 0));
          const effectiveVol = Math.max(0, Number(m.vol_count || 0) + manualVolCount + Number(adj?.vol_adjustment || 0));
          const meetsQuota = (noLedReq || effectiveLed >= reqLed) && (noVolReq || effectiveVol >= reqVol);

          let nextActionType = m.action_type;
          if (meetsQuota && (m.action_type === 'probation' || m.action_type === 'dismissal')) {
            nextActionType = 'pass';
          } else if (meetsQuota && m.action_type === 'graduate_with_probation') {
            nextActionType = 'graduate';
          }

          return {
            ...m,
            led_count: effectiveLed,
            vol_count: effectiveVol,
            action_type: nextActionType,
          };
        });
        setTransitionPreviewData({
          ...data,
          members: enrichedMembers,
        });
      } else {
        setTransitionPreviewData(data);
      }
    } catch (err: any) {
      console.error('Failed to preview rollover:', err);
      await alert({
        title: 'Preview Failed',
        message: err.message || 'Could not load rollover preview.',
        variant: 'danger',
      });
    } finally {
      setTransitionPreviewLoading(false);
    }
  };

  const handleExecuteTransition = async () => {
    if (!transitionConcludingSem || !transitionTargetSem) return;
    setExecutingTransition(true);
    try {
      const { data, error } = await supabase.rpc('execute_semester_rollover', {
        p_concluded_semester_id: transitionConcludingSem.id,
        p_target_semester_id: transitionTargetSem.id,
      });
      if (error) throw error;

      setTransitionModalOpen(false);
      await loadSemesters();
      await alert({
        title: 'Semester Transition & Rollover Complete',
        message: `Successfully concluded ${transitionConcludingSem.name} and activated ${transitionTargetSem.name}!\n\n• ${data.passed || 0} members met participation quotas\n• ${data.probated || 0} placed on probation for quota deficits\n• ${data.dismissed || 0} dismissed for repeat deficits\n• ${data.graduated || 0} Grade 12 seniors graduated with honors${data.promoted ? `\n• ${data.promoted} members advanced to the next grade level` : ''}`,
        variant: 'success',
      });
    } catch (err: any) {
      console.error('Failed to execute rollover:', err);
      await alert({
        title: 'Rollover Execution Failed',
        message: err.message || 'Failed to complete semester transition.',
        variant: 'danger',
      });
    } finally {
      setExecutingTransition(false);
    }
  };

  const handleDirectSwitchWithoutRollover = async () => {
    if (!transitionTargetSem) return;
    try {
      await supabase.from('semesters').update({ is_active: false }).neq('id', transitionTargetSem.id);
      await supabase.from('semesters').update({ is_active: true }).eq('id', transitionTargetSem.id);
      setTransitionModalOpen(false);
      await loadSemesters();
    } catch (err) {
      console.error('Failed direct semester switch:', err);
    }
  };

  const handleSetActive = async (semesterId: string) => {
    const targetSem = semesters.find((s) => s.id === semesterId);
    if (!targetSem) return;

    if (activeSemester && activeSemester.id !== semesterId) {
      // If an active semester exists, trigger the transition and rollover audit review
      await handleRequestTransition(activeSemester, targetSem);
    } else {
      try {
        await supabase.from('semesters').update({ is_active: false }).neq('id', semesterId);
        await supabase.from('semesters').update({ is_active: true }).eq('id', semesterId);
        await loadSemesters();
      } catch (err) {
        console.error('Failed setting active semester:', err);
      }
    }
  };

  const handleDeleteSemester = async (sem: Semester) => {
    if (sem.is_active) {
      await alert({
        title: 'Active Semester Protected',
        message: 'The currently active semester cannot be deleted. Please activate another semester before removing this term.',
        variant: 'warning',
      });
      return;
    }

    const confirmed = await confirm({
      title: 'Delete Concluded Semester',
      message: `Are you sure you want to permanently delete "${sem.name}" from historical records? Any associated records may be impacted.`,
      confirmText: 'Delete Record',
      variant: 'danger',
    });
    if (!confirmed) return;

    try {
      const { error } = await supabase.from('semesters').delete().eq('id', sem.id);
      if (error) throw error;
      await alert({
        title: 'Semester Removed',
        message: `"${sem.name}" has been permanently removed from historical records.`,
        variant: 'success',
      });
      await loadSemesters();
    } catch (err: any) {
      await alert({
        title: 'Delete Failed',
        message: err.message || 'Failed to delete semester record.',
        variant: 'danger',
      });
    }
  };

  const handleViewStats = async (sem: Semester) => {
    setSelectedStatsSemester(sem);
    setStatsLoading(true);

    try {
      const { data: pData } = await supabase
        .from('project_proposals')
        .select('*')
        .eq('semester_id', sem.id);

      const proposals = (pData as ProjectProposal[]) || [];
      const completed = proposals.filter((p) => p.is_completed || p.status === 'completed');
      const volunteers = completed.reduce((acc, curr) => acc + (curr.volunteers_needed || 0), 0);

      const { data: fundsData } = await supabase
        .from('chapter_funds')
        .select('amount_taken_out, reimbursed');

      const reimbursedCosts = (fundsData || [])
        .filter((f) => f.reimbursed === 'YES')
        .reduce((acc, curr) => acc + Number(curr.amount_taken_out || 0), 0);

      setSemesterStats({
        projectsCompleted: completed.length,
        totalProjects: proposals.length,
        totalVolunteers: volunteers,
        totalReimbursed: reimbursedCosts,
        proposals,
      });
    } catch (err) {
      console.error('Failed loading semester stats:', err);
    } finally {
      setStatsLoading(false);
    }
  };

  const handlePurgeYearReceipts = async () => {
    const confirmed = await confirm({
      title: 'Purge Cloud Receipts for Annual Transition',
      message: 'Are you sure you want to purge all stored project receipt images from cloud storage for the annual rollover?',
      details: 'This is performed at the end of Semester 2 before the new academic year begins. Receipt image files in cloud storage will be permanently wiped. This cannot be undone.',
      confirmText: 'Purge Cloud Receipts',
      variant: 'danger',
    });

    if (!confirmed) return;

    setPurging(true);
    setPurgeSuccess(false);

    try {
      const { data: files, error: listError } = await supabase.storage
        .from('project-receipts')
        .list('', { limit: 1000 });

      if (listError) throw listError;

      if (files && files.length > 0) {
        const filePaths = files.map((f) => f.name);
        const { error: removeError } = await supabase.storage
          .from('project-receipts')
          .remove(filePaths);
        if (removeError) throw removeError;
      }

      setPurgeSuccess(true);
      setTimeout(() => setPurgeSuccess(false), 3500);
    } catch (err: any) {
      await alert({
        title: 'Purge Failed',
        message: err.message || 'Failed to purge cloud receipts.',
        variant: 'danger',
      });
    } finally {
      setPurging(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem', paddingBottom: '2.5rem' }}>
      {/* Top Action Control Strip (under Control Studio) */}
      <div
        className="studio-card"
        style={{
          padding: '1.15rem 1.35rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div className="studio-eyebrow" style={{ color: 'var(--accent-text)' }}>
            Chapter Timeline &amp; Term Rollovers
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', margin: '0.25rem 0 0' }}>
            Configure academic boundaries, manage term rollovers, and review institutional records.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="studio-btn-secondary"
            style={{ fontSize: '0.8rem' }}
            disabled={purging}
            onClick={handlePurgeYearReceipts}
            title="Purge stored receipt images upon annual transition"
          >
            <FolderArchive size={14} /> {purging ? 'Purging Cloud...' : 'Annual Receipt Purge'}
          </button>

          <button type="button" className="studio-btn-primary" onClick={() => setShowModal(true)}>
            <Plus size={15} /> Define New Semester
          </button>
        </div>
      </div>

      {purgeSuccess && (
        <div
          className="studio-card"
          style={{
            padding: '0.85rem 1rem',
            backgroundColor: 'var(--sig-emerald-bg)',
            borderColor: 'var(--sig-emerald-border)',
            color: 'var(--sig-emerald-text)',
            fontSize: '0.84rem',
            fontWeight: 600,
          }}
        >
          Cloud storage cleaned: All project receipts from the previous academic year have been purged.
        </div>
      )}

      {/* Active Focus Card + Historical Semesters Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '1.4rem',
          alignItems: 'start',
        }}
      >
        {/* Active Term Hero Focus Card */}
        <div>
          <div className="studio-label" style={{ marginBottom: '0.65rem' }}>
            Active Term Focus
          </div>

          {activeSemester ? (
            <div
              className="studio-card"
              style={{
                padding: '1.55rem',
                borderColor: 'var(--accent-border)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <div style={{ marginBottom: '1rem' }}>
                <StatusPill tone="emerald" dot>
                  <Check size={11} /> Active Semester Window
                </StatusPill>
              </div>

              <h2 className="font-display" style={{ fontSize: '1.65rem', fontWeight: 700, letterSpacing: '-0.025em', color: 'var(--text-primary)', margin: '0 0 0.25rem' }}>
                {activeSemester.name}
              </h2>
              <div className="font-mono" style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
                Academic Year {activeSemester.academic_year || 'Current'}
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem',
                  borderTop: '1px solid var(--border-subtle)',
                  paddingTop: '1rem',
                  marginBottom: '1.35rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Commencement:</span>
                  <strong className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {activeSemester.start_date}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Conclusion:</span>
                  <strong className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {activeSemester.end_date}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Instruction Days:</span>
                  <strong className="font-mono tabular-nums" style={{ color: 'var(--accent-text)' }}>
                    {calculateDays(activeSemester.start_date, activeSemester.end_date)} days
                  </strong>
                </div>
              </div>

              <button
                type="button"
                className="studio-btn-secondary"
                style={{ width: '100%', justifyContent: 'space-between', fontSize: '0.84rem' }}
                onClick={() => handleViewStats(activeSemester)}
              >
                <span>View Term Analytics</span>
                <ArrowRight size={14} />
              </button>

              {pastSemesters.length > 0 && (
                <button
                  type="button"
                  className="studio-btn-primary"
                  style={{ width: '100%', marginTop: '0.65rem', justifyContent: 'space-between', fontSize: '0.82rem' }}
                  onClick={() => {
                    const nextSem = pastSemesters[0];
                    if (nextSem) handleRequestTransition(activeSemester, nextSem);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <RotateCw size={13} /> Conclude Term &amp; Run Rollover
                  </span>
                  <ArrowRight size={14} />
                </button>
              )}
            </div>
          ) : (
            <div className="studio-card">
              <EmptyCanvas icon={<Calendar size={22} />} title="No active semester" description="Define or activate a semester window." />
            </div>
          )}
        </div>

        {/* Historical Semesters List */}
        <div>
          <div className="studio-label" style={{ marginBottom: '0.65rem' }}>
            Historical Records ({pastSemesters.length})
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {loading ? (
              <div className="studio-card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                Loading chapter semesters...
              </div>
            ) : pastSemesters.length === 0 ? (
              <div className="studio-card">
                <EmptyCanvas icon={<Calendar size={22} />} title="No past semesters" description="No past semesters recorded yet." />
              </div>
            ) : (
              pastSemesters.map((sem) => (
                <div
                  key={sem.id}
                  className="studio-card"
                  style={{
                    padding: '1.15rem 1.35rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '1rem',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.28rem', flexWrap: 'wrap' }}>
                      <h4 className="font-display" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                        {sem.name}
                      </h4>
                      <StatusPill tone="neutral">Concluded</StatusPill>
                    </div>
                    <div
                      className="font-mono tabular-nums"
                      style={{
                        fontSize: '0.76rem',
                        color: 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <Calendar size={12} />
                      <span>{sem.start_date} &rarr; {sem.end_date}</span>
                      <span>&bull;</span>
                      <span>{calculateDays(sem.start_date, sem.end_date)} days</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="studio-btn-secondary"
                      style={{ fontSize: '0.76rem', padding: '0.38rem 0.78rem' }}
                      onClick={() => handleViewStats(sem)}
                    >
                      <BarChart3 size={12} /> Stats
                    </button>
                    <button
                      type="button"
                      className="studio-btn-primary"
                      style={{ fontSize: '0.76rem', padding: '0.38rem 0.78rem' }}
                      onClick={() => handleSetActive(sem.id)}
                    >
                      Set Active
                    </button>
                    <button
                      type="button"
                      className="studio-btn-danger"
                      style={{ fontSize: '0.76rem', padding: '0.38rem 0.65rem' }}
                      onClick={() => handleDeleteSemester(sem)}
                      title="Delete concluded semester record"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* SPLIT MODAL: DEFINE NEW SEMESTER WITH LIVE PREVIEW TICKET */}
      {showModal && (
        <div className="studio-modal-backdrop" onClick={() => setShowModal(false)}>
          <div
            className="studio-modal"
            style={{
              maxWidth: '820px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: 0,
              position: 'relative',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="studio-btn-ghost"
              style={{
                position: 'absolute',
                top: '0.95rem',
                right: '0.95rem',
                padding: '0.35rem',
                borderRadius: '9999px',
                zIndex: 10,
              }}
              aria-label="Close modal"
            >
              <X size={18} />
            </button>

            {/* Modal Left: Configuration Form */}
            <div style={{ padding: '1.75rem', borderRight: '1px solid var(--border-subtle)' }}>
              <h2 className="font-display" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.25rem' }}>
                Define New Semester
              </h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1.35rem' }}>
                Select academic year and term definition. Title and duration calculate dynamically.
              </p>

              <form onSubmit={handleCreateSemester} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.35rem' }}>
                    Academic Year (Starting Year) *
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.65rem', alignItems: 'center' }}>
                    <input
                      type="number"
                      min="1900"
                      required
                      className="studio-input font-mono"
                      placeholder="e.g. 2026"
                      value={startYearInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStartYearInput(val);
                        const yr = parseInt(val, 10);
                        if (!isNaN(yr) && yr >= 1900) {
                          if (selectedSemNum === 1) {
                            setStartDate(`${yr}-09-01`);
                            setEndDate(`${yr + 1}-01-22`);
                          } else {
                            setStartDate(`${yr + 1}-01-26`);
                            setEndDate(`${yr + 1}-06-15`);
                          }
                        }
                      }}
                      style={{ fontSize: '0.92rem', fontWeight: 700 }}
                    />
                    <div
                      className="studio-well"
                      style={{
                        padding: '0.58rem 0.85rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span className="studio-label" style={{ fontSize: '0.64rem' }}>Academic Year:</span>
                      <strong className="font-mono tabular-nums" style={{ fontSize: '0.92rem', color: 'var(--accent-text)' }}>
                        {computedAcademicYear || '—'}
                      </strong>
                    </div>
                  </div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                    Type starting year (e.g. <strong>2026</strong> sets <strong>2026-2027</strong>).
                  </div>
                </div>

                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.35rem' }}>
                    Term Definition *
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                    <button
                      type="button"
                      className={selectedSemNum === 1 ? 'studio-btn-primary' : 'studio-btn-secondary'}
                      style={{ padding: '0.62rem', justifyContent: 'center' }}
                      onClick={() => {
                        setSelectedSemNum(1);
                        const yr = parseInt(startYearInput, 10);
                        if (!isNaN(yr) && yr >= 1900) {
                          setStartDate(`${yr}-09-01`);
                          setEndDate(`${yr + 1}-01-22`);
                        }
                      }}
                    >
                      Semester 1
                    </button>

                    <button
                      type="button"
                      className={selectedSemNum === 2 ? 'studio-btn-primary' : 'studio-btn-secondary'}
                      style={{ padding: '0.62rem', justifyContent: 'center' }}
                      onClick={() => {
                        setSelectedSemNum(2);
                        const yr = parseInt(startYearInput, 10);
                        if (!isNaN(yr) && yr >= 1900) {
                          setStartDate(`${yr + 1}-01-26`);
                          setEndDate(`${yr + 1}-06-15`);
                        }
                      }}
                    >
                      Semester 2
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label className="studio-label" style={{ display: 'block', marginBottom: '0.28rem' }}>Start Date *</label>
                    <input type="date" required className="studio-input font-mono" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="studio-label" style={{ display: 'block', marginBottom: '0.28rem' }}>End Date *</label>
                    <input type="date" required className="studio-input font-mono" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    type="checkbox"
                    id="modalIsActiveCheck"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    style={{ accentColor: 'var(--accent)', width: '16px', height: '16px' }}
                  />
                  <label htmlFor="modalIsActiveCheck" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    Set as active semester (concludes the currently active term)
                  </label>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.35rem' }}>
                  <button type="button" className="studio-btn-secondary" onClick={() => setShowModal(false)}>Cancel</button>
                  <button type="submit" className="studio-btn-primary">Commit Semester</button>
                </div>
              </form>
            </div>

            {/* Modal Right: Live Preview Ticket */}
            <div
              style={{
                backgroundColor: 'var(--bg-well)',
                padding: '2rem 1.5rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '1.5rem',
              }}
            >
              <div>
                <span className="studio-label" style={{ display: 'block', marginBottom: '0.9rem' }}>
                  Live Preview Ticket
                </span>

                <div
                  className="studio-card"
                  style={{
                    padding: '1.25rem',
                    borderColor: 'var(--accent-border)',
                  }}
                >
                  <div className="studio-eyebrow" style={{ color: 'var(--accent-text)', marginBottom: '0.25rem' }}>
                    Pending Term
                  </div>
                  <h4 className="font-display" style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.15rem' }}>
                    Semester {selectedSemNum}
                  </h4>
                  <div className="font-mono" style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                    {computedAcademicYear || startYearInput}
                  </div>

                  <div
                    style={{
                      borderTop: '1px solid var(--border-subtle)',
                      paddingTop: '0.75rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                      fontSize: '0.78rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Start:</span>
                      <strong className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                        {startDate || '—'}
                      </strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>End:</span>
                      <strong className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                        {endDate || '—'}
                      </strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Duration:</span>
                      <strong className="font-mono tabular-nums" style={{ color: 'var(--accent-text)' }}>
                        {estDays} days
                      </strong>
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                CAS NHS Institutional Calendar
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SEMESTER STATS MODAL */}
      {selectedStatsSemester && (
        <div className="studio-modal-backdrop" onClick={() => setSelectedStatsSemester(null)}>
          <div
            className="studio-modal"
            style={{
              maxWidth: '660px',
              maxHeight: '90vh',
              overflowY: 'auto',
              position: 'relative',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedStatsSemester(null)}
              className="studio-btn-ghost"
              style={{ position: 'absolute', top: '1rem', right: '1rem', padding: '0.35rem', borderRadius: '9999px' }}
              aria-label="Close report"
            >
              <X size={18} />
            </button>

            <div className="studio-eyebrow" style={{ color: 'var(--accent-text)', display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.3rem' }}>
              <BarChart3 size={14} /> Semester Analytics &amp; Report
            </div>
            <h2 className="font-display" style={{ fontSize: '1.65rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.25rem' }}>
              {selectedStatsSemester.name}
            </h2>
            <p className="font-mono tabular-nums" style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0 0 1.4rem' }}>
              Window: {selectedStatsSemester.start_date} to {selectedStatsSemester.end_date} (
              {calculateDays(selectedStatsSemester.start_date, selectedStatsSemester.end_date)} instructional days)
            </p>

            {statsLoading ? (
              <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                Calculating semester metrics...
              </div>
            ) : semesterStats ? (
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.85rem', marginBottom: '1.5rem' }}>
                  <div className="studio-well" style={{ padding: '1rem' }}>
                    <div className="studio-label">Projects Completed</div>
                    <div className="font-display tabular-nums" style={{ fontSize: '1.8rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                      {semesterStats.projectsCompleted}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>of {semesterStats.totalProjects} proposed</div>
                  </div>

                  <div className="studio-well" style={{ padding: '1rem' }}>
                    <div className="studio-label">Volunteers Mobilized</div>
                    <div className="font-display tabular-nums" style={{ fontSize: '1.8rem', fontWeight: 700, color: 'var(--accent-text)', marginTop: '0.2rem' }}>
                      {semesterStats.totalVolunteers}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Student service roles</div>
                  </div>

                  <div className="studio-well" style={{ padding: '1rem' }}>
                    <div className="studio-label">Reimbursed Costs</div>
                    <div className="font-mono tabular-nums" style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.35rem' }}>
                      {semesterStats.totalReimbursed.toLocaleString()} DHS
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Chapter funds allocated</div>
                  </div>
                </div>

                <div className="studio-label" style={{ marginBottom: '0.75rem' }}>
                  Semester Projects Breakdown ({semesterStats.proposals.length})
                </div>
                {semesterStats.proposals.length === 0 ? (
                  <div className="studio-well" style={{ fontSize: '0.82rem', color: 'var(--text-muted)', padding: '1rem' }}>
                    No project applications logged for this semester.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    {semesterStats.proposals.map((p) => (
                      <div
                        key={p.id}
                        className="studio-well"
                        style={{
                          padding: '0.8rem 1rem',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.75rem',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.88rem' }}>{p.project_title}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            Led by: {p.leaders} &bull; Date: {p.event_date}
                          </div>
                        </div>
                        <StatusPill tone="cobalt" style={{ textTransform: 'capitalize' }}>
                          {p.status.replace('_', ' ')}
                        </StatusPill>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            <div style={{ marginTop: '1.5rem', textAlign: 'right' }}>
              <button type="button" className="studio-btn-secondary" onClick={() => setSelectedStatsSemester(null)}>
                Close Report
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Semester Transition & Rollover Audit Modal */}
      {transitionModalOpen && transitionConcludingSem && transitionTargetSem && (
        <div className="studio-modal-backdrop" onClick={() => !executingTransition && setTransitionModalOpen(false)}>
          <div
            className="studio-modal"
            style={{
              maxWidth: '790px',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem', gap: '1rem' }}>
              <div>
                <div className="studio-eyebrow" style={{ color: 'var(--accent-text)', marginBottom: '0.2rem' }}>
                  Chapter Rules Enforcement
                </div>
                <h3 className="font-display" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                  Semester Rollover &amp; Transition Audit
                </h3>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                  Conclude <strong>{transitionConcludingSem.name}</strong> &rarr; Activate{' '}
                  <strong>{transitionTargetSem.name}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !executingTransition && setTransitionModalOpen(false)}
                disabled={executingTransition}
                className="studio-btn-ghost"
                style={{ padding: '0.35rem', borderRadius: '9999px' }}
                aria-label="Close rollover modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="studio-well" style={{ padding: '1.1rem 1.25rem', marginBottom: '1.35rem', fontSize: '0.82rem', lineHeight: 1.6, color: 'var(--text-secondary)' }}>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <ShieldAlert size={15} color="var(--accent)" /> Automated Chapter Rules:
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <li>
                  <strong>Participation Quotas:</strong> Active members must lead at least 1 project and complete at least 2 confirmed volunteer activities per semester. Any deficit places the student on <strong>Probation</strong> (or <strong>Dismissal</strong> if already on prior probation).
                </li>
                <li>
                  <strong>Grade 12 Senior Graduation:</strong> When Semester 1 concludes for 12th graders, they officially <strong>graduate from active NHS duties</strong> and are recognized as <strong>&ldquo;graduate&rdquo;</strong>.
                </li>
                <li>
                  <strong>Annual Grade Progression:</strong> Upon transitioning to a new academic year, all active members advance one grade level (e.g. 10th &rarr; 11th grade). Graduated alumni remain archived and unaffected.
                </li>
              </ul>
            </div>

            {transitionPreviewLoading ? (
              <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                Analyzing member participation and graduation eligibility...
              </div>
            ) : transitionPreviewData?.members ? (
              <div>
                {transitionPreviewData.is_annual_rollover && (
                  <div
                    className="studio-card"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-border)',
                      padding: '0.8rem 1rem',
                      marginBottom: '1rem',
                      fontSize: '0.8rem',
                      color: 'var(--accent-text)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <Award size={16} color="var(--accent-text)" />
                    <span>
                      <strong>Annual Academic Year Rollover:</strong> Continuing members advance to the next grade level (10th &rarr; 11th, 11th &rarr; 12th). Graduated alumni remain archived and unaffected.
                    </span>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
                  <div className="studio-well" style={{ padding: '0.85rem' }}>
                    <div className="studio-label">Met Quotas / Exempt</div>
                    <div className="font-display tabular-nums" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--sig-emerald-text)', marginTop: '0.2rem' }}>
                      {transitionPreviewData.members.filter((m: any) => m.action_type === 'pass' || m.action_type === 'graduate' || m.action_type === 'exempt').length}
                    </div>
                  </div>
                  <div className="studio-well" style={{ padding: '0.85rem' }}>
                    <div className="studio-label">Quota Deficits (Probation)</div>
                    <div className="font-display tabular-nums" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--sig-amber-text)', marginTop: '0.2rem' }}>
                      {transitionPreviewData.members.filter((m: any) => m.action_type === 'probation').length}
                    </div>
                  </div>
                  <div className="studio-well" style={{ padding: '0.85rem' }}>
                    <div className="studio-label">Dismissals (2nd Prob)</div>
                    <div className="font-display tabular-nums" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--sig-rose-text)', marginTop: '0.2rem' }}>
                      {transitionPreviewData.members.filter((m: any) => m.action_type === 'dismissal').length}
                    </div>
                  </div>
                  <div className="studio-well" style={{ padding: '0.85rem' }}>
                    <div className="studio-label">Graduating Seniors</div>
                    <div className="font-display tabular-nums" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--accent-text)', marginTop: '0.2rem' }}>
                      {transitionPreviewData.members.filter((m: any) => m.action_type === 'graduate' || m.action_type === 'graduate_with_probation' || m.action_type === 'graduate_past_leadership').length}
                    </div>
                  </div>
                </div>

                <div className="studio-card" style={{ padding: 0, maxHeight: '280px', overflowY: 'auto' }}>
                  <table className="studio-table" style={{ fontSize: '0.8rem' }}>
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th>Grade</th>
                        <th>Concluded Term Quotas</th>
                        <th style={{ textAlign: 'right' }}>Automated Outcome</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transitionPreviewData.members.length === 0 ? (
                        <tr>
                          <td colSpan={4} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                            No active members found to audit.
                          </td>
                        </tr>
                      ) : (
                        transitionPreviewData.members.map((m: any) => (
                          <tr key={m.id}>
                            <td>
                              <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{m.full_name}</div>
                              <div className="font-mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{m.email}</div>
                            </td>
                            <td>
                              {m.role === 'supervisor' || m.role === 'past_supervisor' || !m.grade_level ? (
                                <span style={{ color: 'var(--accent-text)', fontWeight: 600 }}>Faculty Advisor</span>
                              ) : (
                                <>
                                  Grade {m.grade_level}
                                  {transitionPreviewData.is_annual_rollover && m.target_grade_level && m.target_grade_level !== m.grade_level && (
                                    <span style={{ marginLeft: '6px', fontSize: '0.75rem', color: 'var(--sig-emerald-text)', fontWeight: 700 }}>
                                      &rarr; Gr {m.target_grade_level}
                                    </span>
                                  )}
                                </>
                              )}
                            </td>
                            <td className="font-mono" style={{ color: 'var(--text-secondary)' }}>
                              {m.action_type === 'exempt'
                                ? 'Exempt (Leadership)'
                                : `${m.led_count} / 1 Led • ${m.vol_count} / 2 Vol`}
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              {m.action_type === 'graduate_past_leadership' ? (
                                <StatusPill tone="cobalt"><Award size={10} /> Past Leadership</StatusPill>
                              ) : m.action_type === 'exempt' ? (
                                <StatusPill tone="cobalt"><ShieldCheck size={10} /> Leadership (Exempt)</StatusPill>
                              ) : m.action_type === 'graduate' || m.action_type === 'graduate_with_probation' ? (
                                <StatusPill tone="cobalt"><Award size={10} /> Senior Graduate</StatusPill>
                              ) : m.action_type === 'pass' ? (
                                <StatusPill tone="emerald"><CheckCircle2 size={10} /> Met Quota</StatusPill>
                              ) : m.action_type === 'dismissal' ? (
                                <StatusPill tone="rose"><ShieldAlert size={10} /> Dismissal</StatusPill>
                              ) : (
                                <StatusPill tone="amber"><AlertTriangle size={10} /> Probation</StatusPill>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
              <button
                type="button"
                className="studio-btn-secondary"
                style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}
                disabled={executingTransition}
                onClick={handleDirectSwitchWithoutRollover}
                title="Only switches active semester flag without auditing member standings"
              >
                Switch Term Only (Skip Audit)
              </button>

              <div style={{ display: 'flex', gap: '0.55rem' }}>
                <button
                  type="button"
                  className="studio-btn-secondary"
                  style={{ fontSize: '0.82rem' }}
                  disabled={executingTransition}
                  onClick={() => setTransitionModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="studio-btn-primary"
                  style={{ fontSize: '0.82rem', padding: '0.48rem 1.05rem' }}
                  disabled={executingTransition || transitionPreviewLoading}
                  onClick={handleExecuteTransition}
                >
                  {executingTransition ? 'Executing Rollover...' : 'Confirm & Execute Rollover'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
