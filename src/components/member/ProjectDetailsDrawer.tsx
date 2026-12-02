import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useConfirm } from '../../context/ConfirmContext';
import type { ProjectProposal, ProjectComment, ProjectVolunteer, VolunteerApplicationStatus } from '../../types/nhs';
import { notifyProjectComment } from '../../lib/projectNotificationOrchestrator';
import { FormattedProposalSections } from '../common/FormattedProposalSections';
import {
  X,
  Calendar,
  MapPin,
  Users,
  MessageSquare,
  Send,
  Edit3,
  Trash2,
  CheckCircle2,
  Clock,
  XCircle,
  Award,
  FileCheck,
  Receipt,
  ExternalLink,
  UserPlus,
  UserCheck,
  UserX,
  Check,
  FileText,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Lock,
  Archive,
  RotateCcw,
  Save,
  FileSpreadsheet,
  Search,
  ArrowRight,
  Plus,
} from 'lucide-react';
import {
  parseVolunteeringConfig,
  createCommentsWithVolunteeringUpdate,
  getDisplayComments,
  getApprovalMessages,
  isPreStage3Comment,
  canEditComment,
  canDeleteComment,
  normalizeCommentList,
  resolveStageReviewer,
} from '../../lib/projectVolunteerHelper';
import {
  fetchManualParticipationLedger,
  addManualParticipationEntry,
  type ManualParticipationType,
} from '../../lib/manualParticipationHelper';

interface ProjectDetailsDrawerProps {
  project: ProjectProposal | null;
  initialSection?: 'details' | 'comments';
  onClose: () => void;
  onEdit: (project: ProjectProposal) => void;
  onDeleted: () => void;
  onUpdated: () => void;
}

