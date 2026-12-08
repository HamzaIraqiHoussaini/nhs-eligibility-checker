import { useState, useEffect, useRef } from 'react';
import { supabase } from './lib/supabase';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ConfirmProvider } from './context/ConfirmContext';
import { ThemeProvider } from './context/ThemeContext';
import { AuthModal } from './components/auth/AuthModal';
import { ChangePasswordModal } from './components/auth/ChangePasswordModal';
import type { UserRole } from './types/nhs';
import { MemberDashboard } from './components/member/MemberDashboard';
import { MyProjectsView } from './components/member/MyProjectsView';
import { ChapterRules } from './components/member/ChapterRules';
import { ScreenerView } from './components/screener/ScreenerView';
import { TwoStageReviewDesk } from './components/leadership/TwoStageReviewDesk';
import { AttendanceSheet } from './components/leadership/AttendanceSheet';
import { MemberRosterManager } from './components/leadership/MemberRosterManager';
import { SemesterSettings } from './components/leadership/SemesterSettings';
import { AllowlistManager } from './components/leadership/AllowlistManager';
import { ChapterTreasuryLedger } from './components/treasury/ChapterTreasuryLedger';
import { AnnualProjectsManager } from './components/leadership/AnnualProjectsManager';
import { RulesManagementDesk } from './components/leadership/RulesManagementDesk';
import { PublicHomepage } from './components/public/PublicHomepage';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { TermsOfUsePage } from './components/legal/TermsOfUsePage';
import { PrivacyPolicyPage } from './components/legal/PrivacyPolicyPage';
import { NotificationBell } from './components/common/NotificationBell';
import { ThemeToggle } from './components/common/ThemeToggle';
import { CommandPalette } from './components/common/CommandPalette';
import { SegmentedControl, StatusPill, StudioHeader } from './components/ui/StudioPrimitives';
import {
  LayoutDashboard,
  FileText,
  CheckCircle2,
  BookOpen,
  ClipboardCheck,
  CalendarCheck,
  Users,
  ShieldCheck,
  LogIn,
  LogOut,
  ShieldAlert,
  Key,
  Coins,
  Sliders,
  Search,
  ChevronDown,
  Scale,
  ArrowLeft,
  Calendar,
  Star,
  Menu,
  X,
} from 'lucide-react';
import './index.css';

type ActiveTab =
  | 'home'
  | 'dashboard'
  | 'projects'
  | 'screener'
  | 'rules'
  | 'rules_management'
  | 'review'
  | 'annual_projects_desk'
  | 'attendance'
  | 'treasury'
  | 'semesters'
  | 'allowlist'
  | 'roster'
  | 'terms'
  | 'privacy';

const TAB_ROUTES: Record<ActiveTab, string> = {
  home: '/',
  dashboard: '/dashboard',
  projects: '/project_hub',
  screener: '/screener',
  rules: '/rules',
  rules_management: '/rules_management',
  review: '/review_desk',
  annual_projects_desk: '/annual_projects_desk',
  attendance: '/attendance',
  treasury: '/treasury',
  semesters: '/semesters',
  roster: '/members',
  allowlist: '/access_control',
  terms: '/terms',
  privacy: '/privacy',
};

const PATH_TO_TAB: Record<string, ActiveTab> = {
  '/': 'home',
  '/home': 'home',
  '/dashboard': 'dashboard',
  '/project_hub': 'projects',
  '/projects': 'projects',
  '/annual_projects': 'projects',
  '/yearly_projects': 'projects',
  '/annual_projects_desk': 'annual_projects_desk',
  '/screener': 'screener',
  '/eligibility': 'screener',
  '/rules': 'rules',
  '/bylaws': 'rules',
  '/rules_management': 'rules_management',
  '/rules/manage': 'rules_management',
  '/governance/rules': 'rules_management',
  '/review': 'review',
  '/review_desk': 'review',
  '/attendance': 'attendance',
  '/treasury': 'treasury',
  '/semesters': 'semesters',
  '/members': 'roster',
  '/roster': 'roster',
  '/access_control': 'allowlist',
  '/allowlist': 'allowlist',
  '/terms': 'terms',
  '/privacy': 'privacy',
  '/terms_of_use': 'terms',
  '/privacy_policy': 'privacy',
  '/legal': 'terms',
};

