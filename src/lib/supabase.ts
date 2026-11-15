import { createClient } from '@supabase/supabase-js';
import type { Profile, UserRole } from '../types/nhs';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://ipnbekxtachtodskthqg.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_jTVmMOPOcHz6roXB-pz3vA_zg2RBKND';

if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY) {
  console.warn('[CAS NHS] VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY not set in environment — using hardcoded fallbacks.');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

/**
 * Validates if an email is authorized on the CAS NHS Allowlist
 */
export async function checkEmailAllowlist(email: string): Promise<{
  allowed: boolean;
  role?: UserRole;
  fullName?: string;
  error?: string;
}> {
  try {
    const cleanEmail = email.trim().toLowerCase();
    
    // Always permit the primary Super Admin
    if (cleanEmail === 'hiraqihoussaini@cas.ac.ma') {
      return { allowed: true, role: 'leadership', fullName: 'Hamza Iraqi Houssaini' };
    }

    const { data, error } = await supabase
      .from('allowlist')
      .select('email, role, full_name')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (error) {
      // SECURITY: Fail closed — a DB error must NEVER grant access.
      // Previously the code permitted all @cas.ac.ma emails on DB error (fail-open).
      // That was an unintended bypass — now we always deny on error.
      console.error('Allowlist query error (access denied for safety):', error.message);
      return { allowed: false, error: 'Could not verify authorization — please try again or contact leadership.' };
    }

    if (!data) {
      return {
        allowed: false,
        error: 'This email is not on the active CAS NHS member allowlist. Contact Chapter Leadership to be added.',
      };
    }

    return { allowed: true, role: data.role as UserRole, fullName: data.full_name || undefined };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Network error verifying allowlist.';
    return { allowed: false, error: message };
  }
}

/**
 * Helper to detect if a PostgREST / Supabase error was caused by an expired or refreshing JWT
 */
function isJwtOrAuthError(err: { code?: string; message?: string; details?: string } | null): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = `${err.message || ''} ${err.details || ''}`.toLowerCase();
  return (
    code === 'PGRST301' ||
    code === '401' ||
    msg.includes('jwt') ||
    msg.includes('token') ||
    msg.includes('expired') ||
    msg.includes('unauthorized')
  );
}

/**
 * Fetch profile with automatic token-refresh retry and safe fallback creation if genuinely missing
 */
export async function fetchUserProfile(userId: string, userEmail: string): Promise<Profile | null> {
  const cleanEmail = (userEmail || '').trim().toLowerCase();

  try {
    // 1. Primary lookup by User UUID
    let { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    // If the access token just expired when loading the dashboard directly, force a token refresh and retry immediately
    if (error && isJwtOrAuthError(error)) {
      console.warn('[CAS NHS] Access token expired during profile fetch; refreshing session and retrying...');
      const { data: refreshData, error: refreshErr } = await supabase.auth.refreshSession();
      if (!refreshErr && refreshData?.session) {
        const retryById = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();
        data = retryById.data;
        error = retryById.error;
      }
    }

    if (error) {
      console.warn('[CAS NHS] Error fetching profile by id, attempting email fallback:', error.message);
    }

    // 2. Fallback lookup by email (case-insensitive) if ID lookup yielded no row
    let emailError: { code?: string; message?: string; details?: string } | null = null;
    if (!data && cleanEmail) {
      let { data: byEmail, error: emailErr } = await supabase
        .from('profiles')
        .select('*')
        .ilike('email', cleanEmail)
        .maybeSingle();

      if (emailErr && isJwtOrAuthError(emailErr)) {
        const { data: refreshData, error: refreshErr } = await supabase.auth.refreshSession();
        if (!refreshErr && refreshData?.session) {
          const retryByEmail = await supabase
            .from('profiles')
            .select('*')
            .ilike('email', cleanEmail)
            .maybeSingle();
          byEmail = retryByEmail.data;
          emailErr = retryByEmail.error;
        }
      }

      if (emailErr) {
        emailError = emailErr;
        console.warn('[CAS NHS] Error fetching profile by email:', emailErr.message);
      } else if (byEmail) {
        data = byEmail;
      }
    }

    if (data) {
      return data as Profile;
    }

    // CRITICAL GUARD: If the profile lookup failed due to a network, RLS, or expired-JWT error,
    // NEVER fall through to fabricating a default Grade 11 profile or overwriting the DB row!
    if (error || emailError) {
      console.warn('[CAS NHS] Aborting profile auto-provisioning because lookup encountered a query error.');
      return null;
    }

    // 3. Fallback auto-provisioning (only when both queries succeeded with 0 rows for a brand-new user):
    // Consult authoritative allowlist table to get assigned role & name
    let assignedRole: UserRole = cleanEmail === 'hiraqihoussaini@cas.ac.ma' ? 'leadership' : 'member';
    let assignedName: string = cleanEmail === 'hiraqihoussaini@cas.ac.ma' ? 'Hamza Iraqi Houssaini' : cleanEmail.split('@')[0];

    try {
      const { data: allowlistData } = await supabase
        .from('allowlist')
        .select('role, full_name')
        .ilike('email', cleanEmail)
        .maybeSingle();

      if (allowlistData) {
        if (allowlistData.role) assignedRole = allowlistData.role as UserRole;
        if (allowlistData.full_name) assignedName = allowlistData.full_name;
      }
    } catch (alErr) {
      console.warn('[CAS NHS] Could not inspect allowlist for profile synthesis:', alErr);
    }

    const newProfile: Partial<Profile> = {
      id: userId,
      email: cleanEmail,
      full_name: assignedName,
      grade_level:
        assignedRole === 'supervisor' || assignedRole === 'administrator'
          ? null
          : cleanEmail === 'hiraqihoussaini@cas.ac.ma'
          ? 12
          : null,
      role: assignedRole,
      is_on_probation: false,
      probation_count: 0,
      is_restricted: false,
    };

    // Use ignoreDuplicates: true so auto-provisioning can NEVER clobber an existing database row
    const { data: created, error: insertError } = await supabase
      .from('profiles')
      .upsert(newProfile, { onConflict: 'id', ignoreDuplicates: true })
      .select()
      .maybeSingle();

    if (insertError) {
      console.error('[CAS NHS] Error auto-creating profile:', insertError.message);
      return null;
    }
    return (created || newProfile) as Profile;
  } catch (unexpected) {
    console.error('[CAS NHS] Unexpected exception fetching user profile:', unexpected);
    return null;
  }
}
