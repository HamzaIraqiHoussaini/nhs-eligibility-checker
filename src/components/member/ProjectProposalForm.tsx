import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useConfirm } from '../../context/ConfirmContext';
import type { Semester, ProjectProposal, ProposalStatus } from '../../types/nhs';
import { X, Plus, Trash2, Send, AlertCircle, Star, Search, Users, Save, Clock } from 'lucide-react';
import { useDebounce } from '../../hooks/useDebounce';
import { useChapterRules } from '../../hooks/useChapterRules';
import { notifyProjectSubmitted } from '../../lib/projectNotificationOrchestrator';
import { StatusPill } from '../ui/StudioPrimitives';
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

  const section1Done = Boolean(projectTitle.trim() && advisorName.trim());
  const section2Done = Boolean(eventDate && location.trim());
  const section3Done = Boolean(
    background.trim() &&
      objectives.some((o) => o.trim()) &&
      eventDetails.some((d) => d.trim())
  );
  const section4Done = Boolean(hasRubric && rubricCriteria.some((r) => r.category.trim()));
  const section5Done = Boolean(
    costs.some((c) => c.trim()) && needsFromSchool.some((n) => n.trim())
  );

  const composerSections = [
    { id: 'proposal-sec-1', step: '01', label: 'Identity & Team', done: section1Done, required: true },
    { id: 'proposal-sec-2', step: '02', label: 'Logistics & Schedule', done: section2Done, required: true },
    { id: 'proposal-sec-3', step: '03', label: 'Plan & Objectives', done: section3Done, required: true },
    { id: 'proposal-sec-4', step: '04', label: 'Rubric Matrix', done: section4Done, required: false },
    { id: 'proposal-sec-5', step: '05', label: 'Costs & School Needs', done: section5Done, required: true },
  ];

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="studio-modal-backdrop" onClick={onClose}>
      <div
        className="studio-modal"
        style={{
          width: '100%',
          maxWidth: '940px',
          maxHeight: '92vh',
          padding: 0,
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Studio Composer Header */}
        <div
          style={{
            padding: '1.35rem 1.75rem 1.05rem',
            borderBottom: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-elevated)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.95rem',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
                <span className="studio-eyebrow" style={{ color: 'var(--accent-text)' }}>
                  CAS National Honor Society · Project Proposal
                </span>
                <StatusPill tone="cobalt">
                  {projectTitle.trim().toUpperCase() || 'UNTITLED PROPOSAL'}
                </StatusPill>
              </div>
              <h2
                className="font-display"
                style={{
                  fontSize: 'clamp(1.35rem, 2.4vw, 1.7rem)',
                  fontWeight: 700,
                  letterSpacing: '-0.03em',
                  color: 'var(--text-primary)',
                  margin: 0,
                }}
              >
                {isEditing ? 'Modify Project Proposal' : 'New Chapter Project Proposal'}
              </h2>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
                {isEditing
                  ? 'Update proposal specifications. Submitting routes through leadership, supervisor, and administration review.'
                  : 'Approval pipeline: NHS Leadership → NHS Supervisor → Chapter Administration'}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close proposal composer"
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

          {/* Sticky Top Section Step Progress Pill Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              {composerSections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => scrollToSection(sec.id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    padding: '0.38rem 0.72rem',
                    borderRadius: '9999px',
                    border: '1px solid',
                    borderColor: sec.done ? 'var(--sig-emerald-border)' : 'var(--border-subtle)',
                    backgroundColor: sec.done ? 'var(--sig-emerald-bg)' : 'var(--bg-well)',
                    color: sec.done ? 'var(--sig-emerald-text)' : 'var(--text-primary)',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <span className="font-mono" style={{ fontSize: '0.7rem', opacity: 0.85 }}>
                    {sec.step}
                  </span>
                  <span>{sec.label}</span>
                  <span
                    style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '9999px',
                      backgroundColor: sec.done ? 'var(--sig-emerald)' : sec.required ? 'var(--text-muted)' : 'transparent',
                      border: sec.done || sec.required ? 'none' : '1px solid var(--border-strong)',
                    }}
                  />
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <StatusPill tone="neutral">
                {activeSemester?.name || 'Current Term'}
              </StatusPill>
              <StatusPill tone={isLimitReached ? 'rose' : 'emerald'} dot>
                <span className="font-mono tabular-nums">{currentMemberProjectCount} / {maxAllowed} Quota</span>
              </StatusPill>
            </div>
          </div>
        </div>

        {/* Scrollable Composer Body */}
        <div style={{ overflowY: 'auto', flex: '1 1 auto', padding: '1.5rem 1.75rem' }}>
          <form
            id="proposal-composer-form"
            onSubmit={(e) => { e.preventDefault(); handleSave(true); }}
            style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem', minWidth: 0 }}
          >
            {/* Status Notices */}
            {initialData?.is_yearly && (
              <div
                className="studio-card"
                style={{
                  padding: '0.9rem 1.05rem',
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--accent-border)',
                  color: 'var(--text-primary)',
                  fontSize: '0.84rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                }}
              >
                <Star size={16} color="var(--accent-text)" style={{ flexShrink: 0 }} />
                <span>
                  <strong>Assigned Annual Project:</strong> Assigned by Chapter Leadership. Exempt from semester project limits and cannot be deleted.
                </span>
              </div>
            )}

            {isLimitReached && (
              <div
                className="studio-card"
                style={{
                  padding: '0.95rem 1.05rem',
                  backgroundColor: 'var(--sig-rose-bg)',
                  borderColor: 'var(--sig-rose-border)',
                  color: 'var(--sig-rose-text)',
                  fontSize: '0.84rem',
                }}
              >
                <AlertCircle size={16} style={{ display: 'inline', marginRight: '6px', verticalAlign: '-2px' }} />
                <strong>Proposal Limit Exceeded:</strong> Chapter rules limit each member to a maximum of {maxAllowed} project(s) per semester.
              </div>
            )}

            {errorMsg && (
              <div
                className="studio-card"
                style={{
                  padding: '0.85rem 1.05rem',
                  backgroundColor: 'var(--sig-rose-bg)',
                  borderColor: 'var(--sig-rose-border)',
                  color: 'var(--sig-rose-text)',
                  fontSize: '0.82rem',
                }}
              >
                {errorMsg}
              </div>
            )}

            {/* Step 01: Identity & Team */}
            <section id="proposal-sec-1" className="studio-well" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <span className="font-mono" style={{ fontSize: '0.75rem', color: 'var(--accent-text)', fontWeight: 700 }}>01</span>
                <h3 className="font-display" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                  Identity &amp; Leadership Team
                </h3>
              </div>

              <div className="responsive-two-col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.35rem' }}>
                    Proposed Project Title * (Required to create)
                  </label>
                  <input
                    type="text"
                    className="studio-input"
                    disabled={isLimitReached}
                    placeholder="e.g. CAS Middle School Math Olympiad"
                    value={projectTitle}
                    onChange={(e) => setProjectTitle(e.target.value)}
                  />
                </div>

                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.35rem' }}>
                    Project Supervisor Name (Required for submission)
                  </label>
                  <input
                    type="text"
                    className="studio-input"
                    disabled={isLimitReached}
                    placeholder="e.g. Mr. Arrim or Ms. Smith (teacher supervising this event)"
                    value={advisorName}
                    onChange={(e) => setAdvisorName(e.target.value)}
                  />
                </div>
              </div>

              {/* Project Leadership Team & Debounced Student Search */}
              <div className="studio-card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <span className="studio-label" style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-primary)' }}>
                    <Users size={14} color="var(--accent)" /> Project Leadership Team
                  </span>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    Primary leader + invited co-leaders
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 600, minWidth: '105px' }}>
                    Primary Leader:
                  </span>
                  <span
                    className="studio-well"
                    style={{
                      fontSize: '0.86rem',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      padding: '0.45rem 0.85rem',
                      flex: 1,
                    }}
                  >
                    {initialData?.creator_name || profile?.full_name || 'Project Starter'}
                  </span>
                </div>

                {selectedCoLeaders.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                      Selected Co-Leaders ({selectedCoLeaders.length}):
                    </span>
                    {selectedCoLeaders.map((student) => (
                      <div
                        key={student.email}
                        className="studio-well"
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '0.5rem 0.8rem',
                          gap: '0.5rem',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                            {student.full_name}
                          </span>
                          {student.grade_level && (
                            <StatusPill tone="neutral">Grade {student.grade_level}</StatusPill>
                          )}
                          <span className="font-mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                            {student.email}
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                          <StatusPill tone="cobalt">Invite on Submit</StatusPill>
                          <button
                            type="button"
                            onClick={() => handleRemoveCoLeader(student.email)}
                            className="studio-btn-ghost"
                            style={{ color: 'var(--sig-rose-text)', padding: '0.25rem' }}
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
                <div style={{ position: 'relative' }}>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>
                    Add Co-Leader (Search Students)
                  </label>
                  <div style={{ position: 'relative' }}>
                    <Search size={14} color="var(--text-muted)" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }} />
                    <input
                      type="text"
                      className="studio-input"
                      disabled={isLimitReached}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Type student name or CAS email to search..."
                      style={{ paddingLeft: '2.2rem' }}
                    />
                  </div>

                  {isSearching && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>
                      Searching students...
                    </div>
                  )}

                  {searchResults.length > 0 && (
                    <div
                      className="studio-card"
                      style={{
                        position: 'absolute',
                        top: '100%',
                        left: 0,
                        right: 0,
                        backgroundColor: 'var(--bg-elevated)',
                        boxShadow: 'var(--shadow-float)',
                        zIndex: 30,
                        marginTop: '6px',
                        maxHeight: '220px',
                        overflowY: 'auto',
                        padding: 0,
                      }}
                    >
                      {searchResults.map((student) => (
                        <div
                          key={student.id}
                          style={{
                            padding: '0.6rem 0.9rem',
                            borderBottom: '1px solid var(--border-subtle)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '0.5rem',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                              {student.full_name}
                              {student.grade_level && (
                                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginLeft: '6px' }}>
                                  (Grade {student.grade_level})
                                </span>
                              )}
                            </div>
                            <div className="font-mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                              {student.email}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="studio-btn-primary"
                            disabled={checkingQuotaEmail === student.email}
                            style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem', whiteSpace: 'nowrap' }}
                            onClick={() => handleAddCoLeader(student)}
                          >
                            {checkingQuotaEmail === student.email ? 'Checking Quota...' : '+ Add Co-Leader'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {debouncedSearchQuery.trim().length >= 2 && !isSearching && searchResults.length === 0 && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.3rem', fontStyle: 'italic' }}>
                      No active chapter members found.
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Step 02: Logistics & Schedule */}
            <section id="proposal-sec-2" className="studio-well" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <span className="font-mono" style={{ fontSize: '0.75rem', color: 'var(--accent-text)', fontWeight: 700 }}>02</span>
                <h3 className="font-display" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                  Logistics &amp; Schedule
                </h3>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '1rem' }}>
                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>
                    Event Date (Required for submission)
                  </label>
                  <input
                    type="date"
                    className="studio-input"
                    disabled={isLimitReached}
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                  />
                </div>

                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>
                    Location / Room (Required for submission)
                  </label>
                  <input
                    type="text"
                    className="studio-input"
                    disabled={isLimitReached}
                    placeholder="e.g. Room 204 / Upper Gym"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </div>

                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>
                    Volunteers Needed
                  </label>
                  <input
                    type="number"
                    min={0}
                    className="studio-input tabular-nums"
                    disabled={isLimitReached}
                    placeholder="0 if no volunteers"
                    value={volunteersNeeded}
                    onChange={(e) => setVolunteersNeeded(parseInt(e.target.value, 10) || 0)}
                  />
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
                    Projects with 0 volunteers are accepted
                  </span>
                </div>
              </div>

              <div>
                <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>
                  Award(s) (Optional)
                </label>
                <input
                  type="text"
                  className="studio-input"
                  disabled={isLimitReached}
                  placeholder="e.g. Medals, certificates, gift cards"
                  value={awards}
                  onChange={(e) => setAwards(e.target.value)}
                />
              </div>
            </section>

            {/* Step 03: Plan & Objectives */}
            <section id="proposal-sec-3" className="studio-well" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <span className="font-mono" style={{ fontSize: '0.75rem', color: 'var(--accent-text)', fontWeight: 700 }}>03</span>
                <h3 className="font-display" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                  Plan &amp; Objectives
                </h3>
              </div>

              <div>
                <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>
                  Background &amp; Community Need (Required for submission)
                </label>
                <textarea
                  rows={3}
                  className="studio-input"
                  disabled={isLimitReached}
                  placeholder="Describe the context, motivation, and inspiration for this project..."
                  value={background}
                  onChange={(e) => setBackground(e.target.value)}
                  style={{ resize: 'vertical' }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                  <label className="studio-label">Objectives (Bullet Points): *</label>
                  <button
                    type="button"
                    className="studio-btn-secondary"
                    disabled={isLimitReached}
                    style={{ padding: '0.26rem 0.65rem', fontSize: '0.74rem' }}
                    onClick={() => handleAddBullet(setObjectives)}
                  >
                    <Plus size={12} /> Add Objective
                  </button>
                </div>
                {objectives.map((obj, i) => (
                  <div key={i} style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.45rem', alignItems: 'center' }}>
                    <input
                      type="text"
                      className="studio-input"
                      disabled={isLimitReached}
                      placeholder={`Objective #${i + 1}`}
                      value={obj}
                      onChange={(e) => handleArrayChange(setObjectives, i, e.target.value)}
                      style={{ flex: 1 }}
                    />
                    {objectives.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveBullet(setObjectives, i)}
                        className="studio-btn-ghost"
                        style={{ color: 'var(--sig-rose-text)', padding: '0.35rem' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                  <label className="studio-label">The Event Will Entail: *</label>
                  <button
                    type="button"
                    className="studio-btn-secondary"
                    disabled={isLimitReached}
                    style={{ padding: '0.26rem 0.65rem', fontSize: '0.74rem' }}
                    onClick={() => handleAddBullet(setEventDetails)}
                  >
                    <Plus size={12} /> Add Detail
                  </button>
                </div>
                {eventDetails.map((det, i) => (
                  <div key={i} style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.45rem', alignItems: 'center' }}>
                    <input
                      type="text"
                      className="studio-input"
                      disabled={isLimitReached}
                      placeholder={`Detail #${i + 1}`}
                      value={det}
                      onChange={(e) => handleArrayChange(setEventDetails, i, e.target.value)}
                      style={{ flex: 1 }}
                    />
                    {eventDetails.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveBullet(setEventDetails, i)}
                        className="studio-btn-ghost"
                        style={{ color: 'var(--sig-rose-text)', padding: '0.35rem' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Step 04: Optional Judging / Evaluation Rubric Matrix */}
            <section id="proposal-sec-4" className="studio-well" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <span className="font-mono" style={{ fontSize: '0.75rem', color: 'var(--accent-text)', fontWeight: 700 }}>04</span>
                    <h3 className="font-display" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                      Judging &amp; Evaluation Rubric Matrix (Optional)
                    </h3>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                    If your competition or project uses a scoring rubric, configure a structured evaluation matrix below.
                  </div>
                </div>
                {!hasRubric ? (
                  <button
                    type="button"
                    className="studio-btn-secondary"
                    disabled={isLimitReached}
                    style={{ fontSize: '0.76rem', padding: '0.38rem 0.8rem' }}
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
                    className="studio-btn-danger"
                    disabled={isLimitReached}
                    style={{ fontSize: '0.76rem', padding: '0.34rem 0.75rem' }}
                    onClick={() => setHasRubric(false)}
                  >
                    <Trash2 size={12} /> Remove Rubric
                  </button>
                )}
              </div>

              {hasRubric && (
                <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  <div className="responsive-two-col" style={{ display: 'grid', gridTemplateColumns: '190px 1fr', gap: '0.75rem' }}>
                    <div>
                      <label className="studio-label" style={{ display: 'block', marginBottom: '0.25rem' }}>
                        Total Points (Optional)
                      </label>
                      <input
                        type="text"
                        className="studio-input"
                        disabled={isLimitReached}
                        placeholder="e.g. 25pts total"
                        value={rubricTotalPoints}
                        onChange={(e) => setRubricTotalPoints(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="studio-label" style={{ display: 'block', marginBottom: '0.25rem' }}>
                        Scoring Note (Optional)
                      </label>
                      <input
                        type="text"
                        className="studio-input"
                        disabled={isLimitReached}
                        placeholder="e.g. Each judge scores teams across all criteria"
                        value={rubricNote}
                        onChange={(e) => setRubricNote(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="studio-card" style={{ padding: 0, overflowX: 'auto' }}>
                    <table className="studio-table" style={{ minWidth: '660px', fontSize: '0.78rem' }}>
                      <thead>
                        <tr>
                          <th style={{ width: '19%' }}>Criteria</th>
                          <th style={{ width: '19.5%', color: 'var(--sig-emerald-text)' }}>Excellent</th>
                          <th style={{ width: '19.5%', color: 'var(--accent-text)' }}>Good</th>
                          <th style={{ width: '19.5%', color: 'var(--sig-amber-text)' }}>Satisfactory</th>
                          <th style={{ width: '19.5%', color: 'var(--sig-rose-text)' }}>Needs Improvement</th>
                          <th style={{ width: '3%' }} />
                        </tr>
                      </thead>
                      <tbody>
                        {rubricCriteria.map((row, rowIdx) => (
                          <tr key={rowIdx} style={{ verticalAlign: 'top' }}>
                            <td>
                              <input
                                type="text"
                                className="studio-input"
                                disabled={isLimitReached}
                                placeholder="e.g. Strength of Arguments"
                                value={row.category}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setRubricCriteria((prev) =>
                                    prev.map((r, i) => (i === rowIdx ? { ...r, category: val } : r))
                                  );
                                }}
                                style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: '0.35rem', padding: '0.38rem 0.5rem' }}
                              />
                              <input
                                type="text"
                                className="studio-input font-mono"
                                disabled={isLimitReached}
                                placeholder="Max pts (e.g. 7pts)"
                                value={row.points}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setRubricCriteria((prev) =>
                                    prev.map((r, i) => (i === rowIdx ? { ...r, points: val } : r))
                                  );
                                }}
                                style={{ fontSize: '0.72rem', padding: '0.32rem 0.5rem' }}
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
                                <td key={tierIdx}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', marginBottom: '0.3rem' }}>
                                    <input
                                      type="text"
                                      className="studio-input font-mono tabular-nums"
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
                                      style={{ width: '64px', fontSize: '0.72rem', fontWeight: 700, padding: '0.25rem 0.4rem' }}
                                    />
                                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>pts</span>
                                  </div>
                                  <textarea
                                    rows={3}
                                    className="studio-input"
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
                                    style={{ fontSize: '0.74rem', padding: '0.35rem 0.45rem', resize: 'vertical' }}
                                  />
                                </td>
                              );
                            })}

                            <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                              {rubricCriteria.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRubricCriteria((prev) => prev.filter((_, i) => i !== rowIdx))
                                  }
                                  className="studio-btn-ghost"
                                  style={{ color: 'var(--sig-rose-text)', padding: '0.25rem' }}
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
                      className="studio-btn-secondary"
                      disabled={isLimitReached}
                      style={{ fontSize: '0.76rem', padding: '0.35rem 0.75rem' }}
                      onClick={() => setRubricCriteria((prev) => [...prev, createDefaultRubricRow()])}
                    >
                      <Plus size={12} /> Add Criterion Row
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Step 05: Costs & School Needs */}
            <section id="proposal-sec-5" className="studio-well" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <span className="font-mono" style={{ fontSize: '0.75rem', color: 'var(--accent-text)', fontWeight: 700 }}>05</span>
                <h3 className="font-display" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                  Costs &amp; School Needs
                </h3>
              </div>

              <div className="responsive-two-col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                    <label className="studio-label">Costs:</label>
                    <button
                      type="button"
                      className="studio-btn-secondary"
                      disabled={isLimitReached}
                      style={{ padding: '0.22rem 0.55rem', fontSize: '0.72rem' }}
                      onClick={() => handleAddBullet(setCosts)}
                    >
                      <Plus size={11} /> Add
                    </button>
                  </div>
                  {costs.map((c, i) => (
                    <div key={i} style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.4rem', alignItems: 'center' }}>
                      <input
                        type="text"
                        className="studio-input"
                        disabled={isLimitReached}
                        value={c}
                        onChange={(e) => handleArrayChange(setCosts, i, e.target.value)}
                        style={{ flex: 1 }}
                      />
                      {costs.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveBullet(setCosts, i)}
                          className="studio-btn-ghost"
                          style={{ color: 'var(--sig-rose-text)', padding: '0.3rem' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                    <label className="studio-label">Needs From the School:</label>
                    <button
                      type="button"
                      className="studio-btn-secondary"
                      disabled={isLimitReached}
                      style={{ padding: '0.22rem 0.55rem', fontSize: '0.72rem' }}
                      onClick={() => handleAddBullet(setNeedsFromSchool)}
                    >
                      <Plus size={11} /> Add
                    </button>
                  </div>
                  {needsFromSchool.map((n, i) => (
                    <div key={i} style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.4rem', alignItems: 'center' }}>
                      <input
                        type="text"
                        className="studio-input"
                        disabled={isLimitReached}
                        value={n}
                        onChange={(e) => handleArrayChange(setNeedsFromSchool, i, e.target.value)}
                        style={{ flex: 1 }}
                      />
                      {needsFromSchool.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveBullet(setNeedsFromSchool, i)}
                          className="studio-btn-ghost"
                          style={{ color: 'var(--sig-rose-text)', padding: '0.3rem' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </form>
        </div>

        {/* Sticky Studio Modal Footer */}
        <div
          style={{
            padding: '1rem 1.75rem',
            borderTop: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-elevated)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: '240px', flex: '1 1 auto' }}>
            <div
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '9999px',
                backgroundColor: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Clock size={14} color="var(--accent-text)" />
            </div>
            <div style={{ fontSize: '0.8rem', lineHeight: 1.4, color: 'var(--text-secondary)' }}>
              <span style={{ fontWeight: 600, color: 'var(--text-primary)', display: 'inline-block', marginRight: '0.35rem' }}>
                Three-Stage Review:
              </span>
              <span style={{ color: 'var(--text-muted)' }}>
                Leadership &rarr; NHS Supervisor &rarr; Chapter Administrator
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', flexShrink: 0, marginLeft: 'auto' }}>
            <button
              type="button"
              className="studio-btn-secondary"
              onClick={onClose}
              disabled={loading}
              style={{ padding: '0.52rem 1.05rem', fontSize: '0.84rem' }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="studio-btn-secondary"
              disabled={loading || isLimitReached}
              onClick={() => handleSave(false)}
              style={{ padding: '0.52rem 1.05rem', fontSize: '0.84rem' }}
            >
              <Save size={14} />
              <span>{isEditing ? 'Save Progress' : 'Create Project (Draft)'}</span>
            </button>
            <button
              type="button"
              className="studio-btn-primary"
              disabled={loading || isLimitReached}
              onClick={() => handleSave(true)}
              style={{ padding: '0.52rem 1.2rem', fontSize: '0.84rem' }}
            >
              <Send size={14} />
              <span>Submit for Review</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
