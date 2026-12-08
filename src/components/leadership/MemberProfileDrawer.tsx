import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useConfirm } from '../../context/ConfirmContext';
import type { Profile, ProjectProposal, ProjectVolunteer, MeetingAttendance, Semester, MemberLoginLog } from '../../types/nhs';
import {
  X,
  AlertTriangle,
  ShieldAlert,
  CheckCircle2,
  Award,
  ShieldCheck,
  RotateCcw,
  Activity,
  Clock,
  Smartphone,
  Monitor,
  Tablet,
  FolderGit2,
  Calendar,
  RefreshCw,
  ChevronRight,
  TrendingUp,
  Plus,
  Minus,
  Trash2,
  Sliders,
} from 'lucide-react';
import { MetricRing, SegmentedControl, StatusPill, EmptyCanvas } from '../ui/StudioPrimitives';
import { useChapterRules } from '../../hooks/useChapterRules';
import { getRestorationEligibility, getRestoredProfilePayload } from '../../lib/probation';
import { calculateAccountMetrics, formatRelativeTime } from '../../lib/authTracking';
import {
  fetchManualParticipationLedger,
  computeMemberParticipationCounts,
  saveMemberTargetCounts,
  addManualParticipationEntry,
  removeManualParticipationEntry,
  createEmptyParticipationLedger,
  type ManualParticipationLedger,
  type ManualParticipationType,
} from '../../lib/manualParticipationHelper';

interface MemberProfileDrawerProps {
  member: Profile | null;
  onClose: () => void;
  onUpdated?: () => void;
}

type DrawerTab = 'overview' | 'logins' | 'projects' | 'attendance';

