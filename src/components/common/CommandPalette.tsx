import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  LayoutDashboard,
  FileText,
  CheckCircle2,
  BookOpen,
  ClipboardCheck,
  CalendarCheck,
  Users,
  Calendar,
  ShieldCheck,
  Coins,
  Star,
  Scale,
  Sun,
  Moon,
  Key,
  LogOut,
  CornerDownLeft,
  X,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

export interface CommandItem {
  id: string;
  label: string;
  section: string;
  hint?: string;
  keywords?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (tab: string) => void;
  onOpenChangeCode: () => void;
  onSignOut: () => void;
  isLeadership: boolean;
  isSupervisor: boolean;
  isAdministrator: boolean;
  isRestricted: boolean;
  isSemester2: boolean;
  authenticated: boolean;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onOpenChangeCode,
  onSignOut,
  isLeadership,
  isSupervisor,
  isAdministrator,
  isRestricted,
  isSemester2,
  authenticated,
}) => {
  const { isDark, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = [];

    const addNav = (id: string, label: string, hint: string, icon: React.ReactNode, section = 'Navigation', keywords = '') => {
      list.push({
        id: `nav-${id}`,
        label,
        section,
        hint,
        keywords,
        icon,
        onSelect: () => {
          onNavigate(id);
          onClose();
        },
      });
    };

    if (!authenticated) {
      addNav('home', 'Chapter Homepage', '/', <BookOpen size={15} />);
      addNav('screener', 'Academic Eligibility', '/screener', <CheckCircle2 size={15} />, 'Navigation', 'gpa calculator report card');
      addNav('terms', 'Terms of Use', '/terms', <FileText size={15} />);
      addNav('privacy', 'Privacy Policy', '/privacy', <ShieldCheck size={15} />);
    } else if (isAdministrator) {
      addNav('review', 'Final Project Reviews (Level 3)', '/review_desk', <ClipboardCheck size={15} />);
      addNav('terms', 'Terms of Use', '/terms', <FileText size={15} />);
      addNav('privacy', 'Privacy Policy', '/privacy', <ShieldCheck size={15} />);
    } else if (isSupervisor) {
      addNav('review', 'Project Reviews (Stage 2)', '/review_desk', <ClipboardCheck size={15} />);
      addNav('screener', 'Academic Eligibility', '/screener', <CheckCircle2 size={15} />);
      addNav('roster', 'Chapter Members', '/members', <Users size={15} />);
      addNav('terms', 'Terms of Use', '/terms', <FileText size={15} />);
      addNav('privacy', 'Privacy Policy', '/privacy', <ShieldCheck size={15} />);
    } else if (isRestricted) {
      addNav('dashboard', 'Member Dashboard', '/dashboard', <LayoutDashboard size={15} />);
      addNav('terms', 'Terms of Use', '/terms', <FileText size={15} />);
      addNav('privacy', 'Privacy Policy', '/privacy', <ShieldCheck size={15} />);
    } else {
      addNav('dashboard', 'Member Dashboard', '/dashboard', <LayoutDashboard size={15} />, 'Member Portal', 'standing hours attendance');
      addNav('projects', 'Opportunities & Projects', '/project_hub', <FileText size={15} />, 'Member Portal', 'proposals volunteering submit');
      addNav('screener', 'Academic Eligibility', '/screener', <CheckCircle2 size={15} />, 'Member Portal', 'gpa report card ocr');
      addNav('rules', 'Chapter Rules', '/rules', <BookOpen size={15} />, 'Member Portal', 'constitution probation gpa');

      if (isLeadership) {
        addNav('review', 'Project Reviews', '/review_desk', <ClipboardCheck size={15} />, 'Council Governance', 'stage 1 approve reject receipt');
        addNav('roster', 'Chapter Members', '/members', <Users size={15} />, 'Council Governance', 'probation grade restore');
        addNav('allowlist', 'Access Control', '/access_control', <ShieldCheck size={15} />, 'Council Governance', 'passcode allowlist promote');
        addNav('attendance', 'Attendance Calendar', '/attendance', <CalendarCheck size={15} />, 'Council Governance', 'monday roll call absent tardy');
        addNav('treasury', 'Chapter Treasury', '/treasury', <Coins size={15} />, 'Council Governance', 'budget funds expenses dhs reimbursement');
        addNav('semesters', 'Semester Manager', '/semesters', <Calendar size={15} />, 'Council Governance', 'rollover term dates');
        addNav('rules_management', 'Rules & Policies', '/rules_management', <Scale size={15} />, 'Council Governance', 'quotas waivers bylaws');
        addNav('annual_projects_desk', isSemester2 ? 'Annual Projects (Active)' : 'Annual Projects', '/annual_projects_desk', <Star size={15} />, 'Council Governance', 'yearly projects');
      }

      addNav('terms', 'Terms of Use', '/terms', <FileText size={15} />, 'Account');
      addNav('privacy', 'Privacy Policy', '/privacy', <ShieldCheck size={15} />, 'Account');
    }

    list.push({
      id: 'action-theme',
      label: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode',
      section: 'Preferences',
      hint: 'Theme',
      keywords: 'dark light theme appearance mood',
      icon: isDark ? <Sun size={15} /> : <Moon size={15} />,
      onSelect: () => {
        toggleTheme();
        onClose();
      },
    });

    if (authenticated) {
      list.push({
        id: 'action-code',
        label: 'Change Personal Access Code',
        section: 'Account',
        hint: 'Security',
        keywords: 'password passcode credentials',
        icon: <Key size={15} />,
        onSelect: () => {
          onClose();
          onOpenChangeCode();
        },
      });
      list.push({
        id: 'action-signout',
        label: 'Sign Out',
        section: 'Account',
        hint: 'Session',
        keywords: 'logout exit',
        icon: <LogOut size={15} />,
        onSelect: () => {
          onClose();
          onSignOut();
        },
      });
    }

    return list;
  }, [
    authenticated,
    isAdministrator,
    isSupervisor,
    isRestricted,
    isLeadership,
    isSemester2,
    isDark,
    onNavigate,
    onClose,
    toggleTheme,
    onOpenChangeCode,
    onSignOut,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q) ||
        (item.hint || '').toLowerCase().includes(q) ||
        (item.keywords || '').toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, filtered, activeIndex, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="studio-modal-backdrop"
      style={{ alignItems: 'flex-start', paddingTop: '11vh' }}
      onClick={onClose}
    >
      <div
        className="studio-modal"
        style={{ maxWidth: '580px', overflow: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            padding: '0.95rem 1.15rem',
            borderBottom: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-elevated)',
          }}
        >
          <Search size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages, actions, or settings..."
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              color: 'var(--text-primary)',
              fontSize: '0.92rem',
              outline: 'none',
              padding: 0,
            }}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="studio-btn-ghost"
            style={{ padding: '0.28rem', borderRadius: '8px' }}
          >
            <X size={15} />
          </button>
        </div>

        <div style={{ maxHeight: '390px', overflowY: 'auto', padding: '0.55rem' }}>
          {filtered.length === 0 ? (
            <div style={{ padding: '2.25rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.86rem' }}>
              No matching page or action found.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.onSelect}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    padding: '0.68rem 0.85rem',
                    borderRadius: '11px',
                    border: 'none',
                    backgroundColor: selected ? 'var(--accent-soft)' : 'transparent',
                    color: 'var(--text-primary)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'background-color 0.1s ease',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', minWidth: 0 }}>
                    <span style={{ color: selected ? 'var(--accent-text)' : 'var(--text-muted)', flexShrink: 0, display: 'inline-flex' }}>
                      {item.icon}
                    </span>
                    <span style={{ fontSize: '0.86rem', fontWeight: selected ? 600 : 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {item.label}
                    </span>
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                    {item.hint && (
                      <span
                        className="font-mono"
                        style={{
                          fontSize: '0.68rem',
                          color: selected ? 'var(--accent-text)' : 'var(--text-muted)',
                        }}
                      >
                        {item.hint}
                      </span>
                    )}
                    {selected && <CornerDownLeft size={12} style={{ color: 'var(--accent)' }} />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div
          className="font-mono"
          style={{
            padding: '0.6rem 1.1rem',
            borderTop: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-well)',
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.68rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>↑↓ Navigate · Enter Open</span>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
};
