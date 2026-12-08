import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useConfirm } from '../../context/ConfirmContext';
import { useChapterRules } from '../../hooks/useChapterRules';
import type { Meeting, Profile, AttendanceStatus } from '../../types/nhs';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Save,
  ChevronLeft,
  ChevronRight,
  CheckCheck,
  RotateCcw,
} from 'lucide-react';
import { StudioHeader, StatusPill, EmptyCanvas } from '../ui/StudioPrimitives';

function getMondaysInMonth(year: number, month: number): string[] {
  const mondays: string[] = [];
  const date = new Date(year, month, 1);
  while (date.getMonth() === month) {
    if (date.getDay() === 1) {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      mondays.push(`${y}-${m}-${d}`);
    }
    date.setDate(date.getDate() + 1);
  }
  return mondays;
}

function formatMondayDisplay(dateStr: string): { dayNum: string; monthShort: string; fullDate: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const monthShort = date.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
  const dayNum = String(d).padStart(2, '0');
  const fullDate = date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  return { dayNum, monthShort, fullDate };
}

interface MeetingSummary {
  present: number;
  tardy: number;
  absent: number;
  excused: number;
  total: number;
}

export const AttendanceSheet: React.FC = () => {
  const { user } = useAuth();
  const { alert } = useConfirm();
  const { rules } = useChapterRules();
  const today = new Date();
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth());

  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [members, setMembers] = useState<Profile[]>([]);
  const [attendanceSummaries, setAttendanceSummaries] = useState<Record<string, MeetingSummary>>({});

  // Active Attendance Sheet View (Defaults to first Monday of the month)
  const [selectedMondayDate, setSelectedMondayDate] = useState<string | null>(null);
  const [activeMeeting, setActiveMeeting] = useState<Meeting | null>(null);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, AttendanceStatus>>({});
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const mondays = getMondaysInMonth(currentYear, currentMonth);

  const loadData = async () => {
    try {
      // 1. Fetch meetings
      const { data: mData } = await supabase
        .from('meetings')
        .select('*')
        .order('meeting_date', { ascending: false });
      const fetchedMeetings = (mData as Meeting[]) || [];
      setMeetings(fetchedMeetings);

      // 2. Fetch all members (exclude graduated, kicked out/restricted, and supervisors)
      const { data: pData } = await supabase
        .from('profiles')
        .select('*')
        .order('full_name', { ascending: true });

      const allProfiles = (pData as Profile[]) || [];
      const activeMembers = allProfiles.filter((m) => {
        const isGraduated = m.role === 'graduate' || m.role === 'past_leadership' || m.role === 'past_member';
        const isKickedOut = m.is_restricted === true || m.role === 'kicked_out';
        const isSupervisor = m.role === 'supervisor' || m.role === 'past_supervisor';
        return !isGraduated && !isKickedOut && !isSupervisor;
      });
      setMembers(activeMembers);

      // 3. Compute attendance summaries for all meetings (scoped strictly to active members)
      if (fetchedMeetings.length > 0) {
        const meetingIds = fetchedMeetings.map((m) => m.id);
        const { data: aData } = await supabase
          .from('meeting_attendance')
          .select('meeting_id, user_id, status')
          .in('meeting_id', meetingIds);

        const summaryMap: Record<string, MeetingSummary> = {};
        fetchedMeetings.forEach((m) => {
          summaryMap[m.meeting_date] = { present: 0, tardy: 0, absent: 0, excused: 0, total: 0 };
        });

        const activeMemberIdSet = new Set(activeMembers.map((m) => m.id));

        aData?.forEach((row: any) => {
          if (!activeMemberIdSet.has(row.user_id)) return;
          const meeting = fetchedMeetings.find((m) => m.id === row.meeting_id);
          if (meeting) {
            const sum = summaryMap[meeting.meeting_date];
            if (sum) {
              sum.total++;
              if (row.status === 'present') sum.present++;
              else if (row.status === 'tardy') sum.tardy++;
              else if (row.status === 'absent') sum.absent++;
              else if (row.status === 'excused') sum.excused++;
            }
          }
        });
        setAttendanceSummaries(summaryMap);
      }
    } catch (err) {
      console.error('Failed loading meeting attendance data:', err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Auto-select first Monday if none selected
  useEffect(() => {
    if (mondays.length > 0 && (!selectedMondayDate || !mondays.includes(selectedMondayDate))) {
      handleSelectMonday(mondays[0]);
    }
  }, [currentYear, currentMonth, meetings]);

  const handleSelectMonday = async (dateStr: string) => {
    setSelectedMondayDate(dateStr);
    setSaveSuccess(false);

    try {
      const { fullDate } = formatMondayDisplay(dateStr);
      let { data: meeting, error: mErr } = await supabase
        .from('meetings')
        .select('*')
        .eq('meeting_date', dateStr)
        .maybeSingle();

      if (mErr) throw mErr;

      if (!meeting) {
        const { data: newMeeting, error: insErr } = await supabase
          .from('meetings')
          .upsert(
            {
              title: fullDate,
              meeting_date: dateStr,
              created_by: user?.id,
            },
            { onConflict: 'meeting_date' }
          )
          .select()
          .single();

        if (insErr) throw insErr;
        meeting = newMeeting;
        setMeetings((prev) => {
          const rest = prev.filter((m) => m.meeting_date !== dateStr);
          return [meeting!, ...rest];
        });
      }

      setActiveMeeting(meeting);

      const { data: attData } = await supabase
        .from('meeting_attendance')
        .select('user_id, status')
        .eq('meeting_id', meeting.id);

      const map: Record<string, AttendanceStatus> = {};
      attData?.forEach((a: any) => {
        map[a.user_id] = a.status as AttendanceStatus;
      });
      setAttendanceMap(map);
    } catch (err) {
      console.error('Failed to open Monday attendance sheet:', err);
    }
  };

  const handleStatusChange = (userId: string, targetStatus: AttendanceStatus) => {
    setAttendanceMap((prev) => {
      const next = { ...prev };
      if (next[userId] === targetStatus) {
        delete next[userId]; // Toggle back to pending
      } else {
        next[userId] = targetStatus;
      }
      return next;
    });
  };

  const handleMarkAllPresent = () => {
    const map: Record<string, AttendanceStatus> = {};
    members.forEach((m) => {
      map[m.id] = 'present';
    });
    setAttendanceMap(map);
  };

  const handleClear = () => {
    setAttendanceMap({});
  };

  const handleSaveAttendance = async () => {
    if (!activeMeeting) return;
    setSaving(true);
    setSaveSuccess(false);

    try {
      const recordedEntries = members
        .filter((m) => !!attendanceMap[m.id])
        .map((m) => ({
          meeting_id: activeMeeting.id,
          user_id: m.id,
          status: attendanceMap[m.id] as AttendanceStatus,
        }));

      const unrecordedUserIds = members
        .filter((m) => !attendanceMap[m.id])
        .map((m) => m.id);

      // 1. Delete unrecorded / cleared rows for this meeting
      if (unrecordedUserIds.length > 0) {
        const { error: delErr } = await supabase
          .from('meeting_attendance')
          .delete()
          .eq('meeting_id', activeMeeting.id)
          .in('user_id', unrecordedUserIds);

        if (delErr) throw delErr;
      }

      // 2. Upsert recorded entries
      if (recordedEntries.length > 0) {
        const { error: upsertErr } = await supabase
          .from('meeting_attendance')
          .upsert(recordedEntries, { onConflict: 'meeting_id,user_id' });

        if (upsertErr) throw upsertErr;
      }

      // Automated probation checks scoped to active semester
      const { data: activeSem } = await supabase
        .from('semesters')
        .select('*')
        .eq('is_active', true)
        .maybeSingle();

      const semesterMeetingIds = meetings
        .filter((m) => !activeSem || (m.meeting_date >= activeSem.start_date && m.meeting_date <= activeSem.end_date))
        .map((m) => m.id);

      for (const member of members) {
        let query = supabase
          .from('meeting_attendance')
          .select('status')
          .eq('user_id', member.id);

        if (semesterMeetingIds.length > 0) {
          query = query.in('meeting_id', semesterMeetingIds);
        }

        const { data: memberAtt } = await query;
        const unexcusedCount = (memberAtt || []).filter((r) => r.status === 'absent').length;
        const tardyCount = (memberAtt || []).filter((r) => r.status === 'tardy').length;
        const tardiesPerAbsence = rules.tardies_per_absence || 3;
        const absencesForProbation = rules.absences_for_probation || 2;
        const effectiveAbsences = unexcusedCount + Math.floor(tardyCount / tardiesPerAbsence);

        // Effective absences threshold in semester triggers chapter probation
        if (effectiveAbsences >= absencesForProbation && !member.is_on_probation && !member.is_restricted) {
          const newCount = Math.max(1, (member.probation_count || 0) + 1);
          const willBeRestricted = newCount >= 2;
          await supabase
            .from('profiles')
            .update({
              is_on_probation: true,
              probation_count: newCount,
              probation_reason: 'attendance',
              probation_notes: `Automated rule trigger: Accumulated ${effectiveAbsences} unexcused meeting absences (${unexcusedCount} absences, ${tardyCount} tardies; threshold: ${absencesForProbation}) in ${activeSem?.name || 'current semester'}.`,
              probation_updated_at: new Date().toISOString(),
              is_restricted: willBeRestricted,
              role: willBeRestricted ? 'kicked_out' : member.role,
              restricted_reason: willBeRestricted
                ? 'Dismissed from CAS NHS: Accumulated 2 probations. Account restricted.'
                : member.restricted_reason,
              restricted_at: willBeRestricted ? new Date().toISOString() : null,
            })
            .eq('id', member.id);

          if (willBeRestricted) {
            await supabase
              .from('allowlist')
              .update({ role: 'kicked_out' })
              .ilike('email', member.email.trim());
          }
        } else if (effectiveAbsences < absencesForProbation && member.is_on_probation && member.probation_reason === 'attendance') {
          // If effective absences dropped below threshold and member was on probation due to attendance, restore to Good Standing!
          await supabase
            .from('profiles')
            .update({
              is_on_probation: false,
              probation_count: Math.max(0, (member.probation_count || 1) - 1),
              probation_reason: null,
              probation_notes: null,
              probation_updated_at: new Date().toISOString(),
            })
            .eq('id', member.id);
        }
      }

      // Re-fetch attendanceMap for active meeting to guarantee state is in sync
      const { data: refreshedAtt } = await supabase
        .from('meeting_attendance')
        .select('user_id, status')
        .eq('meeting_id', activeMeeting.id);

      const refreshedMap: Record<string, AttendanceStatus> = {};
      refreshedAtt?.forEach((a: any) => {
        refreshedMap[a.user_id] = a.status as AttendanceStatus;
      });
      setAttendanceMap(refreshedMap);

      setSaveSuccess(true);
      await loadData();
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      console.error('Failed saving attendance:', err);
      await alert({
        title: 'Save Error',
        message: err.message || 'Failed to save attendance records.',
        variant: 'danger',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const monthLabel = new Date(currentYear, currentMonth).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const activeDisplay = selectedMondayDate ? formatMondayDisplay(selectedMondayDate) : null;
  const recordedCount = members.filter((m) => !!attendanceMap[m.id]).length;
  const presentCount = members.filter((m) => attendanceMap[m.id] === 'present').length;
  const tardyCount = members.filter((m) => attendanceMap[m.id] === 'tardy').length;
  const absentCount = members.filter((m) => attendanceMap[m.id] === 'absent').length;
  const excusedCount = members.filter((m) => attendanceMap[m.id] === 'excused').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem', paddingBottom: '2.5rem' }}>
      <StudioHeader
        eyebrow="Council Governance"
        title="Attendance Calendar"
        subtitle="Record weekly meeting attendance (Present, Tardy, Absent, Excused) and monitor probation thresholds."
        actions={
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            <StatusPill tone="emerald"><span className="font-mono tabular-nums">{presentCount} Present</span></StatusPill>
            <StatusPill tone="amber"><span className="font-mono tabular-nums">{tardyCount} Tardy</span></StatusPill>
            <StatusPill tone="rose"><span className="font-mono tabular-nums">{absentCount} Absent</span></StatusPill>
            <StatusPill tone="cobalt"><span className="font-mono tabular-nums">{excusedCount} Excused</span></StatusPill>
            <StatusPill tone="neutral"><span className="font-mono tabular-nums">{recordedCount}/{members.length} Marked</span></StatusPill>
          </div>
        }
      />

      {/* Chapter Rules Reminder Strip */}
      <div
        className="studio-card"
        style={{
          backgroundColor: 'var(--sig-amber-bg)',
          borderColor: 'var(--sig-amber-border)',
          padding: '0.95rem 1.25rem',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.85rem',
        }}
      >
        <AlertTriangle size={18} color="var(--sig-amber-text)" style={{ marginTop: '2px', flexShrink: 0 }} />
        <div>
          <strong style={{ color: 'var(--text-primary)', fontSize: '0.9rem', display: 'block', marginBottom: '0.15rem' }}>
            Chapter Standing &amp; Probation Trigger Policy
          </strong>
          <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            Accumulating {rules.absences_for_probation || 2} unexcused absence{(rules.absences_for_probation || 2) === 1 ? '' : 's'} within a semester triggers automatic probationary status. <strong style={{ color: 'var(--text-primary)' }}>Every {rules.tardies_per_absence || 3} tardies count as 1 unexcused absence.</strong> Two probations result in chapter dismissal and account restriction.
          </span>
        </div>
      </div>

      {/* Horizontal Monday Session Chip Strip + Month Switcher */}
      <div className="studio-card" style={{ padding: '1.1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CalendarIcon size={15} color="var(--accent)" />
            <span className="studio-eyebrow" style={{ color: 'var(--text-primary)' }}>Monday Sessions Browser</span>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem' }}>
            <button
              type="button"
              className="studio-btn-secondary"
              onClick={handlePrevMonth}
              title="Previous Month"
              style={{ padding: '0.38rem 0.55rem', borderRadius: '10px' }}
            >
              <ChevronLeft size={16} />
            </button>
            <h3 className="font-display" style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, minWidth: '148px', textAlign: 'center' }}>
              {monthLabel}
            </h3>
            <button
              type="button"
              className="studio-btn-secondary"
              onClick={handleNextMonth}
              title="Next Month"
              style={{ padding: '0.38rem 0.55rem', borderRadius: '10px' }}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.65rem' }}>
          {mondays.map((dateStr) => {
            const { dayNum, monthShort, fullDate } = formatMondayDisplay(dateStr);
            const summary = attendanceSummaries[dateStr];
            const hasRecordedAttendance = summary && summary.total > 0;
            const isSelected = selectedMondayDate === dateStr;

            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => handleSelectMonday(dateStr)}
                style={{
                  textAlign: 'left',
                  padding: '0.75rem 0.85rem',
                  borderRadius: '12px',
                  border: '1px solid',
                  borderColor: isSelected ? 'var(--accent)' : 'var(--border-subtle)',
                  backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-well)',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.65rem',
                  transition: 'all 0.14s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                  <div
                    style={{
                      backgroundColor: isSelected ? 'var(--accent)' : 'var(--bg-surface)',
                      color: isSelected ? 'var(--accent-on)' : 'var(--text-primary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '10px',
                      padding: '0.3rem 0.52rem',
                      textAlign: 'center',
                      minWidth: '44px',
                    }}
                  >
                    <div className="font-mono" style={{ fontSize: '0.58rem', fontWeight: 700, textTransform: 'uppercase' }}>
                      {monthShort}
                    </div>
                    <div className="font-display tabular-nums" style={{ fontSize: '1.05rem', fontWeight: 700, lineHeight: 1.05 }}>
                      {dayNum}
                    </div>
                  </div>
                  <div>
                    <div className="studio-label" style={{ fontSize: '0.62rem' }}>Monday</div>
                    <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                      {fullDate.split(',')[0].slice(0, 3)}, {monthShort} {dayNum}
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  {hasRecordedAttendance ? (
                    <div>
                      <StatusPill tone="emerald">Filed</StatusPill>
                      {summary && (
                        <div className="font-mono tabular-nums" style={{ fontSize: '0.64rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                          {summary.present}P{summary.tardy > 0 ? `·${summary.tardy}T` : ''}·{summary.absent}A
                        </div>
                      )}
                    </div>
                  ) : (
                    <StatusPill tone="neutral">Pending</StatusPill>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Roll-Call Matrix Card */}
      <div className="studio-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          style={{
            padding: '1.15rem 1.4rem',
            backgroundColor: 'var(--bg-elevated)',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.85rem',
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 240px' }}>
            <div className="studio-eyebrow">Active Record Sheet</div>
            <h2 className="font-display" style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0.18rem 0 0' }}>
              {activeDisplay?.fullDate || 'Select a Monday'}
            </h2>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', flexShrink: 0 }}>
            <button
              type="button"
              className="studio-btn-secondary"
              style={{ fontSize: '0.78rem', padding: '0.45rem 0.85rem' }}
              onClick={handleClear}
              title="Reset selections"
            >
              <RotateCcw size={13} /> Clear
            </button>

            <button
              type="button"
              className="studio-btn-secondary"
              style={{ fontSize: '0.78rem', padding: '0.45rem 0.85rem' }}
              onClick={handleMarkAllPresent}
            >
              <CheckCheck size={14} /> Mark All Present
            </button>

            <button
              type="button"
              className="studio-btn-primary"
              style={{ fontSize: '0.78rem', padding: '0.45rem 0.95rem' }}
              disabled={saving}
              onClick={handleSaveAttendance}
            >
              <Save size={13} /> {saving ? 'Saving...' : 'Commit Attendance'}
            </button>
          </div>
        </div>

        {saveSuccess && (
          <div
            style={{
              padding: '0.75rem 1.4rem',
              backgroundColor: 'var(--sig-emerald-bg)',
              borderBottom: '1px solid var(--sig-emerald-border)',
              color: 'var(--sig-emerald-text)',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontWeight: 600,
            }}
          >
            <CheckCircle2 size={14} /> Attendance committed successfully. Chapter probation triggers reconciled.
          </div>
        )}

        {/* Roll-Call Matrix Table */}
        <div style={{ overflowX: 'auto' }}>
          <table className="studio-table">
            <thead>
              <tr>
                <th>Inducted Member</th>
                <th>Standing</th>
                <th style={{ textAlign: 'center' }}>Status</th>
                <th style={{ textAlign: 'center' }}>Quick Roll Call [P | T | A | E]</th>
              </tr>
            </thead>
            <tbody>
              {members.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: '2rem' }}>
                    <EmptyCanvas
                      icon={<CalendarIcon size={24} />}
                      title="No active members"
                      description="No active members found on the chapter roll."
                    />
                  </td>
                </tr>
              ) : (
                members.map((member) => {
                  const status = attendanceMap[member.id];
                  const quickActions: { key: AttendanceStatus; code: string; label: string; activeBg: string; activeColor: string; activeBorder: string }[] = [
                    { key: 'present', code: 'P', label: 'Present', activeBg: 'var(--sig-emerald-bg)', activeColor: 'var(--sig-emerald-text)', activeBorder: 'var(--sig-emerald-border)' },
                    { key: 'tardy', code: 'T', label: 'Tardy', activeBg: 'var(--sig-amber-bg)', activeColor: 'var(--sig-amber-text)', activeBorder: 'var(--sig-amber-border)' },
                    { key: 'absent', code: 'A', label: 'Absent', activeBg: 'var(--sig-rose-bg)', activeColor: 'var(--sig-rose-text)', activeBorder: 'var(--sig-rose-border)' },
                    { key: 'excused', code: 'E', label: 'Excused', activeBg: 'var(--accent-soft)', activeColor: 'var(--accent-text)', activeBorder: 'var(--accent-border)' },
                  ];

                  return (
                    <tr key={member.id}>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{member.full_name}</div>
                        <div className="font-mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{member.email}</div>
                      </td>

                      <td>
                        {member.is_restricted ? (
                          <StatusPill tone="rose">
                            <ShieldAlert size={11} /> Dismissed
                          </StatusPill>
                        ) : member.is_on_probation ? (
                          <StatusPill tone="amber" dot>
                            Probation ({member.probation_count})
                          </StatusPill>
                        ) : (
                          <StatusPill tone="emerald" dot>
                            Good Standing
                          </StatusPill>
                        )}
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        {status === 'present' ? (
                          <StatusPill tone="emerald">Present</StatusPill>
                        ) : status === 'tardy' ? (
                          <StatusPill tone="amber">Tardy</StatusPill>
                        ) : status === 'absent' ? (
                          <StatusPill tone="rose">Absent</StatusPill>
                        ) : status === 'excused' ? (
                          <StatusPill tone="cobalt">Excused</StatusPill>
                        ) : (
                          <StatusPill tone="neutral">Pending</StatusPill>
                        )}
                      </td>

                      <td style={{ textAlign: 'center' }}>
                        <div className="studio-segmented" style={{ display: 'inline-flex', gap: '0.25rem' }}>
                          {quickActions.map((opt) => {
                            const isSelected = status === opt.key;
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                onClick={() => handleStatusChange(member.id, opt.key)}
                                title={opt.label}
                                style={{
                                  padding: '0.32rem 0.62rem',
                                  fontSize: '0.73rem',
                                  fontWeight: 700,
                                  borderRadius: '8px',
                                  cursor: 'pointer',
                                  border: '1px solid',
                                  borderColor: isSelected ? opt.activeBorder : 'transparent',
                                  backgroundColor: isSelected ? opt.activeBg : 'transparent',
                                  color: isSelected ? opt.activeColor : 'var(--text-muted)',
                                  transition: 'all 0.12s ease',
                                }}
                              >
                                <span className="font-mono" style={{ marginRight: '3px' }}>{opt.code}</span>
                                <span style={{ fontWeight: isSelected ? 700 : 500 }}>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
