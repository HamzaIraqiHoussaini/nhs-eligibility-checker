import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import { useChapterRules } from '../../hooks/useChapterRules';
import { Award, AlertTriangle, ShieldAlert, ArrowRight, Users, ShieldCheck, CheckCircle2, FileText, BookOpen } from 'lucide-react';
import { getRestorationEligibility } from '../../lib/probation';
import {
  fetchManualParticipationLedger,
  computeMemberParticipationCounts,
} from '../../lib/manualParticipationHelper';
import { MetricRing, StatusPill, EmptyCanvas } from '../ui/StudioPrimitives';

interface MemberDashboardProps {
  onNavigate: (tab: string) => void;
}

interface ActivityRecordItem {
  id: string;
  title: string;
  role: 'Project Lead' | 'Peer Volunteer';
  date: string;
  status: string;
  verified: boolean;
}

export const MemberDashboard: React.FC<MemberDashboardProps> = ({ onNavigate }) => {
  const {
    user,
    session,
    profile,
    role,
    isLeadership: authIsLeadership,
    isSupervisor: authIsSupervisor,
    isAdministrator: authIsAdministrator,
    isRestricted: authIsRestricted,
    isGraduated: authIsGraduated,
  } = useAuth();
  const { rules } = useChapterRules();
  const [projectCount, setProjectCount] = useState(0);
  const [volunteerCount, setVolunteerCount] = useState(0);
  const [attendanceStats, setAttendanceStats] = useState({
    attended: 0,
    total: 0,
    absences: 0,
    tardies: 0,
    excused: 0,
  });
  const [semesterProjectsLed, setSemesterProjectsLed] = useState(0);
  const [semesterVolunteered, setSemesterVolunteered] = useState(0);
  const [activeSemesterName, setActiveSemesterName] = useState('Current Semester');
  const [activityRecords, setActivityRecords] = useState<ActivityRecordItem[]>([]);
  const [pendingCoLeaderCount, setPendingCoLeaderCount] = useState(0);

  useEffect(() => {
    if (!user) return;

    const loadStats = async () => {
      const userEmailLower = (user.email || '').toLowerCase().trim();
      const [
        { data: activeSem },
        { data: allProposalsData },
        { data: allVols },
        ledgerData,
        { count: inviteCount },
      ] = await Promise.all([
        supabase.from('semesters').select('*').eq('is_active', true).maybeSingle(),
        supabase
          .from('project_proposals')
          .select('id, project_title, title, creator_id, creator_email, co_leader_emails, semester_id, event_date, status'),
        supabase
          .from('project_volunteers')
          .select('id, user_id, student_email, project_id, attended, status')
          .eq('user_id', user.id),
        fetchManualParticipationLedger(),
        userEmailLower
          ? supabase
              .from('project_co_leaders')
              .select('id', { count: 'exact', head: true })
              .ilike('co_leader_email', userEmailLower)
              .eq('status', 'pending')
          : Promise.resolve({ count: 0 } as any),
      ]);

      setPendingCoLeaderCount(Number(inviteCount) || 0);

      if (activeSem?.name) {
        setActiveSemesterName(activeSem.name);
      }

      const allChapterProposals = allProposalsData || [];
      const proposalMap = new Map<string, any>();
      allChapterProposals.forEach((p: any) => proposalMap.set(p.id, p));

      const userProposals = allChapterProposals.filter((p: any) => {
        const isCreator =
          p.creator_id === user.id || (p.creator_email || '').toLowerCase().trim() === userEmailLower;
        const isCoLeader =
          Array.isArray(p.co_leader_emails) &&
          p.co_leader_emails.some((e: string) => (e || '').toLowerCase().trim() === userEmailLower);
        return isCreator || isCoLeader;
      });

      const semApprovedProposals = allChapterProposals.filter(
        (p: any) =>
          (p.status === 'approved' || p.status === 'completed') &&
          (!activeSem ||
            !p.semester_id ||
            p.semester_id === activeSem.id ||
            (p.event_date && p.event_date >= activeSem.start_date && p.event_date <= activeSem.end_date))
      );
      const semProposalIdSet = new Set<string>(semApprovedProposals.map((p: any) => p.id));

      const counts = computeMemberParticipationCounts({
        member: { id: user.id, email: user.email || '' },
        proposals: allChapterProposals,
        volunteers: allVols || [],
        semesterProposalIds: semProposalIdSet,
        activeSemester: activeSem,
        ledger: ledgerData,
      });

      setProjectCount(Math.max(userProposals.length, counts.lifetimeLedCount));
      setSemesterProjectsLed(counts.semesterLedCount);
      setVolunteerCount(counts.lifetimeVolCount);
      setSemesterVolunteered(counts.semesterVolCount);

      const records: ActivityRecordItem[] = [];
      userProposals.forEach((p: any) => {
        const isVerified = p.status === 'approved' || p.status === 'completed';
        records.push({
          id: `lead-${p.id}`,
          title: p.project_title || p.title || 'Chapter Initiative',
          role: 'Project Lead',
          date: p.event_date || 'Scheduled',
          status:
            p.status === 'completed'
              ? 'Completed'
              : p.status === 'approved'
              ? 'Advisor Verified'
              : p.status === 'pending_administrator' || p.status === 'pending_admin'
              ? 'Stage 3 Review'
              : p.status === 'pending_supervisor'
              ? 'Stage 2 Review'
              : 'Pending Review',
          verified: isVerified,
        });
      });

      (allVols || []).forEach((v: any) => {
        const proj = proposalMap.get(v.project_id);
        const isVerified = v.attended === true || v.status === 'completed' || v.status === 'confirmed';
        records.push({
          id: `vol-${v.id}`,
          title: proj?.project_title || proj?.title || 'Chapter Service Initiative',
          role: 'Peer Volunteer',
          date: proj?.event_date || 'Recorded',
          status: isVerified ? 'Verified' : 'Registered',
          verified: isVerified,
        });
      });

      setActivityRecords(records.slice(0, 8));

      let attQuery = supabase.from('meeting_attendance').select('status').eq('user_id', user.id);

      if (activeSem) {
        const { data: semMeetings } = await supabase
          .from('meetings')
          .select('id')
          .gte('meeting_date', activeSem.start_date)
          .lte('meeting_date', activeSem.end_date);
        const meetingIds = (semMeetings || []).map((m: any) => m.id);

        if (meetingIds.length === 0) {
          setAttendanceStats({ attended: 0, total: 0, absences: 0, tardies: 0, excused: 0 });
          return;
        }
        attQuery = attQuery.in('meeting_id', meetingIds);
      }

      const { data: attData } = await attQuery;
      if (attData) {
        const attended = attData.filter((a) => a.status === 'present').length;
        const tardies = attData.filter((a) => a.status === 'tardy').length;
        const absences = attData.filter((a) => a.status === 'absent').length;
        const excused = attData.filter((a) => a.status === 'excused').length;
        setAttendanceStats({ attended, total: attData.length, absences, tardies, excused });
      }
    };

    loadStats();
  }, [user, session?.access_token, profile?.id, profile?.role, profile?.grade_level, authIsLeadership]);

  const isRestricted =
    authIsRestricted || profile?.is_restricted || profile?.role === 'kicked_out';
  const isGraduated =
    authIsGraduated ||
    profile?.role === 'graduate' ||
    profile?.role === 'past_leadership' ||
    profile?.role === 'past_member';
  const isOnProbation = profile?.is_on_probation;
  const isLeadership =
    authIsLeadership || role === 'leadership' || profile?.role === 'leadership';
  const isSupervisor =
    authIsSupervisor || role === 'supervisor' || profile?.role === 'supervisor';
  const isAdministrator =
    authIsAdministrator || role === 'administrator' || profile?.role === 'administrator';

  const tardiesPerAbsence = rules.tardies_per_absence || 3;
  const absencesForProbation = rules.absences_for_probation || 2;
  const effectiveAbsences =
    attendanceStats.absences + Math.floor(attendanceStats.tardies / tardiesPerAbsence);
  const remainingBeforeProbation = Math.max(0, absencesForProbation - effectiveAbsences);

  const memberDisplayName =
    profile?.full_name ||
    (user?.email?.toLowerCase() === 'hiraqihoussaini@cas.ac.ma'
      ? 'Hamza Iraqi Houssaini'
      : user?.email?.split('@')[0] || 'NHS Member');

  const isProjectsSatisfied =
    rules.no_projects_led_required || semesterProjectsLed >= rules.required_projects_led;
  const isVolunteeringSatisfied =
    rules.no_volunteering_required || semesterVolunteered >= rules.required_volunteering;
  const projectsPct =
    rules.no_projects_led_required || rules.required_projects_led <= 0
      ? 100
      : Math.min(100, Math.round((semesterProjectsLed / rules.required_projects_led) * 100));
  const volPct =
    rules.no_volunteering_required || rules.required_volunteering <= 0
      ? 100
      : Math.min(100, Math.round((semesterVolunteered / rules.required_volunteering) * 100));

  const attendedOrTardy = attendanceStats.attended + attendanceStats.tardies;
  const countableMeetings = Math.max(0, attendanceStats.total - attendanceStats.excused);
  const attendancePct =
    countableMeetings > 0 ? Math.round((attendedOrTardy / countableMeetings) * 100) : 100;
  const rawAttendancePct =
    attendanceStats.total > 0 ? Math.round((attendedOrTardy / attendanceStats.total) * 100) : 100;

  return (
    <div className="studio-enter">
      {/* Standing Hero Bento Card */}
      <section
        className="studio-card"
        style={{
          padding: '1.6rem',
          marginBottom: '1.15rem',
          backgroundColor: 'var(--bg-surface)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1.25rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginBottom: '0.65rem' }}>
            <StatusPill tone="cobalt" dot>{activeSemesterName}</StatusPill>
            <StatusPill
              tone={
                isGraduated
                  ? 'neutral'
                  : isRestricted
                  ? 'rose'
                  : isOnProbation
                  ? 'amber'
                  : 'emerald'
              }
            >
              {isGraduated
                ? 'Graduated with Honors'
                : isRestricted
                ? 'Account Restricted'
                : isOnProbation
                ? `Active Probation (#${profile?.probation_count || 1})`
                : 'Good Standing'}
            </StatusPill>
            {!isSupervisor && !isAdministrator && profile?.grade_level && (
              <StatusPill tone="neutral" style={{ fontFamily: 'var(--font-mono)' }}>
                Grade {profile.grade_level}
              </StatusPill>
            )}
          </div>

          <h1 className="font-display" style={{ margin: 0, fontSize: 'clamp(1.65rem, 3vw, 2.25rem)', fontWeight: 700, lineHeight: 1.1 }}>
            {memberDisplayName}
          </h1>
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            {isSupervisor
              ? 'Faculty Advisor · CAS National Honor Society'
              : isAdministrator
              ? 'Upper School Administration · Executive Governance'
              : isLeadership
              ? 'Executive Officer · CAS National Honor Society'
              : 'Member Dashboard · Casablanca American School Chapter'}
          </p>
        </div>

        {!isRestricted && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
            <button type="button" onClick={() => onNavigate('screener')} className="studio-btn-secondary">
              <CheckCircle2 size={15} /> Verify Report Card
            </button>
            <button type="button" onClick={() => onNavigate('projects')} className="studio-btn-primary">
              <FileText size={15} /> Opportunities &amp; Projects
            </button>
          </div>
        )}
      </section>

      {/* Pending Co-Leader Invitation Alert */}
      {!isRestricted && !isGraduated && pendingCoLeaderCount > 0 && (
        <div
          className="studio-card"
          style={{
            padding: '1rem 1.25rem',
            marginBottom: '1.15rem',
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent-border)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: '10px',
                backgroundColor: 'var(--accent)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Users size={17} />
            </div>
            <div style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>
              You have <strong>{pendingCoLeaderCount}</strong> pending co-leadership invitation
              {pendingCoLeaderCount > 1 ? 's' : ''} awaiting your response in Opportunities &amp; Projects.
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('projects')}
            className="studio-btn-primary"
            style={{ fontSize: '0.8rem', padding: '0.45rem 0.9rem' }}
          >
            Review Invitation <ArrowRight size={13} />
          </button>
        </div>
      )}

      {/* Standing Banners */}
      {isGraduated ? (
        <div
          className="studio-card"
          style={{
            padding: '1.25rem 1.4rem',
            marginBottom: '1.15rem',
            borderColor: 'var(--border-strong)',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <Award size={26} style={{ color: 'var(--accent-text)', flexShrink: 0 }} />
          <div>
            <div className="font-display" style={{ fontWeight: 700, fontSize: '1.05rem' }}>
              {profile?.role === 'past_leadership'
                ? 'National Honor Society Past Leadership · Service Concluded'
                : 'National Honor Society Graduate · Honors Conferred'}
            </div>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              {profile?.role === 'past_leadership'
                ? 'Thank you for your dedicated executive leadership service. You have completed your active chapter tenure.'
                : 'Congratulations! You have completed your active National Honor Society service requirements and officially graduated with chapter honors.'}
            </p>
          </div>
        </div>
      ) : isRestricted ? (
        <div
          className="studio-card"
          style={{
            padding: '1.35rem',
            marginBottom: '1.15rem',
            backgroundColor: 'var(--sig-rose-bg)',
            borderColor: 'var(--sig-rose-border)',
            display: 'flex',
            gap: '1rem',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
          }}
        >
          <ShieldAlert size={26} style={{ color: 'var(--sig-rose-text)', flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1 }}>
            <div className="font-display" style={{ fontWeight: 700, fontSize: '1.08rem', color: 'var(--sig-rose-text)' }}>
              Membership Dismissed · Account Restricted
            </div>
            <p style={{ margin: '0.4rem 0 0.75rem', fontSize: '0.86rem', color: 'var(--text-primary)' }}>
              {profile?.restricted_reason ||
                'You have accumulated two probations, which violates official CAS NHS Chapter rules. Membership privileges and project proposal submissions are now locked.'}
            </p>
            {(() => {
              const eligibility = getRestorationEligibility(profile);
              if (eligibility.canRestore) {
                return (
                  <div
                    className="studio-well"
                    style={{
                      padding: '0.75rem 0.9rem',
                      borderColor: 'var(--sig-rose-border)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      fontSize: '0.8rem',
                    }}
                  >
                    <div>
                      <strong>7-Day Appeal Window Active:</strong> You have <strong>{eligibility.timeRemainingText}</strong> to appeal to Chapter Leadership for restoration to Probation #1.
                    </div>
                    <StatusPill tone="rose">Restorable</StatusPill>
                  </div>
                );
              }
              return (
                <div className="studio-well" style={{ padding: '0.75rem 0.9rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  <strong>Appeal Window Expired:</strong> The 7-day post-dismissal restoration window has concluded. Chapter dismissal is finalized.
                </div>
              );
            })()}
          </div>
        </div>
      ) : isOnProbation ? (
        <div
          className="studio-card"
          style={{
            padding: '1.25rem 1.4rem',
            marginBottom: '1.15rem',
            backgroundColor: 'var(--sig-amber-bg)',
            borderColor: 'var(--sig-amber-border)',
            display: 'flex',
            gap: '0.9rem',
            alignItems: 'flex-start',
          }}
        >
          <AlertTriangle size={24} style={{ color: 'var(--sig-amber-text)', flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1 }}>
            <div className="font-display" style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--sig-amber-text)' }}>
              Active Chapter Probation (#{profile?.probation_count || 1})
            </div>
            <p style={{ margin: '0.35rem 0 0.6rem', fontSize: '0.86rem', color: 'var(--text-primary)' }}>
              <strong>Reason:</strong>{' '}
              {profile?.probation_reason === 'grades'
                ? 'Academic Standard (Report card average fell below required threshold)'
                : profile?.probation_reason === 'behavior'
                ? 'Conduct & Effort (Received AE or BE marks on report card)'
                : profile?.probation_reason === 'attendance'
                ? `Attendance Violation (Accumulated ${rules.absences_for_probation || 2} unexcused meeting absences)`
                : 'Trimester Inactivity (No NHS activity logged in current trimester)'}
            </p>
            {profile?.probation_notes && (
              <div className="studio-well" style={{ padding: '0.6rem 0.85rem', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                <strong style={{ color: 'var(--text-primary)' }}>Leadership Note:</strong> {profile.probation_notes}
              </div>
            )}
            <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--sig-amber-text)' }}>
              Warning: Accumulating a 2nd probation results in chapter dismissal.
            </div>
          </div>
        </div>
      ) : null}

      {/* 3-Tile Bento Telemetry Grid */}
      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        {/* Tile 1: Projects Led */}
        <div className="studio-card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="studio-label">Projects Led</span>
            <StatusPill tone={isProjectsSatisfied || isLeadership || isSupervisor ? 'emerald' : 'cobalt'}>
              {isLeadership || isSupervisor ? 'Exempt' : isProjectsSatisfied ? 'Met' : 'In Progress'}
            </StatusPill>
          </div>

          <div>
            <div className="font-display tabular-nums" style={{ fontSize: '2.15rem', fontWeight: 700, lineHeight: 1 }}>
              {isLeadership || isSupervisor || rules.no_projects_led_required
                ? semesterProjectsLed
                : `${semesterProjectsLed} / ${rules.required_projects_led}`}
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 6 }}>
              {isLeadership || isSupervisor
                ? `Officer / Advisor exempt (${projectCount} lifetime)`
                : rules.no_projects_led_required
                ? `Quota waived this term (${projectCount} lifetime)`
                : isProjectsSatisfied
                ? 'Semester leadership quota satisfied'
                : `Lead ${rules.required_projects_led} approved project(s) this term`}
            </div>
          </div>

          <div style={{ height: 6, borderRadius: '9999px', backgroundColor: 'var(--bg-well)', overflow: 'hidden' }}>
            <div
              style={{
                width: `${isLeadership || isSupervisor ? 100 : projectsPct}%`,
                height: '100%',
                backgroundColor: 'var(--accent)',
                transition: 'width 0.4s ease',
              }}
            />
          </div>
        </div>

        {/* Tile 2: Volunteering */}
        <div className="studio-card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="studio-label">Service Volunteering</span>
            <StatusPill tone={isVolunteeringSatisfied || isLeadership || isSupervisor ? 'emerald' : 'amber'}>
              {isLeadership || isSupervisor ? 'Exempt' : isVolunteeringSatisfied ? 'Met' : 'In Progress'}
            </StatusPill>
          </div>

          <div>
            <div className="font-display tabular-nums" style={{ fontSize: '2.15rem', fontWeight: 700, lineHeight: 1 }}>
              {isLeadership || isSupervisor || rules.no_volunteering_required
                ? semesterVolunteered
                : `${semesterVolunteered} / ${rules.required_volunteering}`}
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 6 }}>
              {isLeadership || isSupervisor
                ? `Voluntary peer support (${volunteerCount} lifetime)`
                : rules.no_volunteering_required
                ? `Quota waived this term (${volunteerCount} lifetime)`
                : isVolunteeringSatisfied
                ? 'Semester volunteering quota satisfied'
                : `Volunteer in ${rules.required_volunteering} peer project(s)`}
            </div>
          </div>

          <div style={{ height: 6, borderRadius: '9999px', backgroundColor: 'var(--bg-well)', overflow: 'hidden' }}>
            <div
              style={{
                width: `${isLeadership || isSupervisor ? 100 : volPct}%`,
                height: '100%',
                backgroundColor: 'var(--sig-emerald)',
                transition: 'width 0.4s ease',
              }}
            />
          </div>
        </div>

        {/* Tile 3: Attendance Gauge */}
        <div className="studio-card" style={{ padding: '1.35rem', display: 'flex', alignItems: 'center', gap: '1.15rem' }}>
          <MetricRing
            percent={attendancePct}
            size={98}
            strokeWidth={8}
            color={effectiveAbsences >= absencesForProbation ? 'var(--sig-rose)' : attendancePct < 85 ? 'var(--sig-amber)' : 'var(--sig-emerald)'}
            centerLabel={`${attendancePct}%`}
            centerSublabel={`(${rawAttendancePct}%)`}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginBottom: 6 }}>
              <span className="studio-label">Attendance</span>
              <StatusPill tone={effectiveAbsences >= absencesForProbation ? 'rose' : 'emerald'}>
                {effectiveAbsences >= absencesForProbation ? 'Probation' : `${remainingBeforeProbation} Left`}
              </StatusPill>
            </div>
            <div className="font-mono tabular-nums" style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
              {attendedOrTardy} / {attendanceStats.total} meetings
            </div>
            <div className="tabular-nums" style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>
              {attendanceStats.absences} absent · {attendanceStats.tardies} tardy ·{' '}
              <strong style={{ color: 'var(--accent-text)' }}>{attendanceStats.excused} excused</strong>
            </div>
            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 4 }}>
              Main % excludes excused; (parentheses) includes all
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Asymmetric Activity + Quick Launch Bento */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '1.15rem',
          alignItems: 'start',
        }}
      >
        {/* Activity Feed */}
        <div className="studio-card" style={{ padding: '1.35rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.18rem', fontWeight: 700 }}>
                Service &amp; Leadership Record
              </h2>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                {activityRecords.length} recent entries · {activeSemesterName}
              </div>
            </div>
            {!isRestricted && (
              <button
                type="button"
                className="studio-btn-secondary"
                style={{ fontSize: '0.76rem', padding: '0.38rem 0.75rem' }}
                onClick={() => onNavigate('projects')}
              >
                View Projects
              </button>
            )}
          </div>

          {activityRecords.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {activityRecords.map((item) => (
                <div
                  key={item.id}
                  className="studio-well"
                  style={{
                    padding: '0.75rem 0.95rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.75rem',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.title}
                    </div>
                    <div className="font-mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      {item.role} · {item.date}
                    </div>
                  </div>
                  <StatusPill tone={item.verified ? 'emerald' : 'amber'}>
                    {item.status}
                  </StatusPill>
                </div>
              ))}
            </div>
          ) : (
            <EmptyCanvas
              icon={<FileText size={20} />}
              title="No activity logged this semester"
              description="Propose a chapter initiative or sign up to volunteer on a peer project."
              action={
                !isRestricted && (
                  <button type="button" className="studio-btn-primary" onClick={() => onNavigate('projects')}>
                    Browse Projects
                  </button>
                )
              }
            />
          )}
        </div>

        {/* Resources & Governance Summary */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {!isRestricted &&
            [
              {
                tag: 'Projects',
                badge: `Max ${rules.max_projects_per_semester || 2} / Term`,
                title: 'Propose or Volunteer for an Initiative',
                desc: 'Launch a student-led competition, tutoring initiative, or community service project, or join a peer team.',
                tab: 'projects',
                icon: <FileText size={16} />,
              },
              {
                tag: 'Academic Eligibility',
                badge: '5.80 / 5.60 HL',
                title: 'Transcript & Report Card Screener',
                desc: 'Scan your CAS semester report card locally to verify unweighted IB GPA and conduct marks.',
                tab: 'screener',
                icon: <CheckCircle2 size={16} />,
              },
              {
                tag: 'Chapter Rules',
                badge: 'Bylaws',
                title: 'Chapter Rules & Standing Guide',
                desc: 'Inspect GPA cutoffs, active quotas, general assembly attendance policy, and probation rules.',
                tab: 'rules',
                icon: <BookOpen size={16} />,
              },
            ].map((res) => (
              <button
                key={res.tag}
                type="button"
                onClick={() => onNavigate(res.tab)}
                className="studio-card studio-card-interactive"
                style={{
                  padding: '1.15rem 1.25rem',
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: '1rem',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.35rem' }}>
                    <span style={{ color: 'var(--accent-text)', display: 'inline-flex' }}>{res.icon}</span>
                    <span className="studio-eyebrow">{res.tag}</span>
                  </div>
                  <div className="font-display" style={{ fontSize: '1.02rem', fontWeight: 700, marginBottom: '0.25rem' }}>
                    {res.title}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    {res.desc}
                  </div>
                </div>
                <StatusPill tone="neutral">{res.badge}</StatusPill>
              </button>
            ))}

          <div className="studio-well" style={{ padding: '1rem 1.15rem', display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
            <ShieldCheck size={18} style={{ color: 'var(--accent-text)', flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Three-Stage Chapter Verification
              </div>
              <p style={{ margin: '0.2rem 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Student proposals move sequentially through (1) Student Leadership, (2) the NHS Supervisor, and (3) Upper School Administration before conferring semester credit.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
