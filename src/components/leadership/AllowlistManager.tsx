import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useConfirm } from '../../context/ConfirmContext';
import type { AllowlistEntry, UserRole } from '../../types/nhs';
import { getRestorationEligibility, getRestoredProfilePayload } from '../../lib/probation';
import { sendMemberWelcomeEmail } from '../../lib/emailService';
import { MemberWelcomeMailModal } from './MemberWelcomeMailModal';
import {
  UserPlus,
  Trash2,
  ShieldCheck,
  RefreshCw,
  Archive,
  UserMinus,
  RotateCcw,
  Copy,
  Check,
  X,
} from 'lucide-react';
import { SegmentedControl, StatusPill, EmptyCanvas } from '../ui/StudioPrimitives';

function generateAccessCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let randomStr = '';
  const array = new Uint8Array(20);
  crypto.getRandomValues(array);
  for (let i = 0; i < 20; i++) {
    randomStr += chars[array[i] % chars.length];
  }
  return `CAS-${randomStr}`;
}

interface MailModalState {
  email: string;
  fullName: string;
  role: UserRole;
  code: string;
  isReset?: boolean;
  deliveryStatus: 'sending' | 'sent' | 'simulated' | 'failed';
  errorMessage?: string | null;
  gmailComposeUrl?: string;
}

function getEntryDisplayName(item: { first_name?: string | null; last_name?: string | null; full_name?: string | null; email?: string }): string {
  if (item.first_name && item.last_name) return `${item.first_name} ${item.last_name}`;
  if (item.first_name) return item.first_name;
  if (item.full_name) return item.full_name;
  if (item.email) return item.email.split('@')[0];
  return '—';
}

const SUPERADMIN_EMAIL = 'hiraqihoussaini@cas.ac.ma';

