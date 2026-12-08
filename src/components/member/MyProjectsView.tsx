import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useConfirm } from '../../context/ConfirmContext';
import {
  type ProjectProposal,
  type Semester,
  type ProjectVolunteer,
  type ProjectCoLeader,
  type AnnualProject,
  type AnnualProjectApplication,
  getNextAcademicYear,
} from '../../types/nhs';
import { ProjectProposalForm } from './ProjectProposalForm';
import { ProjectDetailsDrawer } from './ProjectDetailsDrawer';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { formatProposalContent } from '../../utils/proposalFormatter';
import {
  Plus,
  CheckCircle2,
  Clock,
  XCircle,
  Award,
  Calendar,
  MapPin,
  Users,
  Check,
  Upload,
  FileCheck,
  ExternalLink,
  Receipt,
  MessageSquare,
  Edit3,
  Trash2,
  Eye,
  UserPlus,
  UserCheck,
  Lock,
  Star,
  Send,
  FileText,
  Archive,
  FileSpreadsheet,
  Search,
  Filter,
} from 'lucide-react';
import { parseVolunteeringConfig, getDisplayComments } from '../../lib/projectVolunteerHelper';
import { fetchManualParticipationLedger } from '../../lib/manualParticipationHelper';
import { SegmentedControl, StatusPill, StudioHeader, EmptyCanvas } from '../ui/StudioPrimitives';

function projectHasMonetaryCosts(project: ProjectProposal): boolean {
  if (!project.costs || project.costs.length === 0) return false;
  return project.costs.some((c) => /\d+/.test(c));
}

