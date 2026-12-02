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
      const { error } = await supabase
        .from('project_proposals')
        .update({
          status: 'completed',
          is_completed: true,
          completed_notes: completeNotes.trim() || 'Project successfully executed.',
          completed_at: new Date().toISOString(),
        })
        .eq('id', completingProject.id);

      if (error) throw error;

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
          <span className="status-pill" style={{ backgroundColor: '#F1F5F9', color: '#475569', border: '1px solid #CBD5E1' }}>
            <FileText size={12} /> Draft (Unsubmitted)
          </span>
        );
      case 'pending_leadership':
        return (
          <span className="status-pill" style={{ backgroundColor: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A' }}>
            <Clock size={12} /> {isStaffOrLeadership ? 'Stage 1: Pending Leadership Review' : 'Under Review'}
          </span>
        );
      case 'pending_supervisor':
        return (
          <span className="status-pill" style={{ backgroundColor: '#EFF6FF', color: '#1E3A8A', border: '1px solid #BFDBFE' }}>
            <Clock size={12} /> {isStaffOrLeadership ? 'Stage 2: Pending NHS Supervisor Review' : 'Under Review'}
          </span>
        );
      case 'pending_administrator':
        return (
          <span className="status-pill" style={{ backgroundColor: '#EEF2FF', color: '#4338CA', border: '1px solid #C7D2FE' }}>
            <Clock size={12} /> {isStaffOrLeadership ? 'Stage 3: Pending Administrator Review' : 'Under Review'}
          </span>
        );
      case 'approved':
        return (
          <span className="status-pill eligible">
            <CheckCircle2 size={12} /> {isStaffOrLeadership ? 'Fully Approved' : 'Active Project'}
          </span>
        );
      case 'completed':
        return (
          <span className="status-pill" style={{ backgroundColor: '#F3E8FF', color: '#6B21A8', border: '1px solid #E9D5FF' }}>
            <Award size={12} /> Project Completed
          </span>
        );
      case 'rejected_leadership':
        return (
          <span className="status-pill ineligible">
            <XCircle size={12} /> {isStaffOrLeadership ? 'Rejected by Leadership' : 'Revision Needed'}
          </span>
        );
      case 'rejected_supervisor':
        return (
          <span className="status-pill ineligible">
            <XCircle size={12} /> {isStaffOrLeadership ? 'Rejected by Supervisor' : 'Revision Needed'}
          </span>
        );
      case 'rejected_administrator':
        return (
          <span className="status-pill ineligible">
            <XCircle size={12} /> {isStaffOrLeadership ? 'Rejected by Administrator' : 'Revision Needed'}
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '1.5rem 0 3rem' }}>
      
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '2rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ fontSize: '0.78rem', color: 'var(--color-oxford)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.35rem' }}>
            Chapter Initiatives & Service
          </div>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2.4rem', color: 'var(--color-navy)', margin: 0 }}>
            Project Proposal Hub
          </h1>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.92rem', marginTop: '0.35rem' }}>
            Submit, track, and complete official National Honor Society service projects.
          </p>
        </div>

        {!isRestricted && (
          <button
            className="btn-primary"
            disabled={currentSemesterCount >= 2}
            title={currentSemesterCount >= 2 ? 'Semester project limit reached (max 2)' : undefined}
            onClick={() => setIsFormOpen(true)}
          >
            <Plus size={16} /> Submit New Proposal
          </button>
        )}
      </div>

      {/* Pending Co-Leadership Invitations */}
      {pendingInvites.length > 0 && (
        <div
          style={{
            backgroundColor: '#EFF6FF',
            border: '2px solid #93C5FD',
            padding: '1.25rem 1.5rem',
            marginBottom: '1.75rem',
            boxShadow: '0 4px 12px rgba(30, 58, 138, 0.06)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.4rem' }}>
            <Users size={18} color="var(--color-oxford)" />
            <span style={{ fontWeight: 700, color: 'var(--color-oxford)', fontSize: '1rem' }}>
              Pending Co-Leadership Invitation{pendingInvites.length > 1 ? 's' : ''} ({pendingInvites.length})
            </span>
          </div>
          <p style={{ fontSize: '0.86rem', color: '#1E3A8A', margin: '0 0 1rem', lineHeight: '1.5' }}>
            You have been invited by a chapter member to co-lead their service project. Accepting grants you official shared leadership attribution for this semester.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {pendingInvites.map((invite) => (
              <div
                key={invite.id}
                style={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #BFDBFE',
                  padding: '0.85rem 1.25rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: 'var(--color-navy)', fontSize: '0.95rem' }}>
                    {invite.project?.project_title || 'Shared Service Project'}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                    Invited by: <strong>{invite.inviter_name || invite.inviter_email || 'Member'}</strong>
                    {invite.project?.event_date && ` • Event Date: ${invite.project.event_date}`}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ fontSize: '0.78rem', padding: '0.4rem 0.85rem' }}
                    onClick={() => handleAcceptInvite(invite.id)}
                  >
                    <CheckCircle2 size={13} /> Accept Co-Leadership
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ fontSize: '0.78rem', padding: '0.4rem 0.85rem', color: 'var(--color-terracotta)', borderColor: '#FECACA' }}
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

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--color-border)', marginBottom: '1.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          className={`filter-chip ${selectedTab === 'my_projects' ? 'active' : ''}`}
          style={{ padding: '0.6rem 1.15rem', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          onClick={() => setSelectedTab('my_projects')}
        >
          <span>My Proposals & Led Projects</span>
          <span style={{
            fontSize: '0.72rem',
            padding: '0.1rem 0.45rem',
            borderRadius: '10px',
            backgroundColor: selectedTab === 'my_projects' ? '#FFFFFF' : '#E2E8F0',
            color: selectedTab === 'my_projects' ? 'var(--color-navy)' : '#475569',
            fontWeight: 700
          }}>
            {proposals.length}
          </span>
        </button>

        <button
          type="button"
          className={`filter-chip ${selectedTab === 'active_projects' ? 'active' : ''}`}
          style={{ padding: '0.6rem 1.15rem', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          onClick={() => setSelectedTab('active_projects')}
        >
          <span>Active Projects</span>
          <span style={{
            fontSize: '0.72rem',
            padding: '0.1rem 0.45rem',
            borderRadius: '10px',
            backgroundColor: selectedTab === 'active_projects' ? '#FFFFFF' : '#DCFCE7',
            color: selectedTab === 'active_projects' ? '#166534' : '#15803D',
            fontWeight: 700
          }}>
            {activeProjects.length}
          </span>
          {recruitingActiveProjectsCount > 0 && (
            <span style={{
              fontSize: '0.68rem',
              padding: '0.12rem 0.45rem',
              borderRadius: '10px',
              backgroundColor: '#16A34A',
              color: '#FFFFFF',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }} title={`${recruitingActiveProjectsCount} projects recruiting volunteers now`}>
              <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: '#FFFFFF' }} /> Recruiting
            </span>
          )}
        </button>

        <button
          type="button"
          className={`filter-chip ${selectedTab === 'past_projects' ? 'active' : ''}`}
          style={{ padding: '0.6rem 1.15rem', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          onClick={() => setSelectedTab('past_projects')}
        >
          <span>Past Projects</span>
          <span style={{
            fontSize: '0.72rem',
            padding: '0.1rem 0.45rem',
            borderRadius: '10px',
            backgroundColor: selectedTab === 'past_projects' ? '#FFFFFF' : '#EDE9FE',
            color: selectedTab === 'past_projects' ? '#5B21B6' : '#6D28D9',
            fontWeight: 700
          }}>
            {pastProjects.length}
          </span>
        </button>

        {showAnnualTab && (
          <button
            type="button"
            className={`filter-chip ${selectedTab === 'annual_projects' ? 'active' : ''}`}
            style={{
              padding: '0.6rem 1.15rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: selectedTab === 'annual_projects' ? '#475569' : '#F1F5F9',
              borderColor: selectedTab === 'annual_projects' ? '#334155' : '#CBD5E1',
              color: selectedTab === 'annual_projects' ? '#FFFFFF' : '#334155',
              fontWeight: 600,
            }}
            onClick={() => {
              setSelectedTab('annual_projects');
              setIsEditingAnnualApp(false);
            }}
          >
            <Star size={14} color={selectedTab === 'annual_projects' ? '#E2E8F0' : '#64748B'} />
            Annual Projects ({annualProjects.length})
            {myAnnualApp && (
              <span
                style={{
                  fontSize: '0.68rem',
                  padding: '0.1rem 0.45rem',
                  backgroundColor: selectedTab === 'annual_projects' ? 'rgba(255,255,255,0.2)' : '#E2E8F0',
                  color: selectedTab === 'annual_projects' ? '#FFFFFF' : '#475569',
                  borderRadius: '10px',
                  fontWeight: 700,
                }}
              >
                {myAnnualApp.status === 'assigned' ? 'Assigned' : 'Applied'}
              </span>
            )}
          </button>
        )}
      </div>

      {/* Quick Search & Sub-Filter Bar (for QoL) */}
      {selectedTab !== 'annual_projects' && (
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <div style={{ position: 'relative', flex: '1', minWidth: '220px', maxWidth: '380px' }}>
            <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }} />
            <input
              type="text"
              placeholder={
                selectedTab === 'active_projects'
                  ? 'Search active projects by title, leader, location...'
                  : selectedTab === 'past_projects'
                  ? 'Search archived projects...'
                  : 'Search proposals by title, leader...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '0.45rem 0.75rem 0.45rem 2.2rem',
                fontSize: '0.82rem',
                border: '1px solid var(--color-border)',
                borderRadius: '4px',
                backgroundColor: '#FFFFFF',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{ position: 'absolute', right: '0.6rem', top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', cursor: 'pointer', color: '#94A3B8', fontSize: '0.9rem' }}
                title="Clear search"
              >
                ×
              </button>
            )}
          </div>

          {/* Quick Contextual Filter Chips */}
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {selectedTab === 'active_projects' ? (
              <>
                <button
                  type="button"
                  className={`filter-chip ${filterSubTab === 'all' ? 'active' : ''}`}
                  style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem' }}
                  onClick={() => setFilterSubTab('all')}
                >
                  All ({activeProjects.length})
                </button>
                <button
                  type="button"
                  className={`filter-chip ${filterSubTab === 'recruiting' ? 'active' : ''}`}
                  style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem' }}
                  onClick={() => setFilterSubTab('recruiting')}
                >
                  Recruiting ({recruitingActiveProjectsCount})
                </button>
                <button
                  type="button"
                  className={`filter-chip ${filterSubTab === 'has_spots' ? 'active' : ''}`}
                  style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem' }}
                  onClick={() => setFilterSubTab('has_spots')}
                >
                  Has Open Spots
                </button>
                <button
                  type="button"
                  className={`filter-chip ${filterSubTab === 'my_role' ? 'active' : ''}`}
                  style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem' }}
                  onClick={() => setFilterSubTab('my_role')}
                >
                  My Role / Applied
                </button>
              </>
            ) : selectedTab === 'past_projects' ? (
              <>
                <button
                  type="button"
                  className={`filter-chip ${filterSubTab === 'all' ? 'active' : ''}`}
                  style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem' }}
                  onClick={() => setFilterSubTab('all')}
                >
                  All Past ({pastProjects.length})
                </button>
                <button
                  type="button"
                  className={`filter-chip ${filterSubTab === 'my_role' ? 'active' : ''}`}
                  style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem' }}
                  onClick={() => setFilterSubTab('my_role')}
                >
                  Projects I Led / Volunteered
                </button>
              </>
            ) : selectedTab === 'my_projects' ? (
              <>
                <button
                  type="button"
                  className={`filter-chip ${filterSubTab === 'all' ? 'active' : ''}`}
                  style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem' }}
                  onClick={() => setFilterSubTab('all')}
                >
                  All ({proposals.length})
                </button>
                <button
                  type="button"
                  className={`filter-chip ${filterSubTab === 'approved' ? 'active' : ''}`}
                  style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem' }}
                  onClick={() => setFilterSubTab('approved')}
                >
                  Approved ({proposals.filter(p => p.status === 'approved' || p.status === 'completed').length})
                </button>
                <button
                  type="button"
                  className={`filter-chip ${filterSubTab === 'pending' ? 'active' : ''}`}
                  style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem' }}
                  onClick={() => setFilterSubTab('pending')}
                >
                  Pending Review ({proposals.filter(p => p.status.startsWith('pending_')).length})
                </button>
                <button
                  type="button"
                  className={`filter-chip ${filterSubTab === 'revisions' ? 'active' : ''}`}
                  style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem' }}
                  onClick={() => setFilterSubTab('revisions')}
                >
                  Revisions Needed ({proposals.filter(p => p.status.startsWith('rejected_') || p.status === 'draft').length})
                </button>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--color-text-muted)' }}>
          Loading project proposals...
        </div>
      ) : selectedTab === 'my_projects' ? (
        filteredProposals.length === 0 ? (
          proposals.length === 0 ? (
            <div className="sharp-card" style={{ padding: '3rem', textAlign: 'center' }}>
              <Calendar size={36} color="var(--color-text-muted)" style={{ margin: '0 auto 1rem' }} />
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: 'var(--color-navy)', margin: '0 0 0.5rem' }}>
                No Project Proposals Yet
              </h3>
              <p style={{ fontSize: '0.88rem', color: 'var(--color-text-muted)', maxWidth: '440px', margin: '0 auto 1.5rem' }}>
                You haven't submitted any project proposals for this semester. Click below to start an official proposal.
              </p>
              {!isRestricted && (
                <button className="btn-primary" onClick={() => setIsFormOpen(true)}>
                  <Plus size={16} /> Submit First Proposal
                </button>
              )}
            </div>
          ) : (
            <div className="sharp-card" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
              <Filter size={32} color="#94A3B8" style={{ margin: '0 auto 0.75rem' }} />
              <h4 style={{ color: 'var(--color-navy)', margin: '0 0 0.35rem' }}>No Proposals Match Your Search or Filter</h4>
              <p style={{ fontSize: '0.82rem', margin: '0 0 1rem' }}>Try clearing the search query or changing your filter selection.</p>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
                onClick={() => {
                  setSearchQuery('');
                  setFilterSubTab('all');
                }}
              >
                Reset Filters
              </button>
            </div>
          )
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '1.5rem', alignItems: 'stretch' }}>
            {filteredProposals.map((project) => {
              const hasCosts = projectHasMonetaryCosts(project);
              const isCompleted = project.is_completed || project.status === 'completed';
              const isCreator = project.creator_id === user?.id;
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
                  className="sharp-card"
                  style={{
                    padding: '1.5rem',
                    cursor: 'pointer',
                    position: 'relative',
                    transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                  onClick={() => {
                    setDrawerInitialSection('details');
                    setSelectedProject(project);
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                          <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.4rem', color: 'var(--color-navy)', margin: 0 }}>
                            {project.project_title}
                          </h3>
                          {getStatusBadge(project.status)}
                          {isCoLeader && (
                            <span
                              className="status-pill"
                              style={{
                                backgroundColor: '#EDE9FE',
                                color: '#6D28D9',
                                border: '1px solid #DDD6FE',
                                fontSize: '0.7rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              title="You are an official co-leader on this project"
                            >
                              <Users size={11} /> Co-Led Project
                            </span>
                          )}
                          {project.is_yearly && (
                            <span
                              className="status-pill"
                              style={{
                                backgroundColor: '#FEF3C7',
                                color: '#92400E',
                                border: '1px solid #FDE68A',
                                fontSize: '0.7rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                              }}
                              title="Assigned Annual Project — Exempt from semester limits"
                            >
                              <Star size={11} /> Annual Project
                            </span>
                          )}
                          {commentCount > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDrawerInitialSection('comments');
                                setSelectedProject(project);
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
                                transition: 'background-color 0.15s ease, border-color 0.15s ease',
                              }}
                              title={`View ${commentCount} revision comment${commentCount > 1 ? 's' : ''} (Click to open feedback)`}
                            >
                              <MessageSquare size={12} /> {commentCount}
                            </button>
                          )}
                        </div>
                        {formatted.overview && (
                          <p style={{ fontSize: '0.84rem', color: 'var(--color-text-secondary)', margin: '0.4rem 0 0.65rem', lineHeight: '1.5', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                            {formatted.overview}
                          </p>
                        )}
                        <div style={{ display: 'flex', gap: '1.25rem', fontSize: '0.8rem', color: 'var(--color-text-muted)', flexWrap: 'wrap' }}>
                          <span><strong>Leaders:</strong> {project.leaders}</span>
                          <span><strong>Project Supervisor:</strong> {project.advisor_name || '—'}</span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <Calendar size={13} /> {project.event_date}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <MapPin size={13} /> {project.location}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <Users size={13} /> {project.volunteers_needed} volunteers needed
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Feedback notes from leadership or supervisor (only shown to staff/leadership or when rejected for revision) */}
                    {(isStaffOrLeadership || project.status.startsWith('rejected_')) && (project.leadership_notes || project.supervisor_notes) && (
                      <div style={{ marginTop: '1rem', padding: '0.75rem 1rem', backgroundColor: '#F8FAFC', border: '1px solid var(--color-border)', fontSize: '0.8rem' }}>
                        {project.leadership_notes && (
                          <div style={{ marginBottom: project.supervisor_notes ? '0.35rem' : 0 }}>
                            <strong>Leadership Review:</strong> {project.leadership_notes}
                          </div>
                        )}
                        {project.supervisor_notes && (
                          <div>
                            <strong>Advisor / Supervisor Review:</strong> {project.supervisor_notes}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Completion notes */}
                    {isCompleted && project.completed_notes && (
                      <div style={{ marginTop: '0.75rem', padding: '0.5rem 0.75rem', backgroundColor: '#F3E8FF', border: '1px solid #E9D5FF', fontSize: '0.78rem', color: '#6B21A8' }}>
                        <strong>Execution Notes:</strong> {project.completed_notes}
                      </div>
                    )}

                    {/* PROOF OF PURCHASE (RECEIPT) SECTION FOR COMPLETED PROJECTS WITH MONETARY COSTS */}
                    {isCompleted && hasCosts && (
                      <div style={{ marginTop: '1rem', padding: '1rem 1.25rem', backgroundColor: '#F8FAFC', border: '1px solid var(--color-border)', borderRadius: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                          <Receipt size={16} color="var(--color-gold-text)" />
                          <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--color-navy)' }}>
                            Proof of Purchase (Expense Reimbursement Receipt)
                          </span>
                        </div>
                        <p style={{ fontSize: '0.78rem', color: 'var(--color-text-secondary)', margin: '0 0 0.75rem' }}>
                          This project listed financial expenses. Upload an itemized receipt image or PDF for Chapter Leadership reimbursement review.
                        </p>

                        {project.receipt_url ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                            <a
                              href={project.receipt_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-secondary"
                              style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <FileCheck size={14} /> View Uploaded Receipt <ExternalLink size={12} />
                            </a>

                            {project.receipt_status === 'approved' ? (
                              <span className="status-pill eligible" style={{ fontSize: '0.72rem' }}>
                                <CheckCircle2 size={12} /> Receipt Verified & Approved
                              </span>
                            ) : project.receipt_status === 'rejected' ? (
                              <span className="status-pill ineligible" style={{ fontSize: '0.72rem' }}>
                                <XCircle size={12} /> Resubmission Requested ({project.receipt_notes || 'See leadership'})
                              </span>
                            ) : (
                              <span className="status-pill" style={{ backgroundColor: '#EFF6FF', color: '#1E3A8A', fontSize: '0.72rem' }}>
                                <Clock size={12} /> Pending Leadership Audit
                              </span>
                            )}
                          </div>
                        ) : (
                          <div>
                            <label
                              className="btn-primary"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', padding: '0.4rem 0.85rem', cursor: 'pointer' }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Upload size={14} />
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
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Interactive Card Action Bar */}
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '1.25rem', paddingTop: '0.85rem', borderTop: '1px solid var(--color-border)' }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: '0.76rem', padding: '0.3rem 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDrawerInitialSection('details');
                        setSelectedProject(project);
                      }}
                    >
                      <Eye size={13} /> View Details
                    </button>

                    {canModify && (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ fontSize: '0.76rem', padding: '0.3rem 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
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
                        className="btn-inspect"
                        style={{ fontSize: '0.76rem', padding: '0.3rem 0.65rem', color: 'var(--color-terracotta)', borderColor: 'var(--color-terracotta)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        onClick={(e) => handleDeleteProposal(project, e)}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    ) : project.is_yearly ? (
                      <span
                        style={{
                          fontSize: '0.72rem',
                          color: 'var(--color-text-muted)',
                          fontStyle: 'italic',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '0.3rem 0.5rem',
                          backgroundColor: '#F8FAFC',
                          border: '1px solid var(--color-border)',
                        }}
                        title="Yearly projects are mandatory and cannot be deleted"
                      >
                        <Lock size={12} /> Mandatory
                      </span>
                    ) : null}

                    {isLeadership && project.status === 'approved' && !isCompleted && (
                      <button
                        type="button"
                        className="btn-gold"
                        style={{ fontSize: '0.76rem', padding: '0.3rem 0.65rem', marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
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
        /* Active Projects (Stage 3 Approved & Ongoing) */
        filteredActiveProjects.length === 0 ? (
          activeProjects.length === 0 ? (
            <div className="sharp-card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
              <Calendar size={36} color="var(--color-text-muted)" style={{ margin: '0 auto 1rem' }} />
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-navy)', margin: '0 0 0.5rem' }}>
                No Active Projects Currently Ongoing
              </h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', margin: 0 }}>
                {isStaffOrLeadership
                  ? 'Active projects appear here after receiving final Stage 3 confirmation by the NHS Chapter Administrator.'
                  : 'Active chapter service projects currently underway will appear here.'}
              </p>
            </div>
          ) : (
            <div className="sharp-card" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
              <Filter size={32} color="#94A3B8" style={{ margin: '0 auto 0.75rem' }} />
              <h4 style={{ color: 'var(--color-navy)', margin: '0 0 0.35rem' }}>No Active Projects Match Your Search or Filter</h4>
              <p style={{ fontSize: '0.82rem', margin: '0 0 1rem' }}>Try changing your filter or clearing the search query.</p>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
                onClick={() => {
                  setSearchQuery('');
                  setFilterSubTab('all');
                }}
              >
                Reset Filters
              </button>
            </div>
          )
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {filteredActiveProjects.map((project) => {
              const isLeading = project.creator_id === user?.id || (user?.email && (project.creator_email?.toLowerCase() === user.email.toLowerCase() || (Array.isArray(project.co_leader_emails) && project.co_leader_emails.some((e: string) => e.toLowerCase() === user.email?.toLowerCase()))));
              const acceptedCount = allVolunteers.filter((v) => v.project_id === project.id && (v.status === 'accepted' || v.status === 'confirmed')).length;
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
                  className="sharp-card"
                  style={{ padding: '1.5rem', cursor: 'pointer', transition: 'border-color 0.15s ease, box-shadow 0.15s ease' }}
                  onClick={() => {
                    setDrawerInitialSection('details');
                    setSelectedProject(project);
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                    <div style={{ flex: 1, minWidth: '280px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                        <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: 'var(--color-navy)', margin: 0 }}>
                          {project.project_title}
                        </h3>

                        <span className="status-pill eligible" style={{ fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <CheckCircle2 size={11} /> {isStaffOrLeadership ? 'Stage 3 Confirmed / Active' : 'Active Project'}
                        </span>

                        {/* Recruitment Status Pill */}
                        {isRecruiting ? (
                          <span className="status-pill eligible" style={{ fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#F0FDF4', color: '#166534', border: '1px solid #BBF7D0' }}>
                            <UserPlus size={11} /> Requests Open
                          </span>
                        ) : (
                          <span className="status-pill" style={{ backgroundColor: '#F1F5F9', color: '#64748B', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px', border: '1px solid #CBD5E1' }}>
                            <Lock size={11} /> Requests Closed
                          </span>
                        )}

                        {isLeading && (
                          <span className="status-pill" style={{ backgroundColor: '#EFF6FF', color: 'var(--color-navy)', border: '1px solid #BFDBFE', fontSize: '0.72rem' }}>
                            Leading Project
                          </span>
                        )}

                        {myVolRecord && (
                          myVolRecord.attended || myVolRecord.status === 'confirmed' ? (
                            <span className="status-pill eligible" style={{ fontSize: '0.72rem' }}>
                              <CheckCircle2 size={11} /> Volunteered (+1 Quota)
                            </span>
                          ) : myVolRecord.status === 'accepted' ? (
                            <span className="status-pill" style={{ backgroundColor: '#DBEAFE', color: '#1E40AF', fontSize: '0.72rem' }}>
                              <UserCheck size={11} /> Accepted Volunteer
                            </span>
                          ) : myVolRecord.status === 'declined' ? (
                            <span className="status-pill" style={{ backgroundColor: '#F1F5F9', color: '#64748B', fontSize: '0.72rem' }}>
                              Declined
                            </span>
                          ) : (
                            <span className="status-pill" style={{ backgroundColor: '#FEF3C7', color: '#92400E', fontSize: '0.72rem' }}>
                              <Clock size={11} /> Request Pending
                            </span>
                          )
                        )}
                      </div>

                      <div style={{ fontSize: '0.86rem', color: 'var(--color-text-secondary)', marginBottom: '0.65rem', lineHeight: '1.55', whiteSpace: 'pre-wrap' }}>
                        {formatted.overview}
                      </div>

                      {/* Visual Volunteer Capacity Bar */}
                      <div style={{ margin: '0.6rem 0 0.85rem', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', padding: '0.55rem 0.8rem', borderRadius: '4px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', marginBottom: '0.35rem' }}>
                          <span style={{ fontWeight: 600, color: 'var(--color-navy)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                            <Users size={13} color="var(--color-oxford)" /> Volunteer Roster: {acceptedCount} of {targetNeeded} spots filled
                          </span>
                          <span style={{ color: isFull ? '#B45309' : '#166534', fontWeight: 600 }}>
                            {isFull ? '● Capacity Reached' : `${spotsRemaining} spot${spotsRemaining === 1 ? '' : 's'} available`}
                          </span>
                        </div>
                        <div style={{ width: '100%', height: '6px', backgroundColor: '#E2E8F0', borderRadius: '3px', overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${fillPct}%`,
                              height: '100%',
                              backgroundColor: isFull ? '#F59E0B' : '#10B981',
                              transition: 'width 0.3s ease',
                            }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '1.25rem', fontSize: '0.8rem', color: 'var(--color-text-muted)', flexWrap: 'wrap', alignItems: 'center' }}>
                        <span><strong>Leaders:</strong> {project.leaders}</span>
                        <span><strong>Project Supervisor:</strong> {project.advisor_name || '—'}</span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <Calendar size={13} /> {project.event_date}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <MapPin size={13} /> {project.location}
                        </span>
                        {volConfig.questionnaire_url && (
                          <a
                            href={volConfig.questionnaire_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="btn-secondary"
                            style={{
                              fontSize: '0.74rem',
                              padding: '0.2rem 0.6rem',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              color: '#1E40AF',
                              backgroundColor: '#EFF6FF',
                              borderColor: '#BFDBFE',
                              textDecoration: 'none'
                            }}
                          >
                            <FileSpreadsheet size={12} color="#2563EB" /> Google Form Questionnaire <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                      {!isLeading && !myVolRecord && isRecruiting && (
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ fontSize: '0.78rem', padding: '0.4rem 0.85rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedProject(project);
                          }}
                        >
                          <UserPlus size={13} /> Request to Volunteer
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ fontSize: '0.78rem', padding: '0.4rem 0.85rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedProject(project);
                        }}
                      >
                        <Eye size={13} /> View Details
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : selectedTab === 'past_projects' ? (
        /* Past Projects (Concluded & Archived) */
        filteredPastProjects.length === 0 ? (
          pastProjects.length === 0 ? (
            <div className="sharp-card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
              <Archive size={36} color="var(--color-text-muted)" style={{ margin: '0 auto 1rem' }} />
              <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', color: 'var(--color-navy)', margin: '0 0 0.5rem' }}>
                No Concluded Projects in Chapter Archives
              </h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', margin: 0 }}>
                When active projects finish and chapter leaders mark them as concluded, their complete historical records, dates, and volunteer quotas will be archived here.
              </p>
            </div>
          ) : (
            <div className="sharp-card" style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
              <Filter size={32} color="#94A3B8" style={{ margin: '0 auto 0.75rem' }} />
              <h4 style={{ color: 'var(--color-navy)', margin: '0 0 0.35rem' }}>No Archived Projects Match Your Search or Filter</h4>
              <p style={{ fontSize: '0.82rem', margin: '0 0 1rem' }}>Try clearing your search query or switching filters.</p>
              <button
                type="button"
                className="btn-secondary"
                style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
                onClick={() => {
                  setSearchQuery('');
                  setFilterSubTab('all');
                }}
              >
                Reset Filters
              </button>
            </div>
          )
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {filteredPastProjects.map((project) => {
              const isLeading = project.creator_id === user?.id || (user?.email && (project.creator_email?.toLowerCase() === user.email.toLowerCase() || (Array.isArray(project.co_leader_emails) && project.co_leader_emails.some((e: string) => e.toLowerCase() === user.email?.toLowerCase()))));
              const confirmedCount = allVolunteers.filter((v) => v.project_id === project.id && (v.attended === true || v.status === 'confirmed')).length;
              const myVolRecord = myVolunteers.find((v) => v.project_id === project.id);
              const proposalDate = project.created_at ? new Date(project.created_at).toLocaleDateString() : '—';
              const eventDate = project.event_date || '—';
              const concludedDate = project.completed_at ? new Date(project.completed_at).toLocaleDateString() : '—';
              const formatted = formatProposalContent(project);

              return (
                <div
                  key={project.id}
                  className="sharp-card"
                  style={{
                    padding: '1.5rem',
                    cursor: 'pointer',
                    backgroundColor: '#FAFAFA',
                    borderColor: '#E2E8F0',
                  }}
                  onClick={() => {
                    setDrawerInitialSection('details');
                    setSelectedProject(project);
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                    <div style={{ flex: 1, minWidth: '280px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                        <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: '#1E293B', margin: 0 }}>
                          {project.project_title}
                        </h3>

                        <span className="status-pill" style={{ backgroundColor: '#EDE9FE', color: '#5B21B6', border: '1px solid #DDD6FE', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Archive size={11} /> Concluded & Archived
                        </span>

                        {isLeading && (
                          <span className="status-pill" style={{ backgroundColor: '#F1F5F9', color: '#475569', border: '1px solid #CBD5E1', fontSize: '0.72rem' }}>
                            Led Project
                          </span>
                        )}

                        {myVolRecord && (
                          myVolRecord.attended || myVolRecord.status === 'confirmed' ? (
                            <span className="status-pill eligible" style={{ fontSize: '0.72rem' }}>
                              <CheckCircle2 size={11} /> Volunteered & Credited (+1 Quota)
                            </span>
                          ) : (
                            <span className="status-pill" style={{ backgroundColor: '#F1F5F9', color: '#64748B', fontSize: '0.72rem' }}>
                              Participated
                            </span>
                          )
                        )}
                      </div>

                      <div style={{ fontSize: '0.86rem', color: '#475569', marginBottom: '0.65rem', lineHeight: '1.55', whiteSpace: 'pre-wrap' }}>
                        {formatted.overview}
                      </div>

                      {project.completed_notes && (
                        <div style={{ fontSize: '0.78rem', color: '#5B21B6', backgroundColor: '#F5F3FF', border: '1px dashed #DDD6FE', padding: '0.45rem 0.75rem', borderRadius: '4px', marginBottom: '0.65rem', fontStyle: 'italic' }}>
                          <strong>Execution Summary:</strong> "{project.completed_notes}"
                        </div>
                      )}

                      {/* Preserved Milestone Dates */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.65rem', backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', padding: '0.65rem 0.85rem', marginBottom: '0.65rem', borderRadius: '4px' }}>
                        <div>
                          <span style={{ display: 'block', fontSize: '0.68rem', color: '#64748B', textTransform: 'uppercase', fontWeight: 600 }}>Proposed On</span>
                          <strong style={{ fontSize: '0.82rem', color: 'var(--color-navy)' }}>{proposalDate}</strong>
                        </div>
                        <div>
                          <span style={{ display: 'block', fontSize: '0.68rem', color: '#64748B', textTransform: 'uppercase', fontWeight: 600 }}>Event Date</span>
                          <strong style={{ fontSize: '0.82rem', color: 'var(--color-navy)' }}>{eventDate}</strong>
                        </div>
                        <div>
                          <span style={{ display: 'block', fontSize: '0.68rem', color: '#64748B', textTransform: 'uppercase', fontWeight: 600 }}>Concluded On</span>
                          <strong style={{ fontSize: '0.82rem', color: '#5B21B6' }}>{concludedDate}</strong>
                        </div>
                        <div>
                          <span style={{ display: 'block', fontSize: '0.68rem', color: '#64748B', textTransform: 'uppercase', fontWeight: 600 }}>Credited Volunteers</span>
                          <strong style={{ fontSize: '0.82rem', color: '#166534' }}>{confirmedCount} students (+1 quota)</strong>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '1.25rem', fontSize: '0.78rem', color: 'var(--color-text-muted)', flexWrap: 'wrap' }}>
                        <span><strong>Leaders:</strong> {project.leaders}</span>
                        <span><strong>Project Supervisor:</strong> {project.advisor_name || '—'}</span>
                        <span><strong>Location:</strong> {project.location}</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ fontSize: '0.78rem', padding: '0.4rem 0.85rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedProject(project);
                        }}
                      >
                        <Eye size={13} /> View Details
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (showAnnualTab && selectedTab === 'annual_projects') ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
            {/* Annual Projects Header Banner */}
            <div
              style={{
                backgroundColor: '#F8FAFC',
                border: '1px solid #CBD5E1',
                borderRadius: '10px',
                padding: '1.5rem 1.75rem',
                boxShadow: '0 2px 8px rgba(100, 116, 139, 0.06)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.4rem' }}>
                <Star size={20} color="#64748B" />
                <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.35rem', color: '#0F172A', margin: 0 }}>
                  Annual Projects {targetAnnualYear}
                </h2>
              </div>
              <p style={{ fontSize: '0.88rem', color: '#475569', margin: 0, lineHeight: '1.6', maxWidth: '820px' }}>
                Fill out your top 3 preferences for the upcoming academic year ({targetAnnualYear}). Leadership will review your participation throughout the year and confirm project assignments. Annual projects are assigned for Semester 1 ({targetAnnualYear}), do not count toward your semester quota, and cannot be deleted once assigned.
              </p>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1.3fr', gap: '1.75rem', alignItems: 'start' }}>
              {/* Left Column: Annual Projects Proposed by Leadership */}
              <div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: 'var(--color-navy)', margin: '0 0 0.85rem' }}>
                  Leadership Project Selections ({annualProjects.length})
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {annualProjects.map((p) => {
                    const isAssigned = myAnnualApp?.status === 'assigned' && myAnnualApp?.assigned_project_id === p.id;
                    return (
                      <div
                        key={p.id}
                        className="sharp-card"
                        style={{
                          padding: '1rem 1.25rem',
                          backgroundColor: isAssigned ? '#F0FDF4' : '#FFFFFF',
                          border: isAssigned ? '2px solid #86EFAC' : '1px solid #CBD5E1',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.35rem' }}>
                          <span style={{ fontWeight: 700, color: 'var(--color-navy)', fontSize: '0.95rem' }}>
                            {p.title}
                          </span>
                          {isAssigned && (
                            <span className="status-pill eligible" style={{ fontSize: '0.7rem' }}>
                              <CheckCircle2 size={11} /> You Are Leading
                            </span>
                          )}
                        </div>
                        <p style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', margin: 0, lineHeight: '1.5' }}>
                          {p.description || 'Official annual project initiative proposed by CAS NHS leadership.'}
                        </p>
                      </div>
                    );
                  })}
                  {annualProjects.length === 0 && (
                    <div className="sharp-card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
                      No active annual projects currently proposed by leadership.
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Member Application Form or Submitted Status */}
              <div>
                <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: 'var(--color-navy)', margin: '0 0 0.85rem' }}>
                  {myAnnualApp && !isEditingAnnualApp ? 'Your Submitted Application' : 'Submit Application & Preferences'}
                </h3>

                {myAnnualApp && !isEditingAnnualApp ? (
                  <div className="sharp-card" style={{ padding: '1.5rem', backgroundColor: '#FFFFFF', border: '1px solid #CBD5E1' }}>
                    {/* Status notification */}
                    <div style={{ marginBottom: '1.25rem' }}>
                      {myAnnualApp.status === 'assigned' ? (
                        <div style={{ backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0', padding: '1rem 1.25rem', borderRadius: '2px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#166534', fontWeight: 700, fontSize: '0.95rem' }}>
                            <CheckCircle2 size={18} />
                            Selected to Lead: {annualProjects.find((p) => p.id === myAnnualApp.assigned_project_id)?.title || 'Annual Project'}
                          </div>
                          <p style={{ margin: '0.4rem 0 0', fontSize: '0.82rem', color: '#15803D', lineHeight: '1.5' }}>
                            Leadership has assigned you to lead this annual project for Semester 1 ({targetAnnualYear})! It will automatically appear in your Project Hub once Semester 1 begins.
                          </p>
                          {myAnnualApp.leadership_notes && (
                            <div style={{ marginTop: '0.5rem', fontSize: '0.78rem', color: '#166534', fontStyle: 'italic' }}>
                              Leadership Notes: "{myAnnualApp.leadership_notes}"
                            </div>
                          )}
                        </div>
                      ) : myAnnualApp.status === 'declined' ? (
                        <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FECACA', padding: '1rem 1.25rem', borderRadius: '2px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#991B1B', fontWeight: 700, fontSize: '0.95rem' }}>
                            <XCircle size={18} /> Not Selected This Cycle
                          </div>
                          {myAnnualApp.leadership_notes && (
                            <p style={{ margin: '0.4rem 0 0', fontSize: '0.82rem', color: '#B91C1C' }}>
                              Notes: {myAnnualApp.leadership_notes}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div style={{ backgroundColor: '#F1F5F9', border: '1px solid #CBD5E1', padding: '1rem 1.25rem', borderRadius: '2px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#1E293B', fontWeight: 700, fontSize: '0.95rem' }}>
                            <Clock size={18} color="#64748B" /> Application Under Leadership Review
                          </div>
                          <p style={{ margin: '0.4rem 0 0', fontSize: '0.82rem', color: '#475569', lineHeight: '1.5' }}>
                            Your choices (#1, #2, #3) have been submitted. Leadership is currently reviewing full-year participation to allocate leadership assignments.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Choices summary */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.25rem' }}>
                      <div style={{ padding: '0.75rem 1rem', backgroundColor: '#F8FAFC', border: '1px solid #CBD5E1' }}>
                        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>1st Choice Option</div>
                        <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--color-navy)', marginTop: '0.2rem' }}>
                          {annualProjects.find((p) => p.id === myAnnualApp.pick_1)?.title || myAnnualApp.pick_1 || '—'}
                        </div>
                      </div>

                      <div style={{ padding: '0.75rem 1rem', backgroundColor: '#F8FAFC', border: '1px solid #CBD5E1' }}>
                        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>2nd Choice Option</div>
                        <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--color-navy)', marginTop: '0.2rem' }}>
                          {annualProjects.find((p) => p.id === myAnnualApp.pick_2)?.title || myAnnualApp.pick_2 || '—'}
                        </div>
                      </div>

                      <div style={{ padding: '0.75rem 1rem', backgroundColor: '#F8FAFC', border: '1px solid #CBD5E1' }}>
                        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>3rd Choice Option</div>
                        <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--color-navy)', marginTop: '0.2rem' }}>
                          {annualProjects.find((p) => p.id === myAnnualApp.pick_3)?.title || myAnnualApp.pick_3 || '—'}
                        </div>
                      </div>

                      <div style={{ padding: '1rem', backgroundColor: '#F8FAFC', border: '1px solid #CBD5E1' }}>
                        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.4rem' }}>
                          Why do you deserve to get chosen to lead the projects you picked (#1, #2, #3)?
                        </div>
                        <p style={{ fontSize: '0.86rem', color: 'var(--color-text-primary)', margin: 0, whiteSpace: 'pre-wrap', lineHeight: '1.5' }}>
                          {myAnnualApp.essay}
                        </p>
                      </div>
                    </div>

                    {myAnnualApp.status === 'pending' && (
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ fontSize: '0.8rem', padding: '0.45rem 1rem' }}
                          onClick={() => setIsEditingAnnualApp(true)}
                        >
                          Edit My Application
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="sharp-card" style={{ padding: '1.5rem', backgroundColor: '#FFFFFF', border: '1px solid #CBD5E1' }}>
                    <form onSubmit={handleSubmitAnnualApp} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                          1st Choice Annual Project *
                        </label>
                        <select
                          required
                          value={pick1}
                          onChange={(e) => setPick1(e.target.value)}
                          style={{ width: '100%', padding: '0.6rem', border: '1px solid var(--color-border)', fontSize: '0.88rem', backgroundColor: '#FFFFFF' }}
                        >
                          <option value="">Select your first choice...</option>
                          {annualProjects.map((p) => (
                            <option key={p.id} value={p.id} disabled={p.id === pick2 || p.id === pick3}>
                              {p.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                          2nd Choice Annual Project (Optional)
                        </label>
                        <select
                          value={pick2}
                          onChange={(e) => setPick2(e.target.value)}
                          style={{ width: '100%', padding: '0.6rem', border: '1px solid var(--color-border)', fontSize: '0.88rem', backgroundColor: '#FFFFFF' }}
                        >
                          <option value="">Select your second choice...</option>
                          {annualProjects.map((p) => (
                            <option key={p.id} value={p.id} disabled={p.id === pick1 || p.id === pick3}>
                              {p.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                          3rd Choice Annual Project (Optional)
                        </label>
                        <select
                          value={pick3}
                          onChange={(e) => setPick3(e.target.value)}
                          style={{ width: '100%', padding: '0.6rem', border: '1px solid var(--color-border)', fontSize: '0.88rem', backgroundColor: '#FFFFFF' }}
                        >
                          <option value="">Select your third choice...</option>
                          {annualProjects.map((p) => (
                            <option key={p.id} value={p.id} disabled={p.id === pick1 || p.id === pick2}>
                              {p.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                          Why do you deserve to get chosen to lead the projects you picked (#1, #2, #3)? *
                        </label>
                        <textarea
                          required
                          rows={4}
                          placeholder="Highlight your previous participation throughout the year, organization skills, and dedication to executing this project..."
                          value={annualEssay}
                          onChange={(e) => setAnnualEssay(e.target.value)}
                          style={{ width: '100%', padding: '0.65rem', border: '1px solid var(--color-border)', fontSize: '0.88rem', lineHeight: '1.5' }}
                        />
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.35rem', gap: '1rem', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                            We do not guarantee you will get what you picked for. We will take into consideration your participation throughout the year.
                          </span>
                          <span style={{ fontSize: '0.72rem', color: annualEssay.trim() ? 'var(--color-oxford)' : 'var(--color-text-muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {annualEssay.trim().length} characters
                          </span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                        {isEditingAnnualApp && (
                          <button type="button" className="btn-secondary" onClick={() => setIsEditingAnnualApp(false)}>
                            Cancel
                          </button>
                        )}
                        <button
                          type="submit"
                          className="btn-primary"
                          disabled={submittingAnnual}
                          style={{
                            backgroundColor: 'var(--color-navy)',
                            borderColor: 'var(--color-navy)',
                            opacity: submittingAnnual ? 0.7 : 1,
                            cursor: submittingAnnual ? 'not-allowed' : 'pointer',
                          }}
                        >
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

      {/* Project Details Drawer with Comments, Edit & Delete */}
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
                const { data } = await supabase
                  .from('project_proposals')
                  .select('*')
                  .eq('id', selectedProject.id)
                  .maybeSingle();
                if (data) setSelectedProject(data as ProjectProposal);
              }
            }}
          />
        </ErrorBoundary>
      )}

      {/* Proposal Modal */}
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
        <div className="drawer-backdrop" onClick={() => setCompletingProject(null)}>
          <div
            className="sharp-card"
            style={{
              width: '100%',
              maxWidth: '480px',
              margin: 'auto',
              backgroundColor: 'var(--color-surface)',
              padding: '2rem',
              position: 'relative',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.6rem', color: 'var(--color-navy)', margin: '0 0 0.25rem' }}>
              Conclude Service Project
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)', margin: '0 0 1.25rem' }}>
              Mark <strong>{completingProject.project_title}</strong> as completed. If this project incurred expenses, you will be prompted to submit proof of purchase.
            </p>

            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                Summary of Project Execution & Outcomes
              </label>
              <textarea
                rows={3}
                placeholder="Brief summary of how the event went, attendance, and outcomes..."
                value={completeNotes}
                onChange={(e) => setCompleteNotes(e.target.value)}
                style={{ width: '100%', padding: '0.5rem', border: '1px solid var(--color-border)', fontSize: '0.85rem' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button className="btn-secondary" onClick={() => setCompletingProject(null)}>
                Cancel
              </button>
              <button className="btn-primary" onClick={handleMarkCompleted}>
                <Check size={14} /> Confirm Completion
              </button>
            </div>
          </div>
        </div>
      )}


    </div>
  );
};