export const AllowlistManager: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const { confirm, alert } = useConfirm();
  const isSuperadmin = user?.email?.toLowerCase() === SUPERADMIN_EMAIL;

  const [entries, setEntries] = useState<AllowlistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewTab, setViewTab] = useState<'active' | 'archived'>('active');

  // Single Add Form
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [role, setRole] = useState<UserRole>('member');
  const [studentGrade, setStudentGrade] = useState<number>(11);
  const [provisioning, setProvisioning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Mail Modal state (Automated Dispatch)
  const [mailModalState, setMailModalState] = useState<MailModalState | null>(null);
  const [resendingMail, setResendingMail] = useState(false);

  // Enum migration help modal
  const [showEnumModal, setShowEnumModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const loadAllowlist = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('allowlist')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setEntries((data as AllowlistEntry[]) || []);
    } catch (err) {
      console.error('Failed loading allowlist:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllowlist();
  }, []);

  const handleAuthorizeAndGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return;

    if (role === 'leadership') {
      await alert({
        title: 'Promotion Required',
        message: 'Accounts cannot be provisioned directly as Chapter Leadership. Please onboard the student as a Member first, then promote them to Leadership using the "Promote to Leader" button in the active accounts table.',
        variant: 'warning',
      });
      return;
    }

    setProvisioning(true);
    setErrorMsg(null);

    const generatedCode = generateAccessCode();
    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const memberName = cleanFirst && cleanLast
      ? `${cleanFirst} ${cleanLast}`
      : (cleanFirst || cleanLast || cleanEmail.split('@')[0]);

    try {
      const { data, error } = await supabase.rpc('provision_member', {
        p_email: cleanEmail,
        p_full_name: memberName,
        p_role: role,
        p_password: generatedCode,
        p_first_name: cleanFirst || null,
        p_last_name: cleanLast || null,
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      if (role !== 'supervisor' && role !== 'administrator') {
        await supabase
          .from('profiles')
          .update({ grade_level: studentGrade })
          .eq('email', cleanEmail);
      } else {
        await supabase
          .from('profiles')
          .update({ grade_level: null })
          .eq('email', cleanEmail);
      }

      // Immediately open modal in "sending" status
      setMailModalState({
        email: cleanEmail,
        fullName: memberName,
        role,
        code: generatedCode,
        isReset: false,
        deliveryStatus: 'sending',
        errorMessage: null,
      });

      // Automatically dispatch credentials email without requiring manual click
      sendMemberWelcomeEmail({
        recipientEmail: cleanEmail,
        recipientName: memberName,
        role,
        code: generatedCode,
        isReset: false,
      }).then((result) => {
        setMailModalState((prev) =>
          prev && prev.code === generatedCode
            ? {
                ...prev,
                deliveryStatus: result.status === 'sent' ? 'sent' : result.status === 'simulated' ? 'simulated' : 'failed',
                errorMessage: result.error || null,
                gmailComposeUrl: result.gmailComposeUrl,
              }
            : prev
        );
      }).catch((sendErr: any) => {
        setMailModalState((prev) =>
          prev && prev.code === generatedCode
            ? {
                ...prev,
                deliveryStatus: 'failed',
                errorMessage: sendErr?.message || 'Automatic email dispatch failed',
              }
            : prev
        );
      });

      setEmail('');
      setFirstName('');
      setLastName('');
      setRole('member');
      setStudentGrade(11);
      await loadAllowlist();
    } catch (err: any) {
      console.error('Provisioning failed:', err);
      const rawMsg = (err.message || '').toLowerCase();
      if (rawMsg.includes('enum user_role') || rawMsg.includes('administrator')) {
        setShowEnumModal(true);
        setErrorMsg('Database configuration required: The "administrator" role must be enabled in your Supabase Postgres schema. A 1-click instruction dialog is now open.');
      } else {
        setErrorMsg(err.message || 'Failed to provision member account.');
      }
    } finally {
      setProvisioning(false);
    }
  };

  const handleResetCode = async (entry: AllowlistEntry) => {
    if (entry.role === 'leadership' && !isSuperadmin) {
      await alert({
        title: 'Action Restricted',
        message: 'Leadership policy: Only the Chapter Superadmin can reset Leadership access codes.',
        variant: 'warning',
      });
      return;
    }

    const confirmed = await confirm({
      title: 'Reset Access Code',
      message: `Generate a new access code for ${entry.email}? Their old code will be invalidated immediately.`,
      confirmText: 'Reset Code',
      variant: 'warning',
    });
    if (!confirmed) return;

    const displayName = getEntryDisplayName(entry);
    const newCode = generateAccessCode();
    setProvisioning(true);

    try {
      const { data, error } = await supabase.rpc('provision_member', {
        p_email: entry.email,
        p_full_name: displayName,
        p_role: entry.role,
        p_password: newCode,
        p_first_name: entry.first_name || null,
        p_last_name: entry.last_name || null,
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      // Immediately open modal in "sending" status
      setMailModalState({
        email: entry.email,
        fullName: displayName,
        role: entry.role,
        code: newCode,
        isReset: true,
        deliveryStatus: 'sending',
        errorMessage: null,
      });

      // Automatically dispatch reset email
      sendMemberWelcomeEmail({
        recipientEmail: entry.email,
        recipientName: displayName,
        role: entry.role,
        code: newCode,
        isReset: true,
      }).then((result) => {
        setMailModalState((prev) =>
          prev && prev.code === newCode
            ? {
                ...prev,
                deliveryStatus: result.status === 'sent' ? 'sent' : result.status === 'simulated' ? 'simulated' : 'failed',
                errorMessage: result.error || null,
                gmailComposeUrl: result.gmailComposeUrl,
              }
            : prev
        );
      }).catch((sendErr: any) => {
        setMailModalState((prev) =>
          prev && prev.code === newCode
            ? {
                ...prev,
                deliveryStatus: 'failed',
                errorMessage: sendErr?.message || 'Automatic email dispatch failed',
              }
            : prev
        );
      });
    } catch (err: any) {
      await alert({
        title: 'Reset Failed',
        message: `Failed to reset access code: ${err.message}`,
        variant: 'danger',
      });
    } finally {
      setProvisioning(false);
    }
  };

  const handleResendWelcomeMail = async (customNotes?: string) => {
    if (!mailModalState) return;
    setResendingMail(true);
    try {
      const result = await sendMemberWelcomeEmail({
        recipientEmail: mailModalState.email,
        recipientName: mailModalState.fullName,
        role: mailModalState.role,
        code: mailModalState.code,
        isReset: mailModalState.isReset,
        customNotes,
      });
      setMailModalState((prev) =>
        prev
          ? {
              ...prev,
              deliveryStatus: result.status === 'sent' ? 'sent' : result.status === 'simulated' ? 'simulated' : 'failed',
              errorMessage: result.error || null,
              gmailComposeUrl: result.gmailComposeUrl,
            }
          : null
      );
    } catch (err: any) {
      setMailModalState((prev) =>
        prev
          ? {
              ...prev,
              deliveryStatus: 'failed',
              errorMessage: err.message || 'Resend failed',
            }
          : null
      );
    } finally {
      setResendingMail(false);
    }
  };

  // Promote Member to Leadership
  const handlePromoteToLeadership = async (entry: AllowlistEntry) => {
    const displayName = getEntryDisplayName(entry);
    const confirmed = await confirm({
      title: 'Promote to Chapter Leadership',
      message: `Are you sure you want to promote ${displayName} to Chapter Leadership?`,
      details: 'This grants leadership privileges, project review abilities, and treasury access.',
      confirmText: 'Promote Member',
      variant: 'info',
    });
    if (!confirmed) return;

    try {
      const [allowlistRes, profileRes] = await Promise.all([
        supabase.from('allowlist').update({ role: 'leadership' }).eq('email', entry.email),
        supabase.from('profiles').update({ role: 'leadership' }).eq('email', entry.email),
      ]);
      if (allowlistRes.error) throw allowlistRes.error;
      if (profileRes.error) throw profileRes.error;
      await loadAllowlist();
      await alert({
        title: 'Promotion Successful',
        message: `${displayName} has been promoted to Leadership.`,
        variant: 'success',
      });
    } catch (err: any) {
      await alert({
        title: 'Promotion Failed',
        message: `Failed to promote member: ${err.message}`,
        variant: 'danger',
      });
    }
  };

  // Self-demote leader to "past leader"
  const handleSelfDemote = async () => {
    if (!user?.email) return;
    if (isSuperadmin) {
      await alert({
        title: 'Action Prohibited',
        message: 'The primary Superadmin cannot demote themselves.',
        variant: 'warning',
      });
      return;
    }

    const confirmed = await confirm({
      title: 'Step Down from Leadership',
      message: 'Are you sure you want to step down from Leadership and become a "Past Leader"?',
      details: 'You will transition to past leadership standing and release administrative privileges.',
      confirmText: 'Step Down',
      variant: 'warning',
    });
    if (!confirmed) return;

    try {
      await supabase.from('allowlist').update({ role: 'past_leadership' }).eq('email', user.email);
      await supabase.from('profiles').update({ role: 'past_leadership' }).eq('id', user.id);
      await refreshProfile();
      await loadAllowlist();
      await alert({
        title: 'Standing Updated',
        message: 'You have stepped down to Past Leader status.',
        variant: 'info',
      });
    } catch (err: any) {
      await alert({
        title: 'Action Failed',
        message: `Failed to step down: ${err.message}`,
        variant: 'danger',
      });
    }
  };

  // Archive Account (e.g. past_member, kicked_out, etc.)
  const handleArchiveAccount = async (targetEmail: string, archiveRole: UserRole) => {
    if (targetEmail.toLowerCase() === SUPERADMIN_EMAIL) {
      await alert({
        title: 'Action Prohibited',
        message: 'The primary Superadmin cannot be archived.',
        variant: 'warning',
      });
      return;
    }

    const confirmed = await confirm({
      title: 'Archive Chapter Account',
      message: `Move ${targetEmail} to status: ${archiveRole}?`,
      confirmText: 'Archive Account',
      variant: 'warning',
    });
    if (!confirmed) return;

    try {
      await supabase.from('allowlist').update({ role: archiveRole }).eq('email', targetEmail);
      await supabase.from('profiles').update({
        role: archiveRole,
        is_restricted: archiveRole === 'kicked_out',
        restricted_reason: archiveRole === 'kicked_out' ? 'Dismissed from CAS NHS.' : null,
        restricted_at: archiveRole === 'kicked_out' ? new Date().toISOString() : null,
      }).eq('email', targetEmail);
      await loadAllowlist();
    } catch (err: any) {
      await alert({
        title: 'Archive Failed',
        message: `Failed to archive account: ${err.message}`,
        variant: 'danger',
      });
    }
  };

  // Restore Account from Archive to Active Member
  const handleRestoreAccount = async (targetEmail: string) => {
    // Fetch profile to see if currently kicked_out / restricted
    const { data: profileData } = await supabase
      .from('profiles')
      .select('is_restricted, role, restricted_at, probation_updated_at, probation_notes, full_name')
      .eq('email', targetEmail)
      .maybeSingle();

    const isRestrictedTarget = Boolean(profileData?.is_restricted || profileData?.role === 'kicked_out');

    if (isRestrictedTarget) {
      const eligibility = getRestorationEligibility(profileData);
      if (!eligibility.canRestore) {
        await alert({
          title: 'Cannot Restore Dismissed Account',
          message: eligibility.reason,
          variant: 'danger',
        });
        return;
      }

      const confirmed = await confirm({
        title: 'Restore Chapter Member',
        message: `Restore dismissed member ${profileData?.full_name || targetEmail} (${targetEmail})?`,
        details: `This account was dismissed on ${eligibility.restrictedDate ? eligibility.restrictedDate.toLocaleDateString() : 'prior date'}. Restoring within the 7-day appeal window (${eligibility.timeRemainingText}) will lift the account restriction, return role to 'member', and place them on Chapter Probation #1.`,
        confirmText: 'Restore to Probation #1',
        variant: 'warning',
      });
      if (!confirmed) return;

      try {
        const updatePayload = getRestoredProfilePayload(profileData?.probation_notes);
        await supabase.from('profiles').update(updatePayload).eq('email', targetEmail);
        await supabase.from('allowlist').update({ role: 'member' }).eq('email', targetEmail);
        await loadAllowlist();
        await alert({
          title: 'Account Restored',
          message: `${targetEmail} has been restored to active Member status on Chapter Probation #1.`,
          variant: 'success',
        });
      } catch (err: any) {
        await alert({
          title: 'Restore Failed',
          message: `Failed to restore account: ${err.message}`,
          variant: 'danger',
        });
      }
      return;
    }

    const confirmed = await confirm({
      title: 'Restore Chapter Member',
      message: `Restore ${targetEmail} back to active Member standing?`,
      confirmText: 'Restore Member',
      variant: 'success',
    });
    if (!confirmed) return;

    try {
      await supabase.from('allowlist').update({ role: 'member' }).eq('email', targetEmail);
      await supabase.from('profiles').update({
        role: 'member',
        is_restricted: false,
        restricted_reason: null,
        restricted_at: null,
      }).eq('email', targetEmail);
      await loadAllowlist();
      await alert({
        title: 'Account Restored',
        message: `${targetEmail} has been restored to active Member standing.`,
        variant: 'success',
      });
    } catch (err: any) {
      await alert({
        title: 'Restore Failed',
        message: `Failed to restore account: ${err.message}`,
        variant: 'danger',
      });
    }
  };

  // Permanent Account Deletion (Superadmin only)
  const handlePermanentlyDeleteAccount = async (targetEmail: string) => {
    if (!isSuperadmin) {
      await alert({
        title: 'Permission Denied',
        message: 'Only the Chapter Superadmin (hiraqihoussaini@cas.ac.ma) can permanently delete accounts.',
        variant: 'danger',
      });
      return;
    }

    if (targetEmail.toLowerCase() === SUPERADMIN_EMAIL) {
      await alert({
        title: 'Action Prohibited',
        message: 'The primary Superadmin account cannot be deleted.',
        variant: 'warning',
      });
      return;
    }

    const confirmed = await confirm({
      title: 'Permanently Delete Member Account',
      message: `Are you sure you want to permanently delete ${targetEmail}?`,
      details: 'This will completely erase credentials, profile, and allowlist records from the CAS NHS system. This action cannot be undone.',
      confirmText: 'Permanently Delete',
      variant: 'danger',
    });
    if (!confirmed) return;

    try {
      const { error: rpcErr } = await supabase.rpc('delete_member_account', {
        target_email: targetEmail,
      });

      if (rpcErr) {
        throw new Error(rpcErr.message);
      }

      await loadAllowlist();
      await alert({
        title: 'Account Deleted',
        message: `Account ${targetEmail} has been permanently deleted from CAS NHS.`,
        variant: 'success',
      });
    } catch (err: any) {
      await alert({
        title: 'Delete Failed',
        message: `Failed to delete account: ${err.message}`,
        variant: 'danger',
      });
    }
  };

  const activeEntries = entries.filter((e) => !['past_leadership', 'past_member', 'past_supervisor', 'kicked_out'].includes(e.role));
  const archivedEntries = entries.filter((e) => ['past_leadership', 'past_member', 'past_supervisor', 'kicked_out'].includes(e.role));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem', paddingBottom: '2.5rem' }}>
      {/* Top Action Strip (under App's People Studio header) */}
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
            <ShieldCheck size={14} /> Onboarding &amp; Access Governance
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', marginTop: '0.25rem', marginBottom: 0 }}>
            Provision one-time passcodes, manage leadership promotions, and inspect archived chapter accounts.
          </p>
        </div>

        {!isSuperadmin && (
          <button
            type="button"
            className="studio-btn-danger"
            style={{ fontSize: '0.8rem' }}
            onClick={handleSelfDemote}
            title="Step down to Past Leader status"
          >
            <UserMinus size={14} /> Demote Myself to Past Leader
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="studio-card" style={{ padding: '0.85rem 1rem', backgroundColor: 'var(--sig-rose-bg)', borderColor: 'var(--sig-rose-border)', color: 'var(--sig-rose-text)', fontSize: '0.85rem' }}>
          {errorMsg}
        </div>
      )}

      {/* Telemetry Metric Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
          gap: '0.85rem',
        }}
      >
        <div className="studio-card" style={{ padding: '1.15rem 1.25rem' }}>
          <div className="studio-label" style={{ marginBottom: '0.3rem' }}>Active Inducted Members</div>
          <div className="font-display tabular-nums" style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.05 }}>
            {activeEntries.filter((e) => e.role === 'member').length}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>Good chapter standing</div>
        </div>

        <div className="studio-card" style={{ padding: '1.15rem 1.25rem' }}>
          <div className="studio-label" style={{ marginBottom: '0.3rem', color: 'var(--accent-text)' }}>Leadership Core</div>
          <div className="font-display tabular-nums" style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--accent-text)', lineHeight: 1.05 }}>
            {activeEntries.filter((e) => e.role === 'leadership').length}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>Active executive council</div>
        </div>

        <div className="studio-card" style={{ padding: '1.15rem 1.25rem' }}>
          <div className="studio-label" style={{ marginBottom: '0.3rem' }}>Faculty &amp; Administrators</div>
          <div className="font-display tabular-nums" style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--sig-emerald-text)', lineHeight: 1.05 }}>
            {activeEntries.filter((e) => e.role === 'supervisor' || e.role === 'administrator').length}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>Advisors &amp; Executive reviewers</div>
        </div>

        <div className="studio-card" style={{ padding: '1.15rem 1.25rem' }}>
          <div className="studio-label" style={{ marginBottom: '0.3rem' }}>Archived Accounts</div>
          <div className="font-display tabular-nums" style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text-secondary)', lineHeight: 1.05 }}>
            {archivedEntries.length}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>Alumni, past leaders &amp; exits</div>
        </div>
      </div>

      {/* Onboarding Workbench Card */}
      <div className="studio-card" style={{ padding: '1.45rem 1.55rem' }}>
        <div style={{ marginBottom: '1.15rem' }}>
          <h3 className="font-display" style={{ fontSize: '1.22rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.3rem' }}>
            Onboard New Student, Chapter Advisor or Administrator
          </h3>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
            To designate Chapter Leadership officers, onboard them as a <strong>Member (Student)</strong> first, then click <strong>&ldquo;Promote to Leader&rdquo;</strong> in the active accounts table below.
          </p>
        </div>

        <form
          onSubmit={handleAuthorizeAndGenerate}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: '0.75rem',
            alignItems: 'flex-end',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>CAS Email *</label>
            <input type="email" required className="studio-input" placeholder="name@cas.ac.ma" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>

          <div style={{ minWidth: 0 }}>
            <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>First Name *</label>
            <input type="text" required className="studio-input" placeholder="First Name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          </div>

          <div style={{ minWidth: 0 }}>
            <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>Last Name *</label>
            <input type="text" required className="studio-input" placeholder="Last Name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
          </div>

          <div style={{ minWidth: 0 }}>
            <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>Role *</label>
            <select className="studio-input" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
              <option value="member">Member (Student)</option>
              <option value="supervisor">Supervisor (Faculty Advisor)</option>
              <option value="administrator">Administrator (Executive Reviewer)</option>
            </select>
          </div>

          {role !== 'supervisor' && role !== 'administrator' && (
            <div style={{ minWidth: 0 }}>
              <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>Grade Level *</label>
              <select className="studio-input" value={studentGrade} onChange={(e) => setStudentGrade(Number(e.target.value))}>
                <option value={10}>Grade 10</option>
                <option value={11}>Grade 11</option>
                <option value={12}>Grade 12</option>
              </select>
            </div>
          )}

          <button type="submit" className="studio-btn-primary" disabled={provisioning} style={{ padding: '0.58rem 1rem', justifyContent: 'center', whiteSpace: 'nowrap' }}>
            <UserPlus size={14} />
            {provisioning ? 'Generating...' : 'Authorize & Generate Code'}
          </button>
        </form>

        {(role === 'supervisor' || role === 'administrator') && (
          <div style={{ marginTop: '0.75rem', fontSize: '0.76rem', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
            {role === 'administrator'
              ? 'Chapter Administrators hold executive review privileges. No high school grade level will be assigned.'
              : 'Chapter Supervisors are faculty teachers. No high school grade level will be assigned.'}
          </div>
        )}
      </div>

      {/* Tabs: Active Accounts vs Archive */}
      <div>
        <SegmentedControl<'active' | 'archived'>
          options={[
            { value: 'active', label: 'Active Chapter Accounts', count: activeEntries.length },
            { value: 'archived', label: 'Account Archive', count: archivedEntries.length, icon: <Archive size={13} /> },
          ]}
          value={viewTab}
          onChange={(val) => setViewTab(val)}
        />
      </div>

      {/* Account Directory Table */}
      <div className="studio-card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="studio-table">
          <thead>
            <tr>
              <th>Account</th>
              <th>Name</th>
              <th>Chapter Role</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={4} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  Loading accounts...
                </td>
              </tr>
            ) : viewTab === 'active' ? (
              activeEntries.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: '2rem' }}>
                    <EmptyCanvas icon={<UserPlus size={22} />} title="No active members" description="Provision a member above to grant portal access." />
                  </td>
                </tr>
              ) : (
                activeEntries.map((item) => {
                  const isItemLeader = item.role === 'leadership';
                  const canResetThisCode = !isItemLeader || isSuperadmin;

                  return (
                    <tr key={item.email}>
                      <td>
                        <div className="font-mono" style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.84rem' }}>{item.email}</div>
                      </td>
                      <td style={{ color: 'var(--text-secondary)' }}>{getEntryDisplayName(item)}</td>
                      <td>
                        <StatusPill
                          tone={
                            item.role === 'administrator'
                              ? 'amber'
                              : item.role === 'leadership'
                              ? 'cobalt'
                              : item.role === 'supervisor'
                              ? 'emerald'
                              : 'neutral'
                          }
                          style={{ textTransform: 'capitalize' }}
                        >
                          {item.role === 'administrator' ? 'Administrator' : item.role}
                        </StatusPill>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.45rem', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
                          {canResetThisCode ? (
                            <button
                              type="button"
                              className="studio-btn-secondary"
                              style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem' }}
                              title="Generate a new one-time passcode for this member"
                              onClick={() => handleResetCode(item)}
                            >
                              <RefreshCw size={12} /> Reset Code
                            </button>
                          ) : (
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontStyle: 'italic', padding: '0.2rem 0.4rem' }}>
                              Protected (Superadmin only)
                            </span>
                          )}

                          {item.role === 'member' && (
                            <button
                              type="button"
                              className="studio-btn-secondary"
                              style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem', color: 'var(--accent-text)', borderColor: 'var(--accent-border)' }}
                              title="Promote this member to chapter leadership"
                              onClick={() => handlePromoteToLeadership(item)}
                            >
                              Promote to Leader
                            </button>
                          )}

                          {item.email.toLowerCase() !== SUPERADMIN_EMAIL && (
                            <button
                              type="button"
                              className="studio-btn-danger"
                              style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem' }}
                              onClick={() => handleArchiveAccount(item.email, item.role === 'leadership' ? 'past_leadership' : 'kicked_out')}
                            >
                              {item.role === 'leadership' ? 'Demote to Past Leader' : 'Dismiss / Kick Out'}
                            </button>
                          )}

                          {isSuperadmin && item.email.toLowerCase() !== SUPERADMIN_EMAIL && (
                            <button
                              type="button"
                              className="studio-btn-danger"
                              style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem', fontWeight: 700 }}
                              title="Permanently erase account from system (Superadmin exclusive)"
                              onClick={() => handlePermanentlyDeleteAccount(item.email)}
                            >
                              <Trash2 size={12} /> Delete Account
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )
            ) : (
              archivedEntries.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: '2rem' }}>
                    <EmptyCanvas icon={<Archive size={22} />} title="No archived accounts" description="Archived accounts and former members will appear here." />
                  </td>
                </tr>
              ) : (
                archivedEntries.map((item) => (
                  <tr key={item.email}>
                    <td>
                      <div className="font-mono" style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.84rem' }}>{item.email}</div>
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>{getEntryDisplayName(item)}</td>
                    <td>
                      <StatusPill tone="rose" style={{ textTransform: 'capitalize' }}>
                        {item.role.replace('_', ' ')}
                      </StatusPill>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="studio-btn-secondary"
                          style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem', color: 'var(--sig-emerald-text)', borderColor: 'var(--sig-emerald-border)' }}
                          onClick={() => handleRestoreAccount(item.email)}
                          title="Restore account back to active member standing"
                        >
                          <RotateCcw size={12} /> Restore Account
                        </button>

                        {isSuperadmin && item.email.toLowerCase() !== SUPERADMIN_EMAIL && (
                          <button
                            type="button"
                            className="studio-btn-danger"
                            style={{ fontSize: '0.74rem', padding: '0.3rem 0.65rem', fontWeight: 700 }}
                            onClick={() => handlePermanentlyDeleteAccount(item.email)}
                            title="Permanently purge archived account from database (Superadmin exclusive)"
                          >
                            <Trash2 size={12} /> Delete Permanently
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )
            )}
          </tbody>
        </table>
      </div>

      {/* AUTOMATED WELCOME & CREDENTIALS MAIL TRANSMISSION MODAL */}
      {mailModalState && (
        <MemberWelcomeMailModal
          isOpen={Boolean(mailModalState)}
          onClose={() => setMailModalState(null)}
          recipientEmail={mailModalState.email}
          recipientName={mailModalState.fullName}
          role={mailModalState.role}
          accessCode={mailModalState.code}
          isReset={mailModalState.isReset}
          deliveryStatus={mailModalState.deliveryStatus}
          errorMessage={mailModalState.errorMessage}
          gmailComposeUrl={mailModalState.gmailComposeUrl}
          onResend={handleResendWelcomeMail}
          resending={resendingMail}
        />
      )}

      {/* Administrator Database Enum Migration Dialog */}
      {showEnumModal && (
        <div className="studio-modal-backdrop" onClick={() => setShowEnumModal(false)}>
          <div className="studio-modal" style={{ maxWidth: '560px', position: 'relative' }} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setShowEnumModal(false)}
              className="studio-btn-ghost"
              style={{ position: 'absolute', top: '1rem', right: '1rem', padding: '0.35rem', borderRadius: '9999px' }}
              aria-label="Close dialog"
            >
              <X size={18} />
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
              <div
                style={{
                  width: '40px',
                  height: '40px',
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
                  Enable Administrator Role in Supabase
                </h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0' }}>
                  One-time PostgreSQL enum type update required
                </p>
              </div>
            </div>

            <p style={{ fontSize: '0.85rem', color: 'var(--text-primary)', lineHeight: 1.55, margin: '0 0 1rem' }}>
              Your Supabase PostgreSQL database requires the new <strong style={{ color: 'var(--accent-text)' }}>administrator</strong> role to be added to the{' '}
              <code className="font-mono" style={{ backgroundColor: 'var(--bg-well)', color: 'var(--text-primary)', padding: '2px 6px', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                user_role
              </code>{' '}
              enum before accounts can be provisioned with this role.
            </p>

            <div
              className="studio-well font-mono"
              style={{
                color: 'var(--text-primary)',
                padding: '1rem 6.5rem 1rem 1rem',
                fontSize: '0.82rem',
                position: 'relative',
                marginBottom: '1.15rem',
                overflowX: 'auto',
              }}
            >
              <code>ALTER TYPE user_role ADD VALUE IF NOT EXISTS &apos;administrator&apos;;</code>
              <button
                type="button"
                className={copiedSql ? 'studio-btn-primary' : 'studio-btn-secondary'}
                onClick={() => {
                  navigator.clipboard.writeText("ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'administrator';");
                  setCopiedSql(true);
                  setTimeout(() => setCopiedSql(false), 3000);
                }}
                style={{
                  position: 'absolute',
                  top: '0.55rem',
                  right: '0.55rem',
                  padding: '0.32rem 0.65rem',
                  fontSize: '0.74rem',
                }}
              >
                {copiedSql ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedSql ? 'Copied!' : 'Copy SQL'}</span>
              </button>
            </div>

            <div className="studio-well" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: '1.25rem', padding: '0.85rem 1rem' }}>
              <strong style={{ color: 'var(--text-primary)' }}>How to activate in 10 seconds:</strong>
              <ol style={{ margin: '0.5rem 0 0 1.25rem', padding: 0 }}>
                <li>Open your <strong>Supabase Dashboard &rarr; SQL Editor</strong>.</li>
                <li>Paste the copied command and click <strong>Run</strong>.</li>
                <li>Return here and click <strong>&ldquo;Try Provisioning Again&rdquo;</strong>!</li>
              </ol>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button type="button" className="studio-btn-secondary" onClick={() => setShowEnumModal(false)}>
                Close
              </button>
              <button
                type="button"
                className="studio-btn-primary"
                onClick={() => {
                  setShowEnumModal(false);
                  const form = document.querySelector('form');
                  if (form) form.requestSubmit();
                }}
              >
                Try Provisioning Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
