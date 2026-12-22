import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Eye, FileText, Film, Mic, Music, Play } from 'lucide-react';
import { SafeImage } from '../../components/ui/Primitives';
import { classifyFileKind, formatBytes, getBlobFromVault } from '../../lib/mediaVault';
import { highlightCodeHtml, isSafeUrl } from '../../lib/sanitize';
import type { Attachment, User, VoiceMessageMeta } from '../../types';
import type { PreviewTarget } from '../vault/SharedFilesDrawer';

export const QUICK_EMOJIS = ['🍿', '🎬', '🔥', '💜', '😂', '✨', '👍', '👀'];

export interface UploadQueueItem {
  id: string;
  name: string;
  sizeBytes: number;
  progress: number;
  status: 'uploading' | 'done' | 'error' | 'canceled';
  file: File;
}

export function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function nameColorClass(color: User['nameColor']): string {
  switch (color) {
    case 'amber':
      return 'text-amber';
    case 'coral':
      return 'text-coral';
    case 'magenta':
      return 'text-magenta';
    default:
      return 'text-cream';
  }
}

export function FencedCodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const copyCode = () => {
    void navigator.clipboard?.writeText(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="my-2 rounded-[6px] overflow-hidden border border-white/[0.08] bg-base">
      <div className="px-3 py-1.5 bg-raised border-b border-white/[0.07] flex items-center justify-between text-xs">
        <span className="font-mono text-secondary">{language}</span>
        <button
          type="button"
          onClick={copyCode}
          className="inline-flex items-center gap-1 text-secondary hover:text-cream cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-online" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3 font-mono text-xs text-cream overflow-x-auto leading-relaxed">
        <code dangerouslySetInnerHTML={{ __html: highlightCodeHtml(code) }} />
      </pre>
    </div>
  );
}

export function VoiceAttachmentPlayer({
  att,
  voiceMeta,
}: {
  att: Attachment;
  voiceMeta: VoiceMessageMeta;
}) {
  const [url, setUrl] = useState(att.url);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    setUrl(att.url);
    if (!att.vaultFileId) return;
    let created: string | null = null;
    let cancelled = false;
    getBlobFromVault(att.vaultFileId).then((blob) => {
      if (cancelled || !blob) return;
      created = URL.createObjectURL(blob);
      setUrl(created);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [att.vaultFileId, att.url]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed]);

  return (
    <div className="rounded-[12px] border border-white/[0.08] bg-raised p-3 max-w-md w-full flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Mic className="w-3.5 h-3.5 text-amber" />
          <span className="text-xs font-medium text-cream">Voice note</span>
          <span className="text-xs font-mono text-muted tabular-nums">
            {Math.floor(voiceMeta.durationSec / 60)}:
            {String(Math.floor(voiceMeta.durationSec % 60)).padStart(2, '0')}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSpeed(speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1)}
          className="px-2 py-0.5 rounded-[6px] bg-panel border border-white/[0.08] text-xs font-mono text-amber cursor-pointer"
        >
          {speed}x
        </button>
      </div>
      <div className="flex items-center gap-0.5 h-5 px-1">
        {(voiceMeta.waveform.length > 0 ? voiceMeta.waveform : [30, 60, 45, 80, 50, 70, 40]).map(
          (v, idx) => (
            <span
              key={idx}
              style={{ height: `${Math.max(15, v)}%` }}
              className="flex-1 rounded-full bg-amber/75"
            />
          )
        )}
      </div>
      {url && <audio ref={audioRef} src={url} controls className="w-full h-8" />}
    </div>
  );
}

