import React, { Component, type ErrorInfo, type ReactNode, useEffect, useRef, useState } from 'react';
import { Clapperboard, WifiOff, RefreshCw, X, CheckCircle2, AlertTriangle, Info, AlertCircle } from 'lucide-react';
import { BUILTIN_AVATARS } from '../../lib/builtinAvatars';
import type { PresenceStatus, ToastNotification } from '../../types';
import { useAppStore } from '../../store/useAppStore';

function getBuiltinAvatarFallback(seed: string): string {
  const mascotAvatars = BUILTIN_AVATARS.filter((a) => a.category === 'mascots');
  const pool = mascotAvatars.length > 0 ? mascotAvatars : BUILTIN_AVATARS;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length].url;
}

export function CloseStreamLogo({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8';
  return (
    <div className="flex items-center gap-2.5 shrink-0 select-none">
      <div
        className={`${box} rounded-[8px] bg-coral text-white flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_2px_8px_-2px_rgba(244,63,94,0.5)]`}
      >
        <Clapperboard className="w-4 h-4" strokeWidth={2.2} />
      </div>
      <span className="font-display text-[18px] font-semibold tracking-[-0.025em] text-cream whitespace-nowrap">
        CloseStream
      </span>
    </div>
  );
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackLabel,
  fallbackSrc,
}: {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  fallbackSrc?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setFailedSrc(null);
    setFallbackFailed(false);
  }, [src, fallbackSrc]);

  const primaryBroken = !src || failedSrc === src;
  const activeSrc = primaryBroken ? fallbackSrc : src;

  if (!activeSrc || (primaryBroken && fallbackFailed)) {
    const initials = (fallbackLabel || alt || 'CS')
      .split(/\s+/)
      .filter(Boolean)
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    return (
      <div
        className={`${className} bg-raised border border-white/[0.07] flex items-center justify-center font-semibold text-secondary select-none`}
        aria-label={alt}
      >
        <span className="text-xs">{initials}</span>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => {
        if (!primaryBroken) setFailedSrc(src ?? '');
        else setFallbackFailed(true);
      }}
      className={className}
    />
  );
}

export function presenceDotClass(presence: PresenceStatus): string {
  switch (presence) {
    case 'online':
      return 'bg-online';
    case 'idle':
      return 'bg-idle';
    case 'dnd':
      return 'bg-dnd';
    default:
      return 'bg-offline';
  }
}

export function presenceLabel(presence: PresenceStatus): string {
  switch (presence) {
    case 'online':
      return 'Online';
    case 'idle':
      return 'Idle';
    case 'dnd':
      return 'Do Not Disturb';
    default:
      return 'Offline';
  }
}

export function Avatar({
  src,
  alt,
  presence,
  sizeClass = 'w-9 h-9',
  roundedClass = 'rounded-full',
  ringBgClass = 'ring-panel',
  dotSizeClass = 'w-2.5 h-2.5',
}: {
  src?: string;
  alt: string;
  presence?: PresenceStatus;
  sizeClass?: string;
  roundedClass?: string;
  ringBgClass?: string;
  dotSizeClass?: string;
}) {
  const builtinFallback = getBuiltinAvatarFallback(alt || 'user');
  return (
    <div className="relative shrink-0">
      <SafeImage
        src={src || builtinFallback}
        fallbackSrc={builtinFallback}
        alt={alt}
        className={`${sizeClass} ${roundedClass} object-cover bg-raised`}
      />
      {presence && (
        <span
          aria-label={presenceLabel(presence)}
          className={`absolute -bottom-0.5 -right-0.5 ${dotSizeClass} rounded-full ${presenceDotClass(
            presence
          )} ring-2 ${ringBgClass}`}
        />
      )}
    </div>
  );
}

export function LiveBadge({ label = 'Live' }: { label?: string }) {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-coral/15 text-coral font-medium text-xs whitespace-nowrap">
      {label}
    </span>
  );
}

