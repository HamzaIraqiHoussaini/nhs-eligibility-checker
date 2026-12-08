import React, { useState, useEffect } from 'react';
import {
  Scale,
  AlertTriangle,
  Award,
  Clock,
  Save,
  RotateCcw,
  Sliders,
  Info,
  Users,
  BookOpen,
  Check,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Layers,
  FileText,
  CalendarCheck,
} from 'lucide-react';
import { useChapterRules, DEFAULT_CHAPTER_RULES } from '../../hooks/useChapterRules';
import { useAuth } from '../../context/AuthContext';
import { useConfirm } from '../../context/ConfirmContext';
import type { ChapterRulesConfig, CustomRuleSection } from '../../types/nhs';
import { StatusPill, EmptyCanvas } from '../ui/StudioPrimitives';

export const RulesManagementDesk: React.FC = () => {
  const { user } = useAuth();
  const { confirm, alert } = useConfirm();
  const { rules, loading, saving, updateRules } = useChapterRules();

  // Local editable form state
  const [formData, setFormData] = useState<ChapterRulesConfig>(rules);
  const [hasChanges, setHasChanges] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    if (!loading && rules) {
      setFormData(rules);
      setHasChanges(false);
    }
  }, [loading, rules]);

  const handleChange = <K extends keyof ChapterRulesConfig>(key: K, value: ChapterRulesConfig[K]) => {
    setFormData((prev) => {
      const updated = { ...prev, [key]: value };
      setHasChanges(true);
      return updated;
    });
  };

  const handleAddSection = () => {
    const currentSections = formData.custom_sections || [];
    const newSection: CustomRuleSection = {
      id: `sec_${Date.now()}`,
      title: `Rule Section ${6 + currentSections.length + 1}`,
      content: '',
    };
    handleChange('custom_sections', [...currentSections, newSection]);
  };

  const handleUpdateSection = (id: string, field: 'title' | 'content', value: string) => {
    const updated = (formData.custom_sections || []).map((sec) =>
      sec.id === id ? { ...sec, [field]: value } : sec
    );
    handleChange('custom_sections', updated);
  };

  const handleDeleteSection = async (id: string, title: string) => {
    const confirmed = await confirm({
      title: 'Delete Rule Section',
      message: `Are you sure you want to remove "${title || 'this section'}"? This section will no longer appear on the Chapter Rules page upon saving.`,
      confirmText: 'Delete Section',
      variant: 'danger',
    });
    if (!confirmed) return;

    const updated = (formData.custom_sections || []).filter((sec) => sec.id !== id);
    handleChange('custom_sections', updated);
  };

  const handleMoveSection = (index: number, direction: 'up' | 'down') => {
    const list = [...(formData.custom_sections || [])];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;

    const temp = list[index];
    list[index] = list[targetIdx];
    list[targetIdx] = temp;
    handleChange('custom_sections', list);
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const confirmed = await confirm({
      title: 'Save Chapter Rules & Quotas',
      message: 'Are you sure you want to update the chapter rules and participation quotas? This will immediately apply to all member dashboards, eligibility audits, and chapter rules pages.',
      confirmText: 'Save Rules & Quotas',
      variant: 'success',
    });

    if (!confirmed) return;

    const result = await updateRules(formData, user?.id);
    if (result.success) {
      setHasChanges(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
      await alert({
        title: 'Rules Updated Successfully',
        message: 'The chapter rules, bylaws, and participation quotas have been updated in the portal.',
        variant: 'success',
      });
    } else {
      await alert({
        title: 'Update Failed',
        message: result.error || 'Failed to save chapter rules. Please try again.',
        variant: 'danger',
      });
    }
  };

  const handleRestoreDefaults = async () => {
    const confirmed = await confirm({
      title: 'Restore Chapter Defaults',
      message: 'Reset all participation quotas and rules text back to the default Casablanca American School chapter constitution? Any custom amendments will be reverted.',
      confirmText: 'Restore Defaults',
      variant: 'warning',
    });

    if (!confirmed) return;

    setFormData({
      ...DEFAULT_CHAPTER_RULES,
      id: 'current',
    });
    setHasChanges(true);
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '3.5rem 1.5rem', gap: '0.75rem' }}>
        <div className="spinner" />
        <div className="font-display" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
          Loading Chapter Rules &amp; Quotas Desk...
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem', paddingBottom: '2.5rem' }}>
      {/* Top Action Strip (under Control Studio) */}
      <div
        className="studio-card"
        style={{
          padding: '1.15rem 1.35rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div className="studio-eyebrow" style={{ color: 'var(--accent-text)', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <Scale size={14} /> Rules &amp; Quotas Policies
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', margin: '0.25rem 0 0' }}>
            Configure active semester participation quotas and customize official chapter bylaws.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="studio-btn-secondary"
            onClick={handleRestoreDefaults}
            style={{ fontSize: '0.8rem', padding: '0.48rem 0.95rem' }}
            title="Reset form fields to default CAS chapter constitution"
          >
            <RotateCcw size={14} /> Restore Defaults
          </button>

          <button
            type="button"
            className="studio-btn-primary"
            onClick={() => handleSave()}
            disabled={saving || !hasChanges}
            style={{
              fontSize: '0.82rem',
              padding: '0.5rem 1.15rem',
              opacity: !hasChanges && !saving ? 0.55 : 1,
              cursor: !hasChanges && !saving ? 'not-allowed' : 'pointer',
            }}
          >
            {saving ? (
              <span>Saving...</span>
            ) : saveSuccess ? (
              <>
                <Check size={15} /> Saved
              </>
            ) : (
              <>
                <Save size={15} /> Save Rules &amp; Quotas
              </>
            )}
          </button>
        </div>
      </div>

      {hasChanges && (
        <div
          className="studio-card"
          style={{
            padding: '0.85rem 1.1rem',
            backgroundColor: 'var(--sig-amber-bg)',
            borderColor: 'var(--sig-amber-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.84rem', color: 'var(--sig-amber-text)', fontWeight: 600 }}>
            <AlertTriangle size={16} />
            <span>You have unsaved changes to chapter quotas or rules. Remember to save before navigating away.</span>
          </div>
          <button
            type="button"
            className="studio-btn-primary"
            onClick={() => handleSave()}
            style={{ fontSize: '0.78rem', padding: '0.38rem 0.85rem' }}
          >
            Save Changes
          </button>
        </div>
      )}

      {/* SECTION 1: PARTICIPATION QUOTA CONTROLS */}
      <div className="studio-card" style={{ padding: '1.55rem', borderColor: 'var(--accent-border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1.25rem' }}>
          <Sliders size={20} color="var(--accent)" />
          <div>
            <h2 className="font-display" style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              Semester Participation Quotas
            </h2>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Set the minimum requirements members must satisfy each semester to maintain Good Standing.
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '1rem',
            marginBottom: '1.35rem',
          }}
        >
          {/* Card 1: Projects Led Quota */}
          <div className="studio-well" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span className="studio-label">Pillar: Leadership &amp; Service</span>
                <Award size={16} color="var(--accent)" />
              </div>
              <h3 className="font-display" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.45rem' }}>
                Projects Led Requirement
              </h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem', lineHeight: 1.48 }}>
                Number of approved chapter projects a member must initiate and lead during the semester.
              </p>
            </div>

            <div style={{ paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.85rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={formData.no_projects_led_required}
                  onChange={(e) => handleChange('no_projects_led_required', e.target.checked)}
                  style={{ width: '16px', height: '16px', accentColor: 'var(--accent)' }}
                />
                <span style={{ fontSize: '0.84rem', fontWeight: 600, color: formData.no_projects_led_required ? 'var(--accent-text)' : 'var(--text-primary)' }}>
                  No projects led needed this semester
                </span>
              </label>

              <div style={{ opacity: formData.no_projects_led_required ? 0.45 : 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <label htmlFor="required_projects_led_input" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Required per semester:
                  </label>
                  <input
                    id="required_projects_led_input"
                    type="number"
                    min="1"
                    max="10"
                    className="studio-input font-mono tabular-nums"
                    disabled={formData.no_projects_led_required}
                    value={formData.required_projects_led}
                    onChange={(e) => handleChange('required_projects_led', Math.max(1, parseInt(e.target.value, 10) || 1))}
                    style={{ width: '74px', padding: '0.42rem 0.6rem', fontWeight: 700 }}
                  />
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>project(s) led</span>
                </div>
              </div>

              {formData.no_projects_led_required ? (
                <div style={{ marginTop: '0.65rem', fontSize: '0.74rem', color: 'var(--sig-emerald-text)', fontWeight: 600 }}>
                  *All members are granted an automatic pass for the projects led quota.
                </div>
              ) : (
                <div style={{ marginTop: '0.65rem', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  *Default chapter rule is 1 project led per semester.
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Volunteering Quota */}
          <div className="studio-well" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span className="studio-label">Pillar: Service</span>
                <Users size={16} color="var(--accent)" />
              </div>
              <h3 className="font-display" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.45rem' }}>
                Volunteering Requirement
              </h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem', lineHeight: 1.48 }}>
                Number of chapter projects or initiatives a member must volunteer in during the semester.
              </p>
            </div>

            <div style={{ paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.85rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={formData.no_volunteering_required}
                  onChange={(e) => handleChange('no_volunteering_required', e.target.checked)}
                  style={{ width: '16px', height: '16px', accentColor: 'var(--accent)' }}
                />
                <span style={{ fontSize: '0.84rem', fontWeight: 600, color: formData.no_volunteering_required ? 'var(--accent-text)' : 'var(--text-primary)' }}>
                  No volunteering needed this semester
                </span>
              </label>

              <div style={{ opacity: formData.no_volunteering_required ? 0.45 : 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <label htmlFor="required_volunteering_input" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    Required per semester:
                  </label>
                  <input
                    id="required_volunteering_input"
                    type="number"
                    min="1"
                    max="20"
                    className="studio-input font-mono tabular-nums"
                    disabled={formData.no_volunteering_required}
                    value={formData.required_volunteering}
                    onChange={(e) => handleChange('required_volunteering', Math.max(1, parseInt(e.target.value, 10) || 1))}
                    style={{ width: '74px', padding: '0.42rem 0.6rem', fontWeight: 700 }}
                  />
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>initiative(s)</span>
                </div>
              </div>

              {formData.no_volunteering_required ? (
                <div style={{ marginTop: '0.65rem', fontSize: '0.74rem', color: 'var(--sig-emerald-text)', fontWeight: 600 }}>
                  *All members are granted an automatic pass for the volunteering quota.
                </div>
              ) : (
                <div style={{ marginTop: '0.65rem', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  *Default chapter rule is 2 projects volunteered per semester.
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Semester Proposal Cap */}
          <div className="studio-well" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span className="studio-label">Workload Balance</span>
                <Clock size={16} color="var(--sig-rose-text)" />
              </div>
              <h3 className="font-display" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.45rem' }}>
                Semester Proposal Limit Cap
              </h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem', lineHeight: 1.48 }}>
                Maximum number of active project proposals a single member may submit and lead per semester.
              </p>
            </div>

            <div style={{ paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <label htmlFor="max_projects_cap_input" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Cap per semester:
                </label>
                <input
                  id="max_projects_cap_input"
                  type="number"
                  min="1"
                  max="10"
                  className="studio-input font-mono tabular-nums"
                  value={formData.max_projects_per_semester}
                  onChange={(e) => handleChange('max_projects_per_semester', Math.max(1, parseInt(e.target.value, 10) || 2))}
                  style={{ width: '74px', padding: '0.42rem 0.6rem', fontWeight: 700 }}
                />
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>max projects</span>
              </div>
              <div style={{ marginTop: '0.65rem', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                *Standard chapter maximum is 2 projects / semester (4 projects / year).
              </div>
            </div>
          </div>

          {/* Card 4: Unexcused Absences for Probation */}
          <div className="studio-well" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span className="studio-label">Attendance Governance</span>
                <CalendarCheck size={16} color="var(--sig-rose-text)" />
              </div>
              <h3 className="font-display" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.45rem' }}>
                Absences for Probation
              </h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem', lineHeight: 1.48 }}>
                Number of unexcused meeting absences in a single semester that automatically triggers chapter probation.
              </p>
            </div>

            <div style={{ paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <label htmlFor="absences_for_probation_input" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Absences threshold:
                </label>
                <input
                  id="absences_for_probation_input"
                  type="number"
                  min="1"
                  max="10"
                  className="studio-input font-mono tabular-nums"
                  value={formData.absences_for_probation ?? 2}
                  onChange={(e) => handleChange('absences_for_probation', Math.max(1, parseInt(e.target.value, 10) || 2))}
                  style={{ width: '74px', padding: '0.42rem 0.6rem', fontWeight: 700 }}
                />
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>absences</span>
              </div>
              <div style={{ marginTop: '0.65rem', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                *Default chapter rule is 2 unexcused absences per semester.
              </div>
            </div>
          </div>

          {/* Card 5: Tardies to Unexcused Absence Conversion */}
          <div className="studio-well" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span className="studio-label">Attendance Conversion</span>
                <Clock size={16} color="var(--accent)" />
              </div>
              <h3 className="font-display" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.45rem' }}>
                Tardies per Absence
              </h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1rem', lineHeight: 1.48 }}>
                Number of recorded meeting tardies that convert into one (1) unexcused meeting absence.
              </p>
            </div>

            <div style={{ paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <label htmlFor="tardies_per_absence_input" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Conversion ratio:
                </label>
                <input
                  id="tardies_per_absence_input"
                  type="number"
                  min="1"
                  max="10"
                  className="studio-input font-mono tabular-nums"
                  value={formData.tardies_per_absence ?? 3}
                  onChange={(e) => handleChange('tardies_per_absence', Math.max(1, parseInt(e.target.value, 10) || 3))}
                  style={{ width: '74px', padding: '0.42rem 0.6rem', fontWeight: 700 }}
                />
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>tardies = 1 absence</span>
              </div>
              <div style={{ marginTop: '0.65rem', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                *Default rule is 3 tardies = 1 unexcused absence.
              </div>
            </div>
          </div>
        </div>

        {/* Live Preview Bar */}
        <div
          className="studio-card"
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent-border)',
          }}
        >
          <div className="studio-eyebrow" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--accent-text)', marginBottom: '0.5rem' }}>
            <Info size={14} /> Member Dashboard Live Preview
          </div>
          <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)', lineHeight: 1.55 }}>
            With these settings active, members will see:
            <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.25rem', color: 'var(--text-secondary)' }}>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Projects Led Quota:</strong>{' '}
                {formData.no_projects_led_required
                  ? 'Waived (No projects led required this term)'
                  : `Must lead at least ${formData.required_projects_led} project(s)`}
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Volunteering Quota:</strong>{' '}
                {formData.no_volunteering_required
                  ? 'Waived (No volunteering required this term)'
                  : `Must volunteer in at least ${formData.required_volunteering} initiative(s)`}
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Meeting Attendance Rules:</strong>{' '}
                {formData.absences_for_probation ?? 2} unexcused absence{(formData.absences_for_probation ?? 2) === 1 ? '' : 's'} trigger automatic probation (Every {formData.tardies_per_absence ?? 3} tardies = 1 unexcused absence).
              </li>
              {formData.no_projects_led_required && formData.no_volunteering_required && (
                <li style={{ color: 'var(--sig-emerald-text)', fontWeight: 600 }}>
                  All members automatically satisfy semester participation requirements.
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>

      {/* SECTION 2: OFFICIAL CHAPTER RULES & BYLAWS CUSTOMIZATION */}
      <div className="studio-card" style={{ padding: '1.55rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1.25rem' }}>
          <BookOpen size={20} color="var(--text-primary)" />
          <div>
            <h2 className="font-display" style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              Official Chapter Rules &amp; Bylaws Content
            </h2>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Customize and clarify chapter guidelines displayed on the member rules page and candidate screener.
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div>
            <label htmlFor="academic_rules_summary_input" style={{ display: 'block', fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.9rem', marginBottom: '0.25rem' }}>
              1. Academic Standing &amp; GPA Standards Summary
            </label>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: '0 0 0.45rem' }}>
              Summarizes Grade 10 vs 11/12 criteria, 4 IB HL candidate exceptions, and conduct mark limits.
            </p>
            <textarea
              id="academic_rules_summary_input"
              rows={3}
              className="studio-input"
              value={formData.academic_rules_summary || ''}
              onChange={(e) => handleChange('academic_rules_summary', e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="participation_rules_summary_input" style={{ display: 'block', fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.9rem', marginBottom: '0.25rem' }}>
              2. Participation &amp; Service Expectations
            </label>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: '0 0 0.45rem' }}>
              Explains project leadership, service-based project requirements, and volunteer obligations.
            </p>
            <textarea
              id="participation_rules_summary_input"
              rows={3}
              className="studio-input"
              value={formData.participation_rules_summary || ''}
              onChange={(e) => handleChange('participation_rules_summary', e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="probation_rules_summary_input" style={{ display: 'block', fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.9rem', marginBottom: '0.25rem' }}>
              3. Chapter Probation Triggers
            </label>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: '0 0 0.45rem' }}>
              Criteria for issuing Chapter Probation (academic deficiency, meeting absences, participation deficits).
            </p>
            <textarea
              id="probation_rules_summary_input"
              rows={3}
              className="studio-input"
              value={formData.probation_rules_summary || ''}
              onChange={(e) => handleChange('probation_rules_summary', e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="dismissal_rules_summary_input" style={{ display: 'block', fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.9rem', marginBottom: '0.25rem' }}>
              4. Dismissal &amp; Account Restriction Policies
            </label>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: '0 0 0.45rem' }}>
              Grounds for automatic membership revocation, credential removal, and loss of graduation honors.
            </p>
            <textarea
              id="dismissal_rules_summary_input"
              rows={3}
              className="studio-input"
              value={formData.dismissal_rules_summary || ''}
              onChange={(e) => handleChange('dismissal_rules_summary', e.target.value)}
            />
          </div>

          <div className="studio-well" style={{ padding: '1.2rem' }}>
            <label htmlFor="custom_bylaws_input" style={{ display: 'block', fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.92rem', marginBottom: '0.3rem' }}>
              5. Additional Chapter Bylaws &amp; Executive Notes
            </label>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '0 0 0.65rem', lineHeight: 1.48 }}>
              Use this section for special semester directives, chapter amendments, meeting tardiness policies, or executive council resolutions. Published directly on Chapter Rules.
            </p>
            <textarea
              id="custom_bylaws_input"
              rows={5}
              className="studio-input"
              placeholder="e.g. 2026 Executive Council Resolution: All project proposals must be submitted at least 14 days prior to event execution date..."
              value={formData.custom_bylaws || ''}
              onChange={(e) => handleChange('custom_bylaws', e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* SECTION 3: DYNAMIC CUSTOM RULE SECTIONS */}
      <div className="studio-card" style={{ padding: '1.55rem', borderColor: 'var(--accent-border)' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '1rem',
            marginBottom: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <Layers size={20} color="var(--accent-text)" />
            <div>
              <h2 className="font-display" style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                Custom Rule Sections
              </h2>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                Add custom numbered sections that will be rendered directly on the official Chapter Rules page.
              </div>
            </div>
          </div>

          <button
            type="button"
            className="studio-btn-primary"
            onClick={handleAddSection}
            style={{ fontSize: '0.82rem', padding: '0.5rem 1rem' }}
          >
            <Plus size={15} /> Add New Section
          </button>
        </div>

        {!formData.custom_sections || formData.custom_sections.length === 0 ? (
          <div className="studio-well" style={{ padding: '1rem' }}>
            <EmptyCanvas
              icon={<FileText size={24} />}
              title="No Custom Sections Added Yet"
              description="Add custom sections for Attendance Demerits, Community Service Partners, Officer Transition Rules, or Graduation Regalia Criteria."
              action={
                <button type="button" className="studio-btn-secondary" onClick={handleAddSection}>
                  <Plus size={14} /> Add First Section
                </button>
              }
            />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            {formData.custom_sections.map((section, idx) => (
              <div key={section.id} className="studio-well" style={{ padding: '1.25rem' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.85rem',
                    paddingBottom: '0.65rem',
                    borderBottom: '1px solid var(--border-subtle)',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <StatusPill tone="cobalt">Section {6 + idx + 1}</StatusPill>
                    <span style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {section.title || `Untitled Section ${idx + 1}`}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <button
                      type="button"
                      className="studio-btn-secondary"
                      disabled={idx === 0}
                      onClick={() => handleMoveSection(idx, 'up')}
                      title="Move section up"
                      style={{ padding: '0.32rem 0.55rem', opacity: idx === 0 ? 0.35 : 1 }}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="studio-btn-secondary"
                      disabled={idx === (formData.custom_sections?.length || 0) - 1}
                      onClick={() => handleMoveSection(idx, 'down')}
                      title="Move section down"
                      style={{ padding: '0.32rem 0.55rem', opacity: idx === (formData.custom_sections?.length || 0) - 1 ? 0.35 : 1 }}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="studio-btn-danger"
                      onClick={() => handleDeleteSection(section.id, section.title)}
                      title="Delete section"
                      style={{ padding: '0.32rem 0.55rem' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  <div>
                    <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>Section Title</label>
                    <input
                      type="text"
                      className="studio-input"
                      placeholder="e.g. Officer Elections & Executive Board Qualifications"
                      value={section.title}
                      onChange={(e) => handleUpdateSection(section.id, 'title', e.target.value)}
                      style={{ fontWeight: 600 }}
                    />
                  </div>

                  <div>
                    <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>Section Content &amp; Rules Text</label>
                    <textarea
                      rows={4}
                      className="studio-input"
                      placeholder="Enter the rules, guidelines, eligibility criteria, or procedures for this section..."
                      value={section.content}
                      onChange={(e) => handleUpdateSection(section.id, 'content', e.target.value)}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Global Bottom Save Bar */}
      <div
        className="studio-card"
        style={{
          padding: '1.1rem 1.4rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          {rules.updated_at ? (
            <span className="font-mono" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Last saved: {new Date(rules.updated_at).toLocaleString()}
            </span>
          ) : (
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Chapter default constitution active
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="studio-btn-secondary"
            onClick={handleRestoreDefaults}
            style={{ fontSize: '0.82rem', padding: '0.5rem 1rem' }}
          >
            <RotateCcw size={14} /> Restore Defaults
          </button>

          <button
            type="button"
            className="studio-btn-primary"
            onClick={() => handleSave()}
            disabled={saving || !hasChanges}
            style={{
              fontSize: '0.84rem',
              padding: '0.52rem 1.3rem',
              opacity: !hasChanges && !saving ? 0.55 : 1,
              cursor: !hasChanges && !saving ? 'not-allowed' : 'pointer',
            }}
          >
            {saving ? 'Saving...' : saveSuccess ? 'Saved' : 'Save Rules & Quotas'}
          </button>
        </div>
      </div>
    </div>
  );
};
