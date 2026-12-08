import React from 'react';

interface MetricRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  centerLabel: React.ReactNode;
  centerSublabel?: React.ReactNode;
}

export const MetricRing: React.FC<MetricRingProps> = ({
  percent,
  size = 112,
  strokeWidth = 9,
  color = 'var(--accent)',
  trackColor = 'var(--border-subtle)',
  centerLabel,
  centerSublabel,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div style={{ position: 'relative', width: size, height: size, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 0.55s cubic-bezier(0.16, 1, 0.3, 1), stroke 0.25s ease' }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          pointerEvents: 'none',
        }}
      >
        <div className="font-display tabular-nums" style={{ fontSize: size * 0.22, fontWeight: 700, lineHeight: 1.05, color: 'var(--text-primary)' }}>
          {centerLabel}
        </div>
        {centerSublabel && (
          <div style={{ fontSize: Math.max(11, size * 0.11), color: 'var(--text-muted)', marginTop: 2, fontWeight: 600 }}>
            {centerSublabel}
          </div>
        )}
      </div>
    </div>
  );
};

export type SignalTone = 'emerald' | 'amber' | 'rose' | 'cobalt' | 'neutral';

interface StatusPillProps {
  tone?: SignalTone;
  children: React.ReactNode;
  dot?: boolean;
  style?: React.CSSProperties;
  title?: string;
}

export const StatusPill: React.FC<StatusPillProps> = ({
  tone = 'neutral',
  children,
  dot = false,
  style,
  title,
}) => {
  const dotColor =
    tone === 'emerald'
      ? 'var(--sig-emerald)'
      : tone === 'amber'
      ? 'var(--sig-amber)'
      : tone === 'rose'
      ? 'var(--sig-rose)'
      : tone === 'cobalt'
      ? 'var(--accent)'
      : 'var(--text-muted)';

  return (
    <span className={`studio-pill ${tone === 'neutral' ? '' : tone}`} style={style} title={title}>
      {dot && (
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: '9999px',
            backgroundColor: dotColor,
            flexShrink: 0,
          }}
        />
      )}
      {children}
    </span>
  );
};

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  style?: React.CSSProperties;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: SegmentedControlProps<T>) {
  return (
    <div className="studio-segmented" style={{ overflowX: 'auto', maxWidth: '100%', ...style }}>
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            className={`studio-segmented-btn ${isActive ? 'active' : ''}`}
            onClick={() => onChange(opt.value)}
          >
            {opt.icon}
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span
                className="font-mono tabular-nums"
                style={{
                  fontSize: '0.68rem',
                  padding: '0.08rem 0.42rem',
                  borderRadius: '9999px',
                  backgroundColor: isActive ? 'var(--accent-soft)' : 'var(--sig-neutral-bg)',
                  color: isActive ? 'var(--accent-text)' : 'var(--text-muted)',
                }}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface StudioHeaderProps {
  eyebrow?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}

export const StudioHeader: React.FC<StudioHeaderProps> = ({
  title,
  subtitle,
  actions,
}) => (
  <div
    style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'flex-end',
      flexWrap: 'wrap',
      gap: '1rem',
      marginBottom: '1.5rem',
    }}
  >
    <div style={{ minWidth: 0 }}>
      <h1
        className="font-display"
        style={{
          fontSize: 'clamp(1.65rem, 2.8vw, 2.25rem)',
          fontWeight: 700,
          margin: 0,
          lineHeight: 1.1,
          color: 'var(--text-primary)',
        }}
      >
        {title}
      </h1>
      {subtitle && (
        <p
          style={{
            margin: '0.4rem 0 0',
            fontSize: '0.92rem',
            color: 'var(--text-secondary)',
            lineHeight: 1.5,
            maxWidth: '680px',
          }}
        >
          {subtitle}
        </p>
      )}
    </div>
    {actions && (
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
        {actions}
      </div>
    )}
  </div>
);

interface EmptyCanvasProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyCanvas: React.FC<EmptyCanvasProps> = ({
  icon,
  title,
  description,
  action,
}) => (
  <div
    style={{
      padding: '3rem 1.5rem',
      textAlign: 'center',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '0.6rem',
      borderTop: '1px solid var(--border-subtle)',
      borderBottom: '1px solid var(--border-subtle)',
    }}
  >
    <h3
      className="font-display"
      style={{
        margin: 0,
        fontSize: '1.08rem',
        fontWeight: 600,
        color: 'var(--text-primary)',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.5rem',
      }}
    >
      <span style={{ color: 'var(--accent-text)', display: 'inline-flex' }}>{icon}</span>
      <span>{title}</span>
    </h3>
    <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)', maxWidth: '48ch', lineHeight: 1.55 }}>
      {description}
    </p>
    {action && <div style={{ marginTop: '0.45rem' }}>{action}</div>}
  </div>
);