export function AttachmentCard({
  att,
  onPreview,
  onWatchTogether,
}: {
  att: Attachment;
  onPreview: (target: PreviewTarget) => void;
  onWatchTogether?: (att: Attachment) => void;
}) {
  const [resolvedUrl, setResolvedUrl] = useState<string>(att.url);
  const kind = classifyFileKind(att.mimeType, att.name);

  useEffect(() => {
    setResolvedUrl(att.url);
    if (!att.vaultFileId) {
      return;
    }
    let created: string | null = null;
    let cancelled = false;
    getBlobFromVault(att.vaultFileId).then((blob) => {
      if (cancelled || !blob) return;
      created = URL.createObjectURL(blob);
      setResolvedUrl(created);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [att.vaultFileId, att.url]);

  if (att.voiceMeta) {
    return <VoiceAttachmentPlayer att={att} voiceMeta={att.voiceMeta} />;
  }

  const downloadAttachment = () => {
    if (!resolvedUrl || !isSafeUrl(resolvedUrl)) return;
    const a = document.createElement('a');
    a.href = resolvedUrl;
    a.rel = 'noopener noreferrer';
    a.download = att.name;
    a.click();
  };

  if (kind === 'image' && resolvedUrl) {
    return (
      <div className="relative rounded-[12px] overflow-hidden border border-white/[0.08] bg-base max-w-sm">
        <button
          type="button"
          onClick={() =>
            onPreview({
              name: att.name,
              mimeType: att.mimeType,
              url: resolvedUrl,
              vaultFileId: att.vaultFileId,
              sizeBytes: att.sizeBytes,
            })
          }
          className="block cursor-zoom-in"
          aria-label={`Preview ${att.name}`}
        >
          <SafeImage src={resolvedUrl} alt={att.name} className="max-h-64 w-auto object-cover" />
        </button>
      </div>
    );
  }

  if (kind === 'video') {
    return (
      <div className="rounded-[12px] overflow-hidden border border-white/[0.08] bg-base max-w-md w-full">
        {resolvedUrl ? (
          <video src={resolvedUrl} controls preload="metadata" className="w-full max-h-60 bg-black" />
        ) : (
          <div className="p-6 text-center text-xs text-muted">
            Video available on uploader&apos;s browser
          </div>
        )}
        <div className="px-3 py-2 bg-raised flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Film className="w-4 h-4 text-secondary shrink-0" />
            <span className="font-medium text-cream truncate">{att.name}</span>
            <span className="font-mono text-muted tabular-nums shrink-0">
              {formatBytes(att.sizeBytes)}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onWatchTogether && (
              <button
                type="button"
                onClick={() => onWatchTogether(att)}
                className="px-2.5 py-1 rounded-[6px] bg-amber text-base text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Play className="w-3 h-3" /> Watch
              </button>
            )}
            {resolvedUrl && (
              <button
                type="button"
                onClick={downloadAttachment}
                aria-label={`Download ${att.name}`}
                className="w-7 h-7 rounded-[6px] bg-panel hover:bg-high text-secondary hover:text-cream flex items-center justify-center cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (kind === 'audio') {
    return (
      <div className="rounded-[12px] border border-white/[0.08] bg-raised p-3 max-w-md w-full flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Music className="w-4 h-4 text-secondary shrink-0" />
            <span className="text-xs font-medium text-cream truncate">{att.name}</span>
            <span className="text-xs font-mono text-muted tabular-nums shrink-0">
              {formatBytes(att.sizeBytes)}
            </span>
          </div>
          {onWatchTogether && (
            <button
              type="button"
              onClick={() => onWatchTogether(att)}
              className="px-2.5 py-1 rounded-[6px] bg-amber/15 hover:bg-amber/25 text-amber text-xs font-medium cursor-pointer shrink-0"
            >
              Listen
            </button>
          )}
        </div>
        {resolvedUrl && <audio src={resolvedUrl} controls className="w-full h-9" />}
      </div>
    );
  }

  return (
    <div className="rounded-[12px] border border-white/[0.08] bg-raised px-3.5 py-2.5 max-w-md flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <FileText className="w-4 h-4 text-secondary shrink-0" />
        <div className="min-w-0">
          <p className="text-xs font-medium text-cream truncate">{att.name}</p>
          <p className="text-xs font-mono text-muted tabular-nums">{formatBytes(att.sizeBytes)}</p>
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() =>
            onPreview({
              name: att.name,
              mimeType: att.mimeType,
              url: resolvedUrl,
              vaultFileId: att.vaultFileId,
              sizeBytes: att.sizeBytes,
            })
          }
          title="Preview"
          aria-label={`Preview ${att.name}`}
          className="w-7 h-7 rounded-[6px] bg-panel hover:bg-high text-secondary hover:text-cream flex items-center justify-center cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>
        {resolvedUrl && (
          <button
            type="button"
            onClick={downloadAttachment}
            title="Download"
            aria-label={`Download ${att.name}`}
            className="w-7 h-7 rounded-[6px] bg-panel hover:bg-high text-secondary hover:text-cream flex items-center justify-center cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
