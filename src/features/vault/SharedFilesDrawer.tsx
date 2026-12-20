import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Download,
  Eye,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Music,
  Play,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { Modal, SafeImage } from '../../components/ui/Primitives';
import { useKnownUsers, useSharedFiles } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import {
  classifyFileKind,
  deleteBlobFromVault,
  formatBytes,
  getBlobFromVault,
  isAllowedUploadFile,
  saveBlobToVault,
} from '../../lib/mediaVault';
import { realtime } from '../../lib/realtime';
import { useAppStore } from '../../store/useAppStore';
import type { SharedFileItem, SharedFileKind } from '../../types';

export interface PreviewTarget {
  name: string;
  mimeType: string;
  url?: string;
  vaultFileId?: string;
  sizeBytes?: number;
}

export function MediaPreviewModal({
  target,
  onClose,
  onWatchTogether,
}: {
  target: PreviewTarget | null;
  onClose: () => void;
  onWatchTogether?: (target: PreviewTarget) => void;
}) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!target) {
      setResolvedUrl(null);
      setTextPreview(null);
      return;
    }

    let createdBlobUrl: string | null = null;
    let cancelled = false;

    const load = async () => {
      if (target.vaultFileId) {
        const blob = await getBlobFromVault(target.vaultFileId);
        if (cancelled) return;
        if (blob) {
          createdBlobUrl = URL.createObjectURL(blob);
          setResolvedUrl(createdBlobUrl);
          if (
            target.mimeType.startsWith('text/') ||
            target.mimeType === 'application/json' ||
            /\.(txt|md|json|srt|vtt|csv)$/i.test(target.name)
          ) {
            const txt = await blob.text();
            if (!cancelled) setTextPreview(txt.slice(0, 12_000));
          }
          return;
        }
      }
      setResolvedUrl(target.url || null);
    };

    void load();
    return () => {
      cancelled = true;
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    };
  }, [target]);

  if (!target) return null;

  const kind = classifyFileKind(target.mimeType, target.name);

  const handleDownload = () => {
    if (!resolvedUrl) return;
    const a = document.createElement('a');
    a.href = resolvedUrl;
    a.download = target.name;
    a.click();
  };

  return (
    <Modal open title={target.name} onClose={onClose} maxWidthClass="max-w-3xl">
      <div className="flex flex-col gap-4">
        <div className="rounded-[12px] bg-base border border-white/[0.08] overflow-hidden flex items-center justify-center min-h-[220px] max-h-[65vh]">
          {!resolvedUrl ? (
            <p className="text-xs text-muted p-6">
              Local file preview unavailable (uploaded in another device or cleared).
            </p>
          ) : kind === 'image' ? (
            <SafeImage
              src={resolvedUrl}
              alt={target.name}
              className="max-h-[62vh] w-auto object-contain"
            />
          ) : kind === 'video' ? (
            <video src={resolvedUrl} controls autoPlay className="w-full max-h-[62vh] bg-black" />
          ) : kind === 'audio' ? (
            <div className="w-full p-8 flex flex-col items-center gap-4">
              <div className="w-16 h-16 rounded-[12px] bg-amber/10 border border-amber/30 flex items-center justify-center text-amber">
                <Music className="w-8 h-8" />
              </div>
              <audio src={resolvedUrl} controls autoPlay className="w-full max-w-md" />
            </div>
          ) : textPreview !== null ? (
            <pre className="w-full max-h-[60vh] overflow-auto p-4 text-xs font-mono text-cream whitespace-pre-wrap">
              {textPreview}
            </pre>
          ) : target.mimeType === 'application/pdf' ? (
            <iframe
              src={resolvedUrl}
              title={target.name}
              className="w-full h-[60vh] border-0"
            />
          ) : (
            <div className="p-8 text-center flex flex-col items-center gap-2">
              <FileText className="w-10 h-10 text-amber" />
              <p className="text-sm font-semibold text-cream">{target.name}</p>
              {target.sizeBytes !== undefined && (
                <p className="text-xs font-mono text-muted tabular-nums">
                  {formatBytes(target.sizeBytes)}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-mono text-muted tabular-nums">
            {target.mimeType || 'file'}
            {target.sizeBytes !== undefined ? ` · ${formatBytes(target.sizeBytes)}` : ''}
          </span>
          <div className="flex items-center gap-2">
            {(kind === 'video' || kind === 'audio') && onWatchTogether && (
              <button
                type="button"
                onClick={() => {
                  onWatchTogether(target);
                  onClose();
                }}
                className="px-4 py-2 rounded-full bg-amber text-base text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Film className="w-3.5 h-3.5" /> Watch Together
              </button>
            )}
            {resolvedUrl && (
              <button
                type="button"
                onClick={handleDownload}
                className="px-4 py-2 rounded-full bg-raised hover:bg-high border border-white/[0.08] text-xs font-semibold text-cream inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default function SharedFilesDrawer({
  open,
  channelId,
  serverId,
  onClose,
  onWatchFile,
}: {
  open: boolean;
  channelId: string;
  serverId?: string;
  onClose: () => void;
  onWatchFile: (file: SharedFileItem) => void;
}) {
  const user = useAppStore((s) => s.user);
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();
  const { data: users = [] } = useKnownUsers();
  const { data: files = [], isLoading } = useSharedFiles(
    serverId ? { serverId } : { channelId }
  );

  const [filter, setFilter] = useState<'all' | SharedFileKind>('all');
  const [search, setSearch] = useState('');
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const uploadFiles = async (fileList: File[]) => {
    if (fileList.length === 0) return;
    setUploading(true);
    let uploadedCount = 0;

    try {
      for (const file of fileList) {
        const check = isAllowedUploadFile(file);
        if (!check.ok) {
          pushToast({
            title: 'Upload skipped',
            description: check.reason,
            tone: 'warning',
          });
          continue;
        }
        const id = `vf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        await saveBlobToVault(id, file);
        const kind = classifyFileKind(file.type, file.name);
        await api.addSharedFile({
          id,
          channelId,
          serverId,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          kind,
        });
        uploadedCount += 1;
      }

      if (uploadedCount > 0) {
        await qc.invalidateQueries({ queryKey: ['sharedFiles'] });
        realtime.send('vault.sync', { channelId });
        pushToast({
          title: `Uploaded ${uploadedCount} file${uploadedCount === 1 ? '' : 's'} to Vault`,
          description: 'Friends in this browser session can watch or download anytime.',
          tone: 'success',
        });
      }
    } catch {
      pushToast({ title: 'Could not upload file', tone: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (item: SharedFileItem) => {
    try {
      await api.deleteSharedFile(item.id);
      await deleteBlobFromVault(item.id);
      await qc.invalidateQueries({ queryKey: ['sharedFiles'] });
      realtime.send('vault.sync', { channelId });
      pushToast({ title: `Removed ${item.name}`, tone: 'info' });
    } catch {
      pushToast({ title: 'Permission denied', tone: 'error' });
    }
  };

  const handleDownload = async (item: SharedFileItem) => {
    let url = item.fallbackUrl || null;
    let revoke: string | null = null;
    const blob = await getBlobFromVault(item.id);
    if (blob) {
      revoke = URL.createObjectURL(blob);
      url = revoke;
    }
    if (!url) {
      pushToast({ title: 'File blob unavailable locally', tone: 'warning' });
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = item.name;
    a.click();
    if (revoke) {
      window.setTimeout(() => URL.revokeObjectURL(revoke!), 1000);
    }
  };

  const filtered = files.filter((f) => {
    if (filter !== 'all' && f.kind !== filter) return false;
    if (search.trim() && !f.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const renderIcon = (kind: SharedFileKind) => {
    switch (kind) {
      case 'video':
        return <Film className="w-5 h-5 text-coral" />;
      case 'audio':
        return <Music className="w-5 h-5 text-amber" />;
      case 'image':
        return <ImageIcon className="w-5 h-5 text-magenta" />;
      default:
        return <FileText className="w-5 h-5 text-secondary" />;
    }
  };

  return (
    <>
      <Modal
        open={open}
        title="Shared Media & File Vault"
        onClose={onClose}
        maxWidthClass="max-w-3xl"
      >
        <div className="flex flex-col gap-4">
          {/* Drag & Drop Upload Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void uploadFiles(Array.from(e.dataTransfer.files));
            }}
            className={`rounded-[12px] border-2 border-dashed p-5 text-center transition-colors ${
              dragging
                ? 'border-amber bg-amber/10'
                : 'border-white/[0.12] bg-raised/50 hover:border-amber/50'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              multiple
              onChange={(e) => {
                void uploadFiles(Array.from(e.target.files || []));
                e.target.value = '';
              }}
              className="hidden"
            />
            <UploadCloud className="w-8 h-8 text-amber mx-auto mb-2" />
            <p className="text-sm font-semibold text-cream">
              {uploading
                ? 'Saving files to Lounge Vault...'
                : 'Drag & drop movies, music, images, or docs here'}
            </p>
            <p className="text-xs text-secondary mt-1 mb-3">
              Upload `.mp4`, `.webm`, `.mp3`, images, PDFs, or notes (up to 250 MB) and watch together
            </p>
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="px-4 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
            >
              Choose Files to Upload
            </button>
          </div>

          {/* Filter & Search Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', 'All'],
                  ['video', 'Videos'],
                  ['audio', 'Audio'],
                  ['image', 'Images'],
                  ['document', 'Docs'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                    filter === k
                      ? 'bg-amber text-base'
                      : 'bg-raised text-secondary hover:text-cream'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 rounded-full bg-raised border border-white/[0.07] px-3 py-1.5">
              <Search className="w-3.5 h-3.5 text-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search vault..."
                className="bg-transparent text-xs text-cream placeholder:text-muted focus:outline-none w-36"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="text-muted hover:text-cream cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* File List */}
          <div className="flex flex-col gap-2 max-h-[45vh] overflow-y-auto pr-1">
            {isLoading ? (
              <p className="text-xs text-secondary py-6 text-center">Loading vault...</p>
            ) : filtered.length === 0 ? (
              <div className="rounded-[12px] bg-base/50 border border-white/[0.06] py-10 px-4 text-center">
                <FolderOpen className="w-8 h-8 text-muted mx-auto mb-2" />
                <p className="text-sm font-semibold text-cream">No files in this view yet</p>
                <p className="text-xs text-secondary mt-1">
                  Upload a movie clip or document above to share it with your crew.
                </p>
              </div>
            ) : (
              filtered.map((item) => {
                const uploader = users.find((u) => u.id === item.uploaderId);
                return (
                  <div
                    key={item.id}
                    className="rounded-[12px] bg-raised/70 border border-white/[0.07] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-[6px] bg-base border border-white/[0.07] flex items-center justify-center shrink-0">
                        {renderIcon(item.kind)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-cream truncate">{item.name}</p>
                        <p className="text-xs text-muted font-mono tabular-nums truncate">
                          {formatBytes(item.sizeBytes)} · Shared by{' '}
                          {uploader?.displayName || item.uploaderId}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {(item.kind === 'video' || item.kind === 'audio') && (
                        <button
                          type="button"
                          onClick={() => {
                            onWatchFile(item);
                            onClose();
                          }}
                          className="px-3 py-1.5 rounded-full bg-amber text-base text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3 h-3" /> Watch Together
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewTarget({
                            name: item.name,
                            mimeType: item.mimeType,
                            url: item.fallbackUrl,
                            vaultFileId: item.fallbackUrl ? undefined : item.id,
                            sizeBytes: item.sizeBytes,
                          })
                        }
                        title="Preview"
                        aria-label={`Preview ${item.name}`}
                        className="w-8 h-8 rounded-full bg-panel hover:bg-high text-secondary hover:text-cream flex items-center justify-center cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownload(item)}
                        title="Download"
                        aria-label={`Download ${item.name}`}
                        className="w-8 h-8 rounded-full bg-panel hover:bg-high text-secondary hover:text-cream flex items-center justify-center cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {(item.uploaderId === user?.id || Boolean(serverId)) && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(item)}
                          title="Delete"
                          aria-label={`Delete ${item.name}`}
                          className="w-8 h-8 rounded-full bg-panel hover:bg-dnd/20 text-muted hover:text-dnd flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Modal>

      <MediaPreviewModal
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        onWatchTogether={(target) => {
          const matched = files.find((f) => f.id === target.vaultFileId);
          if (matched) onWatchFile(matched);
        }}
      />
    </>
  );
}
