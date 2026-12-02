import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useConfirm } from '../../context/ConfirmContext';
import type { Semester, ProjectProposal, ProposalStatus } from '../../types/nhs';
import { X, Plus, Trash2, Send, AlertCircle, Star, Search, Users, Save, Clock } from 'lucide-react';
import { useDebounce } from '../../hooks/useDebounce';
import { useChapterRules } from '../../hooks/useChapterRules';
import { notifyProjectSubmitted } from '../../lib/projectNotificationOrchestrator';
import {
  formatProposalContent,
  upsertProposalRubricInComments,
  type RubricCriterion,
} from '../../utils/proposalFormatter';

function createDefaultRubricRow(): RubricCriterion {
  return {
    category: '',
    points: '5pts',
    tiers: [
      { score: '5', description: '' },
      { score: '3–4', description: '' },
      { score: '1–2', description: '' },
      { score: '0', description: '' },
    ],
  };
}

interface CoLeaderMember {
  id: string;
  full_name: string;
  email: string;
  grade_level?: number | null;
  role?: string;
  is_restricted?: boolean;
}

interface ProjectProposalFormProps {
  isOpen: boolean;
  onClose: () => void;
  activeSemester: Semester | null;
  currentMemberProjectCount: number;
  initialData?: ProjectProposal | null;
  onSubmitted: () => void;
}

