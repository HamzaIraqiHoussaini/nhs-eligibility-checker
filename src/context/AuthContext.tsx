import React, { createContext, useContext, useEffect, useState } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import { supabase, fetchUserProfile } from '../lib/supabase';
import type { Profile, UserRole } from '../types/nhs';
import { recordLoginEvent } from '../lib/authTracking';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  role: UserRole | null;
  isLeadership: boolean;
  isSupervisor: boolean;
  isAdministrator: boolean;
  isMember: boolean;
  isRestricted: boolean;
  isGraduated: boolean;
  loading: boolean;
  refreshProfile: (explicitUser?: User) => Promise<Profile | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const PROFILE_CACHE_PREFIX = 'cas_nhs_cached_profile_';

function getCachedProfile(userId?: string | null): Profile | null {
  if (!userId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${PROFILE_CACHE_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Profile;
    if (parsed && parsed.id === userId) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function setCachedProfile(profile: Profile | null) {
  if (!profile?.id || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${PROFILE_CACHE_PREFIX}${profile.id}`, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

function clearCachedProfile(userId?: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (userId) {
      window.localStorage.removeItem(`${PROFILE_CACHE_PREFIX}${userId}`);
    }
  } catch {
    // Ignore storage errors
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const loadProfile = async (currentUser: User): Promise<Profile | null> => {
    // Seed state immediately from cached profile if we don't have an in-memory profile yet
    setProfile((prev) => prev || getCachedProfile(currentUser.id));

    try {
      const p = await fetchUserProfile(currentUser.id, currentUser.email || '');
      if (p) {
        setProfile(p);
        setCachedProfile(p);
        return p;
      }
    } catch (err) {
      console.error('[CAS NHS] Failed to load profile from DB:', err);
    }
    return getCachedProfile(currentUser.id);
  };

  const refreshProfile = async (explicitUser?: User): Promise<Profile | null> => {
    try {
      const targetUser = explicitUser || user || (await supabase.auth.getUser()).data.user;
      if (targetUser) {
        setUser(targetUser);
        return await loadProfile(targetUser);
      }
    } catch (err) {
      console.warn('[CAS NHS] refreshProfile encountered non-fatal error:', err);
    }
    return null;
  };

  useEffect(() => {
    let isMounted = true;

    // Initial session retrieval with proactive refresh if access_token is expired or about to expire
    const initSession = async () => {
      try {
        const { data: { session: initialSession } } = await supabase.auth.getSession();
        let activeSession = initialSession;

        if (
          activeSession?.expires_at &&
          activeSession.expires_at * 1000 < Date.now() + 60_000
        ) {
          const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
          if (!refreshErr && refreshed?.session) {
            activeSession = refreshed.session;
          }
        }

        if (!isMounted) return;

        setSession(activeSession);
        setUser(activeSession?.user ?? null);

        if (activeSession?.user) {
          const cached = getCachedProfile(activeSession.user.id);
          if (cached) {
            setProfile((prev) => prev || cached);
          }
          await loadProfile(activeSession.user);
        }
      } catch (err) {
        console.warn('[CAS NHS] Error initializing auth session:', err);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    initSession();

    // Auth state listener (handles SIGNED_IN, TOKEN_REFRESHED, USER_UPDATED, SIGNED_OUT)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, currentSession) => {
      if (!isMounted) return;

      setSession(currentSession);
      setUser(currentSession?.user ?? null);

      if (currentSession?.user) {
        if (event === 'SIGNED_IN') {
          // Record login asynchronously without blocking auth state delivery or UI render
          recordLoginEvent(currentSession.user.id, currentSession.user.email || '').catch((e) =>
            console.warn('[CAS NHS] Background login telemetry non-fatal:', e)
          );
        }
        await loadProfile(currentSession.user);
      } else if (event === 'SIGNED_OUT') {
        setProfile(null);
      }
      if (isMounted) {
        setLoading(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    const prevUserId = user?.id;
    clearCachedProfile(prevUserId);
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setProfile(null);
  };

  // Multi-tier instant role resolution:
  // 1. Loaded or cached database profile role (authoritative)
  // 2. Auth user raw_user_meta_data role (available on frame 0 upon sign in)
  // 3. Superadmin email fallback
  const cachedProfile = user ? getCachedProfile(user.id) : null;
  const resolvedDbOrCachedProfile = profile || cachedProfile;

  const userMetadataRole = user?.user_metadata?.role as UserRole | undefined;
  const isSuperadminEmail = user?.email?.toLowerCase() === 'hiraqihoussaini@cas.ac.ma';

  const role: UserRole | null =
    resolvedDbOrCachedProfile?.role ??
    userMetadataRole ??
    (isSuperadminEmail ? 'leadership' : null);

  const isLeadership = role === 'leadership';
  const isSupervisor = role === 'supervisor';
  const isAdministrator = role === 'administrator';
  const isMember = role === 'member';

  // Instant provisional profile synthesis on frame 0:
  // If the database query is still in flight across the network, immediately construct
  // an accurate profile from cached profile or auth metadata — NEVER defaulting grade_level to 11.
  const metadataGrade =
    typeof user?.user_metadata?.grade_level === 'number'
      ? (user.user_metadata.grade_level as number)
      : isSuperadminEmail
      ? 12
      : null;

  const effectiveProfile: Profile | null = resolvedDbOrCachedProfile || (user ? {
    id: user.id,
    email: user.email || '',
    full_name: (user.user_metadata?.full_name as string) ||
               (user.user_metadata?.first_name ? `${user.user_metadata.first_name} ${user.user_metadata.last_name || ''}`.trim() : (isSuperadminEmail ? 'Hamza Iraqi Houssaini' : user.email?.split('@')[0] || 'Member')),
    role: role || 'member',
    grade_level: (role === 'supervisor' || role === 'administrator') ? null : metadataGrade,
    is_on_probation: false,
    probation_count: 0,
    probation_reason: null,
    probation_notes: null,
    probation_updated_at: null,
    is_restricted: false,
    restricted_reason: null,
    created_at: user.created_at || new Date().toISOString(),
  } : null);

  const isRestricted = Boolean(effectiveProfile?.is_restricted || effectiveProfile?.role === 'kicked_out');
  const isGraduated = Boolean(effectiveProfile?.role === 'graduate' || effectiveProfile?.role === 'past_leadership' || effectiveProfile?.role === 'past_member');

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile: effectiveProfile,
        role,
        isLeadership,
        isSupervisor,
        isAdministrator,
        isMember,
        isRestricted,
        isGraduated,
        loading,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
