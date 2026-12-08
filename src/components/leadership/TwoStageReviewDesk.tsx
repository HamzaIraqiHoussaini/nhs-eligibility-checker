import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useConfirm } from '../../context/ConfirmContext';
import type { ProjectProposal, ProjectComment } from '../../types/nhs';
import { notifyStage1Decision, notifyStage2Decision, notifyStage3Decision, notifyProjectComment } from '../../lib/projectNotificationOrchestrator';
import {
  resolveStageReviewer,
  getDisplayComments,
  getApprovalMessages,
  canEditComment,
  canDeleteComment,
  normalizeCommentList,
} from '../../lib/projectVolunteerHelper';
import { FormattedProposalSections } from '../common/FormattedProposalSections';
import { StudioHeader, StatusPill, EmptyCanvas } from '../ui/StudioPrimitives';
import {
  CheckCircle2,
  XCircle,
  Eye,
  X,
  FileCheck,
  ExternalLink,
  Receipt,
  MessageSquare,
  Send,
  Edit3,
  Save,
  Trash2,
  ShieldCheck,
  Copy,
  Check,
  Search,
  Inbox,
} from 'lucide-react';

function projectHasMonetaryCosts(project: ProjectProposal): boolean {
  if (!project.costs || project.costs.length === 0) return false;
  return project.costs.some((c) => /\d+/.test(c));
}