function getTabFromPath(path: string): ActiveTab {
  const normalized = path.replace(/\/$/, '') || '/';
  return PATH_TO_TAB[normalized] || 'home';
}

const PEOPLE_TABS: ActiveTab[] = ['roster', 'allowlist'];
const CONTROL_TABS: ActiveTab[] = ['semesters', 'rules_management', 'annual_projects_desk'];
const GOVERNANCE_TABS: ActiveTab[] = [
  'review',
  'roster',
  'allowlist',
  'attendance',
  'treasury',
  'semesters',
  'rules_management',
  'annual_projects_desk',
];

function PortalContent() {
  const { user, profile, role, isLeadership, isSupervisor, isAdministrator, isRestricted, isGraduated, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => getTabFromPath(window.location.pathname));
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [pendingScreenerFile, setPendingScreenerFile] = useState<File | null>(null);

  const [isSemester2, setIsSemester2] = useState(false);
  const [semesterMeta, setSemesterMeta] = useState<{ name: string; progressPct: number }>({
    name: 'Active Term',
    progressPct: 0,
  });
  const [pendingReviewsCount, setPendingReviewsCount] = useState<number>(0);

  const accountMenuRef = useRef<HTMLDivElement>(null);

  const navigateTo = (tab: ActiveTab) => {
    setIsAccountMenuOpen(false);
    setIsMobileMenuOpen(false);
    if (isAdministrator && tab !== 'review' && tab !== 'terms' && tab !== 'privacy') {
      setActiveTab('review');
      const path = TAB_ROUTES.review;
      if (window.location.pathname !== path) {
        window.history.pushState({ tab: 'review' }, '', path);
      }
      return;
    }

    if (isRestricted && tab !== 'dashboard' && tab !== 'terms' && tab !== 'privacy') {
      setActiveTab('dashboard');
      const path = TAB_ROUTES.dashboard;
      if (window.location.pathname !== path) {
        window.history.pushState({ tab: 'dashboard' }, '', path);
      }
      return;
    }

    setActiveTab(tab);
    const path = TAB_ROUTES[tab] || `/${tab}`;
    if (window.location.pathname !== path) {
      window.history.pushState({ tab }, '', path);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleAuthSuccess = (resolvedRole?: UserRole) => {
    setIsAuthModalOpen(false);
    const targetRole = resolvedRole || role || (user?.user_metadata?.role as UserRole);
    if (targetRole === 'administrator' || targetRole === 'supervisor') {
      navigateTo('review');
    } else {
      navigateTo('dashboard');
    }
  };

  const prevUserRef = useRef(user);
  useEffect(() => {
    if (!prevUserRef.current && user) {
      const targetRole = role || (user?.user_metadata?.role as UserRole);
      if (targetRole === 'administrator' || targetRole === 'supervisor') {
        navigateTo('review');
      } else {
        navigateTo('dashboard');
      }
    }
    prevUserRef.current = user;
  }, [user, role, isAdministrator, isSupervisor]);

  useEffect(() => {
    if (user && isAdministrator) {
      const allowedAdminTabs: ActiveTab[] = ['review', 'terms', 'privacy'];
      if (!allowedAdminTabs.includes(activeTab)) {
        navigateTo('review');
      }
    }
  }, [user, isAdministrator, activeTab]);

  useEffect(() => {
    if (user && isSupervisor) {
      const allowedSupervisorTabs: ActiveTab[] = ['screener', 'review', 'roster', 'terms', 'privacy'];
      if (!allowedSupervisorTabs.includes(activeTab)) {
        navigateTo('review');
      }
    }
  }, [user, isSupervisor, activeTab]);

  useEffect(() => {
    if (user && isRestricted) {
      if (activeTab !== 'dashboard' && activeTab !== 'terms' && activeTab !== 'privacy') {
        navigateTo('dashboard');
      }
    }
  }, [user, isRestricted, activeTab]);

  useEffect(() => {
    const handlePopState = () => {
      setActiveTab(getTabFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  useEffect(() => {
    if (!isAccountMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setIsAccountMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, [isAccountMenuOpen]);

  useEffect(() => {
    const fetchActiveSemesterAndReviews = async () => {
      try {
        const { data } = await supabase
          .from('semesters')
          .select('name, semester_number, is_active, start_date, end_date')
          .eq('is_active', true)
          .maybeSingle();
        if (data) {
          setIsSemester2(
            data.semester_number === 2 || (Boolean(data.name) && data.name.toLowerCase().includes('semester 2'))
          );
          let progressPct = 0;
          if (data.start_date && data.end_date) {
            const start = new Date(data.start_date).getTime();
            const end = new Date(data.end_date).getTime();
            const now = Date.now();
            if (end > start) {
              progressPct = Math.min(100, Math.max(0, Math.round(((now - start) / (end - start)) * 100)));
            }
          }
          setSemesterMeta({
            name: data.name || 'Active Term',
            progressPct,
          });
        }

        if (user && (isLeadership || isSupervisor || isAdministrator)) {
          const { count } = await supabase
            .from('project_proposals')
            .select('id', { count: 'exact', head: true })
            .in('status', ['pending_leadership', 'pending_supervisor', 'pending_administrator']);
          setPendingReviewsCount(count || 0);
        }
      } catch (err) {
        console.error('Failed to load workspace metadata:', err);
      }
    };
    fetchActiveSemesterAndReviews();
  }, [activeTab, user, isLeadership, isSupervisor, isAdministrator]);

  const commandPalette = (
    <CommandPalette
      isOpen={isCommandOpen}
      onClose={() => setIsCommandOpen(false)}
      onNavigate={(t) => navigateTo(t as ActiveTab)}
      onOpenChangeCode={() => setIsChangePasswordOpen(true)}
      onSignOut={signOut}
      isLeadership={isLeadership}
      isSupervisor={isSupervisor}
      isAdministrator={isAdministrator}
      isRestricted={isRestricted}
      isSemester2={isSemester2}
      authenticated={Boolean(user)}
    />
  );

  // Standalone Screener Route when Unauthenticated
  if (!user && activeTab === 'screener') {
    return (
      <div style={{ minHeight: '100vh', width: '100%' }}>
        <div className="studio-horizon-wrap">
          <header className="studio-horizon">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="studio-btn-ghost"
              style={{ padding: '0.35rem 0.65rem', gap: '0.6rem', color: 'var(--text-primary)' }}
            >
              <ArrowLeft size={15} />
              <span className="font-display sm:hidden" style={{ fontWeight: 700, fontSize: '0.94rem', whiteSpace: 'nowrap' }}>
                CAS NHS
              </span>
              <span className="font-display hidden sm:inline" style={{ fontWeight: 700, fontSize: '0.95rem', whiteSpace: 'nowrap' }}>
                CAS National Honor Society
              </span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
              <ThemeToggle />
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="studio-btn-primary"
                style={{ padding: '0.45rem 0.9rem', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
              >
                <LogIn size={14} /> <span className="sm:hidden">Sign In</span><span className="hidden sm:inline">Member Sign In</span>
              </button>
            </div>
          </header>
        </div>

        <main className="studio-workspace">
          <ErrorBoundary onReset={() => navigateTo('home')}>
            <ScreenerView
              initialFile={pendingScreenerFile}
              onInitialFileConsumed={() => setPendingScreenerFile(null)}
            />
          </ErrorBoundary>
        </main>

        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          onSuccess={handleAuthSuccess}
          onNavigate={(t) => {
            setIsAuthModalOpen(false);
            navigateTo(t);
          }}
        />
        {commandPalette}
      </div>
    );
  }

  // Standalone Legal Routes when Unauthenticated
  if (!user && (activeTab === 'terms' || activeTab === 'privacy')) {
    return (
      <div style={{ minHeight: '100vh', width: '100%' }}>
        <div className="studio-horizon-wrap">
          <header className="studio-horizon">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="studio-btn-ghost"
              style={{ padding: '0.35rem 0.65rem', gap: '0.6rem', color: 'var(--text-primary)' }}
            >
              <ArrowLeft size={15} />
              <span className="font-display sm:hidden" style={{ fontWeight: 700, fontSize: '0.94rem', whiteSpace: 'nowrap' }}>
                CAS NHS
              </span>
              <span className="font-display hidden sm:inline" style={{ fontWeight: 700, fontSize: '0.95rem', whiteSpace: 'nowrap' }}>
                CAS National Honor Society
              </span>
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
              <ThemeToggle />
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="studio-btn-primary"
                style={{ padding: '0.45rem 0.9rem', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
              >
                <LogIn size={14} /> <span className="sm:hidden">Sign In</span><span className="hidden sm:inline">Member Sign In</span>
              </button>
            </div>
          </header>
        </div>

        <main className="studio-workspace">
          {activeTab === 'terms' ? (
            <TermsOfUsePage onBack={() => navigateTo('home')} onNavigate={(t) => navigateTo(t)} />
          ) : (
            <PrivacyPolicyPage onBack={() => navigateTo('home')} onNavigate={(t) => navigateTo(t)} />
          )}
        </main>

        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          onSuccess={handleAuthSuccess}
          onNavigate={(t) => {
            setIsAuthModalOpen(false);
            navigateTo(t);
          }}
        />
        {commandPalette}
      </div>
    );
  }

  // Public Homepage Showcase (default unauthenticated view or explicit 'home')
  if (!user || activeTab === 'home') {
    return (
      <div style={{ minHeight: '100vh', width: '100%' }}>
        <PublicHomepage
          user={user}
          onNavigate={(tab) => navigateTo(tab as ActiveTab)}
          onOpenAuth={() => setIsAuthModalOpen(true)}
          onDropScreenerFile={(file: File) => {
            setPendingScreenerFile(file);
            navigateTo('screener');
          }}
        />
        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          onSuccess={handleAuthSuccess}
          onNavigate={(t) => {
            setIsAuthModalOpen(false);
            navigateTo(t);
          }}
        />
        {commandPalette}
      </div>
    );
  }

  // Authenticated Horizon Portal
  const isInGovernance = isLeadership && GOVERNANCE_TABS.includes(activeTab);
  const displayName = profile?.full_name || user?.email?.split('@')[0] || 'Member';
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p: string) => p[0].toUpperCase())
    .join('') || 'N';

  const roleBadgeLabel = isAdministrator
    ? 'Administrator'
    : isSupervisor
    ? 'Supervisor'
    : isLeadership
    ? 'Leadership'
    : isGraduated
    ? 'Graduate'
    : 'Member';

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode; badge?: number; activeMatch?: (t: ActiveTab) => boolean }[] = isAdministrator
    ? [{ id: 'review', label: 'Final Reviews', icon: <ClipboardCheck size={15} />, badge: pendingReviewsCount || undefined }]
    : isSupervisor
    ? [
        { id: 'review', label: 'Project Reviews', icon: <ClipboardCheck size={15} />, badge: pendingReviewsCount || undefined },
        { id: 'roster', label: 'Chapter Members', icon: <Users size={15} /> },
        { id: 'screener', label: 'Academic Eligibility', icon: <CheckCircle2 size={15} /> },
      ]
    : isRestricted
    ? [{ id: 'dashboard', label: 'Member Dashboard', icon: <LayoutDashboard size={15} /> }]
    : isInGovernance
    ? [
        { id: 'review', label: 'Reviews', icon: <ClipboardCheck size={15} />, badge: pendingReviewsCount || undefined },
        { id: 'roster', label: 'Members', icon: <Users size={15} />, activeMatch: (t) => PEOPLE_TABS.includes(t) },
        { id: 'attendance', label: 'Attendance', icon: <CalendarCheck size={15} /> },
        { id: 'treasury', label: 'Treasury', icon: <Coins size={15} /> },
        { id: 'semesters', label: 'Settings', icon: <Sliders size={15} />, activeMatch: (t) => CONTROL_TABS.includes(t) },
      ]
    : [
        { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={15} /> },
        { id: 'projects', label: 'Projects', icon: <FileText size={15} /> },
        { id: 'screener', label: 'Eligibility', icon: <CheckCircle2 size={15} /> },
        { id: 'rules', label: 'Chapter Rules', icon: <BookOpen size={15} /> },
      ];

  const mobileDockItems = navItems.slice(0, 5);

  const renderPeopleStudio = () => {
    const currentPeopleTab: 'roster' | 'allowlist' = activeTab === 'allowlist' ? 'allowlist' : 'roster';
    return (
      <div className="studio-enter">
        <StudioHeader
          eyebrow="Council Governance"
          title="Chapter Members & Access Control"
          subtitle="Review active member standings, attendance records, access passcodes, and officer roles."
          actions={
            <SegmentedControl
              value={currentPeopleTab}
              onChange={(val) => navigateTo(val)}
              options={[
                { value: 'roster', label: 'Chapter Members', icon: <Users size={14} /> },
                { value: 'allowlist', label: 'Access Control', icon: <ShieldCheck size={14} /> },
              ]}
            />
          }
        />
        {currentPeopleTab === 'roster' ? <MemberRosterManager /> : <AllowlistManager />}
      </div>
    );
  };

  const renderControlStudio = () => {
    const currentControlTab: 'semesters' | 'rules_management' | 'annual_projects_desk' =
      activeTab === 'rules_management'
        ? 'rules_management'
        : activeTab === 'annual_projects_desk'
        ? 'annual_projects_desk'
        : 'semesters';

    return (
      <div className="studio-enter">
        <StudioHeader
          eyebrow="Council Governance"
          title="Chapter Settings & Policies"
          subtitle="Manage active semesters, term rollovers, chapter participation quotas, rules, and annual projects."
          actions={
            <SegmentedControl
              value={currentControlTab}
              onChange={(val) => navigateTo(val)}
              options={[
                { value: 'semesters', label: 'Semester Manager', icon: <Calendar size={14} /> },
                { value: 'rules_management', label: 'Rules & Policies', icon: <Scale size={14} /> },
                { value: 'annual_projects_desk', label: 'Annual Projects', icon: <Star size={14} /> },
              ]}
            />
          }
        />
        {currentControlTab === 'semesters' && <SemesterSettings />}
        {currentControlTab === 'rules_management' && <RulesManagementDesk />}
        {currentControlTab === 'annual_projects_desk' && <AnnualProjectsManager />}
      </div>
    );
  };

  return (
    <div style={{ minHeight: '100vh', width: '100%' }}>
      {/* Floating Frosted Top Horizon Bar */}
      <div className="studio-horizon-wrap">
        <header className="studio-horizon">
          {/* Left: Brand Lockup & Space Switcher */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
            <button
              type="button"
              onClick={() => navigateTo(isAdministrator || isSupervisor ? 'review' : 'dashboard')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.55rem',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                padding: '0.25rem',
                color: 'var(--text-primary)',
              }}
            >
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: '9px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '3px',
                  flexShrink: 0,
                }}
              >
                <img
                  src="/cas-logo.png"
                  alt="Casablanca American School"
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>
              <span className="font-display hidden sm:inline" style={{ fontWeight: 700, fontSize: '0.94rem' }}>
                CAS NHS
              </span>
            </button>

            {isLeadership && !isRestricted && (
              <div className="studio-segmented hidden md:inline-flex" style={{ padding: '0.18rem' }}>
                <button
                  type="button"
                  onClick={() => navigateTo(GOVERNANCE_TABS.includes(activeTab) ? 'dashboard' : activeTab)}
                  className={`studio-segmented-btn ${!isInGovernance ? 'active' : ''}`}
                  style={{ fontSize: '0.75rem', padding: '0.3rem 0.68rem' }}
                >
                  Member
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo(isInGovernance ? activeTab : 'review')}
                  className={`studio-segmented-btn ${isInGovernance ? 'active' : ''}`}
                  style={{ fontSize: '0.75rem', padding: '0.3rem 0.68rem' }}
                >
                  Governance
                </button>
              </div>
            )}

            {(isSupervisor || isAdministrator) && (
              <StatusPill tone="cobalt" dot style={{ fontSize: '0.7rem' }}>
                {roleBadgeLabel}
              </StatusPill>
            )}
          </div>

          {/* Center: Segmented Navigation */}
          <nav className="studio-horizon-nav-desktop studio-segmented" aria-label="Workspace Navigation">
            {navItems.map((item) => {
              const isActive = item.activeMatch ? item.activeMatch(activeTab) : activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`studio-segmented-btn ${isActive ? 'active' : ''}`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className="font-mono tabular-nums"
                      style={{
                        fontSize: '0.66rem',
                        padding: '0.06rem 0.42rem',
                        borderRadius: '9999px',
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Cmd+K, Notifications, Theme, Account Pill */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <button
              type="button"
              onClick={() => setIsCommandOpen(true)}
              className="studio-btn-secondary hidden lg:inline-flex"
              style={{
                padding: '0.38rem 0.65rem',
                borderRadius: '10px',
                fontSize: '0.75rem',
                color: 'var(--text-secondary)',
                borderColor: 'var(--border-subtle)',
              }}
              title="Open Command Launcher (⌘K)"
            >
              <Search size={13} />
              <span className="font-mono" style={{ fontSize: '0.68rem' }}>⌘K</span>
            </button>

            <NotificationBell onNavigate={(t) => navigateTo(t as ActiveTab)} />
            <ThemeToggle />

            {/* Profile Popover Button */}
            <div ref={accountMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setIsAccountMenuOpen((prev) => !prev)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.26rem 0.52rem 0.26rem 0.3rem',
                  borderRadius: '9999px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                }}
              >
                <span
                  className="font-display"
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: '9999px',
                    backgroundColor: 'var(--accent-soft)',
                    border: '1px solid var(--accent-border)',
                    color: 'var(--accent-text)',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {initials}
                </span>
                <span className="hidden xl:inline" style={{ fontSize: '0.79rem', fontWeight: 600, maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {displayName.split(' ')[0]}
                </span>
                <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} />
              </button>

              {isAccountMenuOpen && (
                <div
                  className="studio-enter"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 10px)',
                    width: '270px',
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: '16px',
                    boxShadow: 'var(--shadow-float)',
                    padding: '0.65rem',
                    zIndex: 95,
                  }}
                >
                  <div style={{ padding: '0.55rem 0.65rem 0.75rem', borderBottom: '1px solid var(--border-subtle)', marginBottom: '0.45rem' }}>
                    <div className="font-display" style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                      {displayName}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', wordBreak: 'break-all', marginTop: 2 }}>
                      {user.email}
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.55rem', flexWrap: 'wrap' }}>
                      <StatusPill tone="cobalt">{roleBadgeLabel}</StatusPill>
                      {!isSupervisor && !isAdministrator && profile?.grade_level && (
                        <StatusPill tone="neutral" style={{ fontFamily: 'var(--font-mono)' }}>
                          Grade {profile.grade_level}
                        </StatusPill>
                      )}
                    </div>
                  </div>

                  {/* Active Term Mini Bar */}
                  <div className="studio-well" style={{ padding: '0.55rem 0.7rem', marginBottom: '0.45rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                      <span style={{ fontWeight: 600 }}>{semesterMeta.name}</span>
                      <span className="font-mono tabular-nums">{semesterMeta.progressPct}%</span>
                    </div>
                    <div style={{ height: 4, borderRadius: '9999px', backgroundColor: 'var(--border-subtle)', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${semesterMeta.progressPct}%`, backgroundColor: 'var(--accent)' }} />
                    </div>
                  </div>

                  {isLeadership && (
                    <button
                      type="button"
                      className="studio-btn-ghost"
                      style={{ width: '100%', justifyContent: 'flex-start' }}
                      onClick={() => navigateTo(isInGovernance ? 'dashboard' : 'review')}
                    >
                      <Sliders size={14} />
                      <span>{isInGovernance ? 'Switch to Member Portal' : 'Open Council Governance'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="studio-btn-ghost"
                    style={{ width: '100%', justifyContent: 'flex-start' }}
                    onClick={() => {
                      setIsAccountMenuOpen(false);
                      setIsChangePasswordOpen(true);
                    }}
                  >
                    <Key size={14} />
                    <span>Change Access Code</span>
                  </button>

                  <a
                    href="/terms"
                    className="studio-btn-ghost"
                    style={{ width: '100%', justifyContent: 'flex-start', textDecoration: 'none' }}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        navigateTo('terms');
                      }
                    }}
                  >
                    <FileText size={14} />
                    <span>Terms of Use</span>
                  </a>

                  <a
                    href="/privacy"
                    className="studio-btn-ghost"
                    style={{ width: '100%', justifyContent: 'flex-start', textDecoration: 'none' }}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        navigateTo('privacy');
                      }
                    }}
                  >
                    <Scale size={14} />
                    <span>Privacy Policy</span>
                  </a>

                  <div style={{ borderTop: '1px solid var(--border-subtle)', marginTop: '0.4rem', paddingTop: '0.4rem' }}>
                    <button
                      type="button"
                      className="studio-btn-ghost"
                      style={{ width: '100%', justifyContent: 'flex-start', color: 'var(--sig-rose-text)' }}
                      onClick={signOut}
                    >
                      <LogOut size={14} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {isLeadership && !isRestricted && (
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen((prev) => !prev)}
                className="studio-btn-ghost md:hidden"
                style={{ padding: '0.42rem' }}
                aria-label="Toggle space menu"
              >
                {isMobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
              </button>
            )}
          </div>
        </header>
      </div>

      {/* Mobile Space Drawer */}
      {isMobileMenuOpen && isLeadership && !isRestricted && (
        <div
          className="studio-modal-backdrop"
          style={{ alignItems: 'flex-end', padding: '0.75rem' }}
          onClick={() => setIsMobileMenuOpen(false)}
        >
          <div
            className="studio-modal"
            style={{ maxWidth: '480px', padding: '1rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
              <span className="font-display" style={{ fontWeight: 700, fontSize: '1rem' }}>
                Switch Workspace
              </span>
              <button type="button" className="studio-btn-ghost" onClick={() => setIsMobileMenuOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
              {[
                { id: 'dashboard' as ActiveTab, label: 'Member Dashboard' },
                { id: 'projects' as ActiveTab, label: 'Opportunities & Projects' },
                { id: 'review' as ActiveTab, label: 'Project Reviews' },
                { id: 'roster' as ActiveTab, label: 'Members & Access' },
                { id: 'attendance' as ActiveTab, label: 'Attendance Calendar' },
                { id: 'treasury' as ActiveTab, label: 'Chapter Treasury' },
                { id: 'semesters' as ActiveTab, label: 'Chapter Settings' },
                { id: 'screener' as ActiveTab, label: 'Academic Eligibility' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={activeTab === item.id ? 'studio-btn-primary' : 'studio-btn-secondary'}
                  style={{ justifyContent: 'flex-start', fontSize: '0.8rem' }}
                  onClick={() => navigateTo(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Centered Studio Workspace */}
      <main className="studio-workspace">
        <ErrorBoundary onReset={() => navigateTo(isAdministrator || isSupervisor ? 'review' : 'dashboard')}>
          {isRestricted ? (
            activeTab === 'terms' ? (
              <TermsOfUsePage onBack={() => navigateTo('dashboard')} onNavigate={(t) => navigateTo(t)} />
            ) : activeTab === 'privacy' ? (
              <PrivacyPolicyPage onBack={() => navigateTo('dashboard')} onNavigate={(t) => navigateTo(t)} />
            ) : (
              <div className="studio-card studio-enter" style={{ maxWidth: '640px', margin: '2rem auto', padding: '2rem', borderColor: 'var(--sig-rose-border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginBottom: '1rem' }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '12px',
                      backgroundColor: 'var(--sig-rose-bg)',
                      border: '1px solid var(--sig-rose-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--sig-rose-text)',
                    }}
                  >
                    <ShieldAlert size={22} />
                  </div>
                  <div>
                    <StatusPill tone="rose">Account Suspended</StatusPill>
                    <h2 className="font-display" style={{ margin: '0.35rem 0 0', fontSize: '1.35rem' }}>
                      Membership Under Review
                    </h2>
                  </div>
                </div>
                <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.6, margin: '0 0 1.25rem' }}>
                  {profile?.restricted_reason || 'Your chapter standing is currently restricted under CAS NHS attendance or participation policies.'}
                </p>
                <div className="studio-well" style={{ padding: '0.95rem 1rem', fontSize: '0.83rem', color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
                  Contact Chapter Leadership or your Faculty Advisor within 7 days of restriction if you wish to submit an appeal.
                </div>
                <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                  <a
                    href="/terms"
                    className="studio-btn-secondary"
                    style={{ textDecoration: 'none' }}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        navigateTo('terms');
                      }
                    }}
                  >
                    Terms of Use
                  </a>
                  <a
                    href="/privacy"
                    className="studio-btn-secondary"
                    style={{ textDecoration: 'none' }}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        navigateTo('privacy');
                      }
                    }}
                  >
                    Privacy Policy
                  </a>
                  <button type="button" className="studio-btn-danger" onClick={signOut}>
                    <LogOut size={14} /> Sign Out
                  </button>
                </div>
              </div>
            )
          ) : isAdministrator ? (
            activeTab === 'terms' ? (
              <TermsOfUsePage onBack={() => navigateTo('review')} onNavigate={(t) => navigateTo(t)} />
            ) : activeTab === 'privacy' ? (
              <PrivacyPolicyPage onBack={() => navigateTo('review')} onNavigate={(t) => navigateTo(t)} />
            ) : (
              <TwoStageReviewDesk />
            )
          ) : isSupervisor ? (
            <>
              {activeTab === 'review' && <TwoStageReviewDesk />}
              {activeTab === 'screener' && (
                <ScreenerView
                  initialFile={pendingScreenerFile}
                  onInitialFileConsumed={() => setPendingScreenerFile(null)}
                />
              )}
              {activeTab === 'roster' && <MemberRosterManager />}
              {activeTab === 'terms' && (
                <TermsOfUsePage onBack={() => navigateTo('review')} onNavigate={(t) => navigateTo(t)} />
              )}
              {activeTab === 'privacy' && (
                <PrivacyPolicyPage onBack={() => navigateTo('review')} onNavigate={(t) => navigateTo(t)} />
              )}
            </>
          ) : (
            <>
              {activeTab === 'dashboard' && <MemberDashboard onNavigate={(t) => navigateTo(t as ActiveTab)} />}
              {activeTab === 'projects' && <MyProjectsView />}
              {activeTab === 'screener' && (
                <ScreenerView
                  initialFile={pendingScreenerFile}
                  onInitialFileConsumed={() => setPendingScreenerFile(null)}
                />
              )}
              {activeTab === 'rules' && <ChapterRules onNavigate={(t) => navigateTo(t as ActiveTab)} />}
              {activeTab === 'review' && isLeadership && <TwoStageReviewDesk />}
              {activeTab === 'attendance' && isLeadership && <AttendanceSheet />}
              {activeTab === 'treasury' && isLeadership && <ChapterTreasuryLedger />}
              {PEOPLE_TABS.includes(activeTab) && isLeadership && renderPeopleStudio()}
              {CONTROL_TABS.includes(activeTab) && isLeadership && renderControlStudio()}
              {activeTab === 'terms' && (
                <TermsOfUsePage onBack={() => navigateTo('dashboard')} onNavigate={(t) => navigateTo(t)} />
              )}
              {activeTab === 'privacy' && (
                <PrivacyPolicyPage onBack={() => navigateTo('dashboard')} onNavigate={(t) => navigateTo(t)} />
              )}
            </>
          )}
        </ErrorBoundary>
      </main>

      {/* Mobile Floating Bottom Dock */}
      {!isRestricted && (
        <nav className="studio-mobile-dock" aria-label="Mobile Navigation">
          {mobileDockItems.map((item) => {
            const isActive = item.activeMatch ? item.activeMatch(activeTab) : activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 3,
                  padding: '0.45rem 0.25rem',
                  borderRadius: '12px',
                  border: 'none',
                  backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                  color: isActive ? 'var(--accent-text)' : 'var(--text-muted)',
                  fontSize: '0.67rem',
                  fontWeight: isActive ? 700 : 500,
                  cursor: 'pointer',
                }}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
        onNavigate={(t) => {
          setIsAuthModalOpen(false);
          navigateTo(t);
        }}
      />
      <ChangePasswordModal isOpen={isChangePasswordOpen} onClose={() => setIsChangePasswordOpen(false)} />
      {commandPalette}
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ConfirmProvider>
          <PortalContent />
        </ConfirmProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
