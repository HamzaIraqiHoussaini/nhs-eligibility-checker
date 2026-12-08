import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useConfirm } from '../../context/ConfirmContext';
import { CheckCircle2, Clock, Star, FileText, ChevronDown, ArrowRight } from 'lucide-react';
import { StatusPill, StudioHeader } from '../ui/StudioPrimitives';

import {
  type AnnualProject,
  type AnnualProjectApplication,
  type Semester,
  getNextAcademicYear,
} from '../../types/nhs';

interface AnnualProjectsViewProps {
  onNavigate?: (tab: string) => void;
}

export const AnnualProjectsView: React.FC<AnnualProjectsViewProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const { alert } = useConfirm();
  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [projects, setProjects] = useState<AnnualProject[]>([]);
  const [application, setApplication] = useState<AnnualProjectApplication | null>(null);
  const [activeSemester, setActiveSemester] = useState<Semester | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [pick1, setPick1] = useState('');
  const [pick2, setPick2] = useState('');
  const [pick3, setPick3] = useState('');
  const [essay, setEssay] = useState('');

  const loadData = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data: semData } = await supabase.from('semesters').select('*').eq('is_active', true).maybeSingle();
      const isSem2 = semData?.semester_number === 2 || (semData?.name && semData.name.toLowerCase().includes('semester 2'));
      const targetYear = isSem2 ? getNextAcademicYear(semData?.academic_year) : (semData?.academic_year || '2026-2027');
      setAcademicYear(targetYear);
      if (semData) setActiveSemester(semData as Semester);

      const [{ data: pData }, { data: appData }] = await Promise.all([
        supabase.from('annual_projects').select('*').eq('academic_year', targetYear).eq('is_active', true).order('title'),
        supabase.from('annual_project_applications').select('*').eq('user_id', user.id).eq('academic_year', targetYear).maybeSingle(),
      ]);
      setProjects((pData as AnnualProject[]) || []);
      setApplication(appData as AnnualProjectApplication | null);
    } catch (err) {
      console.error('Failed to load annual projects:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user]);

  const selectedPicks = new Set([pick1, pick2, pick3].filter(Boolean));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    if (!pick1) {
      await alert({ title: 'Form Incomplete', message: 'Please select your first choice (required).', variant: 'warning' });
      return;
    }
    if (essay.trim().length < 50) {
      await alert({ title: 'Essay Too Short', message: 'Please write a more detailed response (at least 50 characters).', variant: 'warning' });
      return;
    }
    const picks = [pick1, pick2, pick3].filter(Boolean);
    if (new Set(picks).size !== picks.length) {
      await alert({ title: 'Duplicate Selection', message: 'Please select different projects for each choice.', variant: 'warning' });
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.from('annual_project_applications').insert({
        user_id: user.id,
        academic_year: academicYear,
        pick_1: pick1 || null,
        pick_2: pick2 || null,
        pick_3: pick3 || null,
        essay: essay.trim(),
        status: 'pending',
      });

      if (error) throw error;

      await alert({
        title: 'Application Submitted',
        message: 'Your annual project application has been submitted. Leadership will review your choices and assign you a project.',
        variant: 'success',
      });
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to submit application.';
      if (msg.includes('unique') || msg.includes('duplicate')) {
        await alert({ title: 'Already Submitted', message: 'You have already submitted an application for this academic year.', variant: 'warning' });
      } else {
        await alert({ title: 'Submission Failed', message: msg, variant: 'danger' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const projectTitle = (id: string | null) => {
    if (!id) return '—';
    return projects.find((p) => p.id === id)?.title || 'Unknown';
  };

  const statusBadge = (status: AnnualProjectApplication['status']) => {
    switch (status) {
      case 'pending':
        return (
          <StatusPill tone="amber">
            <Clock size={12} /> Under Review
          </StatusPill>
        );
      case 'assigned':
        return (
          <StatusPill tone="emerald">
            <CheckCircle2 size={12} /> Assigned
          </StatusPill>
        );
      case 'declined':
        return <StatusPill tone="rose">Declined</StatusPill>;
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
    <div style={{ maxWidth: '880px', margin: '0 auto' }} className="studio-enter">
      <StudioHeader
        eyebrow="Annual Allocation"
        title={`Annual Projects ${academicYear}`}
        subtitle="Select your top three project preferences and explain why you deserve to lead them. Leadership assigns leads based on year-long participation."
      />

      <div
        className="studio-well"
        style={{
          padding: '0.95rem 1.15rem',
          backgroundColor: 'var(--accent-soft)',
          borderColor: 'var(--accent-border)',
          marginBottom: '1.35rem',
          display: 'flex',
          gap: '0.75rem',
          alignItems: 'flex-start',
        }}
      >
        <Star size={16} style={{ color: 'var(--accent-text)', marginTop: 2, flexShrink: 0 }} />
        <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)', lineHeight: 1.55 }}>
          <strong>Note:</strong> Annual projects do not count toward your semester project limit. Once submitted, applications cannot be modified or withdrawn — final assignments are made by Leadership.
        </div>
      </div>

      {application ? (
        <div className="studio-card" style={{ padding: '1.6rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.35rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <h2 className="font-display" style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700 }}>
              Your Application
            </h2>
            {statusBadge(application.status)}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div style={{ display: 'grid', gap: '0.55rem' }}>
              {[
                { label: 'First Choice', value: projectTitle(application.pick_1) },
                { label: 'Second Choice', value: projectTitle(application.pick_2) },
                { label: 'Third Choice', value: projectTitle(application.pick_3) },
              ].map(({ label, value }) => (
                <div
                  key={label}
                  className="studio-well"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.75rem 1rem',
                    gap: '1rem',
                  }}
                >
                  <span className="studio-label">{label}</span>
                  <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>{value}</span>
                </div>
              ))}
            </div>

            <div>
              <div className="studio-label" style={{ marginBottom: '0.45rem' }}>
                Your Statement
              </div>
              <div className="studio-well" style={{ padding: '0.95rem 1.05rem', fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
                {application.essay}
              </div>
            </div>

            {application.status === 'assigned' && application.assigned_project_id && (
              <div
                style={{
                  padding: '1.2rem',
                  backgroundColor: 'var(--sig-emerald-bg)',
                  border: '1px solid var(--sig-emerald-border)',
                  borderRadius: '14px',
                }}
              >
                <div className="studio-label" style={{ color: 'var(--sig-emerald-text)', marginBottom: 4 }}>
                  Assigned Annual Project
                </div>
                <div className="font-display" style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: 6 }}>
                  {projectTitle(application.assigned_project_id)}
                </div>
                {application.leadership_notes && (
                  <div style={{ fontSize: '0.84rem', color: 'var(--sig-emerald-text)', marginBottom: 8 }}>
                    {application.leadership_notes}
                  </div>
                )}
                <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: '1rem', lineHeight: 1.55 }}>
                  This annual project has been assigned to you for Semester 1 ({academicYear}). It will automatically appear in <strong>Opportunities &amp; Projects</strong> once Semester 1 begins.
                </div>
                <button
                  type="button"
                  className="studio-btn-primary"
                  onClick={() => {
                    if (onNavigate) {
                      onNavigate('projects');
                    } else {
                      window.history.pushState({}, '', '/project_hub');
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }
                  }}
                >
                  <FileText size={14} /> Open Opportunities &amp; Projects <ArrowRight size={13} />
                </button>
              </div>
            )}

            {application.status === 'declined' && (
              <div style={{ padding: '1rem 1.15rem', backgroundColor: 'var(--sig-rose-bg)', border: '1px solid var(--sig-rose-border)', borderRadius: '12px' }}>
                <div style={{ fontSize: '0.84rem', color: 'var(--sig-rose-text)' }}>
                  <strong>Your application was not selected.</strong>
                  {application.leadership_notes ? ` ${application.leadership_notes}` : ''}
                </div>
              </div>
            )}

            <div className="font-mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)' }}>
              Submitted {new Date(application.submitted_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
            </div>
          </div>
        </div>
      ) : (
        <div className="studio-card" style={{ padding: '1.6rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.65rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <FileText size={18} style={{ color: 'var(--accent-text)' }} />
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.3rem', fontWeight: 700 }}>
                Annual Projects Application ({academicYear})
              </h2>
            </div>
            {activeSemester && <StatusPill tone="cobalt">Active Term: {activeSemester.name}</StatusPill>}
          </div>

          {activeSemester && activeSemester.semester_number === 1 && (
            <div
              className="studio-well"
              style={{
                padding: '0.85rem 1rem',
                backgroundColor: 'var(--sig-amber-bg)',
                borderColor: 'var(--sig-amber-border)',
                color: 'var(--sig-amber-text)',
                fontSize: '0.83rem',
                marginBottom: '1.15rem',
                lineHeight: 1.5,
              }}
            >
              <strong>Semester 2 Notice:</strong> Annual project selection and leadership take place during Semester 2. You may review the offerings below and submit your preferences.
            </div>
          )}

          <p style={{ fontSize: '0.87rem', color: 'var(--text-secondary)', marginBottom: '1.35rem', lineHeight: 1.55 }}>
            Fill out your first three options. Assignments are not guaranteed and reflect your participation throughout the year.
          </p>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
            {[
              { label: 'First Choice', value: pick1, setter: setPick1, required: true },
              { label: 'Second Choice', value: pick2, setter: setPick2, required: false },
              { label: 'Third Choice', value: pick3, setter: setPick3, required: false },
            ].map(({ label, value, setter, required }) => (
              <div key={label}>
                <label className="studio-label" style={{ display: 'block', marginBottom: '0.38rem' }}>
                  {label} {required && <span style={{ color: 'var(--sig-rose-text)' }}>*</span>}
                </label>
                <div style={{ position: 'relative' }}>
                  <select
                    value={value}
                    onChange={(e) => setter(e.target.value)}
                    required={required}
                    className="studio-input"
                    style={{ appearance: 'none', paddingRight: '2.2rem' }}
                  >
                    <option value="">Select a project...</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id} disabled={selectedPicks.has(p.id) && value !== p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={15}
                    style={{ position: 'absolute', right: '0.8rem', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: 'var(--text-muted)' }}
                  />
                </div>
                {value && (
                  <div style={{ marginTop: 6, fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    {projects.find((p) => p.id === value)?.description}
                  </div>
                )}
              </div>
            ))}

            <div>
              <label className="studio-label" style={{ display: 'block', marginBottom: '0.38rem' }}>
                Why do you deserve to lead the projects you picked (#1, #2, #3)? <span style={{ color: 'var(--sig-rose-text)' }}>*</span>
              </label>
              <textarea
                required
                rows={6}
                className="studio-input"
                value={essay}
                onChange={(e) => setEssay(e.target.value)}
                placeholder="Describe your relevant experience, commitment, and why these projects align with your goals..."
                style={{ resize: 'vertical', lineHeight: 1.55 }}
              />
              <div className="font-mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 6 }}>
                {essay.trim().length} characters (min 50)
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="studio-btn-primary" disabled={submitting} style={{ padding: '0.68rem 1.4rem' }}>
                {submitting ? 'Submitting...' : 'Submit Application'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