export const MemberProfileDrawer: React.FC<MemberProfileDrawerProps> = ({ member, onClose, onUpdated }) => {
  const { user, profile: currentUserProfile, isLeadership } = useAuth();
  const { rules } = useChapterRules();
  const [activeTab, setActiveTab] = useState<DrawerTab>('overview');
  const [currentGrade, setCurrentGrade] = useState<number | null>(member?.grade_level || null);
  const [allProposals, setAllProposals] = useState<ProjectProposal[]>([]);
  const [chapterProposals, setChapterProposals] = useState<ProjectProposal[]>([]);
  const [volunteerHistory, setVolunteerHistory] = useState<ProjectVolunteer[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<MeetingAttendance[]>([]);
  const [activeSemester, setActiveSemester] = useState<Semester | null>(null);
  const [manualLedger, setManualLedger] = useState<ManualParticipationLedger>(createEmptyParticipationLedger());
  const [loginLogs, setLoginLogs] = useState<MemberLoginLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Manual count & participation entry state for Leadership
  const [savingAdjustment, setSavingAdjustment] = useState(false);
  const [adjustmentFeedback, setAdjustmentFeedback] = useState<string | null>(null);
  const [showManualEntryForm, setShowManualEntryForm] = useState(false);
  const [manualType, setManualType] = useState<ManualParticipationType>('volunteered');
  const [manualSource, setManualSource] = useState<'existing' | 'custom'>('custom');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [customProjectTitle, setCustomProjectTitle] = useState<string>('');
  const [manualEventDate, setManualEventDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [manualLocation, setManualLocation] = useState<string>('CAS Campus');
  const [manualRoleDesc, setManualRoleDesc] = useState<string>('');
  const [savingManualEntry, setSavingManualEntry] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (member) {
      setCurrentGrade(member.grade_level || 11);
    }
  }, [member?.grade_level]);

  const handleUpdateGrade = async (newGrade: number) => {
    if (!isLeadership || !member || member.role === 'supervisor' || member.role === 'past_supervisor') return;
    if (member.is_restricted || member.role === 'graduate' || member.role === 'past_leadership' || member.role === 'past_member' || member.role === 'kicked_out') return;
    setCurrentGrade(newGrade);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ grade_level: newGrade })
        .eq('id', member.id);
      if (error) throw error;
      if (onUpdated) onUpdated();
    } catch (err) {
      console.error('Failed to update grade:', err);
    }
  };

  const { confirm, alert } = useConfirm();
  const [restoring, setRestoring] = useState(false);

  const handleRestoreMember = async () => {
    if (!member || !isLeadership) return;
    const eligibility = getRestorationEligibility(member);
    if (!eligibility.canRestore) {
      await alert({
        title: 'Cannot Restore Account',
        message: eligibility.reason,
        variant: 'danger',
      });
      return;
    }

    const confirmed = await confirm({
      title: 'Restore Chapter Member',
      message: `Are you sure you want to restore ${member.full_name} (${member.email}) to Chapter Probation #1?`,
      details: `This member was restricted on ${eligibility.restrictedDate ? eligibility.restrictedDate.toLocaleDateString() : 'prior date'}. Restoring will lift the account restriction, return their role to 'member', and place them on Chapter Probation #1 with ${eligibility.timeRemainingText} left in the 7-day appeal window.`,
      confirmText: 'Restore to Probation #1',
      variant: 'warning',
    });

    if (!confirmed) return;

    setRestoring(true);
    try {
      const updatePayload = getRestoredProfilePayload(member.probation_notes);
      const { error } = await supabase
        .from('profiles')
        .update(updatePayload)
        .eq('id', member.id);

      if (error) throw error;

      await supabase
        .from('allowlist')
        .update({ role: 'member' })
        .ilike('email', member.email.trim());

      await alert({
        title: 'Account Restored',
        message: `${member.full_name} has been restored to active chapter membership on Chapter Probation #1.`,
        variant: 'success',
      });

      if (onUpdated) onUpdated();
      onClose();
    } catch (err: any) {
      console.error('Failed to restore member:', err);
      await alert(`Failed to restore member: ${err.message}`);
    } finally {
      setRestoring(false);
    }
  };

  const fetchLoginLogs = async () => {
    if (!member) return;
    setLoadingLogs(true);
    try {
      const { data, error } = await supabase
        .from('member_login_logs')
        .select('*')
        .eq('user_id', member.id)
        .order('logged_in_at', { ascending: false })
        .limit(25);
      if (error) {
        console.warn('Error fetching member_login_logs:', error);
      } else if (data) {
        setLoginLogs(data as MemberLoginLog[]);
      }
    } catch (err) {
      console.error('Failed to load login logs:', err);
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    if (!member) return;

    let cancelled = false;

    const loadMemberData = async () => {
      setLoading(true);
      try {
        // 0. Fetch active semester + manual participation ledger + chapter proposals
        const [{ data: activeSem }, ledgerData, { data: allChapterProjs }] = await Promise.all([
          supabase.from('semesters').select('*').eq('is_active', true).maybeSingle(),
          fetchManualParticipationLedger(),
          supabase.from('project_proposals').select('*').order('created_at', { ascending: false }),
        ]);
        if (cancelled) return;
        setActiveSemester(activeSem as Semester);
        setManualLedger(ledgerData);

        const chapterList = (allChapterProjs as ProjectProposal[]) || [];
        setChapterProposals(chapterList);

        const memberEmailLower = (member.email || '').toLowerCase().trim();
        const projects = chapterList.filter((row) => {
          const isCreator = row.creator_id === member.id || (row.creator_email || '').toLowerCase().trim() === memberEmailLower;
          const isCoLeader = Array.isArray(row.co_leader_emails) && row.co_leader_emails.some((e) => (e || '').toLowerCase().trim() === memberEmailLower);
          return isCreator || isCoLeader;
        });
        setAllProposals(projects);

        // 2. Fetch volunteer participation (by user_id or student_email)
        const [{ data: vById }, { data: vByEmail }] = await Promise.all([
          supabase.from('project_volunteers').select('*').eq('user_id', member.id),
          supabase.from('project_volunteers').select('*').ilike('student_email', memberEmailLower),
        ]);
        if (cancelled) return;
        const seenVolIds = new Set<string>();
        const vols: ProjectVolunteer[] = [];
        for (const v of [...(vById || []), ...(vByEmail || [])]) {
          if (!seenVolIds.has(v.id)) {
            seenVolIds.add(v.id);
            vols.push(v as ProjectVolunteer);
          }
        }
        setVolunteerHistory(vols);

        // 3. Fetch attendance (scoped to active semester if present)
        const { data: aData } = await supabase
          .from('meeting_attendance')
          .select('*')
          .eq('user_id', member.id);
        if (cancelled) return;
        let validAtt = (aData as MeetingAttendance[]) || [];
        if (activeSem && validAtt.length > 0) {
          const { data: semMeetings } = await supabase
            .from('meetings')
            .select('id')
            .gte('meeting_date', activeSem.start_date)
            .lte('meeting_date', activeSem.end_date);
          if (cancelled) return;
          const semMeetingIds = new Set((semMeetings || []).map((m: any) => m.id));
          validAtt = validAtt.filter((a: any) => semMeetingIds.has(a.meeting_id));
        }
        setAttendanceRecords(validAtt);

        // 4. Fetch login telemetry logs
        const { data: logsData } = await supabase
          .from('member_login_logs')
          .select('*')
          .eq('user_id', member.id)
          .order('logged_in_at', { ascending: false })
          .limit(25);
        if (cancelled) return;
        if (logsData) {
          setLoginLogs(logsData as MemberLoginLog[]);
        }
      } catch (err) {
        if (!cancelled) console.error('Error fetching member profile history:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadMemberData();
    return () => { cancelled = true; };
  }, [member]);

  if (!member) return null;

  // Differentiate: Led (approved/completed) vs Pending vs Total Proposed
  const ledProjects = allProposals.filter(p => p.status === 'approved' || p.status === 'completed');
  const pendingProposals = allProposals.filter(p => p.status !== 'approved' && p.status !== 'completed');

  // Build semester proposal IDs from all chapter proposals (matching MemberRosterManager)
  const approvedChapterProposals = chapterProposals.filter(
    (p) => p.status === 'approved' || p.status === 'completed'
  );
  const semesterProposalIds = new Set(
    (activeSemester
      ? approvedChapterProposals.filter(
          (p) =>
            !p.semester_id ||
            p.semester_id === activeSemester.id ||
            (Boolean(p.event_date) &&
              p.event_date! >= activeSemester.start_date &&
              p.event_date! <= activeSemester.end_date)
        )
      : approvedChapterProposals
    ).map((p) => p.id)
  );

  const participation = computeMemberParticipationCounts({
    member,
    proposals: approvedChapterProposals.length > 0 ? approvedChapterProposals : allProposals,
    volunteers: volunteerHistory,
    semesterProposalIds,
    activeSemester,
    ledger: manualLedger,
  });

  const semLed = participation.semesterLedCount;
  const semesterVolCount = participation.semesterVolCount;
  const lifetimeLedCount = participation.lifetimeLedCount;
  const lifetimeVolCount = participation.lifetimeVolCount;

  const projectTitleMap = new Map<string, string>(
    chapterProposals.map((p) => [p.id, p.project_title])
  );

  const attendedCount = attendanceRecords.filter(a => a.status === 'present').length;
  const tardyCount = attendanceRecords.filter(a => a.status === 'tardy').length;
  const excusedCount = attendanceRecords.filter(a => a.status === 'excused').length;
  const absenceCount = attendanceRecords.filter(a => a.status === 'absent').length;
  const tardiesPerAbsence = rules.tardies_per_absence || 3;
  const absencesForProbation = rules.absences_for_probation || 2;
  const effectiveAbsences = absenceCount + Math.floor(tardyCount / tardiesPerAbsence);

  // Compute comprehensive metrics (incorporating manual participation & count adjustments)
  const metrics = calculateAccountMetrics(
    member,
    allProposals,
    volunteerHistory,
    attendanceRecords,
    rules,
    activeSemester,
    {
      semesterProjectsLed: semLed,
      totalProjectsApproved: lifetimeLedCount,
      semesterVolunteeredConfirmed: semesterVolCount,
      totalVolunteeredConfirmed: lifetimeVolCount,
    }
  );

  const meetsProjects = rules.no_projects_led_required || semLed >= rules.required_projects_led;
  const meetsVolunteering = rules.no_volunteering_required || semesterVolCount >= rules.required_volunteering;
  const meetsQuota = meetsProjects && meetsVolunteering;

  const handleAdjustCounts = async (nextTargetLed: number, nextTargetVol: number) => {
    if (!isLeadership || !member || savingAdjustment) return;
    setSavingAdjustment(true);
    setAdjustmentFeedback(null);
    try {
      const res = await saveMemberTargetCounts({
        member: { id: member.id, email: member.email },
        semesterId: activeSemester?.id || null,
        baseLedCount: participation.baseSemesterLedCount,
        baseVolCount: participation.baseSemesterVolCount,
        targetLedCount: Math.max(0, nextTargetLed),
        targetVolCount: Math.max(0, nextTargetVol),
        updatedByUserId: user?.id || null,
        updatedByName: currentUserProfile?.full_name || user?.email || 'Leadership',
        currentLedger: manualLedger,
      });

      if (res.success) {
        setManualLedger(res.ledger);
        setAdjustmentFeedback('Participation counts updated.');
        setTimeout(() => setAdjustmentFeedback(null), 2500);
        if (onUpdated) onUpdated();
      } else {
        await alert({
          title: 'Failed to Update Counts',
          message: res.error || 'Could not save count adjustments.',
          variant: 'danger',
        });
      }
    } finally {
      setSavingAdjustment(false);
    }
  };

  const handleResetAdjustments = async () => {
    await handleAdjustCounts(participation.baseSemesterLedCount, participation.baseSemesterVolCount);
  };

  const handleAddManualEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLeadership || !member || savingManualEntry) return;

    const linkedProject =
      manualSource === 'existing' && selectedProjectId
        ? chapterProposals.find((p) => p.id === selectedProjectId) || null
        : null;

    const resolvedTitle =
      manualSource === 'existing'
        ? linkedProject?.project_title || ''
        : customProjectTitle.trim();

    if (!resolvedTitle) {
      await alert({
        title: 'Project Title Required',
        message:
          manualSource === 'existing'
            ? 'Please select an existing chapter project from the list.'
            : 'Please enter the project or activity title.',
        variant: 'warning',
      });
      return;
    }

    setSavingManualEntry(true);
    try {
      const res = await addManualParticipationEntry({
        member: {
          id: member.id,
          email: member.email,
          full_name: member.full_name,
        },
        type: manualType,
        projectId: linkedProject ? linkedProject.id : null,
        projectTitle: resolvedTitle,
        semesterId: activeSemester?.id || linkedProject?.semester_id || null,
        eventDate: linkedProject?.event_date || manualEventDate || new Date().toISOString().split('T')[0],
        location: linkedProject?.location || manualLocation || 'CAS Campus',
        roleDescription:
          manualRoleDesc.trim() ||
          (manualType === 'led'
            ? 'Project Leadership Credit (Added by Leadership)'
            : 'Confirmed Volunteer Credit (Added by Leadership)'),
        addedByUserId: user?.id || null,
        addedByName: currentUserProfile?.full_name || user?.email || 'Leadership',
        currentLedger: manualLedger,
      });

      if (res.success) {
        setManualLedger(res.ledger);
        setCustomProjectTitle('');
        setSelectedProjectId('');
        setManualRoleDesc('');
        setShowManualEntryForm(false);
        setAdjustmentFeedback(
          manualType === 'led'
            ? `Added "${resolvedTitle}" to ${member.full_name}'s Projects Led.`
            : `Added "${resolvedTitle}" to ${member.full_name}'s Volunteering History.`
        );
        setTimeout(() => setAdjustmentFeedback(null), 3500);
        if (onUpdated) onUpdated();
      } else {
        await alert({
          title: 'Failed to Add Activity',
          message: res.error || 'Could not save manual participation entry.',
          variant: 'danger',
        });
      }
    } finally {
      setSavingManualEntry(false);
    }
  };

  const handleRemoveManualEntry = async (entryId: string, title: string) => {
    if (!isLeadership || !member) return;
    const ok = await confirm({
      title: 'Remove Manual Credit',
      message: `Remove "${title}" from ${member.full_name}'s manual participation log?`,
      confirmText: 'Remove Entry',
      variant: 'danger',
    });
    if (!ok) return;

    const res = await removeManualParticipationEntry({
      entryId,
      updatedByUserId: user?.id || null,
      currentLedger: manualLedger,
    });
    if (res.success) {
      setManualLedger(res.ledger);
      if (onUpdated) onUpdated();
    } else {
      await alert({
        title: 'Error',
        message: res.error || 'Failed to remove manual entry.',
        variant: 'danger',
      });
    }
  };

  const getHealthTheme = (status: string) => {
    switch (status) {
      case 'Exemplary':
        return {
          bg: 'var(--accent-soft)',
          color: 'var(--accent-text)',
          border: 'var(--accent-border)',
          bar: 'var(--accent)',
        };
      case 'Good Standing':
        return {
          bg: 'var(--sig-emerald-bg)',
          color: 'var(--sig-emerald-text)',
          border: 'var(--sig-emerald-border)',
          bar: 'var(--sig-emerald)',
        };
      case 'Needs Attention':
        return {
          bg: 'var(--sig-amber-bg)',
          color: 'var(--sig-amber-text)',
          border: 'var(--sig-amber-border)',
          bar: 'var(--sig-amber)',
        };
      default:
        return {
          bg: 'var(--sig-rose-bg)',
          color: 'var(--sig-rose-text)',
          border: 'var(--sig-rose-border)',
          bar: 'var(--sig-rose)',
        };
    }
  };

  const getRecencyTheme = (recency: string) => {
    switch (recency) {
      case 'active':
        return {
          bg: 'var(--sig-emerald-bg)',
          color: 'var(--sig-emerald-text)',
          border: 'var(--sig-emerald-border)',
        };
      case 'recent':
        return {
          bg: 'var(--accent-soft)',
          color: 'var(--accent-text)',
          border: 'var(--accent-border)',
        };
      case 'dormant':
        return {
          bg: 'var(--sig-amber-bg)',
          color: 'var(--sig-amber-text)',
          border: 'var(--sig-amber-border)',
        };
      default:
        return {
          bg: 'var(--sig-rose-bg)',
          color: 'var(--sig-rose-text)',
          border: 'var(--sig-rose-border)',
        };
    }
  };

  const healthTheme = getHealthTheme(metrics.healthStatus);
  const recencyTheme = getRecencyTheme(metrics.recency.recency);

  return (
    <div className="studio-sheet-backdrop" onClick={onClose}>
      <div
        className="studio-sheet"
        style={{
          maxWidth: '720px',
          width: '100%',
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sheet Header */}
        <div
          style={{
            padding: '1.35rem 1.5rem 1rem',
            borderBottom: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-elevated)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.95rem',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', width: '100%', gap: '1rem' }}>
            <div>
              <h2
                className="font-display"
                style={{
                  fontSize: '1.6rem',
                  fontWeight: 700,
                  letterSpacing: '-0.025em',
                  color: 'var(--text-primary)',
                  margin: '0 0 0.3rem',
                  lineHeight: 1.15,
                }}
              >
                {member.full_name}
              </h2>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <span className="font-mono" style={{ fontSize: '0.76rem' }}>{member.email}</span>
                <span>•</span>
                {member.role === 'supervisor' || member.role === 'past_supervisor' ? (
                  <span style={{ color: 'var(--accent-text)', fontWeight: 600 }}>Faculty Advisor</span>
                ) : isLeadership && !member.is_restricted && member.role !== 'graduate' && member.role !== 'past_leadership' && member.role !== 'past_member' && member.role !== 'kicked_out' ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Grade:</span>
                    <select
                      className="studio-input"
                      value={currentGrade || 11}
                      onChange={(e) => handleUpdateGrade(Number(e.target.value))}
                      style={{
                        width: 'auto',
                        padding: '0.18rem 0.5rem',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                      }}
                    >
                      <option value={10}>10</option>
                      <option value={11}>11</option>
                      <option value={12}>12</option>
                    </select>
                  </span>
                ) : (
                  <span>Grade {currentGrade || 11}</span>
                )}
                <span>•</span>
                <StatusPill tone={member.role === 'supervisor' || member.role === 'graduate' || member.role === 'past_leadership' ? 'cobalt' : 'neutral'} style={{ textTransform: 'capitalize' }}>
                  {member.role === 'supervisor' ? 'Chapter Supervisor' : member.role}
                </StatusPill>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Profile"
              className="studio-btn-ghost"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '9999px',
                padding: 0,
                border: '1px solid var(--border-subtle)',
                flexShrink: 0,
              }}
            >
              <X size={17} />
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <SegmentedControl<DrawerTab>
              options={[
                { value: 'overview', label: 'Account Analytics', icon: <Activity size={13} /> },
                { value: 'logins', label: 'Login Telemetry', count: loginLogs.length > 0 ? loginLogs.length : undefined, icon: <Clock size={13} /> },
                { value: 'projects', label: 'Projects & Volunteering', icon: <FolderGit2 size={13} /> },
                { value: 'attendance', label: 'Attendance', icon: <Calendar size={13} /> },
              ]}
              value={activeTab}
              onChange={(val) => setActiveTab(val)}
            />
          </div>
        </div>

        {/* Scrollable Sheet Body */}
        <div
          style={{
            flex: '1 1 auto',
            overflowY: 'auto',
            padding: '1.35rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.15rem',
          }}
        >
          {/* TAB 1: OVERVIEW & ANALYTICS */}
          {activeTab === 'overview' && (
            <>
              {/* Standing Callout Banner */}
              {member.role === 'supervisor' || member.role === 'past_supervisor' ? (
                <div className="studio-card" style={{ padding: '1rem 1.2rem', backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <ShieldCheck size={22} color="var(--accent-text)" />
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.92rem' }}>
                      Faculty Council Supervisor • Advisor
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      Casablanca American School Faculty Representative with Stage 2 Project Approval Authority.
                    </div>
                  </div>
                </div>
              ) : member.role === 'past_leadership' ? (
                <div className="studio-card" style={{ padding: '1rem 1.2rem', backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <Award size={22} color="var(--accent-text)" />
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--accent-text)', fontSize: '0.92rem' }}>
                      National Honor Society Past Leadership
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      This leader has completed their executive leadership service and graduated with chapter honors.
                    </div>
                  </div>
                </div>
              ) : member.role === 'graduate' || member.role === 'past_member' ? (
                <div className="studio-card" style={{ padding: '1rem 1.2rem', backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <Award size={22} color="var(--accent-text)" />
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--accent-text)', fontSize: '0.92rem' }}>
                      National Honor Society Graduate
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      This member has completed their active NHS service and graduated with honors.
                    </div>
                  </div>
                </div>
              ) : member.is_restricted || member.role === 'kicked_out' ? (
                <div className="studio-card" style={{ padding: '1.15rem', backgroundColor: 'var(--sig-rose-bg)', borderColor: 'var(--sig-rose-border)', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <ShieldAlert size={22} color="var(--sig-rose-text)" />
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--sig-rose-text)', fontSize: '0.92rem' }}>
                        Chapter Dismissed • Account Restricted
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {member.restricted_reason || 'Accumulated 2 probations. Account restricted.'}
                      </div>
                    </div>
                  </div>

                  {(() => {
                    const eligibility = getRestorationEligibility(member);
                    return (
                      <div style={{ borderTop: '1px solid var(--sig-rose-border)', paddingTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-primary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <span>
                            <strong>7-Day Appeal Window:</strong>{' '}
                            {eligibility.canRestore ? (
                              <StatusPill tone="emerald">Active • {eligibility.timeRemainingText}</StatusPill>
                            ) : (
                              <span style={{ color: 'var(--sig-rose-text)', fontStyle: 'italic' }}>
                                Expired (&gt;7 days) • Permanent Dismissal
                              </span>
                            )}
                          </span>
                          {eligibility.restrictedDate && (
                            <span className="font-mono" style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>
                              Dismissed: {eligibility.restrictedDate.toLocaleDateString()}
                            </span>
                          )}
                        </div>

                        {isLeadership && eligibility.canRestore && (
                          <div style={{ marginTop: '0.25rem' }}>
                            <button
                              type="button"
                              className="studio-btn-primary"
                              style={{ fontSize: '0.78rem', padding: '0.42rem 0.9rem' }}
                              disabled={restoring}
                              onClick={handleRestoreMember}
                            >
                              <RotateCcw size={13} />
                              <span>{restoring ? 'Restoring...' : 'Restore to Probation #1 (7-Day Appeal)'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              ) : member.is_on_probation ? (
                <div className="studio-card" style={{ padding: '1rem 1.2rem', backgroundColor: 'var(--sig-amber-bg)', borderColor: 'var(--sig-amber-border)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <AlertTriangle size={22} color="var(--sig-amber-text)" />
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--sig-amber-text)', fontSize: '0.92rem' }}>
                      Active Probation #{member.probation_count}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      Reason: {member.probation_reason} {member.probation_notes ? `(${member.probation_notes})` : ''}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="studio-card" style={{ padding: '1rem 1.2rem', backgroundColor: 'var(--sig-emerald-bg)', borderColor: 'var(--sig-emerald-border)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <CheckCircle2 size={22} color="var(--sig-emerald-text)" />
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--sig-emerald-text)', fontSize: '0.92rem' }}>
                      Good Standing • Inducted Member
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      Meeting all academic, conduct, and participation standards.
                    </div>
                  </div>
                </div>
              )}

              {/* Member Health Telemetry Card */}
              {member.role !== 'supervisor' && member.role !== 'past_supervisor' && member.role !== 'graduate' && member.role !== 'past_leadership' && (
                <div className="studio-card" style={{ padding: '1.2rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.85rem' }}>
                    <div>
                      <div className="studio-eyebrow" style={{ color: 'var(--accent-text)' }}>
                        Member Health Telemetry
                      </div>
                      <div className="font-display" style={{ fontSize: '1.08rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.45rem', marginTop: '0.18rem' }}>
                        <TrendingUp size={17} color="var(--accent)" />
                        <span>Account Engagement Index</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <span className="font-mono tabular-nums" style={{ fontSize: '1.4rem', fontWeight: 800, color: healthTheme.color }}>
                        {metrics.engagementScore}
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 500 }}>/100</span>
                      </span>
                      <span
                        className="studio-pill"
                        style={{
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          backgroundColor: healthTheme.bg,
                          color: healthTheme.color,
                          borderColor: healthTheme.border,
                        }}
                      >
                        {metrics.healthStatus}
                      </span>
                    </div>
                  </div>

                  <div style={{ height: '8px', width: '100%', backgroundColor: 'var(--bg-well)', borderRadius: '9999px', overflow: 'hidden', marginBottom: '0.75rem', border: '1px solid var(--border-subtle)' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${metrics.engagementScore}%`,
                        backgroundColor: healthTheme.bar,
                        borderRadius: '9999px',
                        transition: 'width 0.4s ease',
                      }}
                    />
                  </div>

                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                    Calculated from Meeting Attendance (40%), Projects Quota (25%), Volunteering Participation (20%), and Portal Login Activity (15%), minus probation adjustments.
                  </div>
                </div>
              )}

              {/* Login Telemetry Snapshot Card */}
              <div className="studio-well" style={{ padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="studio-label" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Clock size={13} />
                    <span>Portal Login Telemetry</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('logins')}
                    className="studio-btn-ghost"
                    style={{
                      color: 'var(--accent-text)',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      padding: '0.2rem 0.5rem',
                    }}
                  >
                    <span>View Session History</span>
                    <ChevronRight size={13} />
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '0.75rem' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Last Signed In</div>
                    <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.15rem' }}>
                      {metrics.lastLoginFormatted}
                    </div>
                    <div style={{ marginTop: '0.3rem' }}>
                      <span
                        className="studio-pill"
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 600,
                          backgroundColor: recencyTheme.bg,
                          color: recencyTheme.color,
                          borderColor: recencyTheme.border,
                        }}
                      >
                        {metrics.recency.label}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Total Sessions</div>
                    <div className="font-mono tabular-nums" style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.1rem' }}>
                      {metrics.totalLogins}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Portal Logins</div>
                  </div>

                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Member Profile Created</div>
                    <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '0.15rem' }}>
                      {metrics.memberSinceFormatted}
                    </div>
                    <div className="font-mono tabular-nums" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{metrics.memberSinceDays} days active</div>
                  </div>
                </div>
              </div>

              {/* Semester Participation Audit Banner */}
              {member.role === 'supervisor' || member.role === 'past_supervisor' ? (
                <div className="studio-card" style={{ padding: '0.9rem 1rem', backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                  <strong>Faculty Advisor:</strong> Chapter Supervisor / Teacher. Exempt from all student participation quotas.
                </div>
              ) : member.role === 'leadership' ? (
                <div className="studio-card" style={{ padding: '0.9rem 1rem', backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', fontSize: '0.82rem', color: 'var(--text-primary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <strong>Leadership:</strong> Exempt from semester project leadership and volunteering quotas per Chapter Rules.
                  </div>
                  {isLeadership && (
                    <button
                      type="button"
                      className="studio-btn-secondary"
                      style={{ fontSize: '0.74rem', padding: '0.32rem 0.7rem' }}
                      onClick={() => {
                        setActiveTab('projects');
                        setShowManualEntryForm(true);
                      }}
                    >
                      Manage Participation Counts &rarr;
                    </button>
                  )}
                </div>
              ) : member.role === 'graduate' || member.role === 'past_leadership' ? null : (
                <div
                  className="studio-card"
                  style={{
                    padding: '1.05rem 1.2rem',
                    backgroundColor: meetsQuota ? 'var(--sig-emerald-bg)' : 'var(--sig-amber-bg)',
                    borderColor: meetsQuota ? 'var(--sig-emerald-border)' : 'var(--sig-amber-border)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.55rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <strong style={{ fontSize: '0.86rem', color: meetsQuota ? 'var(--sig-emerald-text)' : 'var(--sig-amber-text)' }}>
                      Semester Participation Audit ({activeSemester?.name || 'Active Semester'})
                    </strong>
                    <StatusPill tone={meetsQuota ? 'emerald' : 'amber'}>
                      {rules.no_projects_led_required && rules.no_volunteering_required
                        ? 'Quota Waived'
                        : meetsQuota
                        ? 'Quota Satisfied'
                        : 'Quota Unfulfilled'}
                    </StatusPill>
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)', display: 'flex', gap: '1.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span>Projects Led:</span>
                      <strong className="font-mono tabular-nums">
                        {rules.no_projects_led_required ? 'Waived (Exempt)' : `${semLed} / ${rules.required_projects_led} min`}
                      </strong>
                      <span style={{ color: 'var(--text-secondary)' }}>{meetsProjects ? '(Satisfied)' : '(Incomplete)'}</span>
                      {isLeadership && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', marginLeft: '0.25rem' }}>
                          <button
                            type="button"
                            disabled={savingAdjustment || semLed <= 0}
                            onClick={() => handleAdjustCounts(semLed - 1, semesterVolCount)}
                            title="Decrease Projects Led count"
                            style={{ width: '24px', height: '24px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border-strong)', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: '6px', cursor: semLed <= 0 ? 'not-allowed' : 'pointer', opacity: semLed <= 0 ? 0.45 : 1, padding: 0 }}
                          >
                            <Minus size={11} />
                          </button>
                          <button
                            type="button"
                            disabled={savingAdjustment}
                            onClick={() => handleAdjustCounts(semLed + 1, semesterVolCount)}
                            title="Increase Projects Led count"
                            style={{ width: '24px', height: '24px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border-strong)', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: '6px', cursor: 'pointer', padding: 0 }}
                          >
                            <Plus size={11} />
                          </button>
                        </span>
                      )}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span>Times Volunteered:</span>
                      <strong className="font-mono tabular-nums">
                        {rules.no_volunteering_required ? 'Waived (Exempt)' : `${semesterVolCount} / ${rules.required_volunteering} min`}
                      </strong>
                      <span style={{ color: 'var(--text-secondary)' }}>{meetsVolunteering ? '(Satisfied)' : '(Incomplete)'}</span>
                      {isLeadership && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', marginLeft: '0.25rem' }}>
                          <button
                            type="button"
                            disabled={savingAdjustment || semesterVolCount <= 0}
                            onClick={() => handleAdjustCounts(semLed, semesterVolCount - 1)}
                            title="Decrease Times Volunteered count"
                            style={{ width: '24px', height: '24px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border-strong)', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: '6px', cursor: semesterVolCount <= 0 ? 'not-allowed' : 'pointer', opacity: semesterVolCount <= 0 ? 0.45 : 1, padding: 0 }}
                          >
                            <Minus size={11} />
                          </button>
                          <button
                            type="button"
                            disabled={savingAdjustment}
                            onClick={() => handleAdjustCounts(semLed, semesterVolCount + 1)}
                            title="Increase Times Volunteered count"
                            style={{ width: '24px', height: '24px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border-strong)', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)', borderRadius: '6px', cursor: 'pointer', padding: 0 }}
                          >
                            <Plus size={11} />
                          </button>
                        </span>
                      )}
                    </span>
                  </div>
                  {isLeadership && (
                    <div style={{ marginTop: '0.7rem', paddingTop: '0.6rem', borderTop: '1px dashed var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        Need to credit an off-system project or arrange counts?
                      </span>
                      <button
                        type="button"
                        className="studio-btn-secondary"
                        style={{ fontSize: '0.74rem', padding: '0.3rem 0.7rem' }}
                        onClick={() => {
                          setActiveTab('projects');
                          setShowManualEntryForm(true);
                        }}
                      >
                        <Plus size={12} />
                        <span>Log Manual Project / Volunteering</span>
                      </button>
                    </div>
                  )}
                  {!meetsQuota && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--sig-amber-text)', marginTop: '0.45rem', fontStyle: 'italic' }}>
                      *Rule: Members failing to satisfy semester participation requirements trigger Chapter Probation.
                    </div>
                  )}
                </div>
              )}

              {/* Attendance Gauge Spotlight + Telemetry Metrics Grid */}
              <div className="studio-card" style={{ padding: '1.15rem 1.25rem', display: 'flex', alignItems: 'center', gap: '1.35rem', flexWrap: 'wrap' }}>
                <MetricRing
                  percent={metrics.attendanceRatePercent}
                  size={108}
                  strokeWidth={9}
                  color={metrics.attendanceRatePercent < 80 ? 'var(--sig-rose)' : 'var(--sig-emerald)'}
                  centerLabel={`${metrics.attendanceRatePercent}%`}
                  centerSublabel={`(${metrics.rawAttendanceRatePercent}%)`}
                />
                <div style={{ flex: '1 1 220px' }}>
                  <div className="studio-label" style={{ marginBottom: '0.25rem' }}>Attendance Rate</div>
                  <div
                    className="font-mono tabular-nums"
                    title="Main rate excludes excused absences; rate in parentheses includes all scheduled meetings"
                    style={{
                      fontSize: '1.45rem',
                      fontWeight: 700,
                      color: metrics.attendanceRatePercent < 80 ? 'var(--sig-rose-text)' : 'var(--text-primary)',
                    }}
                  >
                    {metrics.attendanceRatePercent}%{' '}
                    <span style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                      ({metrics.rawAttendanceRatePercent}%)
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                    {attendedCount + tardyCount} of {attendanceRecords.length} meetings attended
                  </div>
                  <div style={{ fontSize: '0.75rem', color: excusedCount > 0 ? 'var(--accent-text)' : 'var(--text-muted)', marginTop: '0.15rem', fontWeight: excusedCount > 0 ? 600 : 400 }}>
                    {excusedCount} excused {excusedCount === 1 ? 'absence' : 'absences'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.75rem' }}>
                <div className="studio-well" style={{ padding: '0.9rem 0.8rem', textAlign: 'center' }}>
                  <div className="studio-label" style={{ fontSize: '0.66rem' }}>Effective Absences</div>
                  <div className="font-mono tabular-nums" style={{ fontSize: '1.5rem', fontWeight: 700, color: effectiveAbsences >= absencesForProbation ? 'var(--sig-rose-text)' : 'var(--text-primary)', marginTop: '0.2rem' }}>
                    {effectiveAbsences}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: effectiveAbsences >= absencesForProbation ? 'var(--sig-rose-text)' : 'var(--sig-emerald-text)' }}>
                    {effectiveAbsences >= absencesForProbation ? 'Triggered Probation' : `${metrics.absencesLeftBeforeProbation} left to probation`}
                  </div>
                </div>

                <div className="studio-well" style={{ padding: '0.9rem 0.8rem', textAlign: 'center' }}>
                  <div className="studio-label" style={{ fontSize: '0.66rem' }}>Projects Led</div>
                  <div className="font-mono tabular-nums" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                    {lifetimeLedCount}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--sig-emerald-text)', fontWeight: 600 }}>
                    {semLed} active semester
                  </div>
                </div>

                <div className="studio-well" style={{ padding: '0.9rem 0.8rem', textAlign: 'center' }}>
                  <div className="studio-label" style={{ fontSize: '0.66rem' }}>Volunteered</div>
                  <div className="font-mono tabular-nums" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                    {lifetimeVolCount}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {semesterVolCount} active semester
                  </div>
                </div>

                <div className="studio-well" style={{ padding: '0.9rem 0.8rem', textAlign: 'center' }}>
                  <div className="studio-label" style={{ fontSize: '0.66rem' }}>Proposals</div>
                  <div className="font-mono tabular-nums" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--accent-text)', marginTop: '0.2rem' }}>
                    {allProposals.length}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {pendingProposals.length} in review
                  </div>
                </div>

                <div className="studio-well" style={{ padding: '0.9rem 0.8rem', textAlign: 'center' }}>
                  <div className="studio-label" style={{ fontSize: '0.66rem' }}>Probations</div>
                  <div className="font-mono tabular-nums" style={{ fontSize: '1.5rem', fontWeight: 700, color: (member.probation_count || 0) > 0 ? 'var(--sig-rose-text)' : 'var(--sig-emerald-text)', marginTop: '0.2rem' }}>
                    {member.probation_count || 0}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: member.is_on_probation ? 'var(--sig-amber-text)' : 'var(--text-muted)' }}>
                    {member.is_on_probation ? 'Active Probation' : 'Clean Standing'}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: LOGIN TELEMETRY & SESSIONS */}
          {activeTab === 'logins' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <div className="font-display" style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Member Login Telemetry ({metrics.totalLogins} Lifetime Sessions)
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                    Authentications captured across Web, Mobile, and Tablet devices.
                  </div>
                </div>

                <button
                  type="button"
                  className="studio-btn-secondary"
                  onClick={fetchLoginLogs}
                  disabled={loadingLogs}
                  style={{ fontSize: '0.76rem', padding: '0.38rem 0.8rem' }}
                  title="Refresh login telemetry logs"
                >
                  <RefreshCw size={12} className={loadingLogs ? 'animate-spin' : ''} />
                  <span>{loadingLogs ? 'Refreshing...' : 'Refresh Logs'}</span>
                </button>
              </div>

              <div
                className="studio-card"
                style={{
                  padding: '1rem 1.2rem',
                  backgroundColor: recencyTheme.bg,
                  borderColor: recencyTheme.border,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <div className="studio-label" style={{ color: recencyTheme.color }}>Current Activity Status</div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 700, color: recencyTheme.color, marginTop: '0.18rem' }}>
                    {metrics.recency.label}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                    Last logged in: <span className="font-mono">{member.last_login_at ? new Date(member.last_login_at).toLocaleString() : 'Never'}</span>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div className="studio-label">Total Sessions</div>
                  <div className="font-mono tabular-nums" style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {metrics.totalLogins}
                  </div>
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.65rem' }}>
                  Recent Authentication Sessions ({loginLogs.length} logged events)
                </div>

                {loadingLogs ? (
                  <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                    Loading session logs...
                  </div>
                ) : loginLogs.length === 0 ? (
                  <EmptyCanvas
                    icon={<Clock size={24} />}
                    title="No Login Sessions Logged Yet"
                    description={
                      member.last_login_at
                        ? `Last login recorded at ${new Date(member.last_login_at).toLocaleString()}. Individual session audit logs start from the current release.`
                        : 'This member has not signed in to their CAS NHS account yet.'
                    }
                  />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    {loginLogs.map((log) => {
                      const logDate = new Date(log.logged_in_at);
                      const isDesktop = log.device_type === 'Desktop';
                      const isMobile = log.device_type === 'Mobile';

                      return (
                        <div
                          key={log.id}
                          className="studio-well"
                          style={{
                            padding: '0.78rem 1rem',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '0.75rem',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <div
                              style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '9999px',
                                backgroundColor: 'var(--accent-soft)',
                                border: '1px solid var(--accent-border)',
                                color: 'var(--accent-text)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              {isDesktop ? <Monitor size={16} /> : isMobile ? <Smartphone size={16} /> : <Tablet size={16} />}
                            </div>

                            <div>
                              <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                                {log.browser || 'Web Browser'} • {log.device_type || 'Desktop'}
                              </div>
                              <div className="font-mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                {logDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} at {logDate.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                              </div>
                            </div>
                          </div>

                          <StatusPill tone="neutral">{formatRelativeTime(log.logged_in_at)}</StatusPill>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: PROJECTS & VOLUNTEERING */}
          {activeTab === 'projects' && (
            <>
              {isLeadership && member.role !== 'supervisor' && member.role !== 'past_supervisor' && (
                <section className="studio-well" style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div>
                      <div className="studio-label" style={{ color: 'var(--accent-text)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Sliders size={13} />
                        <span>Leadership Participation &amp; Count Controls</span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        Arrange active semester counts or manually log off-system projects led and volunteering credits.
                      </div>
                    </div>
                    <button
                      type="button"
                      className="studio-btn-primary"
                      onClick={() => setShowManualEntryForm(!showManualEntryForm)}
                      style={{ fontSize: '0.76rem', padding: '0.38rem 0.85rem' }}
                    >
                      <Plus size={13} />
                      <span>{showManualEntryForm ? 'Close Activity Logger' : 'Add Manual Credit'}</span>
                    </button>
                  </div>

                  {adjustmentFeedback && (
                    <div className="studio-card" style={{ padding: '0.55rem 0.85rem', backgroundColor: 'var(--sig-emerald-bg)', borderColor: 'var(--sig-emerald-border)', color: 'var(--sig-emerald-text)', fontSize: '0.78rem', fontWeight: 600 }}>
                      {adjustmentFeedback}
                    </div>
                  )}

                  <div className="responsive-two-col" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.75rem' }}>
                    <div className="studio-card" style={{ padding: '0.9rem' }}>
                      <div className="studio-label">Projects Led Count</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.45rem' }}>
                        <button
                          type="button"
                          disabled={savingAdjustment || semLed <= 0}
                          onClick={() => handleAdjustCounts(semLed - 1, semesterVolCount)}
                          style={{
                            width: '30px',
                            height: '30px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            border: '1px solid var(--border-strong)',
                            borderRadius: '8px',
                            backgroundColor: 'var(--bg-well)',
                            color: 'var(--text-primary)',
                            cursor: semLed <= 0 ? 'not-allowed' : 'pointer',
                            opacity: semLed <= 0 ? 0.5 : 1,
                          }}
                          title="Decrease Projects Led count"
                        >
                          <Minus size={14} />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={99}
                          value={semLed}
                          disabled={savingAdjustment}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            if (!isNaN(val) && val >= 0) {
                              handleAdjustCounts(val, semesterVolCount);
                            }
                          }}
                          className="studio-input font-mono tabular-nums"
                          style={{ width: '58px', height: '30px', textAlign: 'center', padding: '0.2rem', fontSize: '1rem', fontWeight: 700 }}
                          aria-label="Projects Led Count"
                        />
                        <button
                          type="button"
                          disabled={savingAdjustment}
                          onClick={() => handleAdjustCounts(semLed + 1, semesterVolCount)}
                          style={{
                            width: '30px',
                            height: '30px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            border: '1px solid var(--border-strong)',
                            borderRadius: '8px',
                            backgroundColor: 'var(--bg-well)',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                          }}
                          title="Increase Projects Led count"
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>
                        System: {participation.systemSemesterLedCount} • Manual Logs: {participation.manualSemesterLedEntries.length}
                        {participation.ledAdjustment !== 0 && (
                          <span style={{ color: 'var(--accent-text)', fontWeight: 700 }}>
                            {' '}• Adj: {participation.ledAdjustment > 0 ? `+${participation.ledAdjustment}` : participation.ledAdjustment}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="studio-card" style={{ padding: '0.9rem' }}>
                      <div className="studio-label">Times Volunteered Count</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.45rem' }}>
                        <button
                          type="button"
                          disabled={savingAdjustment || semesterVolCount <= 0}
                          onClick={() => handleAdjustCounts(semLed, semesterVolCount - 1)}
                          style={{
                            width: '30px',
                            height: '30px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            border: '1px solid var(--border-strong)',
                            borderRadius: '8px',
                            backgroundColor: 'var(--bg-well)',
                            color: 'var(--text-primary)',
                            cursor: semesterVolCount <= 0 ? 'not-allowed' : 'pointer',
                            opacity: semesterVolCount <= 0 ? 0.5 : 1,
                          }}
                          title="Decrease Times Volunteered count"
                        >
                          <Minus size={14} />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={99}
                          value={semesterVolCount}
                          disabled={savingAdjustment}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            if (!isNaN(val) && val >= 0) {
                              handleAdjustCounts(semLed, val);
                            }
                          }}
                          className="studio-input font-mono tabular-nums"
                          style={{ width: '58px', height: '30px', textAlign: 'center', padding: '0.2rem', fontSize: '1rem', fontWeight: 700 }}
                          aria-label="Times Volunteered Count"
                        />
                        <button
                          type="button"
                          disabled={savingAdjustment}
                          onClick={() => handleAdjustCounts(semLed, semesterVolCount + 1)}
                          style={{
                            width: '30px',
                            height: '30px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            border: '1px solid var(--border-strong)',
                            borderRadius: '8px',
                            backgroundColor: 'var(--bg-well)',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                          }}
                          title="Increase Times Volunteered count"
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>
                        System: {participation.systemSemesterVolCount} • Manual Logs: {participation.manualSemesterVolEntries.length}
                        {participation.volAdjustment !== 0 && (
                          <span style={{ color: 'var(--accent-text)', fontWeight: 700 }}>
                            {' '}• Adj: {participation.volAdjustment > 0 ? `+${participation.volAdjustment}` : participation.volAdjustment}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {(participation.ledAdjustment !== 0 || participation.volAdjustment !== 0) && (
                    <div className="studio-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--accent-text)', backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)', padding: '0.55rem 0.85rem' }}>
                      <span>
                        Manual count offset active ({participation.ledAdjustment >= 0 ? `+${participation.ledAdjustment}` : participation.ledAdjustment} Led, {participation.volAdjustment >= 0 ? `+${participation.volAdjustment}` : participation.volAdjustment} Vol).
                      </span>
                      <button
                        type="button"
                        onClick={handleResetAdjustments}
                        disabled={savingAdjustment}
                        className="studio-btn-ghost"
                        style={{ color: 'var(--accent-text)', fontWeight: 700, textDecoration: 'underline', fontSize: '0.74rem', padding: '0.15rem 0.4rem' }}
                      >
                        Reset Offsets to 0
                      </button>
                    </div>
                  )}

                  {showManualEntryForm && (
                    <form onSubmit={handleAddManualEntry} className="studio-card" style={{ padding: '1rem', borderColor: 'var(--accent-border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                        Log Manual Participation Credit for {member.full_name}
                      </div>

                      <div className="responsive-two-col" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.65rem' }}>
                        <div>
                          <label className="studio-label" style={{ display: 'block', marginBottom: '0.25rem' }}>Credit Type</label>
                          <select className="studio-input" value={manualType} onChange={(e) => setManualType(e.target.value as ManualParticipationType)} style={{ fontSize: '0.8rem' }}>
                            <option value="volunteered">Volunteered at Project (+1 Volunteered)</option>
                            <option value="led">Led / Co-Led Project (+1 Projects Led)</option>
                          </select>
                        </div>

                        <div>
                          <label className="studio-label" style={{ display: 'block', marginBottom: '0.25rem' }}>Project Source</label>
                          <select className="studio-input" value={manualSource} onChange={(e) => setManualSource(e.target.value as 'existing' | 'custom')} style={{ fontSize: '0.8rem' }}>
                            <option value="custom">Custom / Off-System Project Title</option>
                            <option value="existing">Link Existing Chapter Project</option>
                          </select>
                        </div>
                      </div>

                      {manualSource === 'existing' ? (
                        <div>
                          <label className="studio-label" style={{ display: 'block', marginBottom: '0.25rem' }}>Select Chapter Project</label>
                          <select className="studio-input" value={selectedProjectId} onChange={(e) => setSelectedProjectId(e.target.value)} style={{ fontSize: '0.8rem' }}>
                            <option value="">— Select a project ({chapterProposals.length} available) —</option>
                            {chapterProposals.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.project_title} ({p.event_date || 'No date'} • {p.status})
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="responsive-two-col" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.65rem' }}>
                          <div>
                            <label className="studio-label" style={{ display: 'block', marginBottom: '0.25rem' }}>Project / Event Title *</label>
                            <input type="text" className="studio-input" value={customProjectTitle} onChange={(e) => setCustomProjectTitle(e.target.value)} placeholder="e.g., Winter Food Drive, Tutoring Session..." style={{ fontSize: '0.8rem' }} />
                          </div>
                          <div>
                            <label className="studio-label" style={{ display: 'block', marginBottom: '0.25rem' }}>Event Date</label>
                            <input type="date" className="studio-input" value={manualEventDate} onChange={(e) => setManualEventDate(e.target.value)} style={{ fontSize: '0.8rem' }} />
                          </div>
                        </div>
                      )}

                      <div className="responsive-two-col" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.65rem' }}>
                        <div>
                          <label className="studio-label" style={{ display: 'block', marginBottom: '0.25rem' }}>Location</label>
                          <input type="text" className="studio-input" value={manualLocation} onChange={(e) => setManualLocation(e.target.value)} placeholder="CAS Campus" style={{ fontSize: '0.8rem' }} />
                        </div>
                        <div>
                          <label className="studio-label" style={{ display: 'block', marginBottom: '0.25rem' }}>Role / Verification Notes</label>
                          <input
                            type="text"
                            className="studio-input"
                            value={manualRoleDesc}
                            onChange={(e) => setManualRoleDesc(e.target.value)}
                            placeholder={manualType === 'led' ? 'e.g., Co-led off-portal event' : 'e.g., Volunteered 3 hours at booth'}
                            style={{ fontSize: '0.8rem' }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                        <button type="button" className="studio-btn-secondary" onClick={() => setShowManualEntryForm(false)} style={{ fontSize: '0.76rem', padding: '0.35rem 0.78rem' }}>
                          Cancel
                        </button>
                        <button type="submit" className="studio-btn-primary" disabled={savingManualEntry} style={{ fontSize: '0.76rem', padding: '0.35rem 0.85rem' }}>
                          {savingManualEntry ? 'Saving...' : manualType === 'led' ? 'Save Project Led Credit' : 'Save Volunteering Credit'}
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              )}

              {/* Approved Projects Led */}
              <section style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <span className="studio-eyebrow" style={{ color: 'var(--text-primary)' }}>
                    Approved Projects Led or Co-Led ({lifetimeLedCount})
                  </span>
                  {participation.ledAdjustment !== 0 && (
                    <StatusPill tone="cobalt">
                      Includes {participation.ledAdjustment > 0 ? `+${participation.ledAdjustment}` : participation.ledAdjustment} manual adjustment
                    </StatusPill>
                  )}
                </div>
                {loading ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Loading projects...</div>
                ) : ledProjects.length === 0 && participation.manualLifetimeLedEntries.length === 0 ? (
                  <div className="studio-well" style={{ fontSize: '0.82rem', color: 'var(--text-muted)', padding: '0.95rem' }}>
                    No approved projects led yet this year.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    {participation.manualLifetimeLedEntries.map((entry) => (
                      <div key={entry.id} className="studio-card" style={{ padding: '0.8rem 1rem', borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>{entry.project_title}</strong>
                            <StatusPill tone="cobalt">Manual Leadership Credit</StatusPill>
                          </div>
                          {isLeadership && (
                            <button
                              type="button"
                              onClick={() => handleRemoveManualEntry(entry.id, entry.project_title)}
                              title="Remove manual entry"
                              className="studio-btn-ghost"
                              style={{ color: 'var(--sig-rose-text)', padding: '0.2rem' }}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                          Date: {entry.event_date || 'N/A'} {entry.location ? `• Location: ${entry.location}` : ''} {entry.role_description ? `• ${entry.role_description}` : ''}
                        </div>
                      </div>
                    ))}
                    {ledProjects.map((p) => (
                      <div key={p.id} className="studio-well" style={{ padding: '0.8rem 1rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                          <strong style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>{p.project_title}</strong>
                          <StatusPill tone={p.status === 'completed' ? 'cobalt' : 'emerald'} style={{ textTransform: 'capitalize' }}>
                            {p.status.replace('_', ' ')}
                          </StatusPill>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                          Date: {p.event_date} • Location: {p.location} • Volunteers: {p.volunteers_needed}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {pendingProposals.length > 0 && (
                <section style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  <span className="studio-eyebrow" style={{ color: 'var(--text-primary)' }}>
                    Proposals Under Review or Pending ({pendingProposals.length})
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    {pendingProposals.map((p) => (
                      <div key={p.id} className="studio-card" style={{ padding: '0.8rem 1rem', borderColor: 'var(--sig-amber-border)', backgroundColor: 'var(--sig-amber-bg)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                          <strong style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>{p.project_title}</strong>
                          <StatusPill tone="amber" style={{ textTransform: 'capitalize' }}>
                            {p.status === 'pending_supervisor' ? 'Pending Supervisor' : p.status === 'pending_leadership' ? 'Pending Leadership' : p.status.replace('_', ' ')}
                          </StatusPill>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                          Proposed on: {p.created_at ? new Date(p.created_at).toLocaleDateString() : 'N/A'} • Proposals under review do not count towards the semester quota until approved.
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Volunteer History */}
              <section style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <span className="studio-eyebrow" style={{ color: 'var(--text-primary)' }}>
                    Volunteer History ({lifetimeVolCount} Confirmed Volunteered)
                  </span>
                  {participation.volAdjustment !== 0 && (
                    <StatusPill tone="cobalt">
                      Includes {participation.volAdjustment > 0 ? `+${participation.volAdjustment}` : participation.volAdjustment} manual adjustment
                    </StatusPill>
                  )}
                </div>
                {volunteerHistory.length === 0 && participation.manualLifetimeVolEntries.length === 0 ? (
                  <div className="studio-well" style={{ fontSize: '0.82rem', color: 'var(--text-muted)', padding: '0.95rem' }}>
                    No volunteer activities recorded yet.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {participation.manualLifetimeVolEntries.map((entry) => (
                      <div key={entry.id} className="studio-card" style={{ padding: '0.75rem 0.95rem', borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)', fontSize: '0.82rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                        <div>
                          <div style={{ fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <span>{entry.project_title}</span>
                            <StatusPill tone="cobalt">Manual Leadership Credit</StatusPill>
                          </div>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                            {entry.role_description || 'Confirmed Volunteer'} • Date: {entry.event_date || (entry.created_at ? new Date(entry.created_at).toLocaleDateString() : 'N/A')}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <StatusPill tone="emerald">Confirmed Volunteered</StatusPill>
                          {isLeadership && (
                            <button
                              type="button"
                              onClick={() => handleRemoveManualEntry(entry.id, entry.project_title)}
                              title="Remove manual entry"
                              className="studio-btn-ghost"
                              style={{ color: 'var(--sig-rose-text)', padding: '0.2rem' }}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {volunteerHistory.map((v) => {
                      const projTitle = projectTitleMap.get(v.project_id);
                      return (
                        <div key={v.id} className="studio-well" style={{ padding: '0.75rem 0.95rem', fontSize: '0.82rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                          <div>
                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                              {projTitle ? `${projTitle} — ` : ''}{v.role_description || 'Chapter Volunteer'}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                              Applied: {v.created_at ? new Date(v.created_at).toLocaleDateString() : 'N/A'}
                            </div>
                          </div>
                          {v.attended || v.status === 'confirmed' ? (
                            <StatusPill tone="emerald">Confirmed Volunteered</StatusPill>
                          ) : v.status === 'accepted' ? (
                            <StatusPill tone="cobalt">Accepted (In Progress)</StatusPill>
                          ) : v.status === 'declined' ? (
                            <StatusPill tone="neutral">Declined</StatusPill>
                          ) : (
                            <StatusPill tone="amber">Pending Review</StatusPill>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {/* TAB 4: ATTENDANCE */}
          {activeTab === 'attendance' && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div className="studio-eyebrow" style={{ color: 'var(--text-primary)' }}>
                Meeting Attendance Record ({attendedCount} Present, {tardyCount} Tardy, {excusedCount} Excused / {attendanceRecords.length} Total)
              </div>
              <div className="studio-well" style={{ padding: '1.1rem 1.25rem', fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span><strong>Present:</strong></span>
                  <span className="font-mono tabular-nums" style={{ fontWeight: 600, color: 'var(--sig-emerald-text)' }}>{attendedCount} meetings</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span><strong>Tardies:</strong></span>
                  <span className="font-mono tabular-nums" style={{ fontWeight: 600, color: tardyCount >= tardiesPerAbsence ? 'var(--sig-amber-text)' : 'var(--text-primary)' }}>
                    {tardyCount} meetings ({tardiesPerAbsence} tardies = 1 unexcused absence)
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span><strong>Excused Absences:</strong></span>
                  <span className="font-mono tabular-nums" style={{ fontWeight: 600, color: excusedCount > 0 ? 'var(--accent-text)' : 'var(--text-primary)' }}>
                    {excusedCount} {excusedCount === 1 ? 'meeting' : 'meetings'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span><strong>Unexcused Absences:</strong></span>
                  <span className="font-mono tabular-nums" style={{ fontWeight: 600, color: absenceCount > 0 ? 'var(--sig-rose-text)' : 'var(--text-primary)' }}>
                    {absenceCount} meetings
                  </span>
                </div>
                <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.65rem', display: 'flex', justifyContent: 'space-between', color: effectiveAbsences >= absencesForProbation ? 'var(--sig-rose-text)' : 'var(--text-primary)' }}>
                  <strong>Effective Absences:</strong>
                  <strong className="font-mono tabular-nums">
                    {effectiveAbsences} / {absencesForProbation} Max {effectiveAbsences >= absencesForProbation ? '(Probation Triggered)' : `(${metrics.absencesLeftBeforeProbation} remaining)`}
                  </strong>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Sticky Sheet Footer */}
        <div
          style={{
            padding: '0.95rem 1.5rem',
            borderTop: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-elevated)',
            display: 'flex',
            justifyContent: 'flex-end',
            flexShrink: 0,
          }}
        >
          <button type="button" className="studio-btn-secondary" onClick={onClose}>
            Close Profile
          </button>
        </div>
      </div>
    </div>
  );
};