export const TwoStageReviewDesk: React.FC = () => {
  const { user, profile, isLeadership, isSupervisor, isAdministrator } = useAuth();
  const { confirm, alert } = useConfirm();
  const [proposals, setProposals] = useState<ProjectProposal[]>([]);
  const [profilesMap, setProfilesMap] = useState<Record<string, { full_name: string; role: string; email?: string }>>({});
  const [selectedProposal, setSelectedProposal] = useState<ProjectProposal | null>(null);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // Review & revision comment state
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [savingCommentEdit, setSavingCommentEdit] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);

  // Receipt review notes
  const [receiptFeedback, setReceiptFeedback] = useState('');

  // Level 3 Supabase DDL SQL Modal state
  const [showMigrationModal, setShowMigrationModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Split-pane triage filter & search state
  const [queueFilter, setQueueFilter] = useState<'my_action' | 'stage1' | 'stage2' | 'stage3' | 'receipts' | 'resolved' | 'all'>('my_action');
  const [searchQuery, setSearchQuery] = useState('');

  const loadProposals = async () => {
    try {
      const [{ data, error }, { data: profData }] = await Promise.all([
        supabase
          .from('project_proposals')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('profiles')
          .select('id, full_name, role, email'),
      ]);
      if (error) throw error;
      setProposals((data as ProjectProposal[]) || []);
      if (profData) {
        const map: Record<string, { full_name: string; role: string; email?: string }> = {};
        for (const pr of profData) {
          map[pr.id] = { full_name: pr.full_name || pr.email?.split('@')[0] || 'Member', role: pr.role, email: pr.email };
        }
        setProfilesMap(map);
      }
    } catch (err) {
      console.error('Error fetching proposals for review:', err);
    }
  };

  useEffect(() => {
    loadProposals();
  }, []);

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (!selectedProposal || !user || !profile) return;
    setActionLoading(true);

    try {
      const updates: Partial<ProjectProposal> = {};

      const wasStage1 = isLeadership && selectedProposal.status === 'pending_leadership';
      const wasStage2 = isSupervisor && selectedProposal.status === 'pending_supervisor';
      const wasStage3 = isAdministrator && selectedProposal.status === 'pending_administrator';

      const reviewerFullName = profile.full_name || (isAdministrator ? 'Chapter Administrator' : isSupervisor ? 'Faculty Supervisor' : 'Leadership Reviewer');
      const reviewerRole = profile.role || (isAdministrator ? 'administrator' : isSupervisor ? 'supervisor' : 'leadership');
      const stageName = wasStage1 ? 'Stage 1 Leadership Determination' : wasStage2 ? 'Stage 2 Faculty Supervisor Sign-Off' : 'Stage 3 Administrator Final Authorization';

      const auditComment: ProjectComment = {
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        author_id: user.id,
        author_name: reviewerFullName,
        author_email: user.email || '',
        author_role: reviewerRole as any,
        content: `${stageName}: ${decision.toUpperCase()} by ${reviewerFullName}${decisionNotes.trim() ? ` — Notes: "${decisionNotes.trim()}"` : ''}`,
        created_at: new Date().toISOString(),
        is_approval_message: true,
      };

      const updatedComments = [...(selectedProposal.comments || []), auditComment];
      updates.comments = updatedComments;

      if (wasStage1) {
        updates.leadership_decision = decision;
        updates.leadership_notes = decisionNotes.trim() || undefined;
        updates.leadership_reviewer_id = user.id;
        updates.leadership_reviewed_at = new Date().toISOString();
        updates.status = decision === 'approved' ? 'pending_supervisor' : 'rejected_leadership';
      } else if (wasStage2) {
        updates.supervisor_decision = decision;
        updates.supervisor_notes = decisionNotes.trim() || undefined;
        updates.supervisor_reviewer_id = user.id;
        updates.supervisor_reviewed_at = new Date().toISOString();
        updates.status = decision === 'approved' ? 'pending_administrator' : 'rejected_supervisor';
      } else if (wasStage3) {
        updates.status = decision === 'approved' ? 'approved' : 'rejected_administrator';
        updates.administrator_decision = decision;
        updates.administrator_notes = decisionNotes.trim() || undefined;
        updates.administrator_reviewer_id = user.id;
        updates.administrator_reviewed_at = new Date().toISOString();
      }

      let fellBackToDirectApproval = false;

      // Primary database update attempt
      let { error: updateError } = await supabase
        .from('project_proposals')
        .update(updates)
        .eq('id', selectedProposal.id);

      // Resilience Fallback 1: Database schema missing administrator audit columns (PostgreSQL 42703)
      if (updateError && (updateError.code === '42703' || (updateError.message && updateError.message.includes('administrator_')))) {
        console.warn('[ReviewDesk] Database missing administrator columns. Retrying without optional administrator columns...');
        delete updates.administrator_decision;
        delete updates.administrator_notes;
        delete updates.administrator_reviewer_id;
        delete updates.administrator_reviewed_at;
        const retry = await supabase
          .from('project_proposals')
          .update(updates)
          .eq('id', selectedProposal.id);
        updateError = retry.error;
      }

      // Resilience Fallback 2: Check constraint violation for pending_administrator or rejected_administrator (PostgreSQL 23514)
      if (updateError && (updateError.code === '23514' || (updateError.message && (updateError.message.includes('project_proposals_status_check') || updateError.message.includes('check constraint'))))) {
        if (wasStage2 && updates.status === 'pending_administrator') {
          console.warn('[ReviewDesk] Database status check constraint has not yet been extended for 3-stage pipeline. Falling back to direct 2-stage approval (status: approved).');
          updates.status = 'approved';
          fellBackToDirectApproval = true;

          const twoStageAuditComment: ProjectComment = {
            id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
            author_id: user.id,
            author_name: reviewerFullName,
            author_email: user.email || '',
            author_role: reviewerRole as any,
            content: `Stage 2 Faculty Supervisor Sign-Off: APPROVED by ${reviewerFullName} (Direct Chapter Ratification - 2-Stage Mode)${decisionNotes.trim() ? ` — Notes: "${decisionNotes.trim()}"` : ''}`,
            created_at: new Date().toISOString(),
            is_approval_message: true,
          };
          updates.comments = [...(selectedProposal.comments || []), twoStageAuditComment];

          const retry = await supabase
            .from('project_proposals')
            .update(updates)
            .eq('id', selectedProposal.id);
          updateError = retry.error;
        } else if (wasStage3 && updates.status === 'rejected_administrator') {
          console.warn('[ReviewDesk] Database status check constraint missing rejected_administrator. Falling back to rejected_supervisor status.');
          updates.status = 'rejected_supervisor';
          const retry = await supabase
            .from('project_proposals')
            .update(updates)
            .eq('id', selectedProposal.id);
          updateError = retry.error;
        }
      }

      if (updateError) throw updateError;

      // Trigger asynchronous notifications and emails
      if (wasStage1) {
        const notifRes = await notifyStage1Decision(selectedProposal, decision, profile, decisionNotes.trim())
          .catch(err => {
            console.error('[NotificationOrchestrator] Error notifying Stage 1 decision:', err);
            return null;
          });

        if (decision === 'approved') {
          if (notifRes?.supervisorEmailSent) {
            await alert({
              title: 'Stage 1 Approved • Supervisor Notified',
              message: `Stage 1 approval recorded for "${selectedProposal.project_title}". An automated email notification has been dispatched to Faculty Supervisor Laura Hayes (lhayes@cas.ac.ma).`,
              variant: 'success',
            });
          } else {
            const openGmail = await confirm({
              title: 'Stage 1 Approved • Routed to Supervisor',
              message: `Stage 1 approval recorded for "${selectedProposal.project_title}". The review request has been routed to Faculty Supervisor Laura Hayes (lhayes@cas.ac.ma).\n\nWould you like to open the supervisor notification in CAS Gmail?`,
              confirmText: 'Open in CAS Gmail',
              cancelText: 'Done',
              variant: 'success',
            });
            if (openGmail && notifRes?.gmailUrl) {
              window.open(notifRes.gmailUrl, '_blank');
            }
          }
        } else {
          await alert({
            title: 'Proposal Revision Requested',
            message: `Revision request recorded. Feedback notes have been dispatched to the project leadership team.`,
            variant: 'warning',
          });
        }
      } else if (wasStage2) {
        if (fellBackToDirectApproval) {
          notifyStage3Decision(selectedProposal, 'approved', profile, decisionNotes.trim())
            .catch(err => console.error('[NotificationOrchestrator] Error notifying direct approval:', err));

          await alert({
            title: 'Project Officially Approved!',
            message: `Stage 2 supervisor approval recorded for "${selectedProposal.project_title}"! The proposal has been officially approved and ratified for chapter execution.`,
            variant: 'success',
          });
        } else {
          notifyStage2Decision(selectedProposal, decision, profile, decisionNotes.trim())
            .catch(err => console.error('[NotificationOrchestrator] Error notifying Stage 2 decision:', err));

          await alert({
            title: decision === 'approved' ? 'Stage 2 Approved • Routed to Administrator' : 'Proposal Revision Requested',
            message: decision === 'approved'
              ? `Stage 2 supervisor approval recorded for "${selectedProposal.project_title}"! The proposal has advanced to Level 3 for final administrative sign-off.`
              : `Decision recorded. Feedback notes and notifications have been dispatched to the project leadership team.`,
            variant: decision === 'approved' ? 'success' : 'warning',
          });
        }
      } else if (wasStage3) {
        notifyStage3Decision(selectedProposal, decision, profile, decisionNotes.trim())
          .catch(err => console.error('[NotificationOrchestrator] Error notifying Stage 3 decision:', err));

        await alert({
          title: decision === 'approved' ? 'Project Officially Approved!' : 'Proposal Revision Requested by Administrator',
          message: decision === 'approved'
            ? `Stage 3 executive authorization granted for "${selectedProposal.project_title}"! Official approval emails and chapter notifications have been dispatched.`
            : `Administrative decision recorded. Revision instructions have been dispatched to the project leadership team.`,
          variant: decision === 'approved' ? 'success' : 'warning',
        });
      }

      setSelectedProposal(null);
      setDecisionNotes('');
      await loadProposals();
    } catch (err: unknown) {
      console.error('Error submitting review decision:', err);
      const postgrestErr = err as { message?: string; details?: string; hint?: string; code?: string };
      const rawMessage = (err instanceof Error ? err.message : postgrestErr?.message) || 'Failed to submit review decision.';

      const isRlsError = postgrestErr?.code === '42501' || rawMessage.toLowerCase().includes('row-level security');
      const message = isRlsError && isAdministrator
        ? 'Access Control Notice: The Chapter Administrator role requires PostgreSQL RLS policy permissions in Supabase to authorize proposals. Please notify Chapter Superadmin Hamza to apply the Level 3 RLS migration script.'
        : rawMessage;

      await alert({
        title: 'Review Action Failed',
        message,
        variant: 'danger',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleReceiptAudit = async (status: 'approved' | 'rejected') => {
    if (!selectedProposal || !user) return;
    setActionLoading(true);

    try {
      const { error } = await supabase
        .from('project_proposals')
        .update({
          receipt_status: status,
          receipt_notes: receiptFeedback.trim() || undefined,
          receipt_reviewed_by: user.id,
          receipt_reviewed_at: new Date().toISOString(),
        })
        .eq('id', selectedProposal.id);

      if (error) throw error;

      await alert({
        title: 'Receipt Status Updated',
        message: `Proof of purchase receipt has been marked as ${status}.`,
        variant: 'success',
      });
      setReceiptFeedback('');
      await loadProposals();
      // Update selected
      setSelectedProposal((prev) => (prev ? { ...prev, receipt_status: status, receipt_notes: receiptFeedback.trim() } : null));
    } catch (err: any) {
      await alert({
        title: 'Action Failed',
        message: err.message || 'Failed updating receipt status.',
        variant: 'danger',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || !user || !selectedProposal) return;

    setSubmittingComment(true);
    const authorRole = profile?.role || (isAdministrator ? 'administrator' : isSupervisor ? 'supervisor' : isLeadership ? 'leadership' : 'member');
    const authorName = profile?.full_name || (isAdministrator ? 'Chapter Administrator' : isSupervisor ? 'Faculty Supervisor' : isLeadership ? 'Leadership Reviewer' : 'Reviewer');

    const isApprovedOrCompleted = selectedProposal.status === 'approved' || selectedProposal.status === 'completed';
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

    const updatedComments = [...normalizeCommentList(selectedProposal.comments), newComment];

    try {
      const { error } = await supabase
        .from('project_proposals')
        .update({ comments: updatedComments })
        .eq('id', selectedProposal.id);

      if (error) throw error;
      setCommentText('');
      setSelectedProposal({ ...selectedProposal, comments: updatedComments });
      await loadProposals();

      // Trigger email and in-app notifications to project leader(s)
      if (authorRole === 'leadership' || authorRole === 'supervisor' || authorRole === 'administrator') {
        notifyProjectComment(selectedProposal, newComment).catch((notifyErr) => {
          console.error('Failed to notify project leaders of new comment:', notifyErr);
        });
      }
    } catch (err: any) {
      await alert({
        title: 'Comment Failed',
        message: `Failed to add comment: ${err.message}`,
        variant: 'danger',
      });
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleSaveEditComment = async (targetComment: ProjectComment) => {
    if (!user || !selectedProposal || !editingCommentText.trim() || savingCommentEdit) return;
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
      const currentComments = normalizeCommentList(selectedProposal.comments);
      const updatedComments = currentComments.map((c) =>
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
        .eq('id', selectedProposal.id);

      if (error) throw error;
      setEditingCommentId(null);
      setEditingCommentText('');
      setSelectedProposal({ ...selectedProposal, comments: updatedComments });
      await loadProposals();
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
    if (!user || !selectedProposal || deletingCommentId) return;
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
      const currentComments = normalizeCommentList(selectedProposal.comments);
      const updatedComments = currentComments.filter((c) => c.id !== targetComment.id);
      const { error } = await supabase
        .from('project_proposals')
        .update({ comments: updatedComments })
        .eq('id', selectedProposal.id);

      if (error) throw error;
      if (editingCommentId === targetComment.id) {
        setEditingCommentId(null);
        setEditingCommentText('');
      }
      setSelectedProposal({ ...selectedProposal, comments: updatedComments });
      await loadProposals();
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

  const handleDeleteProposal = async (proposal: ProjectProposal) => {
    if (proposal.status === 'approved' || proposal.status === 'completed') {
      await alert({
        title: 'Action Restricted',
        message: 'Approved proposals cannot be deleted as they are finalized chapter projects.',
        variant: 'warning',
      });
      return;
    }
    const confirmed = await confirm({
      title: 'Delete Proposal',
      message: `Are you sure you want to permanently delete proposal "${proposal.project_title}"?`,
      details: 'This will completely remove the proposal and cannot be undone.',
      confirmText: 'Delete Proposal',
      variant: 'danger',
    });
    if (!confirmed) return;

    try {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('delete_project_proposal', {
        p_id: proposal.id,
      });

      if (rpcErr || (rpcRes && !rpcRes.success)) {
        await supabase.from('project_volunteers').delete().eq('project_id', proposal.id);
        const { error } = await supabase.from('project_proposals').delete().eq('id', proposal.id);
        if (error) throw error;
      }

      await alert({
        title: 'Proposal Deleted',
        message: `Proposal "${proposal.project_title}" has been deleted.`,
        variant: 'success',
      });
      setSelectedProposal(null);
      await loadProposals();
    } catch (err: any) {
      await alert({
        title: 'Delete Failed',
        message: `Failed to delete proposal: ${err.message}`,
        variant: 'danger',
      });
    }
  };

  // Filter queues
  const pendingStage1 = proposals.filter((p) => p.status === 'pending_leadership');
  const pendingStage2 = proposals.filter((p) => p.status === 'pending_supervisor');
  const pendingStage3 = proposals.filter((p) => p.status === 'pending_administrator');
  const completedWithReceiptPending = proposals.filter(
    (p) => (p.is_completed || p.status === 'completed') && projectHasMonetaryCosts(p) && p.receipt_status === 'pending_review'
  );
  const resolvedProposals = proposals.filter(
    (p) => !['pending_leadership', 'pending_supervisor', 'pending_administrator'].includes(p.status)
  );

  const myActionQueue = proposals.filter((p) => {
    if (isLeadership) {
      const s1 = p.status === 'pending_leadership';
      const rec = (p.is_completed || p.status === 'completed') && projectHasMonetaryCosts(p) && p.receipt_status === 'pending_review';
      return s1 || rec;
    }
    if (isSupervisor) return p.status === 'pending_supervisor';
    if (isAdministrator) return p.status === 'pending_administrator';
    return false;
  });

  useEffect(() => {
    if (!selectedProposal && proposals.length > 0) {
      const initial = myActionQueue[0] || proposals[0];
      if (initial) setSelectedProposal(initial);
    } else if (selectedProposal) {
      const refreshed = proposals.find((p) => p.id === selectedProposal.id);
      if (refreshed && refreshed !== selectedProposal) {
        setSelectedProposal(refreshed);
      }
    }
  }, [proposals]);

  const queueBaseList = (() => {
    switch (queueFilter) {
      case 'my_action':
        return myActionQueue;
      case 'stage1':
        return pendingStage1;
      case 'stage2':
        return pendingStage2;
      case 'stage3':
        return pendingStage3;
      case 'receipts':
        return completedWithReceiptPending;
      case 'resolved':
        return resolvedProposals;
      case 'all':
      default:
        return proposals;
    }
  })();

  const visibleQueue = queueBaseList.filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.project_title?.toLowerCase().includes(q) ||
      p.leaders?.toLowerCase().includes(q) ||
      p.creator_name?.toLowerCase().includes(q) ||
      p.advisor_name?.toLowerCase().includes(q)
    );
  });

  const renderStatusPill = (p: ProjectProposal) => {
    switch (p.status) {
      case 'approved':
        return <StatusPill tone="emerald" dot>Approved &amp; Active</StatusPill>;
      case 'completed':
        return <StatusPill tone="cobalt" dot>Completed</StatusPill>;
      case 'pending_leadership':
        return <StatusPill tone="amber" dot>Stage 1: Leadership</StatusPill>;
      case 'pending_supervisor':
        return <StatusPill tone="cobalt" dot>Stage 2: NHS Supervisor</StatusPill>;
      case 'pending_administrator':
        return <StatusPill tone="amber" dot>Stage 3: Administration</StatusPill>;
      case 'rejected_leadership':
        return <StatusPill tone="rose" dot>Rejected (Stage 1)</StatusPill>;
      case 'rejected_supervisor':
        return <StatusPill tone="rose" dot>Rejected (Stage 2)</StatusPill>;
      case 'rejected_administrator':
        return <StatusPill tone="rose" dot>Rejected (Stage 3)</StatusPill>;
      case 'draft':
        return <StatusPill tone="neutral">Draft</StatusPill>;
      default:
        return <StatusPill tone="neutral">{p.status}</StatusPill>;
    }
  };

  const canActOnSelected = Boolean(
    selectedProposal &&
      ((isLeadership && selectedProposal.status === 'pending_leadership') ||
        (isSupervisor && selectedProposal.status === 'pending_supervisor') ||
        (isAdministrator && selectedProposal.status === 'pending_administrator'))
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem', paddingBottom: '2.5rem' }}>
      <StudioHeader
        eyebrow={isAdministrator ? 'Level 3 Executive Review Desk' : 'Three-Stage Chapter Approval Pipeline'}
        title={isAdministrator ? 'Project Proposal Executive Review' : 'Project Proposal Review Desk'}
        subtitle={
          isAdministrator
            ? 'Step 3: Executive Administration Review — final chapter authorization & verification.'
            : isLeadership
            ? 'Step 1: Leadership Review — authorize Stage 1 approval & audit completed project receipts.'
            : 'Step 2: NHS Supervisor Review — authorizes proposals to proceed to Level 3 Administrative sign-off.'
        }
        actions={
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <StatusPill tone="cobalt" dot>
              <span className="font-mono tabular-nums">Action Queue: {myActionQueue.length}</span>
            </StatusPill>
            {isLeadership && (
              <button
                type="button"
                className="studio-btn-secondary"
                onClick={() => setShowMigrationModal(true)}
                style={{ fontSize: '0.78rem', padding: '0.45rem 0.9rem' }}
                title="Open Supabase DDL SQL for Level 3 Administrator Pipeline"
              >
                <ShieldCheck size={14} color="var(--accent-text)" /> Level 3 DB Migration SQL
              </button>
            )}
          </div>
        }
      />

      {/* Receipts Awaiting Audit Alert Strip */}
      {!isAdministrator && completedWithReceiptPending.length > 0 && (
        <div
          className="studio-card"
          style={{
            padding: '0.95rem 1.25rem',
            backgroundColor: 'var(--sig-amber-bg)',
            borderColor: 'var(--sig-amber-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <Receipt size={17} color="var(--sig-amber-text)" />
            <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.88rem' }}>
              {completedWithReceiptPending.length} Completed Project{completedWithReceiptPending.length === 1 ? '' : 's'} Awaiting Proof-of-Purchase Audit
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
            {completedWithReceiptPending.slice(0, 3).map((p) => (
              <button
                key={p.id}
                type="button"
                className="studio-btn-secondary"
                style={{ fontSize: '0.75rem', padding: '0.32rem 0.72rem' }}
                onClick={() => {
                  setQueueFilter('receipts');
                  setSelectedProposal(p);
                }}
              >
                <Eye size={12} /> {p.project_title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Linear-Style Split Triage Inbox */}
      <div
        className="responsive-two-col"
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(300px, 370px) minmax(0, 1fr)',
          gap: '1.25rem',
          alignItems: 'start',
        }}
      >
        {/* LEFT PANE: Filterable Triage Queue */}
        <aside
          className="studio-card"
          style={{
            padding: '1rem',
            position: 'sticky',
            top: '84px',
            maxHeight: 'calc(100vh - 108px)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          {/* Queue Filter Pills */}
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {(
              [
                { id: 'my_action', label: `Needs Review (${myActionQueue.length})` },
                { id: 'stage1', label: `Stage 1 (${pendingStage1.length})` },
                { id: 'stage2', label: `Stage 2 (${pendingStage2.length})` },
                { id: 'stage3', label: `Stage 3 (${pendingStage3.length})` },
                ...(!isAdministrator ? [{ id: 'receipts', label: `Receipts (${completedWithReceiptPending.length})` }] : []),
                { id: 'resolved', label: `History (${resolvedProposals.length})` },
                { id: 'all', label: `All (${proposals.length})` },
              ] as const
            ).map((f) => {
              const active = queueFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setQueueFilter(f.id as any)}
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    padding: '0.3rem 0.65rem',
                    borderRadius: '9999px',
                    border: '1px solid',
                    borderColor: active ? 'var(--accent-border)' : 'var(--border-subtle)',
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-well)',
                    color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                    cursor: 'pointer',
                    transition: 'all 0.14s ease',
                  }}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div style={{ position: 'relative' }}>
            <Search size={13} style={{ position: 'absolute', left: '0.7rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="studio-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, leader, project supervisor..."
              style={{ paddingLeft: '2rem', fontSize: '0.8rem' }}
            />
          </div>

          {/* Queue List */}
          <div style={{ overflowY: 'auto', flex: '1 1 auto', display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingRight: '2px' }}>
            {visibleQueue.length === 0 ? (
              <div style={{ padding: '1rem 0.5rem' }}>
                <EmptyCanvas
                  icon={<Inbox size={22} />}
                  title="Queue empty"
                  description="No proposals match this triage filter."
                />
              </div>
            ) : (
              visibleQueue.map((p) => {
                const isSelected = selectedProposal?.id === p.id;
                const needsReceipt = (p.is_completed || p.status === 'completed') && projectHasMonetaryCosts(p) && p.receipt_status === 'pending_review';
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedProposal(p);
                      setDecisionNotes('');
                    }}
                    className="studio-well"
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '0.8rem 0.9rem',
                      border: '1px solid',
                      borderColor: isSelected ? 'var(--accent-border)' : 'var(--border-subtle)',
                      borderLeftWidth: isSelected ? '3px' : '1px',
                      borderLeftColor: isSelected ? 'var(--accent)' : 'var(--border-subtle)',
                      backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-well)',
                      color: 'var(--text-primary)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.14s ease',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                      {renderStatusPill(p)}
                      {needsReceipt && (
                        <StatusPill tone="amber">
                          <Receipt size={10} /> Receipt
                        </StatusPill>
                      )}
                    </div>
                    <div className="font-display" style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.25 }}>
                      {p.project_title}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span>{p.creator_name || p.leaders || 'Member'}</span>
                      <span className="font-mono tabular-nums">{p.event_date || 'No date'}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT PANE: Live Review Dossier */}
        <section className="studio-card" style={{ padding: 0, overflow: 'hidden' }}>
          {!selectedProposal ? (
            <div style={{ padding: '4rem 2rem' }}>
              <EmptyCanvas
                icon={<Eye size={28} />}
                title="Select a Proposal to Inspect"
                description="Choose any proposal from the triage inbox on the left to inspect its full details, audit pipeline, budget, and discussion thread."
              />
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {/* Dossier Header */}
              <div
                style={{
                  padding: '1.35rem 1.75rem',
                  borderBottom: '1px solid var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: '1rem',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.45rem', flexWrap: 'wrap' }}>
                    {renderStatusPill(selectedProposal)}
                    <span
                      className="font-mono tabular-nums"
                      style={{
                        fontSize: '0.72rem',
                        color: 'var(--text-muted)',
                        padding: '0.16rem 0.5rem',
                        borderRadius: '9999px',
                        backgroundColor: 'var(--bg-well)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      ID #{selectedProposal.id.slice(0, 8)}
                    </span>
                  </div>
                  <h2 className="font-display" style={{ fontSize: '1.6rem', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)', margin: 0, lineHeight: 1.2 }}>
                    {selectedProposal.project_title}
                  </h2>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.35rem', display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <span>Proposed by: <strong style={{ color: 'var(--text-secondary)' }}>{selectedProposal.creator_name}</strong></span>
                    <span>•</span>
                    <span>Project Supervisor: <strong style={{ color: 'var(--text-secondary)' }}>{selectedProposal.advisor_name || '—'}</strong></span>
                    <span>•</span>
                    <span>Leaders: <strong style={{ color: 'var(--text-secondary)' }}>{selectedProposal.leaders}</strong></span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  {isLeadership && selectedProposal.status !== 'approved' && selectedProposal.status !== 'completed' && (
                    <button
                      type="button"
                      className="studio-btn-danger"
                      style={{ fontSize: '0.78rem', padding: '0.42rem 0.85rem' }}
                      onClick={() => handleDeleteProposal(selectedProposal)}
                    >
                      <Trash2 size={13} /> Delete Proposal
                    </button>
                  )}
                </div>
              </div>

              {/* Dossier Body */}
              <div style={{ padding: '1.5rem 1.75rem', display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
                {/* 3-Stage Determination Audit Box */}
                <div className="studio-well" style={{ padding: '1.15rem' }}>
                  <div className="studio-label" style={{ marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <ShieldCheck size={14} color="var(--accent)" />
                    Official Review Determination Audit
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
                    {(() => {
                      const r1 = resolveStageReviewer(1, selectedProposal, profilesMap);
                      const borderCol = r1.decision === 'approved' ? 'var(--sig-emerald)' : r1.decision === 'rejected' ? 'var(--sig-rose)' : 'var(--sig-amber)';
                      const textCol = r1.decision === 'approved' ? 'var(--sig-emerald-text)' : r1.decision === 'rejected' ? 'var(--sig-rose-text)' : 'var(--sig-amber-text)';
                      return (
                        <div className="studio-card" style={{ borderLeftWidth: '3px', borderLeftColor: borderCol, padding: '0.85rem 0.95rem' }}>
                          <div className="studio-label" style={{ marginBottom: '0.2rem' }}>Stage 1: Leadership</div>
                          <div style={{ fontWeight: 700, fontSize: '0.82rem', color: textCol }}>
                            {r1.decision === 'approved' ? 'Approved' : r1.decision === 'rejected' ? 'Rejected' : 'Pending Determination'}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                            Reviewer: <strong style={{ color: 'var(--text-primary)' }}>{r1.reviewerName || 'Chapter Leadership'}</strong>
                          </div>
                          {r1.reviewedAt && (
                            <div className="font-mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                              {new Date(r1.reviewedAt).toLocaleString()}
                            </div>
                          )}
                          {r1.notes && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontStyle: 'italic', marginTop: '0.35rem' }}>
                              &ldquo;{r1.notes}&rdquo;
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {(() => {
                      const r2 = resolveStageReviewer(2, selectedProposal, profilesMap);
                      const borderCol = r2.decision === 'approved' ? 'var(--sig-emerald)' : r2.decision === 'rejected' ? 'var(--sig-rose)' : selectedProposal.status === 'pending_supervisor' ? 'var(--accent)' : 'var(--border-strong)';
                      const textCol = r2.decision === 'approved' ? 'var(--sig-emerald-text)' : r2.decision === 'rejected' ? 'var(--sig-rose-text)' : selectedProposal.status === 'pending_supervisor' ? 'var(--accent-text)' : 'var(--text-muted)';
                      return (
                        <div className="studio-card" style={{ borderLeftWidth: '3px', borderLeftColor: borderCol, padding: '0.85rem 0.95rem' }}>
                          <div className="studio-label" style={{ marginBottom: '0.2rem' }}>Stage 2: NHS Supervisor</div>
                          <div style={{ fontWeight: 700, fontSize: '0.82rem', color: textCol }}>
                            {r2.decision === 'approved' ? 'Approved' : r2.decision === 'rejected' ? 'Rejected' : selectedProposal.status === 'pending_supervisor' ? 'In Review' : 'Pending Determination'}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                            Reviewer: <strong style={{ color: 'var(--text-primary)' }}>{r2.reviewerName || 'NHS Supervisor'}</strong>
                          </div>
                          {r2.reviewedAt && (
                            <div className="font-mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                              {new Date(r2.reviewedAt).toLocaleString()}
                            </div>
                          )}
                          {r2.notes && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontStyle: 'italic', marginTop: '0.35rem' }}>
                              &ldquo;{r2.notes}&rdquo;
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {(() => {
                      const r3 = resolveStageReviewer(3, selectedProposal, profilesMap);
                      const isDone = selectedProposal.status === 'approved' || selectedProposal.status === 'completed' || r3.decision === 'approved';
                      const isRej = r3.decision === 'rejected' || selectedProposal.status === 'rejected_administrator';
                      const borderCol = isDone ? 'var(--sig-emerald)' : isRej ? 'var(--sig-rose)' : selectedProposal.status === 'pending_administrator' ? 'var(--sig-amber)' : 'var(--border-strong)';
                      const textCol = isDone ? 'var(--sig-emerald-text)' : isRej ? 'var(--sig-rose-text)' : selectedProposal.status === 'pending_administrator' ? 'var(--sig-amber-text)' : 'var(--text-muted)';
                      return (
                        <div className="studio-card" style={{ borderLeftWidth: '3px', borderLeftColor: borderCol, padding: '0.85rem 0.95rem' }}>
                          <div className="studio-label" style={{ marginBottom: '0.2rem' }}>Stage 3: Administrator</div>
                          <div style={{ fontWeight: 700, fontSize: '0.82rem', color: textCol }}>
                            {isDone ? 'Approved' : isRej ? 'Rejected' : selectedProposal.status === 'pending_administrator' ? 'Final Review' : 'Pending Determination'}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                            Reviewer: <strong style={{ color: 'var(--text-primary)' }}>{r3.reviewerName || 'Chapter Administrator'}</strong>
                          </div>
                          {r3.reviewedAt && (
                            <div className="font-mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                              {new Date(r3.reviewedAt).toLocaleString()}
                            </div>
                          )}
                          {r3.notes && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontStyle: 'italic', marginTop: '0.35rem' }}>
                              &ldquo;{r3.notes}&rdquo;
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Official Approval & Decision Log */}
                  {(() => {
                    const approvalMsgs = getApprovalMessages(selectedProposal.comments);
                    if (approvalMsgs.length === 0) return null;
                    return (
                      <div style={{ marginTop: '0.95rem', paddingTop: '0.8rem', borderTop: '1px solid var(--border-subtle)' }}>
                        <div className="studio-label" style={{ marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <FileCheck size={12} color="var(--accent)" />
                          Official Approval &amp; Decision Log ({approvalMsgs.length})
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                          {approvalMsgs.map((msg, idx) => {
                            const msgDate = msg.created_at ? new Date(msg.created_at) : null;
                            const formattedMsgDate = msgDate && !isNaN(msgDate.getTime())
                              ? `${msgDate.toLocaleDateString()} ${msgDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                              : '';
                            return (
                              <div
                                key={msg.id || `approval-msg-${idx}`}
                                className="studio-card"
                                style={{
                                  padding: '0.5rem 0.75rem',
                                  borderLeftWidth: '3px',
                                  borderLeftColor: 'var(--accent)',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  flexWrap: 'wrap',
                                  gap: '0.4rem',
                                  fontSize: '0.76rem',
                                }}
                              >
                                <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{msg.content}</span>
                                {formattedMsgDate && (
                                  <span className="font-mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                                    {formattedMsgDate}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Event Specs */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.85rem' }}>
                  <div className="studio-well" style={{ padding: '0.85rem 1rem' }}>
                    <div className="studio-label">Event Date</div>
                    <div className="font-mono" style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)', marginTop: '0.2rem' }}>{selectedProposal.event_date || '—'}</div>
                  </div>
                  <div className="studio-well" style={{ padding: '0.85rem 1rem' }}>
                    <div className="studio-label">Location</div>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)', marginTop: '0.2rem' }}>{selectedProposal.location || '—'}</div>
                  </div>
                  <div className="studio-well" style={{ padding: '0.85rem 1rem' }}>
                    <div className="studio-label">Volunteers Needed</div>
                    <div className="font-mono tabular-nums" style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)', marginTop: '0.2rem' }}>{selectedProposal.volunteers_needed}</div>
                  </div>
                </div>

                {/* Structured Proposal Sections */}
                <FormattedProposalSections project={selectedProposal} showInternalLogistics={true} />

                {/* PROOF OF PURCHASE AUDIT SECTION */}
                {(selectedProposal.is_completed || selectedProposal.status === 'completed') && projectHasMonetaryCosts(selectedProposal) && (
                  <div
                    className="studio-card"
                    style={{
                      padding: '1.2rem',
                      backgroundColor: 'var(--sig-amber-bg)',
                      borderColor: 'var(--sig-amber-border)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.8rem' }}>
                      <Receipt size={16} color="var(--sig-amber-text)" />
                      <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.95rem' }}>
                        Proof of Purchase &amp; Financial Reconciliation Audit
                      </span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem', marginBottom: '1rem' }}>
                      <div className="studio-card" style={{ padding: '0.8rem 0.95rem' }}>
                        <div className="studio-label">Approved Budget</div>
                        <div className="font-mono tabular-nums" style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                          {((selectedProposal.costs || []).reduce((acc, c) => {
                            const matches = c.match(/\d+/g);
                            if (!matches) return acc;
                            return acc + matches.reduce((sum, n) => sum + parseInt(n, 10), 0);
                          }, 0)).toLocaleString()} DHS
                        </div>
                      </div>
                      <div className="studio-card" style={{ padding: '0.8rem 0.95rem' }}>
                        <div className="studio-label">Receipt Document</div>
                        <div style={{ fontWeight: 700, fontSize: '0.88rem', color: selectedProposal.receipt_url ? 'var(--sig-emerald-text)' : 'var(--sig-rose-text)', marginTop: '0.2rem' }}>
                          {selectedProposal.receipt_url ? '1 File Attached' : 'None Uploaded'}
                        </div>
                      </div>
                      <div className="studio-card" style={{ padding: '0.8rem 0.95rem' }}>
                        <div className="studio-label">Audit Status</div>
                        <div style={{ marginTop: '0.25rem' }}>
                          {selectedProposal.receipt_status === 'approved' ? (
                            <StatusPill tone="emerald">Reconciled &amp; Approved</StatusPill>
                          ) : selectedProposal.receipt_status === 'rejected' ? (
                            <StatusPill tone="rose">Revision Needed</StatusPill>
                          ) : (
                            <StatusPill tone="amber">Pending Audit</StatusPill>
                          )}
                        </div>
                      </div>
                    </div>

                    {selectedProposal.receipt_url ? (
                      <div>
                        <div style={{ marginBottom: '0.75rem' }}>
                          <a
                            href={selectedProposal.receipt_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="studio-btn-primary"
                            style={{ fontSize: '0.8rem', padding: '0.42rem 0.9rem', textDecoration: 'none' }}
                          >
                            <FileCheck size={14} /> Open Receipt Document / Image <ExternalLink size={12} />
                          </a>
                        </div>

                        <div style={{ fontSize: '0.8rem', marginBottom: '0.75rem', color: 'var(--text-secondary)' }}>
                          Current Audit Status: <strong style={{ textTransform: 'capitalize', color: 'var(--text-primary)' }}>{selectedProposal.receipt_status || 'Pending'}</strong>
                        </div>

                        {isLeadership && (
                          <div>
                            <input
                              type="text"
                              className="studio-input"
                              placeholder="Optional feedback notes for student (e.g. Total matches budget, or Re-upload itemized receipt)..."
                              value={receiptFeedback}
                              onChange={(e) => setReceiptFeedback(e.target.value)}
                              style={{ marginBottom: '0.6rem', fontSize: '0.82rem' }}
                            />
                            <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="studio-btn-primary"
                                style={{ fontSize: '0.78rem', padding: '0.42rem 0.85rem' }}
                                disabled={actionLoading}
                                onClick={() => handleReceiptAudit('approved')}
                              >
                                <CheckCircle2 size={13} /> Approve Receipt
                              </button>
                              <button
                                type="button"
                                className="studio-btn-danger"
                                style={{ fontSize: '0.78rem', padding: '0.42rem 0.85rem' }}
                                disabled={actionLoading}
                                onClick={() => handleReceiptAudit('rejected')}
                              >
                                <XCircle size={13} /> Request Resubmission
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.82rem', color: 'var(--sig-rose-text)', fontWeight: 600 }}>
                        Student has not yet uploaded proof of purchase receipt.
                      </div>
                    )}
                  </div>
                )}

                {/* Revision Feedback & Discussion Thread */}
                <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '1.25rem' }}>
                  {(() => {
                    const displayComments = getDisplayComments(selectedProposal.comments);
                    return (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.85rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <MessageSquare size={16} color="var(--accent)" />
                            <h3 className="font-display" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                              Revision Feedback &amp; Comments ({displayComments.length})
                            </h3>
                          </div>
                          {isLeadership && (
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                              Moderator Mode: Remove any comment or edit your own.
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', marginBottom: '1rem' }}>
                          {displayComments.length === 0 ? (
                            <div className="studio-well" style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                              No feedback comments posted yet. Add instructions or required modifications below.
                            </div>
                          ) : (
                            displayComments.map((c, idx) => {
                              const cDate = c.created_at ? new Date(c.created_at) : null;
                              const cDateFormatted = cDate && !isNaN(cDate.getTime())
                                ? `${cDate.toLocaleDateString()} ${cDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                                : '';
                              const isOwn = canEditComment(c, user);
                              const canRemove = canDeleteComment(c, user, isLeadership);
                              const isEditingThis = editingCommentId === c.id;
                              const isDeletingThis = deletingCommentId === c.id;

                              return (
                                <div
                                  key={c.id || `comment-${idx}`}
                                  className="studio-well"
                                  style={{
                                    padding: '0.9rem 1rem',
                                    borderLeftWidth: '3px',
                                    borderLeftColor:
                                      c.author_role === 'administrator'
                                        ? 'var(--accent)'
                                        : c.author_role === 'supervisor'
                                        ? 'var(--sig-emerald)'
                                        : c.author_role === 'leadership'
                                        ? 'var(--sig-amber)'
                                        : 'var(--border-subtle)',
                                  }}
                                >
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                      <strong style={{ fontSize: '0.84rem', color: 'var(--text-primary)' }}>{c.author_name || 'Reviewer'}</strong>
                                      {c.author_role && (
                                        <StatusPill
                                          tone={
                                            c.author_role === 'administrator'
                                              ? 'cobalt'
                                              : c.author_role === 'supervisor'
                                              ? 'emerald'
                                              : c.author_role === 'leadership'
                                              ? 'amber'
                                              : 'neutral'
                                          }
                                        >
                                          {c.author_role === 'administrator' ? 'Administrator' : c.author_role === 'supervisor' ? 'NHS Supervisor' : c.author_role}
                                        </StatusPill>
                                      )}
                                    </div>

                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                      {cDateFormatted && (
                                        <span className="font-mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                          {cDateFormatted}
                                          {c.updated_at ? ' (edited)' : ''}
                                        </span>
                                      )}

                                      {isOwn && !isEditingThis && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingCommentId(c.id);
                                            setEditingCommentText(c.content);
                                          }}
                                          className="studio-btn-secondary"
                                          style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
                                          title="Modify your comment"
                                        >
                                          <Edit3 size={10} /> Edit
                                        </button>
                                      )}

                                      {canRemove && !isEditingThis && (
                                        <button
                                          type="button"
                                          disabled={isDeletingThis}
                                          onClick={() => handleDeleteComment(c)}
                                          className="studio-btn-danger"
                                          style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
                                          title={isOwn ? 'Delete your comment' : 'Moderator: Remove this comment'}
                                        >
                                          <Trash2 size={10} /> {isDeletingThis ? 'Removing...' : isOwn ? 'Delete' : 'Remove'}
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  {isEditingThis ? (
                                    <div style={{ marginTop: '0.45rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                                      <textarea
                                        rows={2}
                                        className="studio-input"
                                        value={editingCommentText}
                                        onChange={(e) => setEditingCommentText(e.target.value)}
                                        style={{ resize: 'vertical' }}
                                      />
                                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem' }}>
                                        <button
                                          type="button"
                                          className="studio-btn-secondary"
                                          style={{ fontSize: '0.72rem', padding: '0.28rem 0.65rem' }}
                                          onClick={() => {
                                            setEditingCommentId(null);
                                            setEditingCommentText('');
                                          }}
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="button"
                                          className="studio-btn-primary"
                                          disabled={savingCommentEdit || !editingCommentText.trim()}
                                          style={{ fontSize: '0.72rem', padding: '0.28rem 0.72rem' }}
                                          onClick={() => handleSaveEditComment(c)}
                                        >
                                          <Save size={11} /> {savingCommentEdit ? 'Saving...' : 'Save Changes'}
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <p style={{ margin: 0, fontSize: '0.84rem', lineHeight: 1.5, color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>
                                      {c.content}
                                    </p>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </>
                    );
                  })()}

                  <form onSubmit={handleAddComment} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <textarea
                      rows={2}
                      className="studio-input"
                      placeholder="Post comment or revision instruction for student..."
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                    />
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="submit"
                        className="studio-btn-secondary"
                        disabled={submittingComment || !commentText.trim()}
                        style={{ fontSize: '0.78rem', padding: '0.42rem 0.85rem' }}
                      >
                        <Send size={12} /> {submittingComment ? 'Posting...' : 'Post Comment'}
                      </button>
                    </div>
                  </form>
                </div>

                {/* Stage Informational Banners when waiting on another reviewer */}
                {isSupervisor && selectedProposal.status === 'pending_leadership' && (
                  <div className="studio-well" style={{ padding: '1rem 1.15rem' }}>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.88rem' }}>
                      Stage 1: Awaiting Chapter Leadership Determination
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                      This proposal is currently in the first review stage conducted by student chapter leadership. Once approved by leadership, it will advance to Stage 2 for your faculty determination.
                    </div>
                  </div>
                )}

                {isAdministrator && (selectedProposal.status === 'pending_leadership' || selectedProposal.status === 'pending_supervisor') && (
                  <div className="studio-well" style={{ padding: '1rem 1.15rem' }}>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.88rem' }}>
                      Awaiting Prior Round Approvals (Stage {selectedProposal.status === 'pending_leadership' ? '1: Leadership' : '2: NHS Supervisor'})
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                      As Chapter Administrator, your final authorization unlocks once the proposal passes Stage 1 (Leadership) and Stage 2 (NHS Supervisor).
                    </div>
                  </div>
                )}

                {isLeadership && (selectedProposal.status === 'pending_supervisor' || selectedProposal.status === 'pending_administrator') && (
                  <div className="studio-card" style={{ padding: '1rem 1.15rem', backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)' }}>
                    <div style={{ fontWeight: 600, color: 'var(--accent-text)', fontSize: '0.88rem' }}>
                      {selectedProposal.status === 'pending_supervisor' ? 'Stage 2: Awaiting NHS Supervisor Determination' : 'Stage 3: Awaiting Chapter Administrator Final Authorization'}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                      {selectedProposal.status === 'pending_supervisor'
                        ? 'Student leadership has approved this proposal for Stage 2. Authorization is currently awaiting determination from NHS Supervisor.'
                        : 'This proposal has passed Stage 1 and Stage 2 and is currently in Level 3 awaiting final executive sign-off from Chapter Administrator.'}
                    </div>
                  </div>
                )}

                {isSupervisor && selectedProposal.status === 'pending_administrator' && (
                  <div className="studio-card" style={{ padding: '1rem 1.15rem', backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent-border)' }}>
                    <div style={{ fontWeight: 600, color: 'var(--accent-text)', fontSize: '0.88rem' }}>
                      Stage 3: Forwarded to Chapter Administrator for Final Authorization
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                      NHS Supervisor authorization recorded. The proposal is currently under final check by the Chapter Administrator.
                    </div>
                  </div>
                )}
              </div>

              {/* Sticky Floating Bottom Decision Dock */}
              {canActOnSelected && (
                <div
                  style={{
                    position: 'sticky',
                    bottom: 0,
                    padding: '1.15rem 1.75rem',
                    backgroundColor: 'var(--bg-glass)',
                    backdropFilter: 'blur(16px)',
                    WebkitBackdropFilter: 'blur(16px)',
                    borderTop: '1px solid var(--border-strong)',
                  }}
                >
                  <div className="studio-eyebrow" style={{ marginBottom: '0.45rem', color: 'var(--accent-text)' }}>
                    {isLeadership
                      ? 'Stage 1 Leadership Determination (First Round)'
                      : isSupervisor
                      ? 'Stage 2 NHS Supervisor Determination (Second Round)'
                      : 'Stage 3 Executive Administrator Determination (Final Authorization)'}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <textarea
                      rows={2}
                      className="studio-input"
                      placeholder={
                        isAdministrator
                          ? 'Enter executive administrative notes, compliance check, or sign-off remarks...'
                          : isSupervisor
                          ? 'Enter NHS Supervisor guidance, venue/date check, or review notes...'
                          : 'Optional review feedback, notes, or required revisions...'
                      }
                      value={decisionNotes}
                      onChange={(e) => setDecisionNotes(e.target.value)}
                    />
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="studio-btn-danger"
                        disabled={actionLoading}
                        onClick={() => handleDecision('rejected')}
                      >
                        <XCircle size={14} /> Reject Proposal
                      </button>
                      <button
                        type="button"
                        className="studio-btn-primary"
                        disabled={actionLoading}
                        onClick={() => handleDecision('approved')}
                      >
                        <CheckCircle2 size={14} />
                        {isLeadership
                          ? 'Approve for Stage 2 (NHS Supervisor)'
                          : isSupervisor
                          ? 'Approve for Stage 3 (Administrator)'
                          : 'Grant Final Chapter Approval'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Level 3 DDL SQL Migration Modal for Superadmin / Leadership */}
      {showMigrationModal && (
        <div className="studio-modal-backdrop" onClick={() => setShowMigrationModal(false)}>
          <div
            className="studio-modal"
            style={{
              maxWidth: '680px',
              maxHeight: '90vh',
              overflowY: 'auto',
              position: 'relative',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowMigrationModal(false)}
              className="studio-btn-ghost"
              style={{ position: 'absolute', top: '1rem', right: '1rem', padding: '0.35rem', borderRadius: '9999px' }}
              aria-label="Close SQL modal"
            >
              <X size={18} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--accent-soft)',
                  border: '1px solid var(--accent-border)',
                  color: 'var(--accent-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ShieldCheck size={20} />
              </div>
              <div>
                <h3 className="font-display" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                  Level 3 Administrator Review Migration
                </h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0' }}>
                  PostgreSQL check constraint &amp; RLS policy update for Supabase
                </p>
              </div>
            </div>

            <p style={{ fontSize: '0.85rem', color: 'var(--text-primary)', lineHeight: 1.55, margin: '0 0 1rem' }}>
              To enable the full 3-stage lifecycle (Leadership &rarr; NHS Supervisor &rarr; Administrator), run this script in your Supabase SQL Editor.
              <em> Note: The portal includes automatic self-healing fallback so supervisor approvals remain 100% operational in the meantime.</em>
            </p>

            <div
              className="studio-well font-mono"
              style={{
                padding: '1rem',
                fontSize: '0.75rem',
                position: 'relative',
                marginBottom: '1.15rem',
                overflowX: 'auto',
                whiteSpace: 'pre',
                color: 'var(--text-primary)',
              }}
            >
              {`-- Extend status constraint for 3 stages
ALTER TABLE public.project_proposals DROP CONSTRAINT IF EXISTS project_proposals_status_check;
ALTER TABLE public.project_proposals ADD CONSTRAINT project_proposals_status_check CHECK (
  status IN (
    'pending_leadership', 'rejected_leadership',
    'pending_supervisor', 'rejected_supervisor',
    'pending_administrator', 'rejected_administrator',
    'approved', 'completed'
  )
);

-- Add Administrator review audit columns
ALTER TABLE public.project_proposals
  ADD COLUMN IF NOT EXISTS administrator_decision text,
  ADD COLUMN IF NOT EXISTS administrator_notes text,
  ADD COLUMN IF NOT EXISTS administrator_reviewer_id uuid REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS administrator_reviewed_at timestamp with time zone;

-- Grant Administrator SELECT and UPDATE permissions
DROP POLICY IF EXISTS "Proposals select" ON public.project_proposals;
CREATE POLICY "Proposals select" ON public.project_proposals FOR SELECT USING (
  status IN ('approved', 'completed')
  OR creator_id = auth.uid()
  OR auth.jwt()->>'email' = ANY(co_leader_emails)
  OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role IN ('leadership', 'supervisor', 'administrator')
  )
);

DROP POLICY IF EXISTS "Proposals update" ON public.project_proposals;
CREATE POLICY "Proposals update" ON public.project_proposals FOR UPDATE USING (
  creator_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role IN ('leadership', 'supervisor', 'administrator')
  )
);`}
              <button
                type="button"
                className={copiedSql ? 'studio-btn-primary' : 'studio-btn-secondary'}
                onClick={() => {
                  const sqlText = `-- Extend status constraint for 3 stages
ALTER TABLE public.project_proposals DROP CONSTRAINT IF EXISTS project_proposals_status_check;
ALTER TABLE public.project_proposals ADD CONSTRAINT project_proposals_status_check CHECK (
  status IN (
    'pending_leadership', 'rejected_leadership',
    'pending_supervisor', 'rejected_supervisor',
    'pending_administrator', 'rejected_administrator',
    'approved', 'completed'
  )
);

-- Add Administrator review audit columns
ALTER TABLE public.project_proposals
  ADD COLUMN IF NOT EXISTS administrator_decision text,
  ADD COLUMN IF NOT EXISTS administrator_notes text,
  ADD COLUMN IF NOT EXISTS administrator_reviewer_id uuid REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS administrator_reviewed_at timestamp with time zone;

-- Grant Administrator SELECT and UPDATE permissions
DROP POLICY IF EXISTS "Proposals select" ON public.project_proposals;
CREATE POLICY "Proposals select" ON public.project_proposals FOR SELECT USING (
  status IN ('approved', 'completed')
  OR creator_id = auth.uid()
  OR auth.jwt()->>'email' = ANY(co_leader_emails)
  OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role IN ('leadership', 'supervisor', 'administrator')
  )
);

DROP POLICY IF EXISTS "Proposals update" ON public.project_proposals;
CREATE POLICY "Proposals update" ON public.project_proposals FOR UPDATE USING (
  creator_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role IN ('leadership', 'supervisor', 'administrator')
  )
);`;
                  navigator.clipboard.writeText(sqlText);
                  setCopiedSql(true);
                  setTimeout(() => setCopiedSql(false), 3000);
                }}
                style={{
                  position: 'sticky',
                  float: 'right',
                  top: '0.5rem',
                  right: '0.5rem',
                  fontSize: '0.74rem',
                  padding: '0.32rem 0.65rem',
                }}
              >
                {copiedSql ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedSql ? 'Copied SQL!' : 'Copy SQL'}</span>
              </button>
            </div>

            <div className="studio-well" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: '1.25rem', padding: '0.9rem 1rem' }}>
              <strong style={{ color: 'var(--text-primary)' }}>Execution Steps:</strong>
              <ol style={{ margin: '0.4rem 0 0 1.25rem', padding: 0 }}>
                <li>Open your <strong>Supabase Dashboard &rarr; SQL Editor</strong>.</li>
                <li>Paste the copied script (or run <code>supabase_stage2_stage3_migration.sql</code>) and click <strong>Run</strong>.</li>
                <li>The Level 3 queue is instantly and permanently active for Chapter Administrators!</li>
              </ol>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="studio-btn-secondary" onClick={() => setShowMigrationModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