export const ProjectProposalForm: React.FC<ProjectProposalFormProps> = ({
  isOpen,
  onClose,
  activeSemester,
  currentMemberProjectCount,
  initialData,
  onSubmitted,
}) => {
  const { user, profile } = useAuth();
  const { alert, confirm } = useConfirm();
  const { rules } = useChapterRules();
  const isEditing = Boolean(initialData);

  const [projectTitle, setProjectTitle] = useState(initialData?.project_title || '');
  const [advisorName, setAdvisorName] = useState(initialData?.advisor_name || '');
  const [selectedCoLeaders, setSelectedCoLeaders] = useState<CoLeaderMember[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebounce(searchQuery, 300);
  const [searchResults, setSearchResults] = useState<CoLeaderMember[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [checkingQuotaEmail, setCheckingQuotaEmail] = useState<string | null>(null);
  const [eventDate, setEventDate] = useState(initialData?.event_date || '');
  const [location, setLocation] = useState(initialData?.location || '');
  const [awards, setAwards] = useState(initialData?.awards || '');
  const [background, setBackground] = useState(initialData?.background || '');
  const [objectives, setObjectives] = useState<string[]>(initialData?.objectives?.length ? initialData.objectives : ['']);
  const [eventDetails, setEventDetails] = useState<string[]>(initialData?.event_details?.length ? initialData.event_details : ['']);
  const [costs, setCosts] = useState<string[]>(initialData?.costs?.length ? initialData.costs : ['No costs expected']);
  const [needsFromSchool, setNeedsFromSchool] = useState<string[]>(initialData?.needs_from_school?.length ? initialData.needs_from_school : ['Classroom space and projector']);
  const [volunteersNeeded, setVolunteersNeeded] = useState(initialData?.volunteers_needed || 0);
  const [hasRubric, setHasRubric] = useState<boolean>(false);
  const [rubricTotalPoints, setRubricTotalPoints] = useState<string>('');
  const [rubricNote, setRubricNote] = useState<string>('');
  const [rubricCriteria, setRubricCriteria] = useState<RubricCriterion[]>([createDefaultRubricRow()]);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialData) {
      const formatted = formatProposalContent(initialData);
      setProjectTitle(initialData.project_title || '');
      setAdvisorName(initialData.advisor_name || '');
      setEventDate(initialData.event_date || '');
      setLocation(initialData.location || '');
      setAwards(initialData.awards || '');
      setBackground(formatted.overview || initialData.background || '');
      setObjectives(formatted.objectives.length ? formatted.objectives : initialData.objectives?.length ? initialData.objectives : ['']);
      setEventDetails(formatted.eventDetails.length ? formatted.eventDetails : initialData.event_details?.length ? initialData.event_details : ['']);
      setCosts(initialData.costs?.length ? initialData.costs : ['No costs expected']);
      setNeedsFromSchool(initialData.needs_from_school?.length ? initialData.needs_from_school : ['Classroom space and projector']);
      setVolunteersNeeded(initialData.volunteers_needed || 0);

      if (formatted.rubric && formatted.rubric.criteria.length > 0) {
        setHasRubric(true);
        setRubricTotalPoints(formatted.rubric.totalPoints || '');
        setRubricNote(formatted.rubric.note || '');
        setRubricCriteria(
          formatted.rubric.criteria.map((row) => ({
            category: row.category || '',
            points: row.points || '',
            tiers: [0, 1, 2, 3].map((idx) => ({
              score: row.tiers[idx]?.score || '',
              description: row.tiers[idx]?.description || '',
            })),
          }))
        );
      } else {
        setHasRubric(false);
        setRubricTotalPoints('');
        setRubricNote('');
        setRubricCriteria([createDefaultRubricRow()]);
      }

      // Load existing co-leaders from database
      if (initialData.co_leader_emails && initialData.co_leader_emails.length > 0) {
        supabase
          .from('profiles')
          .select('id, full_name, email, grade_level, role, is_restricted')
          .in('email', initialData.co_leader_emails)
          .then(({ data }) => {
            if (data && data.length > 0) {
              setSelectedCoLeaders(data as CoLeaderMember[]);
            } else {
              setSelectedCoLeaders(
                (initialData.co_leader_emails || []).map(e => ({
                  id: e,
                  full_name: e.split('@')[0],
                  email: e,
                }))
              );
            }
          });
      } else {
        setSelectedCoLeaders([]);
      }
    } else {
      setProjectTitle('');
      setSelectedCoLeaders([]);
      setSearchQuery('');
      setSearchResults([]);
      setAdvisorName('');
      setEventDate('');
      setLocation('');
      setAwards('');
      setBackground('');
      setObjectives(['']);
      setEventDetails(['']);
      setCosts(['No costs expected']);
      setNeedsFromSchool(['Classroom space and projector']);
      setVolunteersNeeded(0);
      setHasRubric(false);
      setRubricTotalPoints('');
      setRubricNote('');
      setRubricCriteria([createDefaultRubricRow()]);
    }
  }, [initialData, isOpen]);

  // Debounced search for students (300ms delay via useDebounce)
  useEffect(() => {
    const trimmed = debouncedSearchQuery.trim();
    if (!trimmed || trimmed.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    let isMounted = true;
    setIsSearching(true);

    const performSearch = async () => {
      try {
        const query = trimmed.toLowerCase();
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, email, grade_level, role, is_restricted')
          .in('role', ['member', 'leadership'])
          .neq('id', user?.id || '')
          .or(`full_name.ilike.%${query}%,email.ilike.%${query}%`)
          .limit(10);

        if (error) throw error;
        if (!isMounted) return;

        const currentEmails = new Set(selectedCoLeaders.map(c => c.email.toLowerCase()));
        if (user?.email) currentEmails.add(user.email.toLowerCase());
        if (profile?.email) currentEmails.add(profile.email.toLowerCase());

        const filtered = (data || []).filter(m => {
          if (!m.email || currentEmails.has(m.email.toLowerCase())) return false;
          const isGraduated = m.role === 'graduate' || m.role === 'past_leadership' || m.role === 'past_member';
          const isKickedOut = m.is_restricted === true || m.role === 'kicked_out';
          const isSupervisor = m.role === 'supervisor' || m.role === 'past_supervisor';
          return !isGraduated && !isKickedOut && !isSupervisor;
        }) as CoLeaderMember[];

        setSearchResults(filtered);
      } catch (err) {
        if (isMounted) console.error('Error searching students:', err);
      } finally {
        if (isMounted) setIsSearching(false);
      }
    };

    performSearch();

    return () => {
      isMounted = false;
    };
  }, [debouncedSearchQuery, selectedCoLeaders, user?.id, user?.email, profile?.email]);

  const handleAddCoLeader = async (student: CoLeaderMember) => {
    // 1. Guard against graduated alumni
    const isGraduated = student.role === 'graduate' || student.role === 'past_leadership' || student.role === 'past_member';
    if (isGraduated) {
      await alert({
        title: 'Alumnus Member Ineligible',
        message: `${student.full_name} has completed active chapter service and graduated with honors. Graduated members cannot be selected as project co-leaders.`,
        variant: 'warning',
      });
      return;
    }

    // 2. Guard against kicked out or restricted members
    if (student.is_restricted || student.role === 'kicked_out') {
      await alert({
        title: 'Member Ineligible',
        message: `${student.full_name} is no longer an active chapter member and cannot be selected as a project co-leader.`,
        variant: 'danger',
      });
      return;
    }

    // 3. Guard against faculty supervisors
    if (student.role === 'supervisor' || student.role === 'past_supervisor') {
      await alert({
        title: 'Supervisor Ineligible',
        message: `${student.full_name} is a faculty advisor and cannot be assigned as a student project co-leader.`,
        variant: 'warning',
      });
      return;
    }

    if (!activeSemester?.id) {
      await alert({
        title: 'Active Semester Required',
        message: 'No active academic semester detected. Co-leader quota cannot be verified.',
        variant: 'warning',
      });
      return;
    }

    setCheckingQuotaEmail(student.email);
    try {
      // Check whether applicant has reached their project quota of the semester or year
      const { data: quotaRes, error: quotaErr } = await supabase.rpc('check_member_project_quota', {
        p_email: student.email,
        p_semester_id: activeSemester.id,
      });

      if (quotaErr) throw quotaErr;

      if (quotaRes && quotaRes.allowed === false) {
        await alert({
          title: 'Project Quota Limit Reached',
          message: quotaRes.reason || `${student.full_name} has already reached the maximum project limit for this term.`,
          variant: 'danger',
        });
        return;
      }

      setSelectedCoLeaders(prev => [...prev, student]);
      setSearchQuery('');
      setSearchResults([]);
    } catch (err: any) {
      await alert({
        title: 'Verification Failed',
        message: err.message || 'Could not verify student project quota.',
        variant: 'danger',
      });
    } finally {
      setCheckingQuotaEmail(null);
    }
  };

  const handleRemoveCoLeader = (email: string) => {
    setSelectedCoLeaders(prev => prev.filter(c => c.email.toLowerCase() !== email.toLowerCase()));
  };

  if (!isOpen) return null;

  // Maximum projects per semester rule enforcement (only for new proposals)
  const maxAllowed = rules.max_projects_per_semester || 2;
  const isLimitReached = !isEditing && currentMemberProjectCount >= maxAllowed;

  const handleArrayChange = (setter: React.Dispatch<React.SetStateAction<string[]>>, index: number, value: string) => {
    setter(prev => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  };

  const handleAddBullet = (setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter(prev => [...prev, '']);
  };

  const handleRemoveBullet = (setter: React.Dispatch<React.SetStateAction<string[]>>, index: number) => {
    setter(prev => prev.filter((_, i) => i !== index));
  };

  const handleSave = async (isSubmitting: boolean) => {
    if (!user || !profile) return;

    const isCurrentUserGraduated = profile.role === 'graduate' || profile.role === 'past_leadership' || profile.role === 'past_member';
    if (isCurrentUserGraduated) {
      await alert({
        title: 'Action Prohibited',
        message: 'Honors alumni and graduated members have completed active service and cannot create or submit project proposals.',
        variant: 'warning',
      });
      return;
    }

    if (profile.is_restricted || profile.role === 'kicked_out') {
      await alert({
        title: 'Account Restricted',
        message: 'Your account is restricted. You cannot create or submit project proposals.',
        variant: 'danger',
      });
      return;
    }

    if (isLimitReached) {
      setErrorMsg(`Semester Project Limit Reached: Chapter rules limit members to a maximum of ${maxAllowed} project(s) per semester.`);
      return;
    }

    // 1. Validate Title: Always required whether creating draft or submitting
    if (!projectTitle.trim()) {
      setErrorMsg('Please enter a project title.');
      await alert({
        title: 'Project Title Required',
        message: 'A proposed project title is required to create or save this project proposal.',
        variant: 'warning',
      });
      return;
    }

    // 2. If Submitting, check that EVERYTHING necessary is filled out
    if (isSubmitting) {
      const missing: string[] = [];
      if (!projectTitle.trim()) missing.push('Proposed Project Title');
      if (!advisorName.trim()) missing.push('Project Supervisor Name');
      if (!eventDate) missing.push('Estimated Event Date');
      if (!location.trim()) missing.push('Event Location');
      if (!background.trim()) missing.push('Project Background & Community Need');

      const validObjectives = objectives.map(o => o.trim()).filter(Boolean);
      if (validObjectives.length === 0) missing.push('At least one Project Objective');

      const validDetails = eventDetails.map(d => d.trim()).filter(Boolean);
      if (validDetails.length === 0) missing.push('Event Schedule / Logistical Details');

      const validCosts = costs.map(c => c.trim()).filter(Boolean);
      if (validCosts.length === 0) missing.push('Costs & Budget Breakdown');

      const validNeeds = needsFromSchool.map(n => n.trim()).filter(Boolean);
      if (validNeeds.length === 0) missing.push('Facility & Equipment Needs from School');

      if (missing.length > 0) {
        await alert({
          title: 'Submission Requirements Incomplete',
          message: `Please complete all necessary sections before submitting for leadership review:\n\n• ${missing.join('\n• ')}`,
          variant: 'warning',
        });
        return;
      }
    }

    setLoading(true);
    setErrorMsg(null);

    const cleanCoLeaders = selectedCoLeaders.map(c => c.email.trim().toLowerCase());
    const primaryName = initialData?.creator_name || profile.full_name || 'Member';
    const leaderNames = [primaryName, ...selectedCoLeaders.map(c => c.full_name)].filter(Boolean);
    const formattedLeaders = Array.from(new Set(leaderNames)).join(', ');

    // Determine target status
    let targetStatus: ProposalStatus;
    if (isSubmitting) {
      targetStatus = 'pending_leadership';
    } else {
      targetStatus = initialData?.status || 'draft';
    }

    const validRubricCriteria = hasRubric
      ? rubricCriteria
          .map((row) => ({
            category: row.category.trim(),
            points: row.points.trim(),
            tiers: [0, 1, 2, 3].map((idx) => ({
              score: (row.tiers[idx]?.score || '').trim(),
              description: (row.tiers[idx]?.description || '').trim(),
            })),
          }))
          .filter((row) => row.category || row.tiers.some((t) => t.description))
      : [];

    const rubricPayload =
      hasRubric && validRubricCriteria.length > 0
        ? {
            totalPoints: rubricTotalPoints.trim() || undefined,
            note: rubricNote.trim() || undefined,
            criteria: validRubricCriteria,
          }
        : null;

    const updatedComments = upsertProposalRubricInComments(initialData?.comments, rubricPayload);

    try {
      if (isEditing && initialData) {
        const { error } = await supabase
          .from('project_proposals')
          .update({
            project_title: projectTitle.trim(),
            leaders: formattedLeaders,
            co_leader_emails: cleanCoLeaders,
            advisor_name: advisorName.trim() || null,
            event_date: eventDate || null,
            location: location.trim() || null,
            awards: awards.trim() || null,
            background: background.trim() || null,
            objectives: objectives.map(o => o.trim()).filter(Boolean),
            event_details: eventDetails.map(d => d.trim()).filter(Boolean),
            costs: costs.map(c => c.trim()).filter(Boolean),
            needs_from_school: needsFromSchool.map(n => n.trim()).filter(Boolean),
            volunteers_needed: Number(volunteersNeeded) || 0,
            comments: updatedComments,
            status: targetStatus,
          })
          .eq('id', initialData.id);

        if (error) throw error;

        // Upsert pending invitations for newly added co-leaders
        if (cleanCoLeaders.length > 0) {
          const invites = cleanCoLeaders.map(email => ({
            project_id: initialData.id,
            inviter_id: user.id,
            inviter_email: user.email,
            inviter_name: profile.full_name,
            co_leader_email: email,
            status: 'pending',
          }));
          await supabase.from('project_co_leaders').upsert(invites, { onConflict: 'project_id,co_leader_email', ignoreDuplicates: true });
        }

        // Clean up project_co_leaders for removed co-leaders
        const prevEmails = initialData.co_leader_emails || [];
        const removedEmails = prevEmails.filter(e => !cleanCoLeaders.includes(e.toLowerCase()));
        if (removedEmails.length > 0) {
          await supabase
            .from('project_co_leaders')
            .delete()
            .eq('project_id', initialData.id)
            .in('co_leader_email', removedEmails);
        }

        if (isSubmitting) {
          const notifRes = await notifyProjectSubmitted({
            id: initialData.id,
            project_title: projectTitle.trim(),
            creator_id: initialData.creator_id || user.id,
            creator_name: primaryName,
            creator_email: initialData.creator_email || user.email || '',
            co_leader_emails: cleanCoLeaders,
            advisor_name: advisorName.trim() || undefined,
            event_date: eventDate || undefined,
            location: location.trim() || undefined,
            volunteers_needed: Number(volunteersNeeded) || 0,
          }).catch(err => {
            console.error('[NotificationOrchestrator] Error notifying project submission:', err);
            return null;
          });

          if (notifRes?.emailSent) {
            await alert({
              title: 'Proposal Submitted & Email Delivered!',
              message: `Proposal "${projectTitle}" has been submitted for Stage 1 Leadership Review.\n\nAn automated email notification has been dispatched directly to nhs@cas.ac.ma.\n\n(Note: If checking nhs@cas.ac.ma, please check the Spam or Junk folder if this is the first email from the notification system).`,
              variant: 'success',
            });
          } else if (notifRes?.gmailComposeUrl) {
            const openGmail = await confirm({
              title: 'Proposal Submitted for Review',
              message: `Proposal "${projectTitle}" has been submitted for Stage 1 Leadership Review and routed to nhs@cas.ac.ma.\n\nWould you like to open a copy in CAS Gmail to send directly to nhs@cas.ac.ma?`,
              confirmText: 'Open in CAS Gmail',
              cancelText: 'Close',
              variant: 'success',
            });
            if (openGmail) {
              window.open(notifRes.gmailComposeUrl, '_blank');
            }
          } else {
            await alert({
              title: 'Proposal Submitted',
              message: `Proposal "${projectTitle}" has been submitted for Stage 1 Leadership Review and routed to nhs@cas.ac.ma.`,
              variant: 'success',
            });
          }
        } else {
          await alert({
            title: 'Progress Saved',
            message: `Proposal "${projectTitle}" progress has been saved. Both project leaders can see and edit the updated proposal.`,
            variant: 'success',
          });
        }
      } else {
        const { data: newProject, error } = await supabase.from('project_proposals').insert({
          semester_id: activeSemester?.id || null,
          creator_id: user.id,
          creator_name: profile.full_name,
          creator_email: user.email,
          project_title: projectTitle.trim(),
          leaders: formattedLeaders,
          co_leader_emails: cleanCoLeaders,
          advisor_name: advisorName.trim() || null,
          event_date: eventDate || null,
          location: location.trim() || null,
          awards: awards.trim() || null,
          background: background.trim() || null,
          objectives: objectives.map(o => o.trim()).filter(Boolean),
          event_details: eventDetails.map(d => d.trim()).filter(Boolean),
          costs: costs.map(c => c.trim()).filter(Boolean),
          needs_from_school: needsFromSchool.map(n => n.trim()).filter(Boolean),
          volunteers_needed: Number(volunteersNeeded) || 0,
          comments: updatedComments,
          status: targetStatus,
        }).select('id').single();

        if (error) throw error;

        // Send co-leader invitations
        if (cleanCoLeaders.length > 0 && newProject?.id) {
          const invites = cleanCoLeaders.map(email => ({
            project_id: newProject.id,
            inviter_id: user.id,
            inviter_email: user.email,
            inviter_name: profile.full_name,
            co_leader_email: email,
            status: 'pending',
          }));
          await supabase.from('project_co_leaders').upsert(invites, { onConflict: 'project_id,co_leader_email', ignoreDuplicates: true });
        }

        if (isSubmitting) {
          let notifRes = null;
          if (newProject?.id) {
            notifRes = await notifyProjectSubmitted({
              id: newProject.id,
              project_title: projectTitle.trim(),
              creator_id: user.id,
              creator_name: profile.full_name || 'Member',
              creator_email: user.email || '',
              co_leader_emails: cleanCoLeaders,
              advisor_name: advisorName.trim() || undefined,
              event_date: eventDate || undefined,
              location: location.trim() || undefined,
              volunteers_needed: Number(volunteersNeeded) || 0,
            }).catch(err => {
              console.error('[NotificationOrchestrator] Error notifying project submission:', err);
              return null;
            });
          }

          if (notifRes?.emailSent) {
            await alert({
              title: 'Proposal Submitted & Email Delivered!',
              message: `Your proposal "${projectTitle}" has been submitted for Stage 1 Leadership Review.${cleanCoLeaders.length > 0 ? ' Invitations were sent to co-leaders.' : ''}\n\nAn automated email notification has been dispatched directly to nhs@cas.ac.ma.\n\n(Note: If checking nhs@cas.ac.ma, please check the Spam or Junk folder if this is the first email from the notification system).`,
              variant: 'success',
            });
          } else if (notifRes?.gmailComposeUrl) {
            const openGmail = await confirm({
              title: 'Proposal Submitted for Review',
              message: `Your proposal "${projectTitle}" has been submitted for Stage 1 Leadership Review and routed to nhs@cas.ac.ma.${cleanCoLeaders.length > 0 ? ' Invitations were sent to co-leaders.' : ''}\n\nWould you like to open a copy in CAS Gmail to send directly to nhs@cas.ac.ma?`,
              confirmText: 'Open in CAS Gmail',
              cancelText: 'Close',
              variant: 'success',
            });
            if (openGmail) {
              window.open(notifRes.gmailComposeUrl, '_blank');
            }
          } else {
            await alert({
              title: 'Proposal Submitted',
              message: `Your proposal "${projectTitle}" has been submitted for Stage 1 Leadership Review and routed to nhs@cas.ac.ma.${cleanCoLeaders.length > 0 ? ' Invitations were sent to co-leaders.' : ''}`,
              variant: 'success',
            });
          }
        } else {
          await alert({
            title: 'Project Created',
            message: `Project "${projectTitle}" has been created as an unsubmitted draft.${cleanCoLeaders.length > 0 ? ' Invitations were sent to co-leaders.' : ''} You can continue editing anytime and submit when ready.`,
            variant: 'success',
          });
        }
      }

      onSubmitted();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to process proposal.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div
        className="sharp-card"
        style={{
          width: '100%',
          maxWidth: '840px',
          maxHeight: '90vh',
          margin: 'auto',
          backgroundColor: 'var(--color-surface)',
          padding: '2.5rem',
          position: 'relative',
          overflowY: 'auto',
        }}
        onClick={e => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          style={{ position: 'absolute', top: '1.25rem', right: '1.25rem', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}
        >
          <X size={20} />
        </button>

        {/* Template Header matching CAS format */}
        <div style={{ borderBottom: '2px solid var(--color-navy)', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
            <span>NHS Casablanca American School Chapter</span>
            <span>[{projectTitle.toUpperCase() || 'PROJECT PROPOSAL'}]</span>
          </div>
          <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.8rem', color: 'var(--color-navy)', margin: '0.5rem 0 0' }}>
            {isEditing ? 'Modify Project Proposal' : 'National Honor Society Project Proposal'}
          </h2>
          <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: '0.2rem' }}>
            {isEditing
              ? 'Update your proposal details. Saving changes will resubmit the proposal for leadership review.'
              : 'Proposed to: NHS Leadership & NHS Supervisor'}
          </div>
        </div>

        {/* Active Semester & Limit Indicator */}
        <div style={{
          padding: '0.75rem 1rem',
          backgroundColor: isLimitReached ? 'var(--color-terracotta-bg)' : '#EFF6FF',
          border: `1px solid ${isLimitReached ? '#FECACA' : '#BFDBFE'}`,
          marginBottom: '1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.82rem',
        }}>
          <span>
            Active Cycle: <strong>{activeSemester?.name || 'Current Academic Term'}</strong>
          </span>
          <span>
            Your Submitted Projects: <strong>{currentMemberProjectCount} / 2 Allowed</strong>
          </span>
        </div>

        {initialData?.is_yearly && (
          <div
            style={{
              padding: '0.85rem 1rem',
              backgroundColor: '#FEF3C7',
              border: '1px solid #FDE68A',
              color: '#92400E',
              fontSize: '0.85rem',
              marginBottom: '1.25rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <Star size={16} color="#B45309" style={{ flexShrink: 0 }} />
            <span>
              <strong>Assigned Annual Project:</strong> This proposal was assigned to you by Chapter Leadership. It is exempt from semester project limits and cannot be deleted. Please finalize the proposal details.
            </span>
          </div>
        )}

        {isLimitReached && (
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--color-terracotta-bg)',
              border: '1px solid #FECACA',
              color: 'var(--color-terracotta-text)',
              fontSize: '0.85rem',
              marginBottom: '1.5rem',
            }}
          >
            <AlertCircle size={16} style={{ display: 'inline', marginRight: '6px', verticalAlign: '-2px' }} />
            <strong>Proposal Limit Exceeded:</strong> Chapter rules limit each member to a maximum of {maxAllowed} project(s) per semester. You cannot submit additional proposals for this term.
          </div>
        )}

        {errorMsg && (
          <div style={{
            padding: '0.75rem 1rem',
            backgroundColor: 'var(--color-terracotta-bg)',
            border: '1px solid #FECACA',
            color: 'var(--color-terracotta-text)',
            fontSize: '0.82rem',
            marginBottom: '1.5rem',
          }}>
            {errorMsg}
          </div>
        )}

        <form onSubmit={(e) => { e.preventDefault(); handleSave(true); }} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          
          {/* Top Metadata Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                Proposed Project Title * (Required to create)
              </label>
              <input
                type="text"
                disabled={isLimitReached}
                placeholder="e.g. CAS Middle School Math Olympiad"
                value={projectTitle}
                onChange={e => setProjectTitle(e.target.value)}
                style={{ width: '100%', padding: '0.5rem', border: '1px solid var(--color-border)', fontSize: '0.85rem', outline: 'none' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                Project Supervisor Name (Required for submission)
              </label>
              <input
                type="text"
                disabled={isLimitReached}
                placeholder="e.g. Mr. Arrim or Ms. Smith (teacher supervising this event)"
                value={advisorName}
                onChange={e => setAdvisorName(e.target.value)}
                style={{ width: '100%', padding: '0.5rem', border: '1px solid var(--color-border)', fontSize: '0.85rem', outline: 'none' }}
              />
            </div>
          </div>

          {/* Project Leadership Team & Debounced Student Search */}
          <div style={{ padding: '1rem 1.25rem', backgroundColor: '#F8FAFC', border: '1px solid #CBD5E1', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-navy)', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: '5px' }}>
                <Users size={14} /> Project Leadership Team
              </span>
              <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                Primary leader + invited co-leaders
              </span>
            </div>

            {/* Primary Leader */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <span style={{ fontSize: '0.76rem', color: 'var(--color-text-secondary)', fontWeight: 600, width: '105px' }}>
                Primary Leader:
              </span>
              <span style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--color-navy)', backgroundColor: '#FFFFFF', padding: '0.35rem 0.75rem', border: '1px solid #CBD5E1', flex: 1 }}>
                {initialData?.creator_name || profile?.full_name || 'Project Starter'}
              </span>
            </div>

            {/* Co-Leaders list */}
            {selectedCoLeaders.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.25rem' }}>
                <span style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                  Selected Co-Leaders ({selectedCoLeaders.length}):
                </span>
                {selectedCoLeaders.map((student) => (
                  <div
                    key={student.email}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #CBD5E1',
                      padding: '0.4rem 0.75rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--color-navy)' }}>
                        {student.full_name}
                      </span>
                      {student.grade_level && (
                        <span style={{ fontSize: '0.7rem', color: '#475569', backgroundColor: '#F1F5F9', padding: '0.1rem 0.4rem', borderRadius: '3px' }}>
                          Grade {student.grade_level}
                        </span>
                      )}
                      <span style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)' }}>
                        {student.email}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <span style={{ fontSize: '0.7rem', color: '#475569', backgroundColor: '#F1F5F9', padding: '0.15rem 0.45rem', border: '1px solid #CBD5E1' }}>
                        Invite on Submit
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveCoLeader(student.email)}
                        style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--color-terracotta)', padding: '2px', display: 'inline-flex', alignItems: 'center' }}
                        title="Remove Co-Leader"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Debounced Student Search Input */}
            <div style={{ position: 'relative', marginTop: '0.25rem' }}>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.3rem' }}>
                Add Co-Leader (Search Students)
              </label>
              <div style={{ position: 'relative' }}>
                <Search size={14} color="#94A3B8" style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  type="text"
                  disabled={isLimitReached}
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Type student name or CAS email to search..."
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem 0.5rem 2rem',
                    border: '1px solid #CBD5E1',
                    fontSize: '0.84rem',
                    backgroundColor: '#FFFFFF',
                    outline: 'none',
                  }}
                />
              </div>

              {isSearching && (
                <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', marginTop: '0.3rem' }}>
                  Searching students...
                </div>
              )}

              {/* Search Results Dropdown */}
              {searchResults.length > 0 && (
                <div
                  style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #94A3B8',
                    boxShadow: '0 4px 14px rgba(0,0,0,0.08)',
                    zIndex: 20,
                    marginTop: '4px',
                    maxHeight: '220px',
                    overflowY: 'auto',
                  }}
                >
                  {searchResults.map(student => (
                    <div
                      key={student.id}
                      style={{
                        padding: '0.55rem 0.85rem',
                        borderBottom: '1px solid #F1F5F9',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.5rem',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--color-navy)' }}>
                          {student.full_name}
                          {student.grade_level && (
                            <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginLeft: '6px' }}>
                              (Grade {student.grade_level})
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>
                          {student.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={checkingQuotaEmail === student.email}
                        style={{ fontSize: '0.75rem', padding: '0.3rem 0.7rem', whiteSpace: 'nowrap' }}
                        onClick={() => handleAddCoLeader(student)}
                      >
                        {checkingQuotaEmail === student.email ? 'Checking Quota...' : '+ Add Co-Leader'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {debouncedSearchQuery.trim().length >= 2 && !isSearching && searchResults.length === 0 && (
                <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', marginTop: '0.3rem', fontStyle: 'italic' }}>
                  No active chapter members found.
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                Date of Event / Competition (Required for submission)
              </label>
              <input
                type="date"
                disabled={isLimitReached}
                value={eventDate}
                onChange={e => setEventDate(e.target.value)}
                style={{ width: '100%', padding: '0.5rem', border: '1px solid var(--color-border)', fontSize: '0.85rem', outline: 'none' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                Location / Room Number (Required for submission)
              </label>
              <input
                type="text"
                disabled={isLimitReached}
                placeholder="e.g. Room 204 / Upper Gym"
                value={location}
                onChange={e => setLocation(e.target.value)}
                style={{ width: '100%', padding: '0.5rem', border: '1px solid var(--color-border)', fontSize: '0.85rem', outline: 'none' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                Volunteers Needed
              </label>
              <input
                type="number"
                min={0}
                disabled={isLimitReached}
                placeholder="0 if no volunteers"
                value={volunteersNeeded}
                onChange={e => setVolunteersNeeded(parseInt(e.target.value, 10) || 0)}
                style={{ width: '100%', padding: '0.5rem', border: '1px solid var(--color-border)', fontSize: '0.85rem', outline: 'none' }}
              />
              <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>Projects with 0 volunteers are accepted</span>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
              Award(s) (Optional)
            </label>
            <input
              type="text"
              disabled={isLimitReached}
              placeholder="e.g. Medals, certificates, gift cards"
              value={awards}
              onChange={e => setAwards(e.target.value)}
              style={{ width: '100%', padding: '0.5rem', border: '1px solid var(--color-border)', fontSize: '0.85rem', outline: 'none' }}
            />
          </div>

          {/* Background */}
          <div>
            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>
              Background & Community Need (Required for submission)
            </label>
            <textarea
              rows={3}
              disabled={isLimitReached}
              placeholder="Describe the context, motivation, and inspiration for this project..."
              value={background}
              onChange={e => setBackground(e.target.value)}
              style={{ width: '100%', padding: '0.5rem', border: '1px solid var(--color-border)', fontSize: '0.85rem', outline: 'none', fontFamily: 'var(--font-sans)' }}
            />
          </div>

          {/* Objectives */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                Objectives (Bullet Points): *
              </label>
              <button
                type="button"
                className="btn-secondary"
                disabled={isLimitReached}
                style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                onClick={() => handleAddBullet(setObjectives)}
              >
                <Plus size={12} /> Add Objective
              </button>
            </div>
            {objectives.map((obj, i) => (
              <div key={i} style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.4rem' }}>
                <input
                  type="text"
                  disabled={isLimitReached}
                  placeholder={`Objective #${i + 1}`}
                  value={obj}
                  onChange={e => handleArrayChange(setObjectives, i, e.target.value)}
                  style={{ flex: 1, padding: '0.45rem', border: '1px solid var(--color-border)', fontSize: '0.85rem', outline: 'none' }}
                />
                {objectives.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveBullet(setObjectives, i)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--color-terracotta)', cursor: 'pointer' }}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* The Event Will Entail */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                The Event Will Entail: *
              </label>
              <button
                type="button"
                className="btn-secondary"
                disabled={isLimitReached}
                style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                onClick={() => handleAddBullet(setEventDetails)}
              >
                <Plus size={12} /> Add Detail
              </button>
            </div>
            {eventDetails.map((det, i) => (
              <div key={i} style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.4rem' }}>
                <input
                  type="text"
                  disabled={isLimitReached}
                  placeholder={`Detail #${i + 1}`}
                  value={det}
                  onChange={e => handleArrayChange(setEventDetails, i, e.target.value)}
                  style={{ flex: 1, padding: '0.45rem', border: '1px solid var(--color-border)', fontSize: '0.85rem', outline: 'none' }}
                />
                {eventDetails.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveBullet(setEventDetails, i)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--color-terracotta)', cursor: 'pointer' }}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Optional Judging / Evaluation Rubric Matrix */}
          <div style={{ border: '1px solid var(--color-border)', padding: '1rem 1.25rem', backgroundColor: '#F8FAFC' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-navy)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Judging &amp; Evaluation Rubric / Matrix (Optional)
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--color-text-secondary)', marginTop: '0.15rem' }}>
                  If your competition or project uses a scoring rubric, add a structured matrix below.
                </div>
              </div>
              {!hasRubric ? (
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={isLimitReached}
                  style={{ fontSize: '0.76rem', padding: '0.35rem 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  onClick={() => {
                    setHasRubric(true);
                    if (rubricCriteria.length === 0) {
                      setRubricCriteria([createDefaultRubricRow()]);
                    }
                  }}
                >
                  <Plus size={13} /> Add Rubric Matrix
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={isLimitReached}
                  style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem', color: 'var(--color-terracotta)', borderColor: 'var(--color-terracotta)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  onClick={() => setHasRubric(false)}
                >
                  <Trash2 size={12} /> Remove Rubric
                </button>
              )}
            </div>

            {hasRubric && (
              <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                      Total Points (Optional)
                    </label>
                    <input
                      type="text"
                      disabled={isLimitReached}
                      placeholder="e.g. 25pts total"
                      value={rubricTotalPoints}
                      onChange={(e) => setRubricTotalPoints(e.target.value)}
                      style={{ width: '100%', padding: '0.4rem 0.55rem', border: '1px solid var(--color-border)', fontSize: '0.8rem', backgroundColor: '#FFFFFF' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                      Scoring Note (Optional)
                    </label>
                    <input
                      type="text"
                      disabled={isLimitReached}
                      placeholder="e.g. Each judge scores teams across all criteria"
                      value={rubricNote}
                      onChange={(e) => setRubricNote(e.target.value)}
                      style={{ width: '100%', padding: '0.4rem 0.55rem', border: '1px solid var(--color-border)', fontSize: '0.8rem', backgroundColor: '#FFFFFF' }}
                    />
                  </div>
                </div>

                <div style={{ overflowX: 'auto', border: '1px solid var(--color-border)', backgroundColor: '#FFFFFF' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem', minWidth: '680px' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid var(--color-border)' }}>
                        <th style={{ textAlign: 'left', padding: '0.55rem 0.65rem', color: 'var(--color-navy)', fontWeight: 700, width: '19%' }}>
                          Criteria
                        </th>
                        <th style={{ textAlign: 'left', padding: '0.55rem 0.65rem', color: '#166534', fontWeight: 700, width: '19.5%' }}>
                          Excellent
                        </th>
                        <th style={{ textAlign: 'left', padding: '0.55rem 0.65rem', color: '#1E40AF', fontWeight: 700, width: '19.5%' }}>
                          Good
                        </th>
                        <th style={{ textAlign: 'left', padding: '0.55rem 0.65rem', color: '#92400E', fontWeight: 700, width: '19.5%' }}>
                          Satisfactory
                        </th>
                        <th style={{ textAlign: 'left', padding: '0.55rem 0.65rem', color: '#991B1B', fontWeight: 700, width: '19.5%' }}>
                          Needs Improvement
                        </th>
                        <th style={{ width: '3%' }} />
                      </tr>
                    </thead>
                    <tbody>
                      {rubricCriteria.map((row, rowIdx) => (
                        <tr key={rowIdx} style={{ borderBottom: '1px solid #E2E8F0', verticalAlign: 'top' }}>
                          <td style={{ padding: '0.55rem 0.6rem' }}>
                            <input
                              type="text"
                              disabled={isLimitReached}
                              placeholder="e.g. Strength of Arguments"
                              value={row.category}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRubricCriteria((prev) =>
                                  prev.map((r, i) => (i === rowIdx ? { ...r, category: val } : r))
                                );
                              }}
                              style={{ width: '100%', padding: '0.35rem 0.45rem', border: '1px solid var(--color-border)', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.35rem' }}
                            />
                            <input
                              type="text"
                              disabled={isLimitReached}
                              placeholder="Max pts (e.g. 7pts)"
                              value={row.points}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRubricCriteria((prev) =>
                                  prev.map((r, i) => (i === rowIdx ? { ...r, points: val } : r))
                                );
                              }}
                              style={{ width: '100%', padding: '0.28rem 0.45rem', border: '1px solid var(--color-border)', fontSize: '0.72rem', color: 'var(--color-text-secondary)' }}
                            />
                          </td>

                          {[0, 1, 2, 3].map((tierIdx) => {
                            const tier = row.tiers[tierIdx] || { score: '', description: '' };
                            const scorePlaceholders = ['6–7', '4–5', '2–3', '0–1'];
                            const descPlaceholders = [
                              'Clear, convincing...',
                              'Logical arguments...',
                              'Basic arguments...',
                              'Weak or unclear...',
                            ];
                            return (
                              <td key={tierIdx} style={{ padding: '0.55rem 0.5rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', marginBottom: '0.3rem' }}>
                                  <input
                                    type="text"
                                    disabled={isLimitReached}
                                    placeholder={scorePlaceholders[tierIdx]}
                                    value={tier.score}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setRubricCriteria((prev) =>
                                        prev.map((r, i) => {
                                          if (i !== rowIdx) return r;
                                          const nextTiers = [...r.tiers];
                                          nextTiers[tierIdx] = { ...tier, score: val };
                                          return { ...r, tiers: nextTiers };
                                        })
                                      );
                                    }}
                                    style={{ width: '64px', padding: '0.22rem 0.35rem', border: '1px solid var(--color-border)', fontSize: '0.72rem', fontWeight: 700 }}
                                  />
                                  <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>pts</span>
                                </div>
                                <textarea
                                  rows={3}
                                  disabled={isLimitReached}
                                  placeholder={descPlaceholders[tierIdx]}
                                  value={tier.description}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setRubricCriteria((prev) =>
                                      prev.map((r, i) => {
                                        if (i !== rowIdx) return r;
                                        const nextTiers = [...r.tiers];
                                        nextTiers[tierIdx] = { ...tier, description: val };
                                        return { ...r, tiers: nextTiers };
                                      })
                                    );
                                  }}
                                  style={{ width: '100%', padding: '0.32rem 0.4rem', border: '1px solid var(--color-border)', fontSize: '0.74rem', resize: 'vertical', fontFamily: 'var(--font-sans)' }}
                                />
                              </td>
                            );
                          })}

                          <td style={{ padding: '0.55rem 0.35rem', textAlign: 'center', verticalAlign: 'middle' }}>
                            {rubricCriteria.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRubricCriteria((prev) => prev.filter((_, i) => i !== rowIdx))
                                }
                                style={{ background: 'transparent', border: 'none', color: 'var(--color-terracotta)', cursor: 'pointer', padding: '2px' }}
                                title="Remove Criterion Row"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={isLimitReached}
                    style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    onClick={() => setRubricCriteria((prev) => [...prev, createDefaultRubricRow()])}
                  >
                    <Plus size={12} /> Add Criterion Row
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Costs & Needs from School */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                  Costs:
                </label>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={isLimitReached}
                  style={{ padding: '0.15rem 0.4rem', fontSize: '0.7rem' }}
                  onClick={() => handleAddBullet(setCosts)}
                >
                  <Plus size={10} /> Add
                </button>
              </div>
              {costs.map((c, i) => (
                <div key={i} style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.35rem' }}>
                  <input
                    type="text"
                    disabled={isLimitReached}
                    value={c}
                    onChange={e => handleArrayChange(setCosts, i, e.target.value)}
                    style={{ flex: 1, padding: '0.4rem', border: '1px solid var(--color-border)', fontSize: '0.82rem' }}
                  />
                  {costs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveBullet(setCosts, i)}
                      style={{ background: 'transparent', border: 'none', color: 'var(--color-terracotta)' }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                  Needs From the School:
                </label>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={isLimitReached}
                  style={{ padding: '0.15rem 0.4rem', fontSize: '0.7rem' }}
                  onClick={() => handleAddBullet(setNeedsFromSchool)}
                >
                  <Plus size={10} /> Add
                </button>
              </div>
              {needsFromSchool.map((n, i) => (
                <div key={i} style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.35rem' }}>
                  <input
                    type="text"
                    disabled={isLimitReached}
                    value={n}
                    onChange={e => handleArrayChange(setNeedsFromSchool, i, e.target.value)}
                    style={{ flex: 1, padding: '0.4rem', border: '1px solid var(--color-border)', fontSize: '0.82rem' }}
                  />
                  {needsFromSchool.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveBullet(setNeedsFromSchool, i)}
                      style={{ background: 'transparent', border: 'none', color: 'var(--color-terracotta)' }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              borderTop: '1px solid var(--color-border)',
              paddingTop: '1.5rem',
              marginTop: '0.75rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '1.5rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.65rem',
                minWidth: '260px',
                flex: '1 1 auto',
              }}
            >
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #CBD5E1',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Clock size={14} color="#64748B" />
              </div>
              <div style={{ fontSize: '0.82rem', lineHeight: 1.45, color: '#475569' }}>
                <span style={{ fontWeight: 600, color: 'var(--color-navy)', display: 'inline-block', marginRight: '0.35rem' }}>
                  Two-Stage Review:
                </span>
                <span style={{ color: 'var(--color-text-muted)' }}>
                  Leadership Review &rarr; NHS Supervisor Review
                </span>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                gap: '0.75rem',
                flexWrap: 'wrap',
                alignItems: 'center',
                flexShrink: 0,
                marginLeft: 'auto',
              }}
            >
              <button
                type="button"
                className="btn-secondary"
                onClick={onClose}
                disabled={loading}
                style={{ padding: '0.55rem 1.15rem', fontSize: '0.84rem' }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={loading || isLimitReached}
                onClick={() => handleSave(false)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '0.55rem 1.15rem',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                }}
              >
                <Save size={14} />
                <span>{isEditing ? 'Save Progress' : 'Create Project (Draft)'}</span>
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={loading || isLimitReached}
                onClick={() => handleSave(true)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '0.55rem 1.25rem',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                }}
              >
                <Send size={14} />
                <span>Submit for Review</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
