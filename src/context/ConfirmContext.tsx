import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { AlertTriangle, ShieldAlert, Info, CheckCircle2, X } from 'lucide-react';

export type DialogVariant = 'danger' | 'warning' | 'info' | 'success';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: DialogVariant;
  details?: string;
}

export interface AlertOptions {
  title?: string;
  message: string;
  variant?: DialogVariant;
  confirmText?: string;
}

interface DialogState {
  isOpen: boolean;
  isAlert: boolean;
  title: string;
  message: string;
  details?: string;
  confirmText: string;
  cancelText: string;
  variant: DialogVariant;
}

export interface ConfirmContextType {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  alert: (options: AlertOptions | string) => Promise<void>;
}

const ConfirmContext = createContext<ConfirmContextType | undefined>(undefined);

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [dialogState, setDialogState] = useState<DialogState>({
    isOpen: false,
    isAlert: false,
    title: '',
    message: '',
    confirmText: 'Confirm',
    cancelText: 'Cancel',
    variant: 'info',
  });

  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setDialogState({
        isOpen: true,
        isAlert: false,
        title: options.title,
        message: options.message,
        details: options.details,
        confirmText: options.confirmText || (options.variant === 'danger' ? 'Delete' : 'Confirm'),
        cancelText: options.cancelText || 'Cancel',
        variant: options.variant || 'info',
      });
    });
  }, []);

  const alert = useCallback((options: AlertOptions | string): Promise<void> => {
    return new Promise<void>((resolve) => {
      resolverRef.current = () => resolve();
      const isString = typeof options === 'string';
      const message = isString ? options : options.message;
      const title = isString ? 'Notice' : (options.title || 'Notice');
      const variant = isString ? 'info' : (options.variant || 'info');
      const confirmText = isString ? 'Dismiss' : (options.confirmText || 'Dismiss');

      setDialogState({
        isOpen: true,
        isAlert: true,
        title,
        message,
        confirmText,
        cancelText: '',
        variant,
      });
    });
  }, []);

  const handleConfirm = () => {
    setDialogState((prev) => ({ ...prev, isOpen: false }));
    if (resolverRef.current) {
      resolverRef.current(true);
      resolverRef.current = null;
    }
  };

  const handleCancel = () => {
    setDialogState((prev) => ({ ...prev, isOpen: false }));
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }
  };

  return (
    <ConfirmContext.Provider value={{ confirm, alert }}>
      {children}
      {dialogState.isOpen && (
        <ConfirmDialogModal
          state={dialogState}
          onConfirm={handleConfirm}
          onCancel={handleCancel}
        />
      )}
    </ConfirmContext.Provider>
  );
};

export const useConfirm = () => {
  const context = useContext(ConfirmContext);
  if (!context) {
    throw new Error('useConfirm must be used within a ConfirmProvider');
  }
  return context;
};

const ConfirmDialogModal: React.FC<{
  state: DialogState;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ state, onConfirm, onCancel }) => {
  const { title, message, details, confirmText, cancelText, variant, isAlert } = state;

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      } else if (e.key === 'Enter') {
        onConfirm();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel, onConfirm]);

  const getVariantStyles = () => {
    switch (variant) {
      case 'danger':
        return {
          icon: <ShieldAlert size={20} style={{ color: 'var(--sig-rose-text)' }} />,
          iconBg: 'var(--sig-rose-bg)',
          iconBorder: 'var(--sig-rose-border)',
          confirmBtnBg: 'var(--sig-rose)',
          confirmBtnColor: '#ffffff',
        };
      case 'warning':
        return {
          icon: <AlertTriangle size={20} style={{ color: 'var(--sig-amber-text)' }} />,
          iconBg: 'var(--sig-amber-bg)',
          iconBorder: 'var(--sig-amber-border)',
          confirmBtnBg: 'var(--sig-amber)',
          confirmBtnColor: '#09090b',
        };
      case 'success':
        return {
          icon: <CheckCircle2 size={20} style={{ color: 'var(--sig-emerald-text)' }} />,
          iconBg: 'var(--sig-emerald-bg)',
          iconBorder: 'var(--sig-emerald-border)',
          confirmBtnBg: 'var(--sig-emerald)',
          confirmBtnColor: '#ffffff',
        };
      case 'info':
      default:
        return {
          icon: <Info size={20} style={{ color: 'var(--accent-text)' }} />,
          iconBg: 'var(--accent-soft)',
          iconBorder: 'var(--accent-border)',
          confirmBtnBg: 'var(--accent)',
          confirmBtnColor: '#ffffff',
        };
    }
  };

  const vStyles = getVariantStyles();

  return (
    <div
      className="studio-modal-backdrop"
      style={{ zIndex: 99999 }}
      onClick={isAlert ? onConfirm : onCancel}
    >
      <div
        className="studio-modal"
        style={{ maxWidth: '460px', padding: '1.5rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.9rem', marginBottom: '1rem' }}>
          <div
            style={{
              width: 40,
              height: 40,
              backgroundColor: vStyles.iconBg,
              border: `1px solid ${vStyles.iconBorder}`,
              borderRadius: '12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {vStyles.icon}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3
              className="font-display"
              style={{
                fontSize: '1.15rem',
                color: 'var(--text-primary)',
                margin: '0 0 0.35rem',
                fontWeight: 700,
                lineHeight: 1.25,
              }}
            >
              {title}
            </h3>
            <p
              style={{
                fontSize: '0.86rem',
                color: 'var(--text-secondary)',
                margin: 0,
                lineHeight: 1.55,
                whiteSpace: 'pre-line',
              }}
            >
              {message}
            </p>
          </div>
          <button
            type="button"
            onClick={isAlert ? onConfirm : onCancel}
            className="studio-btn-ghost"
            style={{ padding: '0.25rem' }}
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {details && (
          <div
            className="studio-well"
            style={{
              padding: '0.75rem 0.9rem',
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              marginBottom: '1rem',
              lineHeight: 1.5,
            }}
          >
            {details}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.6rem',
            marginTop: '1.15rem',
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: '1rem',
          }}
        >
          {!isAlert && (
            <button
              type="button"
              className="studio-btn-secondary"
              onClick={onCancel}
            >
              {cancelText}
            </button>
          )}
          <button
            type="button"
            onClick={onConfirm}
            style={{
              padding: '0.54rem 1.15rem',
              fontSize: '0.84rem',
              fontWeight: 600,
              backgroundColor: vStyles.confirmBtnBg,
              color: vStyles.confirmBtnColor,
              border: 'none',
              borderRadius: '11px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              transition: 'opacity 0.15s ease',
            }}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};