export const MyProjectsView: React.FC = () => {
  const { user, isLeadership, isSupervisor, isAdministrator, isRestricted, isGraduated } = useAuth();
  const isStaffOrLeadership = Boolean(isLeadership || isSupervisor || isAdministrator);
  const { confirm, alert } = useConfirm();
  const [proposals, setProposals] = useState<ProjectProposal[]>([]);
  const [allApprovedProjects, setAllApprovedProjects] = useState<ProjectProposal[]>([]);
  const [allVolunteers, setAllVolunteers] = useState<ProjectVolunteer[]>([]);
  const [myVolunteers, setMyVolunteers] = useState<ProjectVolunteer[]>([]);
  const [activeSemester, setActiveSemester] = useState<Semester | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedTab, setSelectedTab] = useState<'my_projects' | 'active_projects' | 'past_projects' | 'annual_projects'>('my_projects');

  // Co-leadership invitations state
  const [pendingInvites, setPendingInvites] = useState<ProjectCoLeader[]>([]);

  // Annual projects in Semester 2 state
  const [annualProjects, setAnnualProjects] = useState<AnnualProject[]>([]);
  const [myAnnualApp, setMyAnnualApp] = useState<AnnualProjectApplication | null>(null);
  const [isEditingAnnualApp, setIsEditingAnnualApp] = useState(false);
  const [pick1, setPick1] = useState('');
  const [pick2, setPick2] = useState('');
  const [pick3, setPick3] = useState('');
  const [annualEssay, setAnnualEssay] = useState('');
  const [submittingAnnual, setSubmittingAnnual] = useState(false);

  // Details drawer & editing state
  const [selectedProject, setSelectedProject] = useState<ProjectProposal | null>(null);
  const [drawerInitialSection, setDrawerInitialSection] = useState<'details' | 'comments'>('details');
  const [editingProject, setEditingProject] = useState<ProjectProposal | null>(null);

  // Completion modal state
  const [completingProject, setCompletingProject] = useState<ProjectProposal | null>(null);
  const [completeNotes, setCompleteNotes] = useState('');

  // Receipt uploading state
  const [uploadingReceiptId, setUploadingReceiptId] = useState<string | null>(null);

  // Search & Filter state for QoL
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSubTab, setFilterSubTab] = useState<'all' | 'recruiting' | 'has_spots' | 'my_role' | 'approved' | 'pending' | 'revisions'>('all');

  useEffect(() => {
    setFilterSubTab('all');
    setSearchQuery('');
  }, [selectedTab]);

  const loadData = async () => {
    setLoading(true);
    try {
      // 1. Fetch active semester and all semesters to identify future semesters
      const [{ data: semData }, { data: allSemsData }] = await Promise.all([
        supabase
          .from('semesters')
          .select('*')
          .eq('is_active', true)
          .maybeSingle(),
        supabase
          .from('semesters')
          .select('id, academic_year, semester_number, start_date'),
      ]);
      if (semData) setActiveSemester(semData as Semester);

      // Build set of future semester IDs so annual projects assigned for upcoming Semester 1
      // do not appear in the active Semester 2 project hub before Semester 1 begins.
      const futureSemesterIds = new Set<string>();
      if (allSemsData && semData) {
        for (const s of allSemsData) {
          if (s.id === semData.id) continue;
          if (s.academic_year && semData.academic_year && s.academic_year > semData.academic_year) {
            futureSemesterIds.add(s.id);
          } else if (s.academic_year === semData.academic_year && (s.semester_number || 0) > (semData.semester_number || 0)) {
            futureSemesterIds.add(s.id);
          } else if (s.start_date && semData.start_date && new Date(s.start_date).getTime() > new Date(semData.start_date).getTime()) {
            futureSemesterIds.add(s.id);
          }
        }
      }

      const ledgerData = await fetchManualParticipationLedger();

      // 3. Fetch all approved chapter projects (filtering out future annual projects)
      const { data: approvedData } = await supabase
        .from('project_proposals')
        .select('*')
        .in('status', ['approved', 'completed'])
        .order('event_date', { ascending: true });
      const filteredApproved = approvedData
        ? (approvedData as ProjectProposal[]).filter((p) => {
            const isFutureAnnual = (p.is_yearly || p.annual_project_id) && p.semester_id && futureSemesterIds.has(p.semester_id);
            return !isFutureAnnual;
          })
        : [];
      setAllApprovedProjects(filteredApproved);

      if (user) {
        // 2. Fetch my proposals — two safe parameterized queries merged client-side
        // to avoid PostgREST filter injection via string-interpolated user.email
        const [{ data: byCreator }, { data: byCoLeader }] = await Promise.all([
          supabase
            .from('project_proposals')
            .select('*')
            .eq('creator_id', user.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('project_proposals')
            .select('*')
            .contains('co_leader_emails', [user.email])
            .order('created_at', { ascending: false }),
        ]);
        // Merge and deduplicate by id, filtering out future annual projects
        const seen = new Set<string>();
        const merged: ProjectProposal[] = [];
        for (const row of [...(byCreator || []), ...(byCoLeader || [])]) {
          const isFutureAnnual = (row.is_yearly || row.annual_project_id) && row.semester_id && futureSemesterIds.has(row.semester_id);
          if (!isFutureAnnual && !seen.has(row.id)) {
            seen.add(row.id);
            merged.push(row as ProjectProposal);
          }
        }

        // Also include any manual 'led' entries for this user
        const userEmailLower = (user.email || '').toLowerCase().trim();
        const myManualLedEntries = ledgerData.entries.filter(
          (e) =>
            e.type === 'led' &&
            ((e.user_id && e.user_id === user.id) ||
              (e.user_email && e.user_email.toLowerCase().trim() === userEmailLower))
        );
        for (const entry of myManualLedEntries) {
          if (entry.project_id) {
            if (seen.has(entry.project_id)) continue;
            const linkedProj = filteredApproved.find((p) => p.id === entry.project_id);
            if (linkedProj) {
              seen.add(linkedProj.id);
              merged.push(linkedProj);
              continue;
            }
          }
          if (!seen.has(entry.id)) {
            seen.add(entry.id);
            merged.push({
              id: entry.id,
              semester_id: entry.semester_id || (semData ? semData.id : null),
              creator_id: user.id,
              creator_name: entry.user_name || user.email || 'NHS Member',
              creator_email: user.email || entry.user_email,
              project_title: entry.project_title,
              leaders: entry.user_name || user.email || 'NHS Member',
              co_leader_emails: [],
              event_date: entry.event_date || entry.created_at.split('T')[0],
              location: entry.location || 'CAS Campus',
              background: entry.role_description || 'Manual project leadership credit added by NHS Leadership.',
              objectives: ['Manually credited project leadership by NHS Leadership'],
              event_details: [entry.role_description || 'Verified by NHS Leadership'],
              costs: [],
              needs_from_school: [],
              volunteers_needed: 0,
              status: 'completed',
              is_completed: true,
              created_at: entry.created_at,
            });
          }
        }

        merged.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        setProposals(merged);
      }

      // 4. Fetch volunteers for chapter projects
      const { data: vData } = await supabase
        .from('project_volunteers')
        .select('*');
      if (vData) {
        const dbVols = vData as ProjectVolunteer[];
        const manualVols: ProjectVolunteer[] = ledgerData.entries
          .filter((e) => e.type === 'volunteered')
          .map((e) => ({
            id: e.id,
            project_id: e.project_id || e.id,
            user_id: e.user_id || '',
            student_name: e.user_name,
            student_email: e.user_email,
            role_description: e.role_description ? `${e.project_title} — ${e.role_description}` : e.project_title,
            status: 'confirmed',
            attended: true,
            confirmed_at: e.created_at,
            created_at: e.created_at,
          }));

        const vols = [...dbVols, ...manualVols];
        setAllVolunteers(vols);
        if (user) {
          setMyVolunteers(
            vols.filter(
              (v) =>
                v.user_id === user.id ||
                (user.email && v.student_email?.toLowerCase().trim() === user.email.toLowerCase().trim())
            )
          );
        }
      }

      if (user?.email) {
        // 5. Fetch pending co-leader invitations for the logged-in member
        const { data: invData } = await supabase
          .from('project_co_leaders')
          .select('*, project:project_proposals(*)')
          .ilike('co_leader_email', user.email)
          .eq('status', 'pending');
        setPendingInvites((invData as ProjectCoLeader[]) || []);
      }

      // 6. Annual Projects: Check if Semester 2 AND published by leadership
      const isSem2 = semData?.semester_number === 2 || (semData?.name && semData.name.toLowerCase().includes('semester 2'));
      const targetAnnualYear = isSem2 ? getNextAcademicYear(semData?.academic_year) : (semData?.academic_year || '2026-2027');
      if (isSem2 && semData?.annual_projects_published) {
        const [{ data: apData }, { data: appData }] = await Promise.all([
          supabase.from('annual_projects').select('*').eq('is_active', true).eq('academic_year', targetAnnualYear).order('title'),
          user
            ? supabase.from('annual_project_applications').select('*').eq('user_id', user.id).eq('academic_year', targetAnnualYear).maybeSingle()
            : Promise.resolve({ data: null }),
        ]);
        setAnnualProjects((apData as AnnualProject[]) || []);
        if (appData) {
          setMyAnnualApp(appData as AnnualProjectApplication);
          setPick1(appData.pick_1 || '');
          setPick2(appData.pick_2 || '');
          setPick3(appData.pick_3 || '');
          setAnnualEssay(appData.essay || '');
        } else {
          setMyAnnualApp(null);
        }
      } else {
        setAnnualProjects([]);
        setMyAnnualApp(null);
      }
    } catch (err) {
      console.error('Error loading project proposals:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptInvite = async (inviteId: string) => {
    if (isGraduated) {
      await alert({
        title: 'Action Ineligible',
        message: 'Graduated members have completed active chapter service and cannot accept active project co-leadership invitations.',
        variant: 'warning',
      });
      return;
    }

    if (isRestricted) {
      await alert({
        title: 'Account Restricted',
        message: 'Restricted members cannot accept project co-leadership invitations.',
        variant: 'danger',
      });
      return;
    }

    try {
      const { error } = await supabase.rpc('accept_co_leader_invite', { p_invite_id: inviteId });
      if (error) throw error;
      await alert({
        title: 'Co-Leadership Accepted',
        message: 'You are now an official co-leader on this project! It is now part of your Project Hub.',
        variant: 'success',
      });
      await loadData();
    } catch (err: any) {
      await alert({
        title: 'Action Failed',
        message: err.message || 'Could not accept invitation.',
        variant: 'danger',
      });
    }
  };

  const handleDeclineInvite = async (inviteId: string) => {
    const confirmed = await confirm({
      title: 'Decline Co-Leadership',
      message: 'Decline this co-leadership invitation?',
      confirmText: 'Decline',
      variant: 'warning',
    });
    if (!confirmed) return;

    try {
      const { error } = await supabase.rpc('decline_co_leader_invite', { p_invite_id: inviteId });
      if (error) throw error;
      await alert({
        title: 'Invitation Declined',
        message: 'You have declined this co-leadership invitation.',
        variant: 'info',
      });
      await loadData();
    } catch (err: any) {
      await alert({
        title: 'Action Failed',
        message: err.message || 'Could not decline invitation.',
        variant: 'danger',
      });
    }
  };

  const handleSubmitAnnualApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!pick1) {
      await alert({ title: 'First Choice Required', message: 'Please select your 1st choice annual project.', variant: 'warning' });
      return;
    }
    const picks = [pick1, pick2, pick3].filter(Boolean);
    if (new Set(picks).size !== picks.length) {
      await alert({ title: 'Duplicate Choices', message: 'Please select unique options for each preference.', variant: 'warning' });
      return;
    }
    if (!annualEssay.trim()) {
      await alert({ title: 'Response Required', message: 'Please explain why you deserve to get chosen to lead your selected projects.', variant: 'warning' });
      return;
    }

    setSubmittingAnnual(true);
    try {
      if (myAnnualApp) {
        const { error } = await supabase
          .from('annual_project_applications')
          .update({
            pick_1: pick1,
            pick_2: pick2 || null,
            pick_3: pick3 || null,
            essay: annualEssay.trim(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', myAnnualApp.id);
        if (error) throw error;
        setIsEditingAnnualApp(false);
        await alert({
          title: 'Application Updated',
          message: 'Your annual project preferences have been updated.',
          variant: 'success',
        });
      } else {
        const targetAnnualYear = isSem2 ? getNextAcademicYear(activeSemester?.academic_year) : (activeSemester?.academic_year || '2026-2027');
        const { error } = await supabase.from('annual_project_applications').upsert(
          {
            user_id: user.id,
            academic_year: targetAnnualYear,
            pick_1: pick1,
            pick_2: pick2 || null,
            pick_3: pick3 || null,
            essay: annualEssay.trim(),
            status: 'pending',
            submitted_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,academic_year' }
        );
        if (error) throw error;
        await alert({
          title: 'Application Submitted',
          message: 'Your annual project preferences have been submitted to Chapter Leadership for review!',
          variant: 'success',
        });
      }
      await loadData();
    } catch (err: any) {
      await alert({ title: 'Submission Failed', message: err.message || 'Failed to submit application.', variant: 'danger' });
    } finally {
      setSubmittingAnnual(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user]);

  const currentSemesterProjects = proposals.filter(
    (p) => activeSemester && p.semester_id === activeSemester.id && !p.is_yearly
  );
  const currentSemesterCount = currentSemesterProjects.length;

  const activeProjects = allApprovedProjects.filter((p) => p.status === 'approved' && !p.is_completed);
  const pastProjects = allApprovedProjects.filter((p) => p.status === 'completed' || p.is_completed);

  const recruitingActiveProjectsCount = activeProjects.filter((p) => {
    const conf = parseVolunteeringConfig(p.comments);
    return Boolean(conf.is_open ?? conf.recruitment_open);
  }).length;

  const filteredProposals = proposals.filter((p) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        p.project_title?.toLowerCase().includes(q) ||
        p.background?.toLowerCase().includes(q) ||
        p.leaders?.toLowerCase().includes(q) ||
        p.advisor_name?.toLowerCase().includes(q);
      if (!match) return false;
    }
    if (filterSubTab === 'approved') return p.status === 'approved' || p.status === 'completed';
    if (filterSubTab === 'pending') return p.status === 'pending_leadership' || p.status === 'pending_supervisor' || p.status === 'pending_administrator';
    if (filterSubTab === 'revisions') return p.status === 'rejected_leadership' || p.status === 'rejected_supervisor' || p.status === 'rejected_administrator' || p.status === 'draft';
    return true;
  });

  const filteredActiveProjects = activeProjects.filter((p) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        p.project_title?.toLowerCase().includes(q) ||
        p.background?.toLowerCase().includes(q) ||
        p.leaders?.toLowerCase().includes(q) ||
        p.advisor_name?.toLowerCase().includes(q) ||
        p.location?.toLowerCase().includes(q);
      if (!match) return false;
    }
    if (filterSubTab === 'recruiting') {
      const conf = parseVolunteeringConfig(p.comments);
      return Boolean(conf.is_open ?? conf.recruitment_open);
    }
    if (filterSubTab === 'has_spots') {
      const acceptedCount = allVolunteers.filter((v) => v.project_id === p.id && (v.status === 'accepted' || v.status === 'confirmed')).length;
      return (p.volunteers_needed || 0) > acceptedCount;
    }
    if (filterSubTab === 'my_role') {
      const isLeading = p.creator_id === user?.id || (user?.email && (p.creator_email?.toLowerCase() === user.email.toLowerCase() || (Array.isArray(p.co_leader_emails) && p.co_leader_emails.some((e: string) => e.toLowerCase() === user.email?.toLowerCase()))));
      const isVolunteering = myVolunteers.some((v) => v.project_id === p.id);
      return isLeading || isVolunteering;
    }
    return true;
  });

  const filteredPastProjects = pastProjects.filter((p) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        p.project_title?.toLowerCase().includes(q) ||
        p.background?.toLowerCase().includes(q) ||
        p.leaders?.toLowerCase().includes(q) ||
        p.advisor_name?.toLowerCase().includes(q) ||
        p.completed_notes?.toLowerCase().includes(q);
      if (!match) return false;
    }
    if (filterSubTab === 'my_role') {
      const isLeading = p.creator_id === user?.id || (user?.email && (p.creator_email?.toLowerCase() === user.email.toLowerCase() || (Array.isArray(p.co_leader_emails) && p.co_leader_emails.some((e: string) => e.toLowerCase() === user.email?.toLowerCase()))));
      const isVolunteering = myVolunteers.some((v) => v.project_id === p.id);
      return isLeading || isVolunteering;
    }
    return true;
  });

  const isSem2 = activeSemester?.semester_number === 2 || (activeSemester?.name && activeSemester.name.toLowerCase().includes('semester 2'));
  const targetAnnualYear = isSem2 ? getNextAcademicYear(activeSemester?.academic_year) : (activeSemester?.academic_year || '2026-2027');
  const showAnnualTab = Boolean(isSem2 && activeSemester?.annual_projects_published);

  useEffect(() => {
    if (!showAnnualTab && selectedTab === 'annual_projects') {
      setSelectedTab('my_projects');
    }
  }, [showAnnualTab, selectedTab]);

  const handleMarkCompleted = async () => {
    if (!completingProject) return;
    try {
      const { data, error } = await supabase
        .from('project_proposals')
        .update({
          status: 'completed',
          is_completed: true,
          completed_notes: completeNotes.trim() || 'Project successfully executed.',
          completed_at: new Date().toISOString(),
        })
        .eq('id', completingProject.id)
        .select('id, status, is_completed');

      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error('Unable to mark project as completed. You may not have permission to update this project.');
      }

      setCompletingProject(null);
      setCompleteNotes('');
      await loadData();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to mark project as completed.';
      await alert({
        title: 'Action Failed',
        message,
        variant: 'danger',
      });
    }
  };

  const handleDeleteProposal = async (project: ProjectProposal, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();

    // Rule: Yearly projects assigned by leadership cannot be deleted
    if (project.is_yearly) {
      await alert({
        title: 'Action Prohibited',
        message: 'Yearly projects are assigned by Chapter Leadership and cannot be removed. You are required to submit and lead this proposal.',
        variant: 'warning',
      });
      return;
    }

    // Rule: Proposals can only be deleted if they haven't been approved (pending or rejected)
    if (project.status === 'approved' || project.status === 'completed') {
      await alert({
        title: 'Cannot Delete Approved Proposal',
        message: 'Approved proposals cannot be deleted as they are finalized chapter projects.',
        variant: 'warning',
      });
      return;
    }

    const confirmed = await confirm({
      title: 'Delete Project Proposal',
      message: `Are you sure you want to permanently delete proposal "${project.project_title}"?`,
      details: 'This will remove the proposal and any associated signups. This action cannot be undone.',
      confirmText: 'Delete Proposal',
      variant: 'danger',
    });

    if (!confirmed) return;

    try {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc('delete_project_proposal', {
        p_id: project.id,
      });

      if (rpcErr || (rpcRes && !rpcRes.success)) {
        await supabase.from('project_volunteers').delete().eq('project_id', project.id);
        const { error: delErr } = await supabase.from('project_proposals').delete().eq('id', project.id);
        if (delErr) throw delErr;
      }

      await alert({
        title: 'Proposal Deleted',
        message: `Proposal "${project.project_title}" has been deleted.`,
        variant: 'success',
      });
      if (selectedProject?.id === project.id) setSelectedProject(null);
      await loadData();
    } catch (err: any) {
      await alert({
        title: 'Delete Failed',
        message: `Failed to delete proposal: ${err.message}`,
        variant: 'danger',
      });
    }
  };

  const handleUploadReceipt = async (project: ProjectProposal, file: File) => {
    // Defensive check: limit receipt file size to 15MB
    if (file.size > 15 * 1024 * 1024) {
      await alert({
        title: 'File Too Large',
        message: 'Receipt file exceeds the 15MB limit. Please upload a smaller image or compressed PDF.',
        variant: 'warning',
      });
      return;
    }

    const rawExt = (file.name.split('.').pop() || '').toLowerCase();
    const allowedExts = ['jpg', 'jpeg', 'png', 'webp', 'pdf'];
    if (!allowedExts.includes(rawExt)) {
      await alert({
        title: 'Invalid File Type',
        message: 'Please upload an accepted document format: PDF, PNG, JPEG, or WebP.',
        variant: 'warning',
      });
      return;
    }

    setUploadingReceiptId(project.id);
    try {
      const sanitizedExt = rawExt.replace(/[^a-z0-9]/g, '');
      const fileName = `${project.id}_${Date.now()}.${sanitizedExt}`;

      const { error: uploadError } = await supabase.storage
        .from('project-receipts')
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('project-receipts')
        .getPublicUrl(fileName);

      const { error: updateError } = await supabase
        .from('project_proposals')
        .update({
          receipt_url: publicUrl,
          receipt_status: 'pending_review',
          receipt_uploaded_at: new Date().toISOString(),
        })
        .eq('id', project.id);

      if (updateError) throw updateError;

      await loadData();
      await alert({
        title: 'Receipt Submitted',
        message: 'Proof of purchase (receipt) uploaded successfully. Chapter Leadership will review it.',
        variant: 'success',
      });
    } catch (err: any) {
      await alert({
        title: 'Upload Failed',
        message: err.message || 'Failed to upload receipt.',
        variant: 'danger',
      });
    } finally {
      setUploadingReceiptId(null);
    }
  };

  const getStatusBadge = (status: ProjectProposal['status']) => {
    switch (status) {
      case 'draft':
        return (
          <StatusPill tone="neutral">
            <FileText size={12} /> Draft
          </StatusPill>
        );
      case 'pending_leadership':
        return (
          <StatusPill tone="amber">
            <Clock size={12} /> {isStaffOrLeadership ? 'Stage 1: Leadership' : 'Under Review'}
          </StatusPill>
        );
      case 'pending_supervisor':
        return (
          <StatusPill tone="cobalt">
            <Clock size={12} /> {isStaffOrLeadership ? 'Stage 2: NHS Supervisor' : 'Under Review'}
          </StatusPill>
        );
      case 'pending_administrator':
        return (
          <StatusPill tone="cobalt" dot>
            <Clock size={12} /> {isStaffOrLeadership ? 'Stage 3: Administrator' : 'Under Review'}
          </StatusPill>
        );
      case 'approved':
        return (
          <StatusPill tone="emerald">
            <CheckCircle2 size={12} /> {isStaffOrLeadership ? 'Fully Approved' : 'Active Project'}
          </StatusPill>
        );
      case 'completed':
        return (
          <StatusPill tone="cobalt">
            <Award size={12} /> Completed
          </StatusPill>
        );
      case 'rejected_leadership':
        return (
          <StatusPill tone="rose">
            <XCircle size={12} /> {isStaffOrLeadership ? 'Rejected (Stage 1)' : 'Revision Needed'}
          </StatusPill>
        );
      case 'rejected_supervisor':
        return (
          <StatusPill tone="rose">
            <XCircle size={12} /> {isStaffOrLeadership ? 'Rejected (Stage 2)' : 'Revision Needed'}
          </StatusPill>
        );
      case 'rejected_administrator':
        return (
          <StatusPill tone="rose">
            <XCircle size={12} /> {isStaffOrLeadership ? 'Rejected (Stage 3)' : 'Revision Needed'}
          </StatusPill>
        );
      default:
        return null;
    }
  };

  return (
    <div className="studio-enter">
      <StudioHeader
        eyebrow="Chapter Initiatives & Service"
        title="Opportunities & Projects"
        subtitle="Propose service initiatives, recruit peer volunteers, and track projects through 3-stage verification."
        actions={
          <>
            <StatusPill tone="neutral" style={{ fontFamily: 'var(--font-mono)' }}>
              Semester Led: {currentSemesterCount} / 2
            </StatusPill>
            {!isRestricted && (
              <button
                type="button"
                className="studio-btn-primary"
                disabled={currentSemesterCount >= 2}
                title={currentSemesterCount >= 2 ? 'Semester project limit reached (max 2)' : undefined}
                onClick={() => setIsFormOpen(true)}
              >
                <Plus size={15} /> Submit Proposal
              </button>
            )}
          </>
        }
      />

      {/* Pending Co-Leadership Invitations */}
      {pendingInvites.length > 0 && (
        <div
          className="studio-card"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent-border)',
            padding: '1.25rem 1.4rem',
            marginBottom: '1.35rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.35rem' }}>
            <Users size={17} style={{ color: 'var(--accent-text)' }} />
            <span className="font-display" style={{ fontWeight: 700, fontSize: '1.02rem' }}>
              Pending Co-Leadership Invitation{pendingInvites.length > 1 ? 's' : ''} ({pendingInvites.length})
            </span>
          </div>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: '0 0 0.9rem', lineHeight: 1.5 }}>
            Accepting grants official shared leadership attribution for this semester.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {pendingInvites.map((invite) => (
              <div
                key={invite.id}
                className="studio-card"
                style={{
                  padding: '0.85rem 1.1rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>
                    {invite.project?.project_title || 'Shared Service Project'}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    Invited by: <strong style={{ color: 'var(--text-secondary)' }}>{invite.inviter_name || invite.inviter_email || 'Member'}</strong>
                    {invite.project?.event_date && ` · Event Date: ${invite.project.event_date}`}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    className="studio-btn-primary"
                    style={{ fontSize: '0.78rem', padding: '0.42rem 0.85rem' }}
                    onClick={() => handleAcceptInvite(invite.id)}
                  >
                    <CheckCircle2 size={13} /> Accept
                  </button>
                  <button
                    type="button"
                    className="studio-btn-danger"
                    style={{ fontSize: '0.78rem', padding: '0.42rem 0.85rem' }}
                    onClick={() => handleDeclineInvite(invite.id)}
                  >
                    <XCircle size={13} /> Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Segmented View Switcher + Sub-Filters */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.85rem',
          marginBottom: '1.15rem',
        }}
      >
        <SegmentedControl
          value={selectedTab}
          onChange={(tab) => {
            setSelectedTab(tab);
            if (tab === 'annual_projects') setIsEditingAnnualApp(false);
          }}
          options={[
            { value: 'my_projects', label: 'My Projects', count: proposals.length },
            { value: 'active_projects', label: recruitingActiveProjectsCount > 0 ? 'Recruiting & Active' : 'Active Projects', count: activeProjects.length },
            { value: 'past_projects', label: 'Archive', count: pastProjects.length },
            ...(showAnnualTab
              ? [{ value: 'annual_projects' as const, label: 'Annual Selection', count: annualProjects.length, icon: <Star size={13} /> }]
              : []),
          ]}
        />

        {selectedTab !== 'annual_projects' && (
          <div style={{ position: 'relative', minWidth: '240px', flex: '0 1 320px' }}>
            <Search size={14} style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              className="studio-input"
              placeholder={
                selectedTab === 'active_projects'
                  ? 'Search active projects...'
                  : selectedTab === 'past_projects'
                  ? 'Search archive...'
                  : 'Search my proposals...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: '2.3rem', paddingTop: '0.44rem', paddingBottom: '0.44rem', fontSize: '0.83rem' }}
            />
          </div>
        )}
      </div>

      {/* Contextual Sub-Filters */}
      {selectedTab !== 'annual_projects' && (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
          {(selectedTab === 'active_projects'
            ? [
                { id: 'all', label: `All (${activeProjects.length})` },
                { id: 'recruiting', label: `Recruiting (${recruitingActiveProjectsCount})` },
                { id: 'has_spots', label: 'Open Spots' },
                { id: 'my_role', label: 'My Role / Applied' },
              ]
            : selectedTab === 'past_projects'
            ? [
                { id: 'all', label: `All Archive (${pastProjects.length})` },
                { id: 'my_role', label: 'Projects I Led / Volunteered' },
              ]
            : [
                { id: 'all', label: `All (${proposals.length})` },
                { id: 'approved', label: `Approved (${proposals.filter((p) => p.status === 'approved' || p.status === 'completed').length})` },
                { id: 'pending', label: `Pending (${proposals.filter((p) => p.status.startsWith('pending_')).length})` },
                { id: 'revisions', label: `Revisions (${proposals.filter((p) => p.status.startsWith('rejected_') || p.status === 'draft').length})` },
              ]
          ).map((f) => {
            const active = filterSubTab === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterSubTab(f.id as any)}
                className={`studio-segmented-btn ${active ? 'active' : ''}`}
                style={{
                  fontSize: '0.75rem',
                  padding: '0.32rem 0.72rem',
                  border: '1px solid var(--border-subtle)',
                  backgroundColor: active ? 'var(--bg-elevated)' : 'var(--bg-well)',
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '4rem' }}>
          <div className="spinner" />
        </div>
      ) : selectedTab === 'my_projects' ? (
        filteredProposals.length === 0 ? (
          proposals.length === 0 ? (
            <EmptyCanvas
              icon={<Calendar size={22} />}
              title="No Project Proposals Yet"
              description="You haven't submitted any project proposals for this semester."
              action={
                !isRestricted && (
                  <button type="button" className="studio-btn-primary" onClick={() => setIsFormOpen(true)}>
                    <Plus size={15} /> Submit First Proposal
                  </button>
                )
              }
            />
          ) : (
            <EmptyCanvas
              icon={<Filter size={22} />}
              title="No Proposals Match Filters"
              description="Try clearing your search query or switching filter tabs."
              action={
                <button
                  type="button"
                  className="studio-btn-secondary"
                  onClick={() => {
                    setSearchQuery('');
                    setFilterSubTab('all');
                  }}
                >
                  Reset Filters
                </button>
              }
            />
          )
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '1.15rem', alignItems: 'stretch' }}>
            {filteredProposals.map((project) => {
              const hasCosts = projectHasMonetaryCosts(project);
              const isCompleted = project.is_completed || project.status === 'completed';
              const isCreator =
                project.creator_id === user?.id ||
                Boolean(user?.email && project.creator_email && project.creator_email.toLowerCase() === user.email.toLowerCase());
              const isCoLeader = Array.isArray(project.co_leader_emails) && project.co_leader_emails.some((e: string) => e.toLowerCase() === user?.email?.toLowerCase());
              const isProjectLeader = isCreator || isCoLeader;
              const canModify = project.status !== 'approved' && project.status !== 'completed' && isProjectLeader;
              const canDelete = project.status !== 'approved' && project.status !== 'completed' && isCreator && !project.is_yearly;
              const visibleComments = getDisplayComments(project.comments, {
                proposal: project,
                isRegularMember: !isStaffOrLeadership,
              });
              const commentCount = visibleComments.length;
              const formatted = formatProposalContent(project);

              return (
                <div
                  key={project.id}
                  className="studio-card studio-card-interactive"
                  style={{
                    padding: '1.35rem',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '0.9rem',
                  }}
                  onClick={() => {
                    setDrawerInitialSection('details');
                    setSelectedProject(project);
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
                      {getStatusBadge(project.status)}
                      {isCoLeader && (
                        <StatusPill tone="neutral">
                          <Users size={11} /> Co-Led
                        </StatusPill>
                      )}
                      {project.is_yearly && (
                        <StatusPill tone="cobalt">
                          <Star size={11} /> Annual
                        </StatusPill>
                      )}
                      {commentCount > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDrawerInitialSection('comments');
                            setSelectedProject(project);
                          }}
                          className="studio-pill neutral"
                          style={{ cursor: 'pointer' }}
                        >
                          <MessageSquare size={11} /> {commentCount}
                        </button>
                      )}
                    </div>

                    <h3 className="font-display" style={{ fontSize: '1.22rem', fontWeight: 700, margin: '0 0 0.45rem', lineHeight: 1.25 }}>
                      {project.project_title}
                    </h3>

                    {formatted.overview && (
                      <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: '0 0 0.75rem', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {formatted.overview}
                      </p>
                    )}

                    <div className="font-mono" style={{ display: 'flex', gap: '0.85rem', fontSize: '0.74rem', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                      <span>Lead: {project.leaders}</span>
                      <span>Supervisor: {project.advisor_name || '—'}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Calendar size={12} /> {project.event_date}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <MapPin size={12} /> {project.location}
                      </span>
                    </div>

                    {(isStaffOrLeadership || project.status.startsWith('rejected_')) && (project.leadership_notes || project.supervisor_notes) && (
                      <div className="studio-well" style={{ marginTop: '0.85rem', padding: '0.7rem 0.85rem', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {project.leadership_notes && (
                          <div style={{ marginBottom: project.supervisor_notes ? 4 : 0 }}>
                            <strong style={{ color: 'var(--text-primary)' }}>Leadership Review:</strong> {project.leadership_notes}
                          </div>
                        )}
                        {project.supervisor_notes && (
                          <div>
                            <strong style={{ color: 'var(--text-primary)' }}>NHS Supervisor Review:</strong> {project.supervisor_notes}
                          </div>
                        )}
                      </div>
                    )}

                    {isCompleted && project.completed_notes && (
                      <div className="studio-well" style={{ marginTop: '0.75rem', padding: '0.65rem 0.85rem', fontSize: '0.78rem', color: 'var(--accent-text)', borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)' }}>
                        <strong>Execution Notes:</strong> {project.completed_notes}
                      </div>
                    )}

                    {isCompleted && hasCosts && (
                      <div className="studio-well" style={{ marginTop: '0.85rem', padding: '0.85rem 0.95rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                          <Receipt size={15} style={{ color: 'var(--accent-text)' }} />
                          <span style={{ fontSize: '0.82rem', fontWeight: 700 }}>Expense Receipt</span>
                        </div>
                        {project.receipt_url ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                              <a
                                href={project.receipt_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="studio-btn-secondary"
                                style={{ fontSize: '0.75rem', padding: '0.32rem 0.65rem', textDecoration: 'none' }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <FileCheck size={13} /> View Receipt <ExternalLink size={11} />
                              </a>
                              {project.receipt_status === 'approved' ? (
                                <StatusPill tone="emerald">Verified</StatusPill>
                              ) : project.receipt_status === 'rejected' ? (
                                <StatusPill tone="rose">Replacement Needed ({project.receipt_notes || 'See notes'})</StatusPill>
                              ) : (
                                <StatusPill tone="amber">Pending Audit</StatusPill>
                              )}
                            </div>

                            {project.receipt_status === 'rejected' && (isProjectLeader || isLeadership) && (
                              <div>
                                <label
                                  className="studio-btn-primary"
                                  style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem', cursor: 'pointer' }}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <Upload size={13} />
                                  {uploadingReceiptId === project.id ? 'Uploading Replacement...' : 'Upload Replacement Receipt'}
                                  <input
                                    type="file"
                                    accept="image/*,application/pdf"
                                    disabled={uploadingReceiptId === project.id}
                                    style={{ display: 'none' }}
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) handleUploadReceipt(project, file);
                                    }}
                                  />
                                </label>
                              </div>
                            )}
                          </div>
                        ) : (
                          <label
                            className="studio-btn-primary"
                            style={{ fontSize: '0.76rem', padding: '0.38rem 0.8rem', cursor: 'pointer', marginTop: 4 }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Upload size={13} />
                            {uploadingReceiptId === project.id ? 'Uploading Receipt...' : 'Upload Receipt (Proof of Purchase)'}
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              disabled={uploadingReceiptId === project.id}
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleUploadReceipt(project, file);
                              }}
                            />
                          </label>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card Action Bar */}
                  <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)' }}>
                    <button
                      type="button"
                      className="studio-btn-secondary"
                      style={{ fontSize: '0.76rem', padding: '0.34rem 0.7rem' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDrawerInitialSection('details');
                        setSelectedProject(project);
                      }}
                    >
                      <Eye size={13} /> Inspect
                    </button>

                    {canModify && (
                      <button
                        type="button"
                        className="studio-btn-primary"
                        style={{ fontSize: '0.76rem', padding: '0.34rem 0.7rem' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingProject(project);
                          setIsFormOpen(true);
                        }}
                      >
                        <Edit3 size={13} /> {project.status === 'draft' ? 'Edit & Submit' : 'Modify'}
                      </button>
                    )}

                    {canDelete ? (
                      <button
                        type="button"
                        className="studio-btn-danger"
                        style={{ fontSize: '0.76rem', padding: '0.34rem 0.65rem' }}
                        onClick={(e) => handleDeleteProposal(project, e)}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    ) : project.is_yearly ? (
                      <StatusPill tone="neutral" title="Mandatory Annual Project">
                        <Lock size={11} /> Mandatory
                      </StatusPill>
                    ) : null}

                    {(isProjectLeader || isLeadership) && project.status === 'approved' && !isCompleted && (
                      <button
                        type="button"
                        className="studio-btn-primary"
                        style={{ fontSize: '0.76rem', padding: '0.34rem 0.72rem', marginLeft: 'auto', backgroundColor: 'var(--sig-emerald)', borderColor: 'transparent' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCompletingProject(project);
                        }}
                      >
                        <Check size={13} /> Mark Done
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : selectedTab === 'active_projects' ? (
        filteredActiveProjects.length === 0 ? (
          activeProjects.length === 0 ? (
            <EmptyCanvas
              icon={<Calendar size={22} />}
              title="No Active Projects Currently Ongoing"
              description={
                isStaffOrLeadership
                  ? 'Active projects appear here after Stage 3 confirmation by the Chapter Administrator.'
                  : 'Active chapter service projects open for service will appear here.'
              }
            />
          ) : (
            <EmptyCanvas
              icon={<Filter size={22} />}
              title="No Active Projects Match Filters"
              description="Try clearing your search or switching sub-filters."
              action={
                <button
                  type="button"
                  className="studio-btn-secondary"
                  onClick={() => {
                    setSearchQuery('');
                    setFilterSubTab('all');
                  }}
                >
                  Reset Filters
                </button>
              }
            />
          )
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '1.15rem', alignItems: 'stretch' }}>
            {filteredActiveProjects.map((project) => {
              const isLeading =
                project.creator_id === user?.id ||
                Boolean(
                  user?.email &&
                    (project.creator_email?.toLowerCase() === user.email.toLowerCase() ||
                      (Array.isArray(project.co_leader_emails) &&
                        project.co_leader_emails.some((e: string) => e.toLowerCase() === user.email?.toLowerCase())))
                );
              const acceptedCount = allVolunteers.filter(
                (v) => v.project_id === project.id && (v.status === 'accepted' || v.status === 'confirmed')
              ).length;
              const myVolRecord = myVolunteers.find((v) => v.project_id === project.id);
              const volConfig = parseVolunteeringConfig(project.comments);
              const isRecruiting = Boolean(volConfig.is_open ?? volConfig.recruitment_open);
              const targetNeeded = project.volunteers_needed || 0;
              const fillPct = targetNeeded > 0 ? Math.min(100, Math.round((acceptedCount / targetNeeded) * 100)) : 0;
              const isFull = targetNeeded > 0 && acceptedCount >= targetNeeded;
              const spotsRemaining = Math.max(0, targetNeeded - acceptedCount);
              const formatted = formatProposalContent(project);

              return (
                <div
                  key={project.id}
                  className="studio-card studio-card-interactive"
                  style={{
                    padding: '1.35rem',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '0.9rem',
                  }}
                  onClick={() => {
                    setDrawerInitialSection('details');
                    setSelectedProject(project);
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
                      <StatusPill tone="emerald" dot>
                        {isStaffOrLeadership ? 'Stage 3 Confirmed' : 'Active'}
                      </StatusPill>
                      {isRecruiting ? (
                        <StatusPill tone="cobalt">
                          <UserPlus size={11} /> Recruiting
                        </StatusPill>
                      ) : (
                        <StatusPill tone="neutral">
                          <Lock size={11} /> Roster Closed
                        </StatusPill>
                      )}
                      {isLeading && <StatusPill tone="amber">Leading</StatusPill>}
                      {myVolRecord &&
                        (myVolRecord.attended || myVolRecord.status === 'confirmed' ? (
                          <StatusPill tone="emerald">
                            <CheckCircle2 size={11} /> Volunteered (+1)
                          </StatusPill>
                        ) : myVolRecord.status === 'accepted' ? (
                          <StatusPill tone="cobalt">
                            <UserCheck size={11} /> Accepted Volunteer
                          </StatusPill>
                        ) : myVolRecord.status === 'declined' ? (
                          <StatusPill tone="rose">Declined</StatusPill>
                        ) : (
                          <StatusPill tone="amber">
                            <Clock size={11} /> Pending
                          </StatusPill>
                        ))}
                    </div>

                    <h3 className="font-display" style={{ fontSize: '1.22rem', fontWeight: 700, margin: '0 0 0.45rem' }}>
                      {project.project_title}
                    </h3>

                    <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: '0 0 0.8rem', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {formatted.overview}
                    </p>

                    <div className="studio-well" style={{ padding: '0.7rem 0.85rem', marginBottom: '0.8rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', marginBottom: 6 }}>
                        <span style={{ fontWeight: 600 }}>
                          Volunteer Capacity: <span className="font-mono tabular-nums">{acceptedCount}/{targetNeeded}</span>
                        </span>
                        <span className="font-mono tabular-nums" style={{ color: isFull ? 'var(--sig-amber-text)' : 'var(--sig-emerald-text)', fontWeight: 600 }}>
                          {isFull ? 'Full' : `${spotsRemaining} open`}
                        </span>
                      </div>
                      <div style={{ height: 5, borderRadius: '9999px', backgroundColor: 'var(--border-subtle)', overflow: 'hidden' }}>
                        <div style={{ width: `${fillPct}%`, height: '100%', backgroundColor: isFull ? 'var(--sig-amber)' : 'var(--sig-emerald)', transition: 'width 0.3s ease' }} />
                      </div>
                    </div>

                    <div className="font-mono" style={{ display: 'flex', gap: '0.85rem', fontSize: '0.73rem', color: 'var(--text-muted)', flexWrap: 'wrap', alignItems: 'center' }}>
                      <span>Lead: {project.leaders}</span>
                      <span>Supervisor: {project.advisor_name || '—'}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Calendar size={12} /> {project.event_date}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <MapPin size={12} /> {project.location}
                      </span>
                      {volConfig.questionnaire_url && (
                        <a
                          href={volConfig.questionnaire_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          style={{ color: 'var(--accent-text)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3, fontWeight: 600 }}
                        >
                          <FileSpreadsheet size={12} /> Form <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)' }}>
                    {!isLeading && !myVolRecord && isRecruiting && (
                      <button
                        type="button"
                        className="studio-btn-primary"
                        style={{ fontSize: '0.76rem', padding: '0.38rem 0.78rem' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedProject(project);
                        }}
                      >
                        <UserPlus size={13} /> Volunteer
                      </button>
                    )}

                    {(isLeading || isLeadership) && project.status === 'approved' && !project.is_completed && (
                      <button
                        type="button"
                        className="studio-btn-primary"
                        style={{ fontSize: '0.76rem', padding: '0.38rem 0.78rem', backgroundColor: 'var(--sig-emerald)', borderColor: 'transparent' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setCompletingProject(project);
                        }}
                      >
                        <Check size={13} /> Mark Complete
                      </button>
                    )}

                    <button
                      type="button"
                      className="studio-btn-secondary"
                      style={{ fontSize: '0.76rem', padding: '0.38rem 0.78rem', marginLeft: 'auto' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedProject(project);
                      }}
                    >
                      <Eye size={13} /> Details
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : selectedTab === 'past_projects' ? (
        filteredPastProjects.length === 0 ? (
          pastProjects.length === 0 ? (
            <EmptyCanvas
              icon={<Archive size={22} />}
              title="No Concluded Projects Yet"
              description="Completed chapter projects and confirmed volunteer participation logs will appear here."
            />
          ) : (
            <EmptyCanvas
              icon={<Filter size={22} />}
              title="No Archive Entries Match Filters"
              description="Try resetting your search query or filter pills."
              action={
                <button
                  type="button"
                  className="studio-btn-secondary"
                  onClick={() => {
                    setSearchQuery('');
                    setFilterSubTab('all');
                  }}
                >
                  Reset Filters
                </button>
              }
            />
          )
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {filteredPastProjects.map((project) => {
              const isLeading =
                project.creator_id === user?.id ||
                Boolean(
                  user?.email &&
                    (project.creator_email?.toLowerCase() === user.email.toLowerCase() ||
                      (Array.isArray(project.co_leader_emails) &&
                        project.co_leader_emails.some((e: string) => e.toLowerCase() === user.email?.toLowerCase())))
                );
              const confirmedCount = allVolunteers.filter((v) => v.project_id === project.id && (v.attended === true || v.status === 'confirmed')).length;
              const myVolRecord = myVolunteers.find((v) => v.project_id === project.id);
              const proposalDate = project.created_at ? new Date(project.created_at).toLocaleDateString() : '—';
              const eventDate = project.event_date || '—';
              const concludedDate = project.completed_at ? new Date(project.completed_at).toLocaleDateString() : '—';
              const formatted = formatProposalContent(project);

              return (
                <div
                  key={project.id}
                  className="studio-card studio-card-interactive"
                  style={{ padding: '1.35rem', cursor: 'pointer' }}
                  onClick={() => {
                    setDrawerInitialSection('details');
                    setSelectedProject(project);
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                    <div style={{ flex: 1, minWidth: 260 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.45rem' }}>
                        <StatusPill tone="cobalt">
                          <Archive size={11} /> Archived
                        </StatusPill>
                        {isLeading && <StatusPill tone="amber">Led Project</StatusPill>}
                        {myVolRecord &&
                          (myVolRecord.attended || myVolRecord.status === 'confirmed' ? (
                            <StatusPill tone="emerald">
                              <CheckCircle2 size={11} /> Volunteered (+1)
                            </StatusPill>
                          ) : (
                            <StatusPill tone="neutral">Participated</StatusPill>
                          ))}
                      </div>

                      <h3 className="font-display" style={{ fontSize: '1.22rem', fontWeight: 700, margin: '0 0 0.4rem' }}>
                        {project.project_title}
                      </h3>

                      <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: '0 0 0.75rem', lineHeight: 1.55 }}>
                        {formatted.overview}
                      </p>

                      {project.completed_notes && (
                        <div className="studio-well" style={{ padding: '0.6rem 0.85rem', fontSize: '0.78rem', color: 'var(--accent-text)', marginBottom: '0.75rem' }}>
                          <strong>Execution Summary:</strong> &ldquo;{project.completed_notes}&rdquo;
                        </div>
                      )}

                      <div className="studio-well" style={{ padding: '0.7rem 0.9rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.65rem', marginBottom: '0.65rem' }}>
                        <div>
                          <div className="studio-label" style={{ fontSize: '0.63rem' }}>Proposed</div>
                          <div className="font-mono tabular-nums" style={{ fontSize: '0.8rem', fontWeight: 600 }}>{proposalDate}</div>
                        </div>
                        <div>
                          <div className="studio-label" style={{ fontSize: '0.63rem' }}>Event Date</div>
                          <div className="font-mono tabular-nums" style={{ fontSize: '0.8rem', fontWeight: 600 }}>{eventDate}</div>
                        </div>
                        <div>
                          <div className="studio-label" style={{ fontSize: '0.63rem' }}>Concluded</div>
                          <div className="font-mono tabular-nums" style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--accent-text)' }}>{concludedDate}</div>
                        </div>
                        <div>
                          <div className="studio-label" style={{ fontSize: '0.63rem' }}>Volunteers</div>
                          <div className="font-mono tabular-nums" style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--sig-emerald-text)' }}>{confirmedCount} credited</div>
                        </div>
                      </div>

                      <div className="font-mono" style={{ display: 'flex', gap: '1rem', fontSize: '0.74rem', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                        <span>Lead: {project.leaders}</span>
                        <span>Supervisor: {project.advisor_name || '—'}</span>
                        <span>Location: {project.location}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="studio-btn-secondary"
                      style={{ fontSize: '0.78rem', padding: '0.4rem 0.85rem' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedProject(project);
                      }}
                    >
                      <Eye size={13} /> Inspect
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : showAnnualTab && selectedTab === 'annual_projects' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
          <div className="studio-card" style={{ padding: '1.35rem', borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Star size={17} style={{ color: 'var(--accent-text)' }} />
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>
                Annual Projects {targetAnnualYear}
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Rank your top 3 preferences for {targetAnnualYear}. Annual projects are exempt from your semester project cap and assigned for Semester 1 ({targetAnnualYear}).
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '1.25rem', alignItems: 'start' }}>
            <div>
              <h3 className="font-display" style={{ fontSize: '1.1rem', fontWeight: 700, margin: '0 0 0.75rem' }}>
                Offerings ({annualProjects.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {annualProjects.map((p) => {
                  const isAssigned = myAnnualApp?.status === 'assigned' && myAnnualApp?.assigned_project_id === p.id;
                  return (
                    <div
                      key={p.id}
                      className="studio-card"
                      style={{
                        padding: '1rem 1.15rem',
                        backgroundColor: isAssigned ? 'var(--sig-emerald-bg)' : undefined,
                        borderColor: isAssigned ? 'var(--sig-emerald-border)' : undefined,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', marginBottom: 4 }}>
                        <span style={{ fontWeight: 700, fontSize: '0.94rem' }}>{p.title}</span>
                        {isAssigned && <StatusPill tone="emerald">You Lead This</StatusPill>}
                      </div>
                      <p style={{ margin: 0, fontSize: '0.81rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                        {p.description || 'Official annual project initiative proposed by CAS NHS leadership.'}
                      </p>
                    </div>
                  );
                })}
                {annualProjects.length === 0 && (
                  <EmptyCanvas icon={<Star size={20} />} title="No Annual Projects Yet" description="Leadership hasn't published annual project offerings yet." />
                )}
              </div>
            </div>

            <div>
              <h3 className="font-display" style={{ fontSize: '1.1rem', fontWeight: 700, margin: '0 0 0.75rem' }}>
                {myAnnualApp && !isEditingAnnualApp ? 'Your Submitted Application' : 'Submit Preferences'}
              </h3>

              {myAnnualApp && !isEditingAnnualApp ? (
                <div className="studio-card" style={{ padding: '1.35rem' }}>
                  <div style={{ marginBottom: '1rem' }}>
                    {myAnnualApp.status === 'assigned' ? (
                      <div style={{ padding: '1rem', borderRadius: '12px', backgroundColor: 'var(--sig-emerald-bg)', border: '1px solid var(--sig-emerald-border)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--sig-emerald-text)', fontWeight: 700 }}>
                          <CheckCircle2 size={17} /> Selected: {annualProjects.find((p) => p.id === myAnnualApp.assigned_project_id)?.title || 'Annual Project'}
                        </div>
                        <p style={{ margin: '0.35rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                          Assigned for Semester 1 ({targetAnnualYear}) and ready in Opportunities &amp; Projects.
                        </p>
                      </div>
                    ) : myAnnualApp.status === 'declined' ? (
                      <div style={{ padding: '1rem', borderRadius: '12px', backgroundColor: 'var(--sig-rose-bg)', border: '1px solid var(--sig-rose-border)', color: 'var(--sig-rose-text)', fontSize: '0.84rem' }}>
                        <strong>Not Selected This Cycle.</strong> {myAnnualApp.leadership_notes}
                      </div>
                    ) : (
                      <div className="studio-well" style={{ padding: '0.9rem 1rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                        <strong style={{ color: 'var(--text-primary)' }}>Under Leadership Review</strong> — choices #1, #2, #3 logged.
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginBottom: '1rem' }}>
                    {[
                      { label: '1st Choice', val: annualProjects.find((p) => p.id === myAnnualApp.pick_1)?.title || myAnnualApp.pick_1 || '—' },
                      { label: '2nd Choice', val: annualProjects.find((p) => p.id === myAnnualApp.pick_2)?.title || myAnnualApp.pick_2 || '—' },
                      { label: '3rd Choice', val: annualProjects.find((p) => p.id === myAnnualApp.pick_3)?.title || myAnnualApp.pick_3 || '—' },
                    ].map((row) => (
                      <div key={row.label} className="studio-well" style={{ padding: '0.7rem 0.9rem', display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
                        <span className="studio-label">{row.label}</span>
                        <span style={{ fontWeight: 600, fontSize: '0.86rem' }}>{row.val}</span>
                      </div>
                    ))}
                    <div className="studio-well" style={{ padding: '0.85rem 0.9rem' }}>
                      <div className="studio-label" style={{ marginBottom: 4 }}>Statement</div>
                      <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>{myAnnualApp.essay}</p>
                    </div>
                  </div>

                  {myAnnualApp.status === 'pending' && (
                    <div style={{ textAlign: 'right' }}>
                      <button type="button" className="studio-btn-secondary" onClick={() => setIsEditingAnnualApp(true)}>
                        Edit Application
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="studio-card" style={{ padding: '1.35rem' }}>
                  <form onSubmit={handleSubmitAnnualApp} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    {[
                      { label: '1st Choice Annual Project *', val: pick1, set: setPick1, req: true, opt1: pick2, opt2: pick3 },
                      { label: '2nd Choice Annual Project (Optional)', val: pick2, set: setPick2, req: false, opt1: pick1, opt2: pick3 },
                      { label: '3rd Choice Annual Project (Optional)', val: pick3, set: setPick3, req: false, opt1: pick1, opt2: pick2 },
                    ].map((field) => (
                      <div key={field.label}>
                        <label className="studio-label" style={{ display: 'block', marginBottom: 6 }}>{field.label}</label>
                        <select required={field.req} value={field.val} onChange={(e) => field.set(e.target.value)} className="studio-input">
                          <option value="">Select a project...</option>
                          {annualProjects.map((p) => (
                            <option key={p.id} value={p.id} disabled={p.id === field.opt1 || p.id === field.opt2}>
                              {p.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}

                    <div>
                      <label className="studio-label" style={{ display: 'block', marginBottom: 6 }}>
                        Why do you deserve to lead your selected projects? *
                      </label>
                      <textarea
                        required
                        rows={4}
                        className="studio-input"
                        placeholder="Highlight participation, organization, and commitment..."
                        value={annualEssay}
                        onChange={(e) => setAnnualEssay(e.target.value)}
                      />
                      <div className="font-mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>
                        {annualEssay.trim().length} characters
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                      {isEditingAnnualApp && (
                        <button type="button" className="studio-btn-secondary" onClick={() => setIsEditingAnnualApp(false)}>
                          Cancel
                        </button>
                      )}
                      <button type="submit" className="studio-btn-primary" disabled={submittingAnnual}>
                        <Send size={14} /> {submittingAnnual ? 'Submitting...' : isEditingAnnualApp ? 'Save Changes' : 'Submit Application'}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Project Details Focus Sheet */}
      {selectedProject && (
        <ErrorBoundary
          fallbackTitle="Unable to Display Project Details"
          fallbackMessage="An error occurred while loading this project's details. Your data is secure."
          onReset={() => setSelectedProject(null)}
        >
          <ProjectDetailsDrawer
            project={selectedProject}
            initialSection={drawerInitialSection}
            onClose={() => setSelectedProject(null)}
            onEdit={(proj) => {
              setEditingProject(proj);
              setIsFormOpen(true);
            }}
            onDeleted={() => {
              setSelectedProject(null);
              loadData();
            }}
            onUpdated={async () => {
              await loadData();
              if (selectedProject) {
                const { data } = await supabase.from('project_proposals').select('*').eq('id', selectedProject.id).maybeSingle();
                if (data) setSelectedProject(data as ProjectProposal);
              }
            }}
          />
        </ErrorBoundary>
      )}

      {/* Proposal Composer Modal */}
      <ProjectProposalForm
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingProject(null);
          loadData();
        }}
        activeSemester={activeSemester}
        currentMemberProjectCount={currentSemesterCount}
        initialData={editingProject}
        onSubmitted={() => {
          loadData();
          setEditingProject(null);
        }}
      />

      {/* Complete Project Modal */}
      {completingProject && (
        <div className="studio-modal-backdrop" onClick={() => setCompletingProject(null)}>
          <div className="studio-modal" style={{ maxWidth: '480px', padding: '1.75rem' }} onClick={(e) => e.stopPropagation()}>
            <h2 className="font-display" style={{ margin: '0 0 0.35rem', fontSize: '1.35rem', fontWeight: 700 }}>
              Conclude Service Project
            </h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: '0 0 1.15rem', lineHeight: 1.5 }}>
              Mark <strong>{completingProject.project_title}</strong> as completed. If this project incurred expenses, you can submit proof of purchase right afterward.
            </p>

            <div style={{ marginBottom: '1.15rem' }}>
              <label className="studio-label" style={{ display: 'block', marginBottom: 6 }}>
                Execution &amp; Outcome Summary
              </label>
              <textarea
                rows={3}
                className="studio-input"
                placeholder="Brief summary of attendance and outcomes..."
                value={completeNotes}
                onChange={(e) => setCompleteNotes(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
              <button type="button" className="studio-btn-secondary" onClick={() => setCompletingProject(null)}>
                Cancel
              </button>
              <button type="button" className="studio-btn-primary" onClick={handleMarkCompleted}>
                <Check size={14} /> Confirm Completion
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
