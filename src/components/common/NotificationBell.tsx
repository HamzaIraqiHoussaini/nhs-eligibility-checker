import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import type { InAppNotification } from '../../types/nhs';
import {
  fetchUserNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  subscribeToUserNotifications,
} from '../../lib/notificationService';
import { formatRelativeTime } from '../../lib/authTracking';
import { Bell, CheckCircle2, AlertTriangle, FileText, CheckCheck, ExternalLink, MessageSquare, X } from 'lucide-react';

interface NotificationBellProps {
  onNavigate: (tab: string) => void;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadNotifications = async () => {
    if (!user) return;
    try {
      const [list, count] = await Promise.all([
        fetchUserNotifications(user.id, 20),
        getUnreadNotificationCount(user.id),
      ]);
      setNotifications(list);
      setUnreadCount(count);
    } catch (err) {
      console.error('Failed to load notifications:', err);
    }
  };

  useEffect(() => {
    if (!user) return;
    loadNotifications();

    const unsubscribe = subscribeToUserNotifications(user.id, (newNotif) => {
      setNotifications((prev) => [newNotif, ...prev]);
      setUnreadCount((prev) => prev + 1);
    });

    const interval = setInterval(loadNotifications, 30000);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [user]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, [isOpen]);

  const handleToggle = () => {
    if (!isOpen) {
      loadNotifications();
    }
    setIsOpen(!isOpen);
  };

  const handleMarkAllRead = async () => {
    if (!user) return;
    setLoading(true);
    try {
      await markAllNotificationsAsRead(user.id);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error('Error marking all as read:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleNotificationClick = async (notif: InAppNotification) => {
    if (!notif.read) {
      await markNotificationAsRead(notif.id);
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    }
    setIsOpen(false);
    if (notif.link_tab) {
      onNavigate(notif.link_tab);
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'stage1_approved':
      case 'stage2_approved':
      case 'stage3_approved':
        return <CheckCircle2 size={16} style={{ color: 'var(--sig-emerald-text)' }} />;
      case 'project_rejected':
        return <AlertTriangle size={16} style={{ color: 'var(--sig-rose-text)' }} />;
      case 'project_comment':
        return <MessageSquare size={16} style={{ color: 'var(--sig-amber-text)' }} />;
      case 'project_submitted':
      default:
        return <FileText size={16} style={{ color: 'var(--accent-text)' }} />;
    }
  };

  if (!user) return null;

  const visibleList = filterMode === 'unread' ? notifications.filter((n) => !n.read) : notifications;

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Notifications"
        title={`Notifications ${unreadCount > 0 ? `(${unreadCount} unread)` : ''}`}
        style={{
          backgroundColor: isOpen ? 'var(--accent-soft)' : 'var(--bg-elevated)',
          border: '1px solid',
          borderColor: isOpen ? 'var(--accent-border)' : 'var(--border-subtle)',
          borderRadius: '10px',
          padding: '0.44rem',
          cursor: 'pointer',
          color: isOpen ? 'var(--accent-text)' : 'var(--text-primary)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          transition: 'all 0.14s ease',
        }}
      >
        <Bell size={15} />
        {unreadCount > 0 && (
          <span
            className="font-mono tabular-nums"
            style={{
              position: 'absolute',
              top: '-5px',
              right: '-5px',
              backgroundColor: 'var(--sig-rose)',
              color: '#ffffff',
              fontSize: '0.62rem',
              fontWeight: 700,
              borderRadius: '9999px',
              minWidth: '17px',
              height: '17px',
              padding: '0 4px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '2px solid var(--bg-surface)',
              lineHeight: 1,
            }}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Floating Glass Popover */}
      {isOpen && (
        <div
          className="studio-enter"
          style={{
            position: 'fixed',
            top: '74px',
            right: '1rem',
            width: 'min(410px, calc(100vw - 2rem))',
            maxHeight: 'min(540px, calc(100vh - 100px))',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            borderRadius: '18px',
            boxShadow: 'var(--shadow-float)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            zIndex: 90,
          }}
          role="dialog"
          aria-label="Notifications Popover"
        >
          <div
            style={{
              padding: '0.9rem 1.1rem',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span className="font-display" style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="studio-pill cobalt font-mono tabular-nums">{unreadCount} new</span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={loading}
                  className="studio-btn-ghost"
                  style={{ fontSize: '0.73rem', padding: '0.28rem 0.55rem' }}
                >
                  <CheckCheck size={13} />
                  <span>Mark read</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close notifications"
                className="studio-btn-ghost"
                style={{ padding: '0.3rem' }}
              >
                <X size={15} />
              </button>
            </div>
          </div>

          <div
            style={{
              padding: '0.55rem 1.1rem',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-well)',
              display: 'flex',
              gap: '0.4rem',
            }}
          >
            {(['all', 'unread'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFilterMode(mode)}
                className={`studio-segmented-btn ${filterMode === mode ? 'active' : ''}`}
                style={{ fontSize: '0.74rem', padding: '0.28rem 0.68rem' }}
              >
                {mode === 'all' ? `All (${notifications.length})` : `Unread (${unreadCount})`}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflowY: 'auto' }}>
            {visibleList.length === 0 ? (
              <div style={{ padding: '3rem 1.25rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                <Bell size={24} style={{ margin: '0 auto 0.5rem', opacity: 0.5 }} />
                <div className="font-display" style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                  {filterMode === 'unread' ? 'All caught up' : 'No activity yet'}
                </div>
                <div style={{ fontSize: '0.8rem' }}>
                  Submissions, stage approvals, and notes stream here live.
                </div>
              </div>
            ) : (
              visibleList.map((notif) => (
                <button
                  key={notif.id}
                  type="button"
                  onClick={() => handleNotificationClick(notif)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '0.85rem 1.1rem',
                    border: 'none',
                    borderBottom: '1px solid var(--border-subtle)',
                    backgroundColor: notif.read ? 'transparent' : 'var(--accent-soft)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.7rem',
                    transition: 'background-color 0.12s ease',
                  }}
                >
                  <div style={{ marginTop: '2px', flexShrink: 0 }}>{getNotificationIcon(notif.type)}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                      <div
                        style={{
                          fontSize: '0.83rem',
                          fontWeight: notif.read ? 500 : 700,
                          color: 'var(--text-primary)',
                          lineHeight: 1.35,
                        }}
                      >
                        {notif.title}
                      </div>
                      {!notif.read && (
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: '9999px',
                            backgroundColor: 'var(--accent)',
                            flexShrink: 0,
                            marginTop: 5,
                          }}
                        />
                      )}
                    </div>
                    <div style={{ fontSize: '0.77rem', color: 'var(--text-secondary)', marginTop: '0.2rem', lineHeight: 1.45 }}>
                      {notif.message}
                    </div>
                    <div
                      className="font-mono"
                      style={{
                        fontSize: '0.67rem',
                        color: 'var(--text-muted)',
                        marginTop: '0.35rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                      }}
                    >
                      <span>{formatRelativeTime(notif.created_at)}</span>
                      {notif.link_tab && (
                        <>
                          <span>·</span>
                          <span style={{ color: 'var(--accent-text)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                            Open <ExternalLink size={10} />
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