export function FilmReelSpinner({ label = 'Syncing...' }: { label?: string }) {
  return (
    <div className="inline-flex items-center gap-2 text-amber" role="status" aria-live="polite">
      <svg
        className="w-4 h-4 animate-spin shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" opacity="0.25" />
        <path d="M21 12a9 9 0 0 0-9-9" />
      </svg>
      <span className="text-xs font-medium text-secondary">{label}</span>
    </div>
  );
}

export function MessageSkeletonList() {
  return (
    <div className="flex flex-col gap-5 p-6" aria-busy="true" aria-label="Loading messages">
      <div className="flex items-center justify-between">
        <span className="font-medium text-sm text-secondary">Loading messages</span>
        <FilmReelSpinner />
      </div>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-raised shrink-0" />
          <div className="flex-1 flex flex-col gap-2">
            <div className="w-32 h-3 rounded-[6px] bg-raised" />
            <div className="w-full h-3 rounded-[6px] bg-raised/70" />
            <div className="w-2/3 h-3 rounded-[6px] bg-raised/50" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  maxWidthClass?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const el = containerRef.current;
    el?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab' && el) {
        const focusables = el.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      prevFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`dialog-enter w-full ${maxWidthClass} bg-panel border border-white/[0.08] rounded-t-[14px] sm:rounded-[12px] p-6 shadow-2xl shadow-black/50 max-h-[90vh] overflow-y-auto focus:outline-none`}
      >
        <div className="flex items-center justify-between gap-3 mb-5">
          <h2 className="text-[18px] font-semibold text-cream truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="press-scale w-8 h-8 rounded-[7px] hover:bg-raised text-secondary hover:text-cream flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ToastContainer() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  const getIcon = (tone: ToastNotification['tone']) => {
    switch (tone) {
      case 'success':
        return <CheckCircle2 className="w-4 h-4 text-online shrink-0 mt-0.5" />;
      case 'warning':
        return <AlertTriangle className="w-4 h-4 text-amber shrink-0 mt-0.5" />;
      case 'error':
        return <AlertCircle className="w-4 h-4 text-dnd shrink-0 mt-0.5" />;
      default:
        return <Info className="w-4 h-4 text-secondary shrink-0 mt-0.5" />;
    }
  };

  return (
    <div
      className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="toast-enter pointer-events-auto bg-raised border border-white/[0.09] rounded-[10px] px-4 py-3 shadow-lg shadow-black/40 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {getIcon(t.tone)}
            <div className="min-w-0">
              <p className="text-sm font-medium text-cream truncate">{t.title}</p>
              {t.description && (
                <p className="text-xs text-secondary line-clamp-2 mt-0.5">{t.description}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="text-xs font-medium text-amber hover:underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ))}
    </div>
  );
}

export function OfflineBanner() {
  const status = useAppStore((s) => s.connectionStatus);
  if (status === 'connected') return null;

  return (
    <div
      role="status"
      className="w-full px-4 py-2 bg-raised border-b border-coral/35 text-cream text-xs font-medium flex items-center justify-center gap-2 shrink-0"
    >
      {status === 'offline' ? (
        <>
          <WifiOff className="w-4 h-4 text-coral" />
          <span>You are offline. Changes are queued until you reconnect.</span>
        </>
      ) : (
        <>
          <RefreshCw className="w-4 h-4 text-amber animate-spin" />
          <span>Reconnecting...</span>
        </>
      )}
    </div>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected error' };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Handled via fallback UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-base text-cream flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-panel border border-white/[0.08] rounded-[12px] p-6 text-center flex flex-col items-center gap-4">
            <h1 className="text-xl font-semibold text-cream">
              Something went wrong
            </h1>
            <p className="text-sm text-secondary">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-5 py-2.5 rounded-full bg-amber text-base font-semibold text-sm cursor-pointer"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