export const ProjectDetailsDrawer: React.FC<ProjectDetailsDrawerProps> = ({
  project,
  initialSection = 'details',
  onClose,
  onDeleted,
  onUpdated,
  onEdit,
}) => {
  const { user, profile, isLeadership, isSupervisor, isAdministrator } = useAuth();
  const { confirm, alert } = useConfirm();
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [savingCommentEdit, setSavingCommentEdit] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const commentsRef = useRef<HTMLDivElement>(null);

  // Volunteer management state
  const [volunteers, setVolunteers] = useState<ProjectVolunteer[]>([]);
  const [loadingVolunteers, setLoadingVolunteers] = useState(false);
  const [volunteerRoleNote, setVolunteerRoleNote] = useState('');
  const [applyingVolunteer, setApplyingVolunteer] = useState(false);
  const [updatingVolId, setUpdatingVolId] = useState<string | null>(null);
  const [concludingProject, setConcludingProject] = useState(false);
  const [confirmedQuestionnaireDone, setConfirmedQuestionnaireDone] = useState(false);
  const [rosterFilter, setRosterFilter] = useState<'all' | 'applied' | 'accepted' | 'confirmed' | 'declined'>('all');
  const [rosterSearch, setRosterSearch] = useState('');

  // Profiles resolution for reviewer attribution
  const [profilesMap, setProfilesMap] = useState<Record<string, { full_name: string; role: string; email?: string }>>({});

  useEffect(() => {
    supabase.from('profiles').select('id, full_name, role, email').then(({ data }) => {
      if (data) {
        const map: Record<string, { full_name: string; role: string; email?: string }> = {};
        for (const p of data) {
          map[p.id] = { full_name: p.full_name || p.email?.split('@')[0] || 'Member', role: p.role, email: p.email };
        }
        setProfilesMap(map);
      }
    });
  }, []);

  // Post-approval schedule modification state (Event Date & Supervisor)
  const [isEditingSchedule, setIsEditingSchedule] = useState(false);
  const [editEventDate, setEditEventDate] = useState(project?.event_date || '');
  const [editAdvisorName, setEditAdvisorName] = useState(project?.advisor_name || '');
  const [savingSchedule, setSavingSchedule] = useState(false);

  useEffect(() => {
    if (project) {
      setEditEventDate(project.event_date || '');
      setEditAdvisorName(project.advisor_name || '');
    }
  }, [project]);

  // Volunteering configuration state
  const volunteeringConfig = parseVolunteeringConfig(project?.comments);
  const [isEditingVolConfig, setIsEditingVolConfig] = useState(false);
  const [volQuestionnaireUrl, setVolQuestionnaireUrl] = useState(volunteeringConfig.questionnaire_url || '');
  const [volInstructions, setVolInstructions] = useState(volunteeringConfig.instructions || '');
  const [savingVolConfig, setSavingVolConfig] = useState(false);

  useEffect(() => {
    setVolQuestionnaireUrl(volunteeringConfig.questionnaire_url || '');
    setVolInstructions(volunteeringConfig.instructions || '');
  }, [project?.comments]);

  // Leadership manual credit addition on project
  const [showManualAddBar, setShowManualAddBar] = useState(false);
  const [manualMemberId, setManualMemberId] = useState('');
  const [manualCreditRole, setManualCreditRole] = useState<ManualParticipationType>('volunteered');
  const [manualCreditNote, setManualCreditNote] = useState('');
  const [addingManualMember, setAddingManualMember] = useState(false);

  // Load volunteers for this project (merging manual ledger volunteer credits for this project)
  const loadVolunteers = async () => {
    if (!project?.id) return;
    setLoadingVolunteers(true);
    try {
      const [{ data, error }, ledgerData] = await Promise.all([
        supabase
          .from('project_volunteers')
          .select('*')
          .eq('project_id', project.id)
          .order('created_at', { ascending: true }),
        fetchManualParticipationLedger(),
      ]);

      const dbVols: ProjectVolunteer[] = (!error && data ? (data as ProjectVolunteer[]) : []);
      const existingEmails = new Set(
        dbVols.map((v) => (v.student_email || '').toLowerCase().trim()).filter(Boolean)
      );
      const existingUserIds = new Set(
        dbVols.map((v) => v.user_id).filter(Boolean)
      );

      const manualProjectVols: ProjectVolunteer[] = ledgerData.entries
        .filter((e) => e.type === 'volunteered' && e.project_id === project.id)
        .filter((e) => {
          const emailLower = (e.user_email || '').toLowerCase().trim();
          if (e.user_id && existingUserIds.has(e.user_id)) return false;
          if (emailLower && existingEmails.has(emailLower)) return false;
          return true;
        })
        .map((e) => ({
          id: e.id,
          project_id: project.id,
          user_id: e.user_id || '',
          student_name: e.user_name,
          student_email: e.user_email,
          role_description: e.role_description || 'Manual Leadership Credit',
          status: 'confirmed' as VolunteerApplicationStatus,
          attended: true,
          confirmed_at: e.created_at,
          created_at: e.created_at,
        }));

      setVolunteers([...dbVols, ...manualProjectVols]);
    } catch (err) {
      console.error('Failed to load volunteers:', err);
    } finally {
      setLoadingVolunteers(false);
    }
  };

  const handleManualAddMemberToProject = async () => {
    if (!isLeadership || !project || !manualMemberId || addingManualMember) return;
    const targetProfile = profilesMap[manualMemberId];
    if (!targetProfile || !targetProfile.email) {
      await alert({
        title: 'Select a Member',
        message: 'Please select a chapter member to credit on this project.',
        variant: 'warning',
      });
      return;
    }

    setAddingManualMember(true);
    try {
      const res = await addManualParticipationEntry({
        member: {
          id: manualMemberId,
          email: targetProfile.email,
          full_name: targetProfile.full_name,
        },
        type: manualCreditRole,
        projectId: project.id,
        projectTitle: project.project_title,
        semesterId: project.semester_id || null,
        eventDate: project.event_date || new Date().toISOString().split('T')[0],
        location: project.location || 'CAS Campus',
        roleDescription:
          manualCreditNote.trim() ||
          (manualCreditRole === 'led'
            ? 'Manually credited Co-Leader by NHS Leadership'
            : 'Manually credited Volunteer by NHS Leadership'),
        addedByUserId: user?.id || null,
        addedByName: profile?.full_name || user?.email || 'Leadership',
      });

      if (res.success) {
        setManualMemberId('');
        setManualCreditNote('');
        setShowManualAddBar(false);
        await loadVolunteers();
        onUpdated();
      } else {
        await alert({
          title: 'Failed to Add Credit',
          message: res.error || 'Could not save manual project credit.',
          variant: 'danger',
        });
      }
    } finally {
      setAddingManualMember(false);
    }
  };

  useEffect(() => {
    if (project?.id) {
      loadVolunteers();
    }
  }, [project?.id]);

  useEffect(() => {
    if (initialSection === 'comments' && commentsRef.current) {
      const timer = setTimeout(() => {
        commentsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [initialSection, project?.id]);

  if (!project) return null;

  const isOwner = Boolean(
    (user?.id && project.creator_id && user.id === project.creator_id) ||
    (user?.email && project.creator_email && user.email.toLowerCase() === project.creator_email.toLowerCase())
  );
  const isSuperadmin = Boolean(user?.email && user.email.toLowerCase() === 'hiraqihoussaini@cas.ac.ma');
  const isCoLeader = Boolean(
    Array.isArray(project.co_leader_emails) &&
    project.co_leader_emails.some((e: unknown) => typeof e === 'string' && user?.email && e.toLowerCase() === user.email.toLowerCase())
  );
  const isProjectLeader = isOwner || isCoLeader || isLeadership || isSupervisor;

  // Rule: Proposals can only be modified until approved by administrator
  const isApprovedOrCompleted = project.status === 'approved' || project.status === 'completed';
  const canModify = !isApprovedOrCompleted && (isOwner || isCoLeader || isLeadership || isSupervisor);

  // Rule: Proposals can only be deleted if they haven't been approved (pending or rejected), and is_yearly cannot be deleted
  const canDelete = !isApprovedOrCompleted && !project.is_yearly && (isOwner || isSuperadmin || isLeadership);

  const isStaffOrLeadership = Boolean(isLeadership || isSupervisor || isAdministrator);
  const isRegularMember = !isStaffOrLeadership;

  // Safe comment normalization & separation of approval messages vs user comments
  const comments: ProjectComment[] = normalizeCommentList(project.comments);
  const approvalMessages = getApprovalMessages(comments);
  const displayComments = getDisplayComments(comments, {
    proposal: project,
    isRegularMember,
  });
  const canViewCommentsSection = isStaffOrLeadership || isApprovedOrCompleted;

  const myVolunteerRecord = volunteers.find(
    (v) => Boolean(
      (user?.id && v.user_id === user.id) ||
      (user?.email && v.student_email && typeof v.student_email === 'string' && v.student_email.toLowerCase() === user.email.toLowerCase())
    )
  );
  const acceptedVolunteers = volunteers.filter((v) => v.status === 'accepted' || v.status === 'confirmed');
  const pendingApplicants = volunteers.filter((v) => v.status === 'applied' || !v.status);
  const confirmedVolunteers = volunteers.filter((v) => v.attended === true || v.status === 'confirmed');

  const filteredVolunteers = volunteers.filter((v) => {
    if (rosterFilter === 'applied' && (v.status !== 'applied' && v.status)) return false;
    if (rosterFilter === 'accepted' && (v.status !== 'accepted' && v.status !== 'confirmed')) return false;
    if (rosterFilter === 'confirmed' && (!v.attended && v.status !== 'confirmed')) return false;
    if (rosterFilter === 'declined' && v.status !== 'declined') return false;

    if (rosterSearch.trim()) {
      const q = rosterSearch.toLowerCase();
      const name = (v.student_name || '').toLowerCase();
      const email = (v.student_email || '').toLowerCase();
      const note = (v.role_description || '').toLowerCase();
      if (!name.includes(q) && !email.includes(q) && !note.includes(q)) {
        return false;
      }
    }
    return true;
  });

  // Non-leader: Apply to Volunteer
  const handleApplyVolunteer = async () => {
    if (!user || !project) return;

    const isGraduated = profile?.role === 'graduate' || profile?.role === 'past_leadership' || profile?.role === 'past_member';
    if (isGraduated) {
      await alert({
        title: 'Action Unavailable',
        message: 'Graduated members have completed active service requirements and are exempt from volunteer quotas.',
        variant: 'warning',
      });
      return;
    }

    if (profile?.is_restricted || profile?.role === 'kicked_out') {
      await alert({
        title: 'Action Prohibited',
        message: 'Restricted members cannot apply for project volunteer positions.',
        variant: 'danger',
      });
      return;
    }

    if (profile?.role === 'supervisor' || profile?.role === 'past_supervisor') {
      await alert({
        title: 'Faculty Role',
        message: 'Supervisors oversee project operations and do not fulfill student volunteer quotas.',
        variant: 'info',
      });
      return;
    }

    if (project.status !== 'approved' && project.status !== 'completed') {
      await alert({
        title: 'Action Unavailable',
        message: 'Volunteering requests are only permitted on projects that have received final confirmation by the NHS Chapter Administrator (Stage 3).',
        variant: 'warning',
      });
      return;
    }

    if (!volunteeringConfig.recruitment_open) {
      await alert({
        title: 'Recruitment Closed',
        message: 'Volunteer recruitment for this project is currently closed by project leaders.',
        variant: 'warning',
      });
      return;
    }

    if (volunteeringConfig.questionnaire_url && !confirmedQuestionnaireDone) {
      await alert({
        title: 'Questionnaire Confirmation Required',
        message: 'Please complete the required volunteer questionnaire Google Form and confirm by checking the acknowledgment box before submitting your application.',
        variant: 'warning',
      });
      return;
    }

    const confirmed = await confirm({
      title: 'Apply to Volunteer',
      message: `Submit your request to volunteer for "${project.project_title}" on ${project.event_date}?`,
      details: volunteeringConfig.questionnaire_url
        ? 'Please ensure you have completed the required volunteer questionnaire form. If accepted and participation is confirmed by leaders, this will fulfill 1 of your semester volunteer quotas.'
        : 'The project leader will review your application. If accepted and your participation is verified after the event, this will fulfill 1 of your semester volunteer quotas.',
      confirmText: 'Submit Request',
      variant: 'info',
    });
    if (!confirmed) return;

    setApplyingVolunteer(true);
    try {
      const { error } = await supabase.from('project_volunteers').insert({
        project_id: project.id,
        user_id: user.id,
        student_name: profile?.full_name || user.email?.split('@')[0] || 'Member',
        student_email: user.email,
        role_description: volunteerRoleNote.trim() || 'General Volunteer',
        status: 'applied',
        attended: false,
      });

      if (error) throw error;

      await alert({
        title: 'Application Submitted',
        message: 'Your volunteer application has been submitted to the project leader.',
        variant: 'success',
      });
      setVolunteerRoleNote('');
      setConfirmedQuestionnaireDone(false);
      await loadVolunteers();
      onUpdated();
    } catch (err: any) {
      await alert({
        title: 'Application Error',
        message: err.message || 'Failed to submit volunteer application.',
        variant: 'danger',
      });
    } finally {
      setApplyingVolunteer(false);
    }
  };

  // Non-leader: Withdraw Volunteer Application
  const handleWithdrawApplication = async () => {
    if (!myVolunteerRecord) return;
    const confirmed = await confirm({
      title: 'Withdraw Application',
      message: 'Are you sure you want to withdraw your volunteer application for this project?',
      confirmText: 'Withdraw',
      variant: 'warning',
    });
    if (!confirmed) return;

    try {
      const { error } = await supabase
        .from('project_volunteers')
        .delete()
        .eq('id', myVolunteerRecord.id);

      if (error) throw error;

      await alert({
        title: 'Application Withdrawn',
        message: 'Your volunteer application has been removed.',
        variant: 'info',
      });
      await loadVolunteers();
      onUpdated();
    } catch (err: any) {
      await alert({
        title: 'Withdraw Error',
        message: err.message || 'Failed to withdraw application.',
        variant: 'danger',
      });
    }
  };

  // Leader: Update volunteer status (accept / decline / confirm)
  const handleUpdateVolunteerStatus = async (
    volunteerId: string,
    newStatus: VolunteerApplicationStatus,
    isAttended?: boolean
  ) => {
    setUpdatingVolId(volunteerId);
    try {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('update_project_volunteer_status', {
        v_id: volunteerId,
        p_status: newStatus,
        p_attended: isAttended !== undefined ? isAttended : (newStatus === 'confirmed'),
      });

      if (rpcErr || (rpcRes && !rpcRes.success)) {
        const { error: updErr } = await supabase
          .from('project_volunteers')
          .update({
            status: newStatus,
            ...(isAttended !== undefined ? { attended: isAttended } : {}),
            ...(newStatus === 'confirmed' || isAttended === true ? { confirmed_at: new Date().toISOString() } : {}),
          })
          .eq('id', volunteerId);

        if (updErr) throw updErr;
      }

      await loadVolunteers();
      onUpdated();
    } catch (err: any) {
      await alert({
        title: 'Update Error',
        message: err.message || 'Failed to update volunteer status.',
        variant: 'danger',
      });
    } finally {
      setUpdatingVolId(null);
    }
  };

  // Leader: Confirm all accepted volunteers at once
  const handleConfirmAllAccepted = async () => {
    if (acceptedVolunteers.length === 0) return;
    const confirmed = await confirm({
      title: 'Confirm All Accepted Volunteers',
      message: `Confirm that all ${acceptedVolunteers.length} accepted volunteers attended and completed service?`,
      details: 'This marks their service as confirmed, granting each volunteer official semester quota credit.',
      confirmText: 'Confirm All',
      variant: 'success',
    });
    if (!confirmed) return;

    try {
      const acceptedIds = acceptedVolunteers.map((v) => v.id);
      const { error } = await supabase
        .from('project_volunteers')
        .update({
          status: 'confirmed',
          attended: true,
          confirmed_at: new Date().toISOString(),
        })
        .in('id', acceptedIds);

      if (error) throw error;

      await alert({
        title: 'Attendance Confirmed',
        message: `All ${acceptedVolunteers.length} accepted volunteers have been confirmed and credited for this project!`,
        variant: 'success',
      });
      await loadVolunteers();
      onUpdated();
    } catch (err: any) {
      await alert({
        title: 'Confirmation Error',
        message: err.message || 'Failed to confirm attendance.',
        variant: 'danger',
      });
    }
  };

  // Leader: Conclude / Archive or Reopen project
  const handleToggleProjectStatus = async (toCompleted: boolean) => {
    if (!project) return;
    const actionLabel = toCompleted ? 'Conclude & Archive' : 'Reopen as Active';
    const confirmed = await confirm({
      title: `${actionLabel} Project`,
      message: toCompleted
        ? `Are you sure you want to conclude and archive "${project.project_title}"? All proposal dates, event details, and participant records will be permanently preserved in Past Projects.`
        : `Are you sure you want to reopen "${project.project_title}" as an active project?`,
      confirmText: actionLabel,
      variant: toCompleted ? 'info' : 'warning',
    });
    if (!confirmed) return;

    setConcludingProject(true);
    try {
      const now = new Date().toISOString();
      const authorRole = profile?.role || (isAdministrator ? 'administrator' : isSupervisor ? 'supervisor' : isLeadership ? 'leadership' : 'member');
      const authorName = profile?.full_name || user?.email || 'Leader';

      const updatePayload: Record<string, any> = toCompleted
        ? {
            status: 'completed',
            is_completed: true,
            completed_at: now,
            completed_notes: `Project concluded and archived by ${authorName} (${authorRole}).`,
          }
        : {
            status: 'approved',
            is_completed: false,
            completed_at: null,
            completed_notes: null,
          };

      const auditComment: ProjectComment = {
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        author_id: user?.id || '',
        author_name: authorName,
        author_email: user?.email || '',
        author_role: authorRole as any,
        content: toCompleted
          ? `[Project Concluded & Archived] Concluded and archived by ${authorName} (${authorRole}). All proposal details preserved.`
          : `[Project Restored] Reopened as an active project by ${authorName} (${authorRole}).`,
        created_at: now,
      };

      updatePayload.comments = [...comments, auditComment];

      const { error } = await supabase
        .from('project_proposals')
        .update(updatePayload)
        .eq('id', project.id);

      if (error) throw error;

      await alert({
        title: toCompleted ? 'Project Archived' : 'Project Reopened',
        message: toCompleted
          ? 'Project marked as concluded and archived into Past Projects.'
          : 'Project restored to Active Projects.',
        variant: 'success',
      });
      onUpdated();
    } catch (err: any) {
      await alert({
        title: 'Action Failed',
        message: err.message || 'Failed to update project status.',
        variant: 'danger',
      });
    } finally {
      setConcludingProject(false);
    }
  };

  // Leader: Modify Event Date and Supervisor (only while active & approved, locked once completed)
  const handleSaveSchedule = async () => {
    if (!project) return;
    if (project.is_completed || project.status === 'completed') {
      await alert({
        title: 'Action Prohibited',
        message: 'This project is finished and archived. Event date and supervisor modifications are locked.',
        variant: 'warning',
      });
      return;
    }

    if (!editAdvisorName.trim()) {
      await alert({
        title: 'Validation Required',
        message: 'Please provide a valid faculty supervisor / advisor name before saving.',
        variant: 'warning',
      });
      return;
    }

    if (!editEventDate) {
      await alert({
        title: 'Validation Required',
        message: 'Please specify an event date before saving.',
        variant: 'warning',
      });
      return;
    }

    setSavingSchedule(true);
    try {
      const updateData: { event_date?: string; advisor_name?: string } = {
        event_date: editEventDate.trim(),
        advisor_name: editAdvisorName.trim(),
      };

      const authorRole = profile?.role || (isAdministrator ? 'administrator' : isSupervisor ? 'supervisor' : isLeadership ? 'leadership' : 'member');
      const authorName = profile?.full_name || user?.email || 'Leader';

      const auditComment: ProjectComment = {
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        author_id: user?.id || '',
        author_name: authorName,
        author_email: user?.email || '',
        author_role: authorRole as any,
        content: `[Schedule & Supervisor Modified] Event date set to "${editEventDate.trim()}" and supervisor set to "${editAdvisorName.trim()}" by ${authorName}.`,
        created_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('project_proposals')
        .update({
          ...updateData,
          comments: [...comments, auditComment],
        })
        .eq('id', project.id);

      if (error) throw error;

      await alert({
        title: 'Schedule Updated',
        message: 'Event date and designated supervisor have been updated.',
        variant: 'success',
      });
      setIsEditingSchedule(false);
      onUpdated();
    } catch (err: any) {
      await alert({
        title: 'Update Failed',
        message: err.message || 'Failed to update event schedule.',
        variant: 'danger',
      });
    } finally {
      setSavingSchedule(false);
    }
  };

  // Leader: Toggle Volunteering Recruitment Open / Closed
  const handleToggleVolunteering = async (open: boolean) => {
    if (!project) return;
    try {
      const authorRole = profile?.role || (isAdministrator ? 'administrator' : isSupervisor ? 'supervisor' : isLeadership ? 'leadership' : 'member');
      const authorName = profile?.full_name || user?.email || 'Leader';

      const updatedComments = createCommentsWithVolunteeringUpdate(
        project.comments,
        { recruitment_open: open, is_open: open },
        user,
        profile,
        `Volunteering recruitment ${open ? 'opened' : 'closed'} by ${authorName} (${authorRole}).`
      );

      const { error } = await supabase
        .from('project_proposals')
        .update({ comments: updatedComments })
        .eq('id', project.id);

      if (error) throw error;

      await alert({
        title: open ? 'Recruitment Opened' : 'Recruitment Closed',
        message: open
          ? 'Members can now submit requests to volunteer on this active project.'
          : 'Volunteering requests are now closed for this project.',
        variant: 'success',
      });
      onUpdated();
    } catch (err: any) {
      await alert({
        title: 'Update Failed',
        message: err.message || 'Failed to toggle volunteering recruitment.',
        variant: 'danger',
      });
    }
  };

  // Leader: Save Volunteering Questionnaire Configuration (Google Forms link, notes)
  const handleSaveVolQuestionnaire = async () => {
    if (!project) return;
    setSavingVolConfig(true);
    try {
      const authorRole = profile?.role || (isAdministrator ? 'administrator' : isSupervisor ? 'supervisor' : isLeadership ? 'leadership' : 'member');
      const authorName = profile?.full_name || user?.email || 'Leader';

      const updatedComments = createCommentsWithVolunteeringUpdate(
        project.comments,
        {
          questionnaire_url: volQuestionnaireUrl.trim() || undefined,
          instructions: volInstructions.trim() || undefined,
        },
        user,
        profile,
        `Volunteering questionnaire updated by ${authorName} (${authorRole}).`
      );

      const { error } = await supabase
        .from('project_proposals')
        .update({ comments: updatedComments })
        .eq('id', project.id);

      if (error) throw error;

      await alert({
        title: 'Questionnaire Saved',
        message: 'Volunteering questionnaire settings updated.',
        variant: 'success',
      });
      setIsEditingVolConfig(false);
      onUpdated();
    } catch (err: any) {
      await alert({
        title: 'Save Failed',
        message: err.message || 'Failed to save questionnaire settings.',
        variant: 'danger',
      });
    } finally {
      setSavingVolConfig(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || !user) return;

    setSubmittingComment(true);
    const authorRole = profile?.role || (isAdministrator ? 'administrator' : isSupervisor ? 'supervisor' : isLeadership ? 'leadership' : 'member');
    const authorName = profile?.full_name || (isAdministrator ? 'Chapter Administrator' : isSupervisor ? 'Faculty Supervisor' : isLeadership ? 'Leadership Reviewer' : user.email?.split('@')[0] || 'CAS Member');

    const newComment: ProjectComment = {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      author_id: user.id,
      author_name: authorName,
      author_email: user.email || '',
      author_role: authorRole as any,
      content: commentText.trim(),
      created_at: new Date().toISOString(),
      pre_approval: !isApprovedOrCompleted,
      is_approval_message: false,
    };

    const updatedComments = [...comments, newComment];

    try {
      const { error } = await supabase
        .from('project_proposals')
        .update({ comments: updatedComments })
        .eq('id', project.id);

      if (error) throw error;
      setCommentText('');
      onUpdated();

      // Trigger email and in-app notifications to project leader(s) if comment is from leadership, supervisor, or admin
      if (authorRole === 'leadership' || authorRole === 'supervisor' || authorRole === 'administrator') {
        notifyProjectComment(project, newComment).catch((notifyErr) => {
          console.error('Failed to notify project leaders of new comment:', notifyErr);
        });
      }
    } catch (err: any) {
      await alert({
        title: 'Failed to Post Comment',
        message: err.message,
        variant: 'danger',
      });
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleSaveEditComment = async (targetComment: ProjectComment) => {
    if (!user || !editingCommentText.trim() || savingCommentEdit) return;
    // Strict rule: ONLY the comment author can modify their own comment (moderators/leadership CANNOT modify others' comments)
    if (!canEditComment(targetComment, user)) {
      await alert({
        title: 'Action Not Permitted',
        message: 'You can only modify your own comments. Moderators can delete comments, but cannot edit another user\'s comment.',
        variant: 'warning',
      });
      return;
    }

    setSavingCommentEdit(true);
    try {
      const updatedComments = comments.map((c) =>
        c.id === targetComment.id
          ? {
              ...c,
              content: editingCommentText.trim(),
              updated_at: new Date().toISOString(),
            }
          : c
      );

      const { error } = await supabase
        .from('project_proposals')
        .update({ comments: updatedComments })
        .eq('id', project.id);

      if (error) throw error;
      setEditingCommentId(null);
      setEditingCommentText('');
      onUpdated();
    } catch (err: any) {
      await alert({
        title: 'Failed to Update Comment',
        message: err.message || 'Could not save comment changes.',
        variant: 'danger',
      });
    } finally {
      setSavingCommentEdit(false);
    }
  };

  const handleDeleteComment = async (targetComment: ProjectComment) => {
    if (!user || deletingCommentId) return;
    const isOwnComment = canEditComment(targetComment, user);
    if (!canDeleteComment(targetComment, user, isLeadership)) {
      await alert({
        title: 'Action Not Permitted',
        message: 'You do not have permission to remove this comment.',
        variant: 'warning',
      });
      return;
    }

    const confirmed = await confirm({
      title: isOwnComment ? 'Delete Your Comment' : 'Moderator Action: Remove Comment',
      message: isOwnComment
        ? 'Are you sure you want to permanently remove your comment?'
        : `As a chapter moderator, are you sure you want to remove this comment by ${targetComment.author_name || 'this user'}?`,
      confirmText: isOwnComment ? 'Delete Comment' : 'Remove Comment',
      variant: 'danger',
    });
    if (!confirmed) return;

    setDeletingCommentId(targetComment.id);
    try {
      const updatedComments = comments.filter((c) => c.id !== targetComment.id);
      const { error } = await supabase
        .from('project_proposals')
        .update({ comments: updatedComments })
        .eq('id', project.id);

      if (error) throw error;
      if (editingCommentId === targetComment.id) {
        setEditingCommentId(null);
        setEditingCommentText('');
      }
      onUpdated();
    } catch (err: any) {
      await alert({
        title: 'Failed to Remove Comment',
        message: err.message || 'Could not remove comment.',
        variant: 'danger',
      });
    } finally {
      setDeletingCommentId(null);
    }
  };

  const handleDeleteProposal = async () => {
    if (project.is_yearly) {
      await alert({
        title: 'Action Prohibited',
        message: 'Yearly projects are assigned by Chapter Leadership and cannot be removed. You are required to complete and lead this proposal.',
        variant: 'warning',
      });
      return;
    }

    if (!canDelete) {
      await alert({
        title: 'Action Restricted',
        message: 'This proposal cannot be deleted because it has already been approved.',
        variant: 'warning',
      });
      return;
    }

    const confirmed = await confirm({
      title: 'Delete Project Proposal',
      message: `Are you sure you want to permanently delete the proposal "${project.project_title}"?`,
      details: 'This will completely remove this proposal from chapter records. This action cannot be undone.',
      confirmText: 'Delete Proposal',
      variant: 'danger',
    });

    if (!confirmed) return;

    setDeleting(true);
    try {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('delete_project_proposal', {
        p_id: project.id,
      });

      if (rpcErr || (rpcRes && !rpcRes.success)) {
        await supabase.from('project_volunteers').delete().eq('project_id', project.id);
        const { error } = await supabase.from('project_proposals').delete().eq('id', project.id);
        if (error) throw error;
      }

      await alert({
        title: 'Proposal Deleted',
        message: `Proposal "${project.project_title}" has been deleted.`,
        variant: 'success',
      });
      onDeleted();
      onClose();
    } catch (err: any) {
      await alert({
        title: 'Delete Failed',
        message: `Failed to delete proposal: ${err.message}`,
        variant: 'danger',
      });
    } finally {
      setDeleting(false);
    }
  };

  const getStatusBadge = () => {
    switch (project.status) {
      case 'approved':
        return (
          <span className="status-pill eligible" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <CheckCircle2 size={13} /> {isStaffOrLeadership ? 'Approved by Administrator' : 'Active Project'}
          </span>
        );
      case 'completed':
        return (
          <span className="status-pill eligible" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#EDE9FE', color: '#5B21B6' }}>
            <FileCheck size={13} /> Completed
          </span>
        );
      case 'draft':
        return (
          <span className="status-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#F1F5F9', color: '#475569', border: '1px solid #CBD5E1' }}>
            <FileText size={13} /> Unsubmitted Draft
          </span>
        );
      case 'rejected_leadership':
      case 'rejected_supervisor':
      case 'rejected_administrator':
        return (
          <span className="status-pill ineligible" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <XCircle size={13} /> {isStaffOrLeadership ? `Rejected (${project.status === 'rejected_leadership' ? 'Leadership' : project.status === 'rejected_supervisor' ? 'Supervisor' : 'Administrator'})` : 'Revision Needed'}
          </span>
        );
      case 'pending_administrator':
        return (
          <span className="status-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#EEF2FF', color: '#4338CA', border: '1px solid #C7D2FE' }}>
            <Clock size={13} /> {isStaffOrLeadership ? 'Stage 3: Pending Administrator Review' : 'Under Review'}
          </span>
        );
      case 'pending_supervisor':
        return (
          <span className="status-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#DBEAFE', color: '#1E40AF' }}>
            <Clock size={13} /> {isStaffOrLeadership ? 'Stage 2: Pending NHS Supervisor Review' : 'Under Review'}
          </span>
        );
      case 'pending_leadership':
      default:
        return (
          <span className="status-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#FEF3C7', color: '#92400E' }}>
            <Clock size={13} /> {isStaffOrLeadership ? 'Stage 1: Pending Leadership Review' : 'Under Review'}
          </span>
        );
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div
        className="sharp-card"
        style={{
          width: '100%',
          maxWidth: '840px',
          maxHeight: '92vh',
          margin: 'auto',
          backgroundColor: 'var(--color-surface)',
          padding: '0',
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div
          style={{
            padding: '1.75rem 2rem 1.25rem',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            backgroundColor: '#FFFFFF',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.4rem', flexWrap: 'wrap' }}>
              {getStatusBadge()}
              {isLeadership && (
                <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', fontFamily: 'monospace' }}>
                  ID: {project.id ? String(project.id).slice(0, 8) : ''}
                </span>
              )}
              {canViewCommentsSection && displayComments.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    commentsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '0.72rem',
                    color: 'var(--color-navy)',
                    backgroundColor: '#EFF6FF',
                    border: '1px solid #BFDBFE',
                    padding: '0.15rem 0.5rem',
                    borderRadius: '2px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                  title="Jump to comments"
                >
                  <MessageSquare size={12} /> {displayComments.length} Comment{displayComments.length > 1 ? 's' : ''}
                </button>
              )}
            </div>
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.75rem', color: 'var(--color-navy)', margin: '0 0 0.25rem' }}>
              {project.project_title || 'Untitled Project'}
            </h2>
            <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
              Submitted by <strong>{project.creator_name || 'Member'}</strong> ({project.creator_email || '—'})
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--color-text-muted)',
              padding: '0.25rem',
            }}
          >
            <X size={22} />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div style={{ padding: '2rem', overflowY: 'auto', flex: '1 1 auto', display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
          
          {/* Proposal Approval Status (Leadership Only) */}
          {isLeadership && (() => {
            const s1 = resolveStageReviewer(1, project, profilesMap);
            const s1Approved = s1.decision === 'approved' || project.status === 'pending_supervisor' || project.status === 'pending_administrator' || project.status === 'approved' || project.status === 'completed';
            const s1Rejected = s1.decision === 'rejected' || project.status === 'rejected_leadership';

            const s2 = resolveStageReviewer(2, project, profilesMap);
            const s2Approved = s2.decision === 'approved' || project.status === 'pending_administrator' || project.status === 'approved' || project.status === 'completed';
            const s2Rejected = s2.decision === 'rejected' || project.status === 'rejected_supervisor';
            const s2Waiting = project.status === 'draft' || project.status === 'pending_leadership' || project.status === 'rejected_leadership';
            const s2Pending = !s2Approved && !s2Rejected && !s2Waiting;

            const s3 = resolveStageReviewer(3, project, profilesMap);
            const s3Approved = project.status === 'approved' || project.status === 'completed' || s3.decision === 'approved';
            const s3Rejected = s3.decision === 'rejected' || project.status === 'rejected_administrator';
            const s3Waiting = !s3Approved && !s3Rejected && project.status !== 'pending_administrator';
            const s3Pending = !s3Approved && !s3Rejected && !s3Waiting;

            return (
              <div style={{ backgroundColor: '#F8FAFC', border: '1px solid var(--color-border)', padding: '1.25rem', borderRadius: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <ShieldCheck size={18} color="var(--color-oxford)" />
                    <div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-navy)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        Proposal Approval Status
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-text-secondary)', marginTop: '0.1rem' }}>
                        Student Leadership &rarr; NHS Supervisor &rarr; NHS Administration
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 600, padding: '0.2rem 0.6rem', backgroundColor: s3Approved ? '#DCFCE7' : '#FEF3C7', color: s3Approved ? '#15803D' : '#92400E', border: '1px solid', borderColor: s3Approved ? '#86EFAC' : '#FDE68A' }}>
                    {s3Approved ? 'Approved' : s1Rejected || s2Rejected || s3Rejected ? 'Revision Needed' : 'Under Review'}
                  </span>
                </div>

                {/* Visual Step Progress Tracker */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', padding: '0.75rem 1rem', backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', gap: '0.5rem', overflowX: 'auto' }}>
                  {/* Step 1 Node */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                    <div style={{
                      width: '24px',
                      height: '24px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      backgroundColor: s1Approved ? '#16A34A' : s1Rejected ? '#DC2626' : '#D97706',
                      color: '#FFFFFF',
                    }}>
                      {s1Approved ? <Check size={14} /> : s1Rejected ? <X size={14} /> : '1'}
                    </div>
                    <div>
                      <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--color-navy)' }}>Stage 1: Leadership</div>
                      <div style={{ fontSize: '0.68rem', color: s1Approved ? '#16A34A' : s1Rejected ? '#DC2626' : '#B45309', fontWeight: 600 }}>
                        {s1Approved ? 'Approved' : s1Rejected ? 'Declined' : 'In Review'}
                      </div>
                    </div>
                  </div>

                  <ArrowRight size={14} color="#94A3B8" style={{ flexShrink: 0 }} />

                  {/* Step 2 Node */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                    <div style={{
                      width: '24px',
                      height: '24px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      backgroundColor: s2Approved ? '#16A34A' : s2Rejected ? '#DC2626' : s2Pending ? '#2563EB' : '#CBD5E1',
                      color: s2Waiting ? '#64748B' : '#FFFFFF',
                    }}>
                      {s2Approved ? <Check size={14} /> : s2Rejected ? <X size={14} /> : '2'}
                    </div>
                    <div>
                      <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--color-navy)' }}>Stage 2: NHS Supervisor</div>
                      <div style={{ fontSize: '0.68rem', color: s2Approved ? '#16A34A' : s2Rejected ? '#DC2626' : s2Pending ? '#1D4ED8' : '#64748B', fontWeight: 600 }}>
                        {s2Approved ? 'Approved' : s2Rejected ? 'Declined' : s2Pending ? 'In Review' : 'Awaiting Stage 1'}
                      </div>
                    </div>
                  </div>

                  <ArrowRight size={14} color="#94A3B8" style={{ flexShrink: 0 }} />

                  {/* Step 3 Node */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                    <div style={{
                      width: '24px',
                      height: '24px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      backgroundColor: s3Approved ? '#16A34A' : s3Rejected ? '#DC2626' : s3Pending ? '#4F46E5' : '#CBD5E1',
                      color: s3Waiting ? '#64748B' : '#FFFFFF',
                    }}>
                      {s3Approved ? <Check size={14} /> : s3Rejected ? <X size={14} /> : '3'}
                    </div>
                    <div>
                      <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--color-navy)' }}>Stage 3: Administration</div>
                      <div style={{ fontSize: '0.68rem', color: s3Approved ? '#16A34A' : s3Rejected ? '#DC2626' : s3Pending ? '#4338CA' : '#64748B', fontWeight: 600 }}>
                        {s3Approved ? 'Approved & Active' : s3Rejected ? 'Declined' : s3Pending ? 'Final Review' : 'Awaiting Stage 2'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Stage Cards Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '0.85rem' }}>
                  {/* Stage 1: Leadership Committee Card */}
                  <div style={{
                    padding: '0.85rem 1rem',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid',
                    borderColor: s1Approved ? '#BBF7D0' : s1Rejected ? '#FECACA' : '#FDE68A',
                    borderLeftWidth: '4px',
                    borderLeftColor: s1Approved ? '#16A34A' : s1Rejected ? '#DC2626' : '#D97706',
                    borderRadius: '4px',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                        Stage 1: Leadership Committee
                      </span>
                      {s1Approved ? (
                        <span className="status-pill eligible" style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem' }}>
                          Approved
                        </span>
                      ) : s1Rejected ? (
                        <span className="status-pill ineligible" style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem' }}>
                          Rejected
                        </span>
                      ) : (
                        <span className="status-pill" style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem', backgroundColor: '#FEF3C7', color: '#92400E' }}>
                          Pending
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-navy)', fontWeight: 600 }}>
                      {(s1.isDecided || s1Approved || s1Rejected) && s1.reviewerName ? (
                        <span>Reviewed by: <strong>{s1.reviewerName}</strong></span>
                      ) : (
                        <span style={{ color: 'var(--color-text-muted)', fontStyle: 'italic' }}>Pending Leadership Review</span>
                      )}
                    </div>
                    {(s1.isDecided || s1Approved || s1Rejected) && s1.reviewerRole && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-oxford)', marginTop: '0.15rem' }}>
                        Role: {s1.reviewerRole}
                      </div>
                    )}
                    {s1.reviewedAt && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontFamily: 'monospace', marginTop: '0.2rem' }}>
                        {new Date(s1.reviewedAt).toLocaleString()}
                      </div>
                    )}
                    {s1.notes && (
                      <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: '0.35rem', fontStyle: 'italic', borderTop: '1px dashed #E2E8F0', paddingTop: '0.3rem' }}>
                        "{s1.notes}"
                      </div>
                    )}
                  </div>

                  {/* Stage 2: Faculty Supervisor Card */}
                  <div style={{
                    padding: '0.85rem 1rem',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid',
                    borderColor: s2Approved ? '#BBF7D0' : s2Rejected ? '#FECACA' : s2Pending ? '#BFDBFE' : '#E2E8F0',
                    borderLeftWidth: '4px',
                    borderLeftColor: s2Approved ? '#16A34A' : s2Rejected ? '#DC2626' : s2Waiting ? '#94A3B8' : '#2563EB',
                    borderRadius: '4px',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                        Stage 2: NHS Supervisor
                      </span>
                      {s2Approved ? (
                        <span className="status-pill eligible" style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem' }}>
                          Approved
                        </span>
                      ) : s2Rejected ? (
                        <span className="status-pill ineligible" style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem' }}>
                          Rejected
                        </span>
                      ) : s2Waiting ? (
                        <span className="status-pill" style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem', backgroundColor: '#F1F5F9', color: '#64748B' }}>
                          Awaiting Stage 1
                        </span>
                      ) : (
                        <span className="status-pill" style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem', backgroundColor: '#DBEAFE', color: '#1E40AF' }}>
                          In Review
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-navy)', fontWeight: 600 }}>
                      {(s2.isDecided || s2Approved || s2Rejected) && s2.reviewerName ? (
                        <span>Reviewed by: <strong>{s2.reviewerName}</strong></span>
                      ) : (
                        <span style={{ color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                          {s2Waiting ? 'Awaiting Stage 1' : 'Pending NHS Supervisor Review'}
                        </span>
                      )}
                    </div>
                    {(s2.isDecided || s2Approved || s2Rejected) && s2.reviewerRole && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-oxford)', marginTop: '0.15rem' }}>
                        Role: {s2.reviewerRole}
                      </div>
                    )}
                    {s2.reviewedAt && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontFamily: 'monospace', marginTop: '0.2rem' }}>
                        {new Date(s2.reviewedAt).toLocaleString()}
                      </div>
                    )}
                    {s2.notes && (
                      <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: '0.35rem', fontStyle: 'italic', borderTop: '1px dashed #E2E8F0', paddingTop: '0.3rem' }}>
                        "{s2.notes}"
                      </div>
                    )}
                  </div>

                  {/* Stage 3: NHS Administrator Card */}
                  <div style={{
                    padding: '0.85rem 1rem',
                    backgroundColor: '#FFFFFF',
                    border: '1px solid',
                    borderColor: s3Approved ? '#BBF7D0' : s3Rejected ? '#FECACA' : s3Pending ? '#C7D2FE' : '#E2E8F0',
                    borderLeftWidth: '4px',
                    borderLeftColor: s3Approved ? '#16A34A' : s3Rejected ? '#DC2626' : s3Waiting ? '#94A3B8' : '#4F46E5',
                    borderRadius: '4px',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                        Stage 3: NHS Admin Confirmation
                      </span>
                      {s3Approved ? (
                        <span className="status-pill eligible" style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem' }}>
                          Fully Approved
                        </span>
                      ) : s3Rejected ? (
                        <span className="status-pill ineligible" style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem' }}>
                          Rejected
                        </span>
                      ) : s3Waiting ? (
                        <span className="status-pill" style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem', backgroundColor: '#F1F5F9', color: '#64748B' }}>
                          Awaiting Stage 2
                        </span>
                      ) : (
                        <span className="status-pill" style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem', backgroundColor: '#EEF2FF', color: '#4338CA' }}>
                          Pending Final Approval
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--color-navy)', fontWeight: 600 }}>
                      {s3.isDecided || s3Approved || s3Rejected ? (
                        <span>Confirmed by: <strong>{s3.reviewerName || 'Chapter Administrator'}</strong></span>
                      ) : (
                        <span style={{ color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                          {s3Waiting ? 'Awaiting Stage 2' : 'Pending NHS Admin Final Confirmation'}
                        </span>
                      )}
                    </div>
                    {(s3.isDecided || s3Approved || s3Rejected) && s3.reviewerRole && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--color-oxford)', marginTop: '0.15rem' }}>
                        Role: {s3.reviewerRole}
                      </div>
                    )}
                    {s3.reviewedAt && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontFamily: 'monospace', marginTop: '0.2rem' }}>
                        {new Date(s3.reviewedAt).toLocaleString()}
                      </div>
                    )}
                    {s3.notes && (
                      <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: '0.35rem', fontStyle: 'italic', borderTop: '1px dashed #E2E8F0', paddingTop: '0.3rem' }}>
                        "{s3.notes}"
                      </div>
                    )}
                  </div>
                </div>

                {/* Dedicated Approval & Decision Audit Messages Section (Separated from User Comments) */}
                {approvalMessages.length > 0 && (
                  <div style={{ marginTop: '1rem', paddingTop: '0.9rem', borderTop: '1px solid #E2E8F0' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-navy)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <FileCheck size={13} color="var(--color-oxford)" />
                      Official Approval & Decision Log ({approvalMessages.length})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      {approvalMessages.map((msg, idx) => {
                        const msgDate = msg.created_at ? new Date(msg.created_at) : null;
                        const formattedMsgDate = msgDate && !isNaN(msgDate.getTime())
                          ? `${msgDate.toLocaleDateString()} at ${msgDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                          : '';
                        return (
                          <div
                            key={msg.id || `approval-msg-${idx}`}
                            style={{
                              padding: '0.5rem 0.75rem',
                              backgroundColor: '#FFFFFF',
                              border: '1px solid #E2E8F0',
                              borderLeft: '3px solid var(--color-oxford)',
                              borderRadius: '3px',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: '0.5rem',
                              fontSize: '0.78rem',
                            }}
                          >
                            <span style={{ color: 'var(--color-navy)', fontWeight: 500 }}>{msg.content}</span>
                            {formattedMsgDate && (
                              <span style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', fontFamily: 'monospace' }}>
                                {formattedMsgDate}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Active vs Concluded / Archived Banner & Schedule Modification (Leadership Only) */}
          {isLeadership && (project.status === 'approved' || project.status === 'completed') && (
            <div style={{
              backgroundColor: project.status === 'completed' || project.is_completed ? '#F5F3FF' : '#F0FDF4',
              border: '1px solid',
              borderColor: project.status === 'completed' || project.is_completed ? '#DDD6FE' : '#BBF7D0',
              padding: '1.25rem',
              borderRadius: '4px',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '0.75rem' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem' }}>
                    {project.status === 'completed' || project.is_completed ? (
                      <>
                        <Archive size={17} color="#6D28D9" />
                        <strong style={{ fontSize: '0.95rem', color: '#5B21B6' }}>
                          Past Project: Concluded & Archived
                        </strong>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={17} color="#16A34A" />
                        <strong style={{ fontSize: '0.95rem', color: '#166534' }}>
                          Active Project: Stage 3 Final Confirmation Completed
                        </strong>
                      </>
                    )}
                  </div>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: project.status === 'completed' || project.is_completed ? '#6D28D9' : '#15803D', lineHeight: '1.5' }}>
                    {project.status === 'completed' || project.is_completed
                      ? `This project successfully concluded${project.completed_at ? ` on ${new Date(project.completed_at).toLocaleDateString()}` : ''}. Proposal dates and historical attendance are locked in Past Projects.`
                      : 'This project is live and ongoing. Leaders may adjust the event schedule or designated supervisor below, or conclude and archive the project when finished.'}
                  </p>
                </div>

                {/* Leader Actions: Conclude/Archive or Reopen */}
                {isProjectLeader && (
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    {project.status === 'approved' && !project.is_completed ? (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ fontSize: '0.78rem', padding: '0.4rem 0.85rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                        disabled={concludingProject}
                        onClick={() => handleToggleProjectStatus(true)}
                      >
                        <Archive size={13} /> {concludingProject ? 'Archiving...' : 'Conclude & Archive Project'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ fontSize: '0.78rem', padding: '0.4rem 0.85rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                        disabled={concludingProject}
                        onClick={() => handleToggleProjectStatus(false)}
                      >
                        <RotateCcw size={13} /> Reopen as Active
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Schedule & Supervisor Edit Controls (ONLY while project is approved & active, locked once completed) */}
              <div style={{ borderTop: '1px solid', borderColor: project.status === 'completed' || project.is_completed ? '#E9D5FF' : '#DCFCE7', paddingTop: '0.85rem', marginTop: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ fontSize: '0.8rem', color: 'var(--color-navy)', fontWeight: 600 }}>
                    Event Date & Designated Supervisor:
                  </div>

                  {isProjectLeader && project.status === 'approved' && !project.is_completed && !isEditingSchedule && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      onClick={() => setIsEditingSchedule(true)}
                    >
                      <Edit3 size={12} /> Modify Date & Supervisor
                    </button>
                  )}

                  {(project.status === 'completed' || project.is_completed) && (
                    <span style={{ fontSize: '0.72rem', color: '#6B21A8', fontStyle: 'italic', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <Lock size={12} /> Schedule locked (project concluded)
                    </span>
                  )}
                </div>

                {isEditingSchedule ? (
                  <div style={{ marginTop: '0.75rem', backgroundColor: '#FFFFFF', border: '1px solid var(--color-border)', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: 'var(--color-navy)', marginBottom: '0.25rem' }}>
                          Event Date:
                        </label>
                        <input
                          type="date"
                          value={editEventDate}
                          onChange={(e) => setEditEventDate(e.target.value)}
                          style={{ width: '100%', padding: '0.4rem 0.6rem', fontSize: '0.82rem', border: '1px solid var(--color-border)' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: 'var(--color-navy)', marginBottom: '0.25rem' }}>
                          Project Supervisor:
                        </label>
                        <input
                          type="text"
                          value={editAdvisorName}
                          onChange={(e) => setEditAdvisorName(e.target.value)}
                          placeholder="e.g. Mr. Smith or Dr. Davis"
                          style={{ width: '100%', padding: '0.4rem 0.6rem', fontSize: '0.82rem', border: '1px solid var(--color-border)' }}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem' }}
                        onClick={() => {
                          setEditEventDate(project.event_date || '');
                          setEditAdvisorName(project.advisor_name || '');
                          setIsEditingSchedule(false);
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        disabled={savingSchedule}
                        onClick={handleSaveSchedule}
                      >
                        <Save size={13} /> {savingSchedule ? 'Saving...' : 'Save Schedule Changes'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop: '0.4rem', fontSize: '0.82rem', color: '#334155', display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                    <span><strong>Date:</strong> {project.event_date || '—'}</span>
                    <span><strong>Project Supervisor:</strong> {project.advisor_name || '—'}</span>
                    {project.created_at && (
                      <span style={{ color: 'var(--color-text-muted)' }}>
                        <strong>Proposed on:</strong> {new Date(project.created_at).toLocaleDateString()}
                      </span>
                    )}
                    {project.completed_at && (
                      <span style={{ color: '#6B21A8' }}>
                        <strong>Concluded on:</strong> {new Date(project.completed_at).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          
          {/* Rejection / Action Banner */}
          {(project.status === 'rejected_leadership' || project.status === 'rejected_supervisor') && (
            <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', padding: '1rem 1.25rem', borderRadius: '2px' }}>
              <strong style={{ color: '#991B1B', display: 'block', marginBottom: '0.25rem' }}>
                Proposal Requires Revisions or Deletion
              </strong>
              <p style={{ margin: '0 0 0.5rem', fontSize: '0.82rem', color: '#7F1D1D' }}>
                This proposal was not approved. You can review the feedback below, modify the proposal to address the concerns and resubmit, or delete it permanently.
              </p>
              {project.leadership_notes && (
                <div style={{ fontSize: '0.82rem', color: '#991B1B', marginTop: '0.35rem' }}>
                  <strong>Leadership Feedback:</strong> {project.leadership_notes}
                </div>
              )}
              {project.supervisor_notes && (
                <div style={{ fontSize: '0.82rem', color: '#991B1B', marginTop: '0.35rem' }}>
                  <strong>Supervisor Feedback:</strong> {project.supervisor_notes}
                </div>
              )}
              {isStaffOrLeadership && project.administrator_notes && (
                <div style={{ fontSize: '0.82rem', color: '#991B1B', marginTop: '0.35rem' }}>
                  <strong>Administrator Feedback:</strong> {project.administrator_notes}
                </div>
              )}
            </div>
          )}

          {/* Draft Banner */}
          {project.status === 'draft' && (
            <div style={{ backgroundColor: '#F8FAFC', border: '1px solid #CBD5E1', padding: '1rem 1.25rem', borderRadius: '2px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <strong style={{ color: 'var(--color-navy)', display: 'block', fontSize: '0.88rem', marginBottom: '0.2rem' }}>
                  Unsubmitted Draft Proposal
                </strong>
                <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748B' }}>
                  This proposal is in draft mode. Complete all necessary sections and submit when ready for leadership review.
                </p>
              </div>
              {canModify && (
                <button
                  type="button"
                  className="btn-primary"
                  style={{ fontSize: '0.82rem', padding: '0.45rem 1rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  onClick={() => {
                    onClose();
                    onEdit(project);
                  }}
                >
                  <Edit3 size={14} /> Edit & Submit
                </button>
              )}
            </div>
          )}

          {/* Quick Metrics Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            <div style={{ backgroundColor: 'var(--color-canvas)', border: '1px solid var(--color-border)', padding: '0.85rem 1rem' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', fontWeight: 700, marginBottom: '0.2rem' }}>
                <Calendar size={13} /> Event Date
              </span>
              <strong style={{ fontSize: '0.92rem', color: 'var(--color-navy)' }}>
                {project.event_date || '—'}
              </strong>
            </div>

            <div style={{ backgroundColor: 'var(--color-canvas)', border: '1px solid var(--color-border)', padding: '0.85rem 1rem' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', fontWeight: 700, marginBottom: '0.2rem' }}>
                <MapPin size={13} /> Location
              </span>
              <strong style={{ fontSize: '0.92rem', color: 'var(--color-navy)' }}>
                {project.location || '—'}
              </strong>
            </div>

            <div style={{ backgroundColor: 'var(--color-canvas)', border: '1px solid var(--color-border)', padding: '0.85rem 1rem' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', fontWeight: 700, marginBottom: '0.2rem' }}>
                <Users size={13} /> Volunteers Needed
              </span>
              <strong style={{ fontSize: '0.92rem', color: 'var(--color-navy)' }}>
                {project.volunteers_needed || 0} students
              </strong>
            </div>

            <div style={{ backgroundColor: 'var(--color-canvas)', border: '1px solid var(--color-border)', padding: '0.85rem 1rem' }}>
              <span style={{ display: 'block', fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', fontWeight: 700, marginBottom: '0.2rem' }}>
                Project Supervisor
              </span>
              <strong style={{ fontSize: '0.92rem', color: 'var(--color-navy)' }}>
                {project.advisor_name || '—'}
              </strong>
            </div>
          </div>

          {/* Leaders & Team */}
          <div>
            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', marginBottom: '0.35rem' }}>
              Project Leaders & Team
            </span>
            <div style={{ fontSize: '0.88rem', color: 'var(--color-navy)' }}>
              {project.leaders || '—'}
            </div>
            {Array.isArray(project.co_leader_emails) && project.co_leader_emails.length > 0 && (
              <div style={{ marginTop: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <Users size={13} color="var(--color-oxford)" />
                <span style={{ fontSize: '0.78rem', color: 'var(--color-navy)', fontWeight: 600 }}>Co-Leaders:</span>
                <span style={{ fontSize: '0.78rem', color: 'var(--color-oxford)', backgroundColor: '#EFF6FF', border: '1px solid #BFDBFE', padding: '0.15rem 0.5rem', borderRadius: '2px' }}>
                  {project.co_leader_emails.filter(Boolean).join(', ')}
                </span>
              </div>
            )}
          </div>

          {/* Structured Proposal Sections (Overview, Objectives, Event Details, Roles, Rubric, Costs, Needs, Awards) */}
          <FormattedProposalSections project={project} showInternalLogistics={Boolean(isLeadership)} />

          {/* Proof of Purchase (Receipt) Details if uploaded (Leadership Only) */}
          {isLeadership && project.receipt_url && (
            <div style={{ backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0', padding: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontWeight: 700, fontSize: '0.82rem', color: '#166534', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Receipt size={15} /> Proof of Purchase (Receipt) Filed
                </span>
                <a
                  href={project.receipt_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontSize: '0.75rem', color: '#15803D', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                >
                  View Document <ExternalLink size={12} />
                </a>
              </div>
              <div style={{ fontSize: '0.78rem', color: '#166534' }}>
                Status: <strong style={{ textTransform: 'capitalize' }}>{project.receipt_status || 'pending_review'}</strong>
              </div>
            </div>
          )}

          {/* Volunteer Roster & Recruitment (Active for approved & completed projects) */}
          {(project.status === 'approved' || project.status === 'completed') && (
            <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Users size={16} color="var(--color-oxford)" />
                  <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-navy)', margin: '0' }}>
                    Volunteer Recruitment & Attendance
                  </h3>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {volunteeringConfig.recruitment_open ? (
                    <span className="status-pill eligible" style={{ fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <UserPlus size={11} /> Recruitment Open
                    </span>
                  ) : (
                    <span className="status-pill" style={{ backgroundColor: '#F1F5F9', color: '#64748B', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <Lock size={11} /> Recruitment Closed
                    </span>
                  )}

                  <span className="status-pill" style={{ backgroundColor: '#EFF6FF', color: 'var(--color-navy)', fontSize: '0.72rem', border: '1px solid #BFDBFE' }}>
                    {acceptedVolunteers.length} / {project.volunteers_needed || 0} Volunteers Accepted
                  </span>

                  <span className="status-pill eligible" style={{ fontSize: '0.72rem' }}>
                    {confirmedVolunteers.length} Confirmed Volunteered (+1 Quota)
                  </span>

                  {/* Leader Quick Controls */}
                  {isProjectLeader && (
                    <div style={{ display: 'flex', gap: '0.4rem', marginLeft: '0.5rem' }}>
                      <button
                        type="button"
                        className={volunteeringConfig.recruitment_open ? 'btn-secondary' : 'btn-primary'}
                        style={{ fontSize: '0.74rem', padding: '0.25rem 0.65rem' }}
                        onClick={() => handleToggleVolunteering(!volunteeringConfig.recruitment_open)}
                      >
                        {volunteeringConfig.recruitment_open ? 'Close Recruitment' : 'Open Recruitment'}
                      </button>

                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ fontSize: '0.74rem', padding: '0.25rem 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        onClick={() => setIsEditingVolConfig(!isEditingVolConfig)}
                      >
                        <Sliders size={12} /> {volunteeringConfig.questionnaire_url ? 'Edit Questionnaire' : 'Attach Questionnaire'}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Leader Questionnaire Configuration Panel */}
              {isProjectLeader && isEditingVolConfig && (
                <div style={{ backgroundColor: '#F8FAFC', border: '1px solid var(--color-border)', padding: '1rem', marginBottom: '1.25rem', borderRadius: '4px' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--color-navy)', marginBottom: '0.25rem' }}>
                    Volunteer Application Questionnaire (Google Forms / Survey)
                  </div>
                  <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', margin: '0 0 0.75rem' }}>
                    You can optionally attach a Google Form or survey link that members must complete when requesting to volunteer. Leave empty if no questionnaire is required.
                  </p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: 'var(--color-navy)', marginBottom: '0.2rem' }}>
                        Google Form / Questionnaire URL (Optional):
                      </label>
                      <input
                        type="url"
                        value={volQuestionnaireUrl}
                        onChange={(e) => setVolQuestionnaireUrl(e.target.value)}
                        placeholder="https://forms.google.com/..."
                        style={{ width: '100%', padding: '0.45rem 0.65rem', fontSize: '0.82rem', border: '1px solid var(--color-border)' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: 'var(--color-navy)', marginBottom: '0.2rem' }}>
                        Volunteer Instructions / Guidelines:
                      </label>
                      <input
                        type="text"
                        value={volInstructions}
                        onChange={(e) => setVolInstructions(e.target.value)}
                        placeholder="e.g. Please fill out the form before signing up; arrive 15 minutes before the event."
                        style={{ width: '100%', padding: '0.45rem 0.65rem', fontSize: '0.82rem', border: '1px solid var(--color-border)' }}
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ fontSize: '0.74rem', padding: '0.3rem 0.7rem' }}
                        onClick={() => setIsEditingVolConfig(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ fontSize: '0.74rem', padding: '0.3rem 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        disabled={savingVolConfig}
                        onClick={handleSaveVolQuestionnaire}
                      >
                        <Save size={12} /> {savingVolConfig ? 'Saving...' : 'Save Questionnaire Settings'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* NON-LEADER VIEW: Application / Standing */}
              {!isProjectLeader && (
                <div style={{ marginBottom: '1.5rem' }}>
                  {profile?.role === 'graduate' || profile?.role === 'past_leadership' || profile?.role === 'past_member' ? (
                    <div style={{ backgroundColor: '#F5F3FF', border: '1px solid #DDD6FE', padding: '1.25rem' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#5B21B6', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                        <Award size={16} /> Honors Graduate Exemption
                      </div>
                      <p style={{ fontSize: '0.8rem', color: '#6D28D9', margin: 0 }}>
                        You have completed your active chapter service requirements and are exempt from volunteer quotas.
                      </p>
                    </div>
                  ) : profile?.is_restricted || profile?.role === 'kicked_out' ? (
                    <div style={{ backgroundColor: 'var(--color-terracotta-bg)', border: '1px solid #FECACA', padding: '1.25rem' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--color-terracotta-text)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                        <ShieldAlert size={16} /> Account Inactive / Restricted
                      </div>
                      <p style={{ fontSize: '0.8rem', color: '#991B1B', margin: 0 }}>
                        This account is inactive or restricted and cannot apply for project volunteer roles.
                      </p>
                    </div>
                  ) : profile?.role === 'supervisor' || profile?.role === 'past_supervisor' ? (
                    <div style={{ backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0', padding: '1.25rem' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#166534', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                        <ShieldCheck size={16} /> Faculty Supervisor
                      </div>
                      <p style={{ fontSize: '0.8rem', color: '#15803D', margin: 0 }}>
                        Supervisors oversee chapter projects and rosters. Volunteer quotas apply only to active student members.
                      </p>
                    </div>
                  ) : !myVolunteerRecord ? (
                    !volunteeringConfig.recruitment_open ? (
                      <div style={{ backgroundColor: '#F8FAFC', border: '1px solid var(--color-border)', padding: '1.25rem', borderRadius: '4px' }}>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#475569', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                          <Lock size={15} /> Volunteer Requests Currently Closed
                        </div>
                        <p style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', margin: 0 }}>
                          The project leaders have not opened volunteering requests for this project yet or the roster has been closed. Please check back later.
                        </p>
                      </div>
                    ) : (
                      <div style={{ backgroundColor: '#F8FAFC', border: '1px solid var(--color-border)', padding: '1.25rem', borderRadius: '4px' }}>
                        <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--color-navy)', marginBottom: '0.25rem' }}>
                          Request to Volunteer on this Project
                        </div>
                        <p style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', margin: '0 0 0.85rem' }}>
                          Join this chapter project team! Fulfills 1 semester volunteer quota once confirmed by chapter leaders after the event concludes.
                        </p>

                        {/* Optional Google Form Questionnaire Link for Applicants */}
                        {volunteeringConfig.questionnaire_url && (
                          <div style={{ backgroundColor: '#EFF6FF', border: '1px solid #BFDBFE', padding: '0.85rem 1rem', marginBottom: '0.85rem', borderRadius: '4px', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                              <div>
                                <div style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--color-oxford)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                  <FileSpreadsheet size={14} /> Volunteer Questionnaire Required
                                </div>
                                <div style={{ fontSize: '0.78rem', color: '#1E40AF', marginTop: '0.15rem' }}>
                                  {volunteeringConfig.instructions || 'Please complete the questionnaire form before submitting your volunteer request.'}
                                </div>
                              </div>
                              <a
                                href={volunteeringConfig.questionnaire_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-primary"
                                style={{ fontSize: '0.74rem', padding: '0.35rem 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              >
                                Open Google Form <ExternalLink size={12} />
                              </a>
                            </div>

                            <label style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.55rem',
                              cursor: 'pointer',
                              fontSize: '0.78rem',
                              color: '#1E3A8A',
                              fontWeight: 600,
                              borderTop: '1px dashed #BFDBFE',
                              paddingTop: '0.55rem',
                              userSelect: 'none',
                            }}>
                              <input
                                type="checkbox"
                                checked={confirmedQuestionnaireDone}
                                onChange={(e) => setConfirmedQuestionnaireDone(e.target.checked)}
                                style={{ accentColor: 'var(--color-oxford)', width: '16px', height: '16px', cursor: 'pointer' }}
                              />
                              <span>I confirm that I have opened and filled out the Google Form questionnaire for this project.</span>
                            </label>
                          </div>
                        )}

                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <input
                            type="text"
                            value={volunteerRoleNote}
                            onChange={(e) => setVolunteerRoleNote(e.target.value)}
                            placeholder="Optional note / specific skills or role..."
                            style={{
                              flex: '1',
                              minWidth: '220px',
                              padding: '0.45rem 0.75rem',
                              fontSize: '0.82rem',
                              border: '1px solid var(--color-border)',
                            }}
                          />
                          <button
                            type="button"
                            className="btn-primary"
                            style={{ fontSize: '0.8rem', padding: '0.45rem 0.9rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            disabled={applyingVolunteer}
                            onClick={handleApplyVolunteer}
                          >
                            <UserPlus size={14} /> {applyingVolunteer ? 'Submitting...' : 'Request to Volunteer'}
                          </button>
                        </div>
                      </div>
                    )
                  ) : (
                    <div style={{
                      padding: '1.15rem',
                      border: '1px solid',
                      borderColor: myVolunteerRecord.status === 'confirmed' || myVolunteerRecord.attended ? '#A7F3D0' : myVolunteerRecord.status === 'accepted' ? '#BFDBFE' : myVolunteerRecord.status === 'declined' ? '#E2E8F0' : '#FDE68A',
                      backgroundColor: myVolunteerRecord.status === 'confirmed' || myVolunteerRecord.attended ? 'var(--color-sage-bg)' : myVolunteerRecord.status === 'accepted' ? '#EFF6FF' : myVolunteerRecord.status === 'declined' ? '#F8FAFC' : '#FFFBEB',
                      borderRadius: '4px',
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                            <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em', color: 'var(--color-text-muted)' }}>
                              Your Volunteer Status:
                            </span>
                            {myVolunteerRecord.attended || myVolunteerRecord.status === 'confirmed' ? (
                              <span className="status-pill eligible" style={{ fontSize: '0.75rem' }}>
                                <CheckCircle2 size={12} /> Confirmed Volunteered (+1 Quota Credited)
                              </span>
                            ) : myVolunteerRecord.status === 'accepted' ? (
                              <span className="status-pill" style={{ backgroundColor: '#DBEAFE', color: '#1E40AF', fontSize: '0.75rem' }}>
                                <UserCheck size={12} /> Accepted Volunteer (Awaiting Attendance Verification)
                              </span>
                            ) : myVolunteerRecord.status === 'declined' ? (
                              <span className="status-pill" style={{ backgroundColor: '#E2E8F0', color: '#64748B', fontSize: '0.75rem' }}>
                                <UserX size={12} /> Roster Full / Declined
                              </span>
                            ) : (
                              <span className="status-pill" style={{ backgroundColor: '#FEF3C7', color: '#92400E', fontSize: '0.75rem' }}>
                                <Clock size={12} /> Application Pending Review
                              </span>
                            )}
                          </div>
                          <p style={{ fontSize: '0.82rem', margin: 0, color: 'var(--color-text-primary)' }}>
                            {myVolunteerRecord.attended || myVolunteerRecord.status === 'confirmed'
                              ? 'Your service attendance has been verified by chapter leadership! This project counts +1 toward your official chapter semester volunteer quota.'
                              : myVolunteerRecord.status === 'accepted'
                              ? 'You have been selected to volunteer! Quota credit will be granted once chapter leaders confirm your participation.'
                              : myVolunteerRecord.status === 'declined'
                              ? 'The volunteer roster for this event has reached capacity.'
                              : 'Your request has been received with timestamp. The project leader will review your submission.'}
                          </p>
                          {myVolunteerRecord.created_at && (
                            <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.25rem', fontFamily: 'monospace' }}>
                              Requested on {new Date(myVolunteerRecord.created_at).toLocaleDateString()} at {new Date(myVolunteerRecord.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                          )}
                        </div>
                        {myVolunteerRecord.status === 'applied' && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem' }}
                            onClick={handleWithdrawApplication}
                          >
                            Withdraw Request
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* LEADER VIEW: Management & Verification */}
              {isProjectLeader && (
                <div style={{ marginBottom: '1.5rem' }}>
                  {/* Bulk attendance verification bar */}
                  {acceptedVolunteers.length > 0 && (
                    <div style={{ backgroundColor: 'var(--color-sage-bg)', border: '1px solid #A7F3D0', padding: '0.85rem 1.15rem', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', borderRadius: '4px' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--color-sage-text)' }}>
                          Attendance Verification & Quota Confirmation
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--color-sage-text)' }}>
                          Volunteers add +1 to their quota only when leaders approve of the fact that they participated.
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ fontSize: '0.76rem', padding: '0.35rem 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        onClick={handleConfirmAllAccepted}
                      >
                        <Check size={13} /> Confirm All Accepted (+1 Quota to each)
                      </button>
                    </div>
                  )}

                  {/* Applicants List */}
                  <div style={{ border: '1px solid var(--color-border)', backgroundColor: '#FFFFFF', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ padding: '0.75rem 1rem', backgroundColor: '#F8FAFC', borderBottom: '1px solid var(--color-border)', fontWeight: 700, fontSize: '0.82rem', color: 'var(--color-navy)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Users size={15} color="var(--color-oxford)" />
                        Volunteer Applicants & Roster ({volunteers.length})
                        {pendingApplicants.length > 0 && (
                          <span style={{ marginLeft: '0.25rem', backgroundColor: '#FEF3C7', color: '#B45309', padding: '0.1rem 0.45rem', borderRadius: '10px', fontWeight: 700, fontSize: '0.7rem', border: '1px solid #FDE68A' }}>
                            {pendingApplicants.length} pending
                          </span>
                        )}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)' }}>
                          Target Capacity: {project.volunteers_needed || 0} students
                        </span>
                        {isLeadership && (
                          <button
                            type="button"
                            onClick={() => setShowManualAddBar(!showManualAddBar)}
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              padding: '0.22rem 0.6rem',
                              backgroundColor: showManualAddBar ? 'var(--color-navy)' : 'var(--color-oxford)',
                              color: '#FFFFFF',
                              border: 'none',
                              borderRadius: '3px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                            }}
                          >
                            <Plus size={12} />
                            <span>{showManualAddBar ? 'Close Manual Add' : 'Manually Credit Member'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isLeadership && showManualAddBar && (
                      <div style={{ padding: '0.85rem 1rem', backgroundColor: '#EFF6FF', borderBottom: '1px solid #BFDBFE', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                        <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--color-navy)' }}>
                          Manually Add Confirmed Volunteer or Co-Leader to "{project.project_title}"
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                          <select
                            value={manualMemberId}
                            onChange={(e) => setManualMemberId(e.target.value)}
                            style={{ flex: '1', minWidth: '190px', padding: '0.38rem 0.5rem', fontSize: '0.78rem', border: '1px solid var(--color-border)', backgroundColor: '#FFFFFF' }}
                          >
                            <option value="">— Select Chapter Member —</option>
                            {Object.entries(profilesMap)
                              .filter(([, p]) => p.role === 'member' || p.role === 'leadership')
                              .sort((a, b) => a[1].full_name.localeCompare(b[1].full_name))
                              .map(([id, p]) => (
                                <option key={id} value={id}>
                                  {p.full_name} ({p.email})
                                </option>
                              ))}
                          </select>
                          <select
                            value={manualCreditRole}
                            onChange={(e) => setManualCreditRole(e.target.value as ManualParticipationType)}
                            style={{ padding: '0.38rem 0.5rem', fontSize: '0.78rem', border: '1px solid var(--color-border)', backgroundColor: '#FFFFFF' }}
                          >
                            <option value="volunteered">Confirmed Volunteer (+1 Volunteering)</option>
                            <option value="led">Co-Leader (+1 Projects Led)</option>
                          </select>
                          <input
                            type="text"
                            value={manualCreditNote}
                            onChange={(e) => setManualCreditNote(e.target.value)}
                            placeholder="Optional role / verification note..."
                            style={{ flex: '1', minWidth: '160px', padding: '0.38rem 0.5rem', fontSize: '0.78rem', border: '1px solid var(--color-border)', backgroundColor: '#FFFFFF' }}
                          />
                          <button
                            type="button"
                            className="btn-primary"
                            disabled={!manualMemberId || addingManualMember}
                            onClick={handleManualAddMemberToProject}
                            style={{ fontSize: '0.75rem', padding: '0.38rem 0.75rem' }}
                          >
                            {addingManualMember ? 'Adding...' : 'Add Credit'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Filter & Search Bar */}
                    <div style={{ padding: '0.65rem 1rem', backgroundColor: '#FAFAFA', borderBottom: '1px solid var(--color-border)', display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                      <div style={{ position: 'relative', flex: '1', minWidth: '200px' }}>
                        <Search size={13} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
                        <input
                          type="text"
                          value={rosterSearch}
                          onChange={(e) => setRosterSearch(e.target.value)}
                          placeholder="Search applicant by name, email, or note..."
                          style={{
                            width: '100%',
                            padding: '0.35rem 0.6rem 0.35rem 1.9rem',
                            fontSize: '0.76rem',
                            border: '1px solid var(--color-border)',
                            borderRadius: '3px',
                            backgroundColor: '#FFFFFF',
                          }}
                        />
                        {rosterSearch && (
                          <button
                            type="button"
                            onClick={() => setRosterSearch('')}
                            style={{
                              position: 'absolute',
                              right: '0.5rem',
                              top: '50%',
                              transform: 'translateY(-50%)',
                              background: 'none',
                              border: 'none',
                              cursor: 'pointer',
                              color: '#94A3B8',
                              fontSize: '0.85rem',
                              lineHeight: 1,
                            }}
                            title="Clear search"
                          >
                            ×
                          </button>
                        )}
                      </div>

                      {/* Filter Chips */}
                      <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                        {(
                          [
                            { id: 'all', label: `All (${volunteers.length})` },
                            { id: 'applied', label: `Pending (${pendingApplicants.length})` },
                            { id: 'accepted', label: `Accepted (${acceptedVolunteers.length})` },
                            { id: 'confirmed', label: `Credited (${confirmedVolunteers.length})` },
                            { id: 'declined', label: 'Declined' },
                          ] as const
                        ).map((tab) => {
                          const active = rosterFilter === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setRosterFilter(tab.id)}
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: active ? 700 : 500,
                                padding: '0.2rem 0.55rem',
                                borderRadius: '12px',
                                border: '1px solid',
                                borderColor: active ? 'var(--color-oxford)' : 'var(--color-border)',
                                backgroundColor: active ? 'var(--color-oxford)' : '#FFFFFF',
                                color: active ? '#FFFFFF' : 'var(--color-navy)',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                              }}
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {loadingVolunteers ? (
                      <div style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                        Loading volunteer applicants...
                      </div>
                    ) : volunteers.length === 0 ? (
                      <div style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                        No members have submitted volunteer requests for this project yet.
                      </div>
                    ) : filteredVolunteers.length === 0 ? (
                      <div style={{ padding: '1.5rem', textAlign: 'center' }}>
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                          No applicants match the current filter or search query.
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ fontSize: '0.72rem', padding: '0.25rem 0.65rem' }}
                          onClick={() => {
                            setRosterFilter('all');
                            setRosterSearch('');
                          }}
                        >
                          Reset Roster Filters
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        {filteredVolunteers.map((v) => {
                          const isUpdating = updatingVolId === v.id;
                          const isAccepted = v.status === 'accepted' || v.status === 'confirmed';
                          const isConfirmed = v.attended === true || v.status === 'confirmed';
                          const reqDate = v.created_at ? new Date(v.created_at) : null;
                          const formattedReqDate = reqDate && !isNaN(reqDate.getTime())
                            ? `${reqDate.toLocaleDateString()} at ${reqDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                            : 'Timestamp unavailable';

                          return (
                            <div
                              key={v.id}
                              style={{
                                padding: '0.85rem 1rem',
                                borderBottom: '1px solid var(--color-border)',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: '0.75rem',
                              }}
                            >
                              <div>
                                <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--color-navy)', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                  <span>{v.student_name}</span>
                                  {isConfirmed ? (
                                    <span className="status-pill eligible" style={{ fontSize: '0.68rem', padding: '0.15rem 0.45rem' }}>
                                      <CheckCircle2 size={11} /> Participation Confirmed (+1 Quota)
                                    </span>
                                  ) : isAccepted ? (
                                    <span className="status-pill" style={{ backgroundColor: '#EFF6FF', color: 'var(--color-navy)', fontSize: '0.68rem', padding: '0.15rem 0.45rem', border: '1px solid #BFDBFE' }}>
                                      <UserCheck size={11} /> Accepted Volunteer
                                    </span>
                                  ) : v.status === 'declined' ? (
                                    <span className="status-pill" style={{ backgroundColor: '#F1F5F9', color: 'var(--color-text-muted)', fontSize: '0.68rem', padding: '0.15rem 0.45rem' }}>
                                      Declined
                                    </span>
                                  ) : (
                                    <span className="status-pill" style={{ backgroundColor: '#FEF3C7', color: '#92400E', fontSize: '0.68rem', padding: '0.15rem 0.45rem' }}>
                                      Pending Review
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                                  {v.student_email} {v.role_description ? `• Note: "${v.role_description}"` : ''}
                                </div>
                                <div style={{ fontSize: '0.7rem', color: '#64748B', marginTop: '0.2rem', fontFamily: 'monospace' }}>
                                  Requested on: {formattedReqDate}
                                </div>
                              </div>

                              {/* Leader Actions */}
                              <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                {/* Pending applicants: Accept or Decline */}
                                {v.status === 'applied' && (
                                  <>
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem', color: 'var(--color-sage-text)' }}
                                      disabled={isUpdating}
                                      onClick={() => handleUpdateVolunteerStatus(v.id, 'accepted', false)}
                                    >
                                      <UserCheck size={12} /> Accept
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem', color: 'var(--color-text-muted)' }}
                                      disabled={isUpdating}
                                      onClick={() => handleUpdateVolunteerStatus(v.id, 'declined', false)}
                                    >
                                      <UserX size={12} /> Decline
                                    </button>
                                  </>
                                )}

                                {/* Accepted volunteers: Confirm participation (+1 Quota) or remove */}
                                {v.status === 'accepted' && (
                                  <>
                                    <button
                                      type="button"
                                      className="btn-primary"
                                      style={{ fontSize: '0.72rem', padding: '0.25rem 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                      disabled={isUpdating}
                                      onClick={() => handleUpdateVolunteerStatus(v.id, 'confirmed', true)}
                                      title="Confirm attendance — adds +1 to volunteer quota"
                                    >
                                      <Check size={12} /> Confirm Participation (+1 Quota)
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem' }}
                                      disabled={isUpdating}
                                      onClick={() => handleUpdateVolunteerStatus(v.id, 'declined', false)}
                                    >
                                      Remove
                                    </button>
                                  </>
                                )}

                                {/* Confirmed volunteers: Option to revoke if marked in error */}
                                {isConfirmed && (
                                  <button
                                    type="button"
                                    className="btn-secondary"
                                    style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem', color: 'var(--color-text-muted)' }}
                                    disabled={isUpdating}
                                    onClick={() => handleUpdateVolunteerStatus(v.id, 'accepted', false)}
                                    title="Revoke attendance verification"
                                  >
                                    Revoke
                                  </button>
                                )}

                                {v.status === 'declined' && (
                                  <button
                                    type="button"
                                    className="btn-secondary"
                                    style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem' }}
                                    disabled={isUpdating}
                                    onClick={() => handleUpdateVolunteerStatus(v.id, 'accepted', false)}
                                  >
                                    Re-Accept
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Project Comments & Feedback Thread (Approval messages separated into their own section; pre-Stage-3 & admin comments hidden for regular members) */}
          {canViewCommentsSection && (
          <div ref={commentsRef} id="comments-section" style={{ borderTop: '1px solid var(--color-border)', paddingTop: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <MessageSquare size={16} color="var(--color-oxford)" />
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.2rem', color: 'var(--color-navy)', margin: '0' }}>
                  {isRegularMember ? `Project Comments (${displayComments.length})` : `Comments & Discussion (${displayComments.length})`}
                </h3>
              </div>
              {isLeadership && (
                <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                  Moderator Mode: You may remove any comment, and edit your own comments.
                </span>
              )}
            </div>

            {/* Comments List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginBottom: '1.25rem' }}>
              {displayComments.length === 0 ? (
                <div style={{ padding: '1.5rem', textAlign: 'center', backgroundColor: 'var(--color-canvas)', border: '1px dashed var(--color-border)', color: 'var(--color-text-muted)', fontSize: '0.82rem' }}>
                  {isRegularMember
                    ? 'No comments posted on this project yet.'
                    : 'No comments posted yet. Leave a comment or feedback note below.'}
                </div>
              ) : (
                displayComments.map((comment, index) => {
                  const commentKey = comment.id || `comment-${index}`;
                  const commentDate = comment.created_at ? new Date(comment.created_at) : null;
                  const isValidDate = commentDate && !isNaN(commentDate.getTime());
                  const formattedDate = isValidDate
                    ? `${commentDate.toLocaleDateString()} at ${commentDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : '';
                  const isOwn = canEditComment(comment, user);
                  const canRemove = canDeleteComment(comment, user, isLeadership);
                  const isEditingThis = editingCommentId === comment.id;
                  const isDeletingThis = deletingCommentId === comment.id;
                  const isPreApproval = isPreStage3Comment(comment, project);

                  return (
                    <div
                      key={commentKey}
                      style={{
                        padding: '1rem',
                        backgroundColor: 'var(--color-canvas)',
                        border: '1px solid var(--color-border)',
                        borderLeft:
                          comment.author_role === 'administrator'
                            ? '3px solid #4338CA'
                            : comment.author_role === 'supervisor'
                            ? '3px solid #0284C7'
                            : comment.author_role === 'leadership'
                            ? '3px solid var(--color-oxford)'
                            : '1px solid var(--color-border)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.85rem', color: 'var(--color-navy)' }}>
                            {comment.author_name || 'Member'}
                          </strong>
                          {comment.author_role && (
                            <span
                              className="grade-badge"
                              style={{
                                textTransform: 'capitalize',
                                fontSize: '0.68rem',
                                padding: '0.1rem 0.4rem',
                                backgroundColor:
                                  comment.author_role === 'administrator'
                                    ? '#EEF2FF'
                                    : comment.author_role === 'supervisor'
                                    ? '#E0F2FE'
                                    : comment.author_role === 'leadership'
                                    ? '#FEF3C7'
                                    : undefined,
                                color:
                                  comment.author_role === 'administrator'
                                    ? '#4338CA'
                                    : comment.author_role === 'supervisor'
                                    ? '#0369A1'
                                    : comment.author_role === 'leadership'
                                    ? '#92400E'
                                    : undefined,
                                borderColor:
                                  comment.author_role === 'administrator'
                                    ? '#C7D2FE'
                                    : comment.author_role === 'supervisor'
                                    ? '#BAE6FD'
                                    : comment.author_role === 'leadership'
                                    ? '#FDE68A'
                                    : undefined,
                              }}
                            >
                              {comment.author_role === 'administrator'
                                ? 'Administrator'
                                : comment.author_role === 'supervisor'
                                ? 'Faculty Supervisor'
                                : comment.author_role}
                            </span>
                          )}
                          {isStaffOrLeadership && isPreApproval && (
                            <span
                              style={{
                                fontSize: '0.65rem',
                                padding: '0.08rem 0.4rem',
                                backgroundColor: '#F1F5F9',
                                color: '#64748B',
                                border: '1px solid #CBD5E1',
                                borderRadius: '2px',
                                fontWeight: 600,
                              }}
                              title="Posted prior to Stage 3 approval (hidden from regular members)"
                            >
                              Pre-Stage 3 Review
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          {formattedDate && (
                            <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontFamily: 'monospace' }}>
                              {formattedDate}
                              {comment.updated_at ? ' (edited)' : ''}
                            </span>
                          )}

                          {/* Edit Own Comment Button (ONLY the comment author can edit; moderators cannot edit others' comments) */}
                          {isOwn && !isEditingThis && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCommentId(comment.id);
                                setEditingCommentText(comment.content);
                              }}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                fontSize: '0.7rem',
                                fontWeight: 600,
                                padding: '0.15rem 0.45rem',
                                backgroundColor: '#FFFFFF',
                                color: 'var(--color-navy)',
                                border: '1px solid var(--color-border)',
                                borderRadius: '3px',
                                cursor: 'pointer',
                              }}
                              title="Modify your comment"
                            >
                              <Edit3 size={11} /> Edit
                            </button>
                          )}

                          {/* Delete Comment Button (Author can delete own comment; Leadership can delete any comment as Moderator) */}
                          {canRemove && !isEditingThis && (
                            <button
                              type="button"
                              disabled={isDeletingThis}
                              onClick={() => handleDeleteComment(comment)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                fontSize: '0.7rem',
                                fontWeight: 600,
                                padding: '0.15rem 0.45rem',
                                backgroundColor: '#FFFFFF',
                                color: 'var(--color-terracotta)',
                                border: '1px solid #FECACA',
                                borderRadius: '3px',
                                cursor: isDeletingThis ? 'not-allowed' : 'pointer',
                              }}
                              title={isOwn ? 'Delete your comment' : 'Moderator: Remove this comment'}
                            >
                              <Trash2 size={11} /> {isDeletingThis ? 'Removing...' : isOwn ? 'Delete' : 'Remove'}
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditingThis ? (
                        <div style={{ marginTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          <textarea
                            rows={2}
                            value={editingCommentText}
                            onChange={(e) => setEditingCommentText(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '0.5rem 0.7rem',
                              border: '1px solid var(--color-oxford)',
                              fontSize: '0.84rem',
                              backgroundColor: '#FFFFFF',
                              resize: 'vertical',
                            }}
                          />
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.45rem' }}>
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ fontSize: '0.74rem', padding: '0.28rem 0.65rem' }}
                              onClick={() => {
                                setEditingCommentId(null);
                                setEditingCommentText('');
                              }}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn-primary"
                              disabled={savingCommentEdit || !editingCommentText.trim()}
                              style={{ fontSize: '0.74rem', padding: '0.28rem 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              onClick={() => handleSaveEditComment(comment)}
                            >
                              <Save size={12} /> {savingCommentEdit ? 'Saving...' : 'Save Changes'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p style={{ margin: '0', fontSize: '0.85rem', lineHeight: '1.5', color: 'var(--color-text-primary)', whiteSpace: 'pre-wrap' }}>
                          {comment.content}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Add Comment Form */}
            <form onSubmit={handleAddComment} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <textarea
                rows={2}
                required
                placeholder={isRegularMember ? 'Write a comment on this project...' : 'Write a comment or feedback note...'}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.65rem 0.85rem',
                  border: '1px solid var(--color-border)',
                  fontSize: '0.85rem',
                  resize: 'vertical',
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={submittingComment || !commentText.trim()}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', padding: '0.45rem 0.9rem' }}
                >
                  <Send size={13} /> {submittingComment ? 'Posting...' : 'Post Comment'}
                </button>
              </div>
            </form>
          </div>
          )}

        </div>

        {/* Action Footer */}
        <div
          style={{
            padding: '1.25rem 2rem',
            borderTop: '1px solid var(--color-border)',
            backgroundColor: '#FFFFFF',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            {isLeadership && isApprovedOrCompleted && (
              <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                Approved by Administrator: Proposal is finalized and locked.
              </span>
            )}
            {isLeadership && !isApprovedOrCompleted && (
              <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                Modifiable until approved by chapter administrator.
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            {canDelete && (
              <button
                type="button"
                className="btn-inspect"
                style={{ color: 'var(--color-terracotta)', borderColor: 'var(--color-terracotta)', fontWeight: 600 }}
                onClick={handleDeleteProposal}
                disabled={deleting}
              >
                <Trash2 size={13} /> {deleting ? 'Deleting...' : 'Delete Proposal'}
              </button>
            )}

            {canModify && (
              <button
                type="button"
                className="btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', padding: '0.5rem 1rem' }}
                onClick={() => {
                  onEdit(project);
                  onClose();
                }}
              >
                <Edit3 size={13} /> Modify Proposal
              </button>
            )}

            <button type="button" className="btn-secondary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
