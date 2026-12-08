import React, { useEffect, useState, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { useConfirm } from '../../context/ConfirmContext';
import { CheckCircle2, Clock, ChevronDown, Plus, Trash2, Users } from 'lucide-react';
import { StatusPill, EmptyCanvas } from '../ui/StudioPrimitives';

import { type AnnualProject, type AnnualProjectApplication, getNextAcademicYear } from '../../types/nhs';

export const AnnualProjectsManager: React.FC = () => {
  const { confirm, alert } = useConfirm();
  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [projects, setProjects] = useState<AnnualProject[]>([]);
  const [applications, setApplications] = useState<AnnualProjectApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedApp, setSelectedApp] = useState<AnnualProjectApplication | null>(null);
  const [assignProjectId, setAssignProjectId] = useState('');
  const [leadershipNotes, setLeadershipNotes] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // New project form
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [addingProject, setAddingProject] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [isPublished, setIsPublished] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const { data: semData } = await supabase
        .from('semesters')
        .select('id, annual_projects_published, academic_year, semester_number, name')
        .eq('is_active', true)
        .maybeSingle();

      const isSem2 = semData?.semester_number === 2 || (semData?.name && semData.name.toLowerCase().includes('semester 2'));
      const targetYear = isSem2 ? getNextAcademicYear(semData?.academic_year) : (semData?.academic_year || '2026-2027');
      setAcademicYear(targetYear);
      if (semData) {
        setIsPublished(!!semData.annual_projects_published);
      }

      const [{ data: pData }, { data: appData }] = await Promise.all([
        supabase.from('annual_projects').select('*').eq('academic_year', targetYear).order('title'),
        supabase.from('annual_project_applications').select('*, profiles(full_name, email, role, is_restricted)').eq('academic_year', targetYear).order('submitted_at'),
      ]);
      setProjects((pData as AnnualProject[]) || []);
      setApplications((appData as AnnualProjectApplication[]) || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const pendingApps = useMemo(() => applications.filter((a) => a.status === 'pending'), [applications]);
  const assignedApps = useMemo(() => applications.filter((a) => a.status === 'assigned'), [applications]);

  const projectTitle = (id: string | null) => {
    if (!id) return '—';
    return projects.find((p) => p.id === id)?.title || id;
  };

  const handleAssign = async () => {
    if (!selectedApp || !assignProjectId) return;

    const isGraduated = selectedApp.profiles?.role === 'graduate' || selectedApp.profiles?.role === 'past_leadership' || selectedApp.profiles?.role === 'past_member';
    if (isGraduated) {
      await alert({
        title: 'Assignment Ineligible',
        message: 'Graduated members have completed active chapter service and cannot be assigned as annual project leaders.',
        variant: 'warning',
      });
      return;
    }

    if (selectedApp.profiles?.is_restricted || selectedApp.profiles?.role === 'kicked_out') {
      await alert({
        title: 'Assignment Prohibited',
        message: 'Restricted members cannot be assigned as annual project leaders.',
        variant: 'danger',
      });
      return;
    }

    const confirmed = await confirm({
      title: 'Assign Annual Project',
      message: `Assign "${projectTitle(assignProjectId)}" to ${selectedApp.profiles?.full_name || selectedApp.user_id}?`,
      confirmText: 'Confirm Assignment',
      variant: 'success',
    });
    if (!confirmed) return;
    setActionLoading(true);
    try {
      const { error } = await supabase
        .from('annual_project_applications')
        .update({ status: 'assigned', assigned_project_id: assignProjectId, leadership_notes: leadershipNotes.trim() || null })
        .eq('id', selectedApp.id);
      if (error) throw error;

      // Automatically provision or update the project proposal in Project Hub for upcoming Semester 1
      let targetSemesterId: string | null = null;
      const { data: targetSem } = await supabase
        .from('semesters')
        .select('id, name, academic_year, semester_number')
        .eq('academic_year', academicYear)
        .eq('semester_number', 1)
        .maybeSingle();

      if (targetSem) {
        targetSemesterId = targetSem.id;
      } else {
        const parts = academicYear.split('-').map((p) => parseInt(p.trim(), 10));
        const startY = !isNaN(parts[0]) && parts[0] > 1900 ? parts[0] : 2026;
        const endY = !isNaN(parts[1]) && parts[1] > 1900 ? parts[1] : 2027;

        const { data: createdSem, error: createError } = await supabase
          .from('semesters')
          .insert({
            name: `Semester 1 (${academicYear})`,
            academic_year: academicYear,
            semester_number: 1,
            start_date: `${startY}-09-01`,
            end_date: `${endY}-01-31`,
            is_active: false,
          })
          .select('id')
          .single();

        if (!createError && createdSem) {
          targetSemesterId = createdSem.id;
        }
      }

      const title = projectTitle(assignProjectId);
      const applicantName = selectedApp.profiles?.full_name || 'Member';
      const applicantEmail = selectedApp.profiles?.email || '';

      // Check if a proposal ALREADY EXISTS for this annual project in this target semester
      let query = supabase
        .from('project_proposals')
        .select('id, leaders, co_leader_emails, creator_id, creator_name, creator_email')
        .eq('annual_project_id', assignProjectId);

      if (targetSemesterId) {
        query = query.eq('semester_id', targetSemesterId);
      }

      const { data: existingProp } = await query.maybeSingle();

      if (existingProp) {
        // Project already exists: add this applicant as an official co-leader!
        const existingEmails: string[] = existingProp.co_leader_emails || [];
        const cleanApplicantEmail = applicantEmail.toLowerCase().trim();
        const updatedEmails = (cleanApplicantEmail && !existingEmails.includes(cleanApplicantEmail))
          ? [...existingEmails, cleanApplicantEmail]
          : existingEmails;

        const existingLeaders = existingProp.leaders || existingProp.creator_name || 'Leader';
        const updatedLeaders = (!existingLeaders.includes(applicantName))
          ? `${existingLeaders}, ${applicantName}`
          : existingLeaders;

        await supabase
          .from('project_proposals')
          .update({
            leaders: updatedLeaders,
            co_leader_emails: updatedEmails,
          })
          .eq('id', existingProp.id);

        if (cleanApplicantEmail) {
          await supabase
            .from('project_co_leaders')
            .upsert({
              project_id: existingProp.id,
              inviter_id: existingProp.creator_id,
              inviter_email: existingProp.creator_email,
              inviter_name: 'Chapter Leadership',
              co_leader_email: cleanApplicantEmail,
              status: 'accepted',
            }, { onConflict: 'project_id,co_leader_email' });
        }
      } else {
        const parts = academicYear.split('-').map((p) => parseInt(p.trim(), 10));
        const startY = !isNaN(parts[0]) && parts[0] > 1900 ? parts[0] : 2026;
        const defaultDate = `${startY}-10-15`;

        await supabase.from('project_proposals').insert({
          semester_id: targetSemesterId,
          creator_id: selectedApp.user_id,
          creator_name: applicantName,
          creator_email: applicantEmail,
          project_title: `Annual Project: ${title}`,
          leaders: applicantName,
          co_leader_emails: [],
          advisor_name: 'Chapter Advisor',
          event_date: defaultDate,
          location: 'Casablanca American School',
          background: selectedApp.essay || 'Assigned Annual Project by Chapter Leadership.',
          objectives: ['Execute assigned chapter annual project in accordance with NHS pillars.'],
          event_details: ['Leader to finalize schedule, venue, and preparation steps.'],
          costs: ['To be determined'],
          needs_from_school: ['Classroom / Facility reservation'],
          volunteers_needed: 4,
          status: 'approved',
          is_yearly: true,
          annual_project_id: assignProjectId,
        });
      }

      await alert({
        title: 'Leader Assigned for Semester 1',
        message: `Successfully assigned "${title}" to ${applicantName}. This annual project is assigned for Semester 1 (${academicYear}) and will appear in Project Hub once Semester 1 begins.`,
        variant: 'success',
      });

      setSelectedApp(null);
      setAssignProjectId('');
      setLeadershipNotes('');
      await loadData();
    } catch (err: unknown) {
      await alert({ title: 'Assignment Failed', message: err instanceof Error ? err.message : 'Failed to assign.', variant: 'danger' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleDecline = async (app: AnnualProjectApplication) => {
    const confirmed = await confirm({
      title: 'Decline Application',
      message: `Decline the application from ${app.profiles?.full_name || app.user_id}?`,
      confirmText: 'Decline',
      variant: 'danger',
    });
    if (!confirmed) return;
    try {
      const { error } = await supabase
        .from('annual_project_applications')
        .update({ status: 'declined', leadership_notes: 'Application not selected this cycle.' })
        .eq('id', app.id);
      if (error) throw error;
      await loadData();
    } catch (err: unknown) {
      await alert({ title: 'Failed', message: err instanceof Error ? err.message : 'Failed to decline.', variant: 'danger' });
    }
  };

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setAddingProject(true);
    try {
      const { error } = await supabase.from('annual_projects').insert({ title: newTitle.trim(), description: newDesc.trim() || null, academic_year: academicYear });
      if (error) throw error;
      setNewTitle('');
      setNewDesc('');
      setShowAddForm(false);
      await loadData();
    } catch (err: unknown) {
      await alert({ title: 'Failed', message: err instanceof Error ? err.message : 'Failed to add project.', variant: 'danger' });
    } finally {
      setAddingProject(false);
    }
  };

  const handleToggleActive = async (project: AnnualProject) => {
    const { error } = await supabase.from('annual_projects').update({ is_active: !project.is_active }).eq('id', project.id);
    if (!error) await loadData();
  };

  const handleDeleteProject = async (project: AnnualProject) => {
    const confirmed = await confirm({
      title: 'Remove Project',
      message: `Remove "${project.title}" from the annual projects list? Any member assigned to lead this project will be unassigned.`,
      confirmText: 'Remove',
      variant: 'danger',
    });
    if (!confirmed) return;

    try {
      // Unassign any applications linked to this project
      await supabase
        .from('annual_project_applications')
        .update({
          assigned_project_id: null,
          status: 'pending',
          leadership_notes: 'Assigned annual project was removed by chapter leadership.',
        })
        .eq('assigned_project_id', project.id);

      // Clean up any provisioned project proposals generated for this annual project
      await supabase
        .from('project_proposals')
        .delete()
        .eq('annual_project_id', project.id);

      // Delete the annual project from the database
      const { error } = await supabase.from('annual_projects').delete().eq('id', project.id);
      if (error) throw error;

      await alert({
        title: 'Project Removed',
        message: `"${project.title}" has been removed and all assigned leadership attributions have been cleared.`,
        variant: 'success',
      });
      await loadData();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to remove annual project.';
      await alert({
        title: 'Removal Failed',
        message,
        variant: 'danger',
      });
    }
  };

  const handleTogglePublish = async () => {
    const nextState = !isPublished;
    const confirmed = await confirm({
      title: nextState ? 'Push Annual Projects Selection' : 'Close Applications',
      message: nextState
        ? 'Push the annual projects selection to all chapter members? The application form will immediately appear inside their Project Hub.'
        : 'Close annual projects application? The form will be hidden from members in Project Hub.',
      confirmText: nextState ? 'Push to Chapter' : 'Close Applications',
      variant: nextState ? 'success' : 'warning',
    });
    if (!confirmed) return;

    try {
      const { error } = await supabase
        .from('semesters')
        .update({ annual_projects_published: nextState })
        .eq('is_active', true);

      if (error) throw error;
      setIsPublished(nextState);
      await alert({
        title: nextState ? 'Selection Pushed' : 'Applications Closed',
        message: nextState
          ? 'Annual projects selection pushed! Members can now apply directly from their Project Hub.'
          : 'Annual projects application form is now hidden from Project Hub.',
        variant: nextState ? 'success' : 'info',
      });
    } catch (err: any) {
      await alert({
        title: 'Update Failed',
        message: err.message || 'Could not update publication state.',
        variant: 'danger',
      });
    }
  };

  const statusBadge = (status: AnnualProjectApplication['status']) => {
    switch (status) {
      case 'pending':
        return (
          <StatusPill tone="amber">
            <Clock size={11} /> Pending
          </StatusPill>
        );
      case 'assigned':
        return (
          <StatusPill tone="emerald">
            <CheckCircle2 size={11} /> Assigned
          </StatusPill>
        );
      case 'declined':
        return <StatusPill tone="neutral">Declined</StatusPill>;
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4rem' }}>
        <div className="spinner" />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem', paddingBottom: '2.5rem' }}>
      {/* Compact Desk Control Strip (inside Control Studio) */}
      <div
        className="studio-card"
        style={{
          padding: '1.25rem 1.4rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div style={{ maxWidth: '640px' }}>
          <div className="studio-eyebrow" style={{ color: 'var(--accent-text)', marginBottom: '0.25rem' }}>
            Annual Projects Desk &bull; {academicYear}
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', margin: 0, lineHeight: 1.5 }}>
            Manage the {academicYear} annual project catalog, push selection forms to members during Semester 2, and assign confirmed project leads for Semester 1 ({academicYear}).
          </p>
        </div>

        <button
          type="button"
          className={isPublished ? 'studio-btn-secondary' : 'studio-btn-primary'}
          style={{
            padding: '0.58rem 1.15rem',
            fontSize: '0.84rem',
            backgroundColor: isPublished ? 'var(--sig-emerald-bg)' : undefined,
            color: isPublished ? 'var(--sig-emerald-text)' : undefined,
            borderColor: isPublished ? 'var(--sig-emerald-border)' : undefined,
          }}
          onClick={handleTogglePublish}
        >
          {isPublished ? (
            <>
              <CheckCircle2 size={15} />
              <span>Selection Pushed to Project Hub (Active)</span>
            </>
          ) : (
            <>
              <Plus size={15} />
              <span>Push Selection to Members</span>
            </>
          )}
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '1.4rem',
          alignItems: 'start',
        }}
      >
        {/* Left: Projects Catalog */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="font-display" style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              Project Catalog
            </h2>
            <button
              type="button"
              className="studio-btn-primary"
              style={{ fontSize: '0.78rem', padding: '0.4rem 0.85rem' }}
              onClick={() => setShowAddForm(!showAddForm)}
            >
              <Plus size={13} /> Add Project
            </button>
          </div>

          {showAddForm && (
            <div className="studio-card" style={{ padding: '1rem' }}>
              <form onSubmit={handleAddProject} style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                <input
                  required
                  className="studio-input"
                  placeholder="Project title"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                />
                <textarea
                  className="studio-input"
                  placeholder="Description (optional)"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  rows={2}
                  style={{ resize: 'none' }}
                />
                <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                  <button type="button" className="studio-btn-secondary" style={{ fontSize: '0.78rem' }} onClick={() => setShowAddForm(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="studio-btn-primary" style={{ fontSize: '0.78rem' }} disabled={addingProject}>
                    {addingProject ? 'Adding...' : 'Add'}
                  </button>
                </div>
              </form>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {projects.map((p) => {
              const assignedAppsForProject = applications.filter((a) => a.status === 'assigned' && a.assigned_project_id === p.id);
              const assignedNames = assignedAppsForProject.map((a) => a.profiles?.full_name || a.profiles?.email || 'Member');
              const interestedCount = applications.filter((a) => a.pick_1 === p.id || a.pick_2 === p.id || a.pick_3 === p.id).length;
              const firstChoiceCount = applications.filter((a) => a.pick_1 === p.id).length;

              return (
                <div
                  key={p.id}
                  className="studio-card"
                  style={{
                    padding: '0.95rem 1.1rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '0.65rem',
                    opacity: p.is_active ? 1 : 0.52,
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.92rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.2rem' }}>
                      {p.title}
                    </div>
                    {p.description && (
                      <div
                        style={{
                          fontSize: '0.78rem',
                          color: 'var(--text-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {p.description}
                      </div>
                    )}
                    {assignedNames.length > 0 ? (
                      <div style={{ marginTop: '0.45rem' }}>
                        <StatusPill tone="emerald">
                          <CheckCircle2 size={11} /> Assigned ({assignedNames.length}): {assignedNames.join(', ')}
                        </StatusPill>
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                        No leaders assigned yet{' '}
                        {interestedCount > 0 && `• ${interestedCount} interested (${firstChoiceCount} as #1)`}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem', flexShrink: 0, alignItems: 'center' }}>
                    <button
                      type="button"
                      className="studio-btn-secondary"
                      onClick={() => handleToggleActive(p)}
                      title={p.is_active ? 'Deactivate' : 'Activate'}
                      style={{
                        padding: '0.28rem 0.6rem',
                        fontSize: '0.72rem',
                        color: p.is_active ? 'var(--sig-emerald-text)' : 'var(--text-muted)',
                        borderColor: p.is_active ? 'var(--sig-emerald-border)' : 'var(--border-subtle)',
                      }}
                    >
                      {p.is_active ? 'Active' : 'Hidden'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteProject(p)}
                      className="studio-btn-ghost"
                      style={{ color: 'var(--sig-rose-text)', padding: '0.3rem' }}
                      title="Delete project"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
            {projects.length === 0 && (
              <div className="studio-card">
                <EmptyCanvas
                  icon={<Plus size={22} />}
                  title="No annual projects yet"
                  description="Add annual projects to build next year's catalog."
                />
              </div>
            )}
          </div>
        </div>

        {/* Right: Applications */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <h2 className="font-display" style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Applications{' '}
            <span className="font-mono" style={{ fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)' }}>
              ({applications.length} total &bull; {pendingApps.length} pending &bull; {assignedApps.length} assigned)
            </span>
          </h2>

          {applications.length === 0 && (
            <div className="studio-card">
              <EmptyCanvas
                icon={<Users size={24} />}
                title="No applications submitted yet"
                description="Push selection to members to begin collecting ranked applications."
              />
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {applications.map((app) => {
              const isSelected = selectedApp?.id === app.id;
              return (
                <div
                  key={app.id}
                  className="studio-card"
                  style={{
                    padding: '1.05rem 1.25rem',
                    cursor: app.status === 'pending' ? 'pointer' : 'default',
                    borderColor: isSelected ? 'var(--accent)' : 'var(--border-subtle)',
                    backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  }}
                  onClick={() => {
                    if (app.status === 'pending') {
                      setSelectedApp(isSelected ? null : app);
                      setAssignProjectId('');
                      setLeadershipNotes('');
                    }
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.6rem', gap: '0.5rem' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                        {app.profiles?.full_name || app.user_id}
                      </div>
                      <div className="font-mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{app.profiles?.email}</div>
                    </div>
                    {statusBadge(app.status)}
                  </div>

                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', gap: '0.9rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                    <span><strong style={{ color: 'var(--accent-text)' }}>#1</strong> {projectTitle(app.pick_1)}</span>
                    {app.pick_2 && <span><strong style={{ color: 'var(--text-primary)' }}>#2</strong> {projectTitle(app.pick_2)}</span>}
                    {app.pick_3 && <span><strong style={{ color: 'var(--text-primary)' }}>#3</strong> {projectTitle(app.pick_3)}</span>}
                  </div>

                  <div
                    style={{
                      fontSize: '0.78rem',
                      color: 'var(--text-muted)',
                      fontStyle: 'italic',
                      overflow: 'hidden',
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                    }}
                  >
                    &ldquo;{app.essay}&rdquo;
                  </div>

                  {app.status === 'assigned' && app.assigned_project_id && (
                    <div style={{ marginTop: '0.6rem' }}>
                      <StatusPill tone="emerald">
                        Assigned: {projectTitle(app.assigned_project_id)} (Semester 1 &bull; {academicYear})
                      </StatusPill>
                    </div>
                  )}

                  {isSelected && (
                    <div
                      style={{ marginTop: '1rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border-subtle)' }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="studio-label" style={{ marginBottom: '0.45rem' }}>
                        Assign Project
                      </div>
                      <div style={{ position: 'relative', marginBottom: '0.6rem' }}>
                        <select
                          className="studio-input"
                          value={assignProjectId}
                          onChange={(e) => setAssignProjectId(e.target.value)}
                          style={{ paddingRight: '2rem', fontSize: '0.82rem', appearance: 'none' }}
                        >
                          <option value="">Select project to assign...</option>
                          {projects
                            .filter((p) => p.is_active)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.title}
                              </option>
                            ))}
                        </select>
                        <ChevronDown
                          size={13}
                          style={{
                            position: 'absolute',
                            right: '0.7rem',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            pointerEvents: 'none',
                            color: 'var(--text-muted)',
                          }}
                        />
                      </div>
                      <textarea
                        className="studio-input"
                        placeholder="Optional notes to member..."
                        value={leadershipNotes}
                        onChange={(e) => setLeadershipNotes(e.target.value)}
                        rows={2}
                        style={{ fontSize: '0.82rem', resize: 'none', marginBottom: '0.6rem' }}
                      />
                      <div style={{ display: 'flex', gap: '0.55rem', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="studio-btn-danger"
                          style={{ fontSize: '0.78rem', padding: '0.38rem 0.78rem' }}
                          onClick={() => handleDecline(app)}
                        >
                          Decline
                        </button>
                        <button
                          type="button"
                          className="studio-btn-primary"
                          style={{ fontSize: '0.78rem', padding: '0.38rem 0.9rem' }}
                          onClick={handleAssign}
                          disabled={!assignProjectId || actionLoading}
                        >
                          {actionLoading ? 'Saving...' : 'Assign'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
