import { useEffect, useState } from 'react';
import { Download, Play, Trash2 } from 'lucide-react';
import { api } from '../../../lib/api';
import { deleteBlobFromVault, formatBytes, getVaultObjectUrl } from '../../../lib/mediaVault';
import { useAppStore } from '../../../store/useAppStore';
import type { SavedRecording } from '../../../types';

export function RecordingsTab() {
  const pushToast = useAppStore((s) => s.pushToast);
  const [recordings, setRecordings] = useState<SavedRecording[]>([]);
  const [playingRecUrl, setPlayingRecUrl] = useState<string | null>(null);

  useEffect(() => {
    api.listRecordings().then(setRecordings).catch(() => {});
  }, []);

  return (
    <div className="flex flex-col gap-3">
      {playingRecUrl && (
        <div className="rounded-[12px] bg-black border border-white/[0.1] overflow-hidden">
          <video src={playingRecUrl} controls autoPlay className="w-full max-h-56" />
        </div>
      )}
      {recordings.length === 0 ? (
        <p className="text-sm text-muted py-8 text-center">
          No saved recordings yet. Start recording from any voice room.
        </p>
      ) : (
        recordings.map((rec) => (
          <div
            key={rec.id}
            className="rounded-[12px] bg-raised border border-white/[0.07] p-3.5 flex items-center justify-between gap-3 text-xs"
          >
            <div>
              <p className="text-sm font-medium text-cream">{rec.title}</p>
              <p className="text-xs text-muted mt-0.5">
                #{rec.channelName} · {rec.durationSec}s · {formatBytes(rec.sizeBytes)}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const url = await getVaultObjectUrl(rec.vaultFileId);
                  if (url) setPlayingRecUrl(url);
                  else pushToast({ title: 'Recording file not found locally', tone: 'warning' });
                }}
                className="px-3 py-1.5 rounded-full bg-amber text-base font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Play className="w-3 h-3" /> Play
              </button>
              <button
                type="button"
                onClick={async () => {
                  const url = await getVaultObjectUrl(rec.vaultFileId);
                  if (!url) return;
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${rec.title}.webm`;
                  a.click();
                }}
                className="p-2 rounded-[6px] bg-base hover:bg-high text-cream cursor-pointer"
                aria-label="Download recording"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await api.deleteRecording(rec.id);
                  await deleteBlobFromVault(rec.vaultFileId);
                  setRecordings((prev) => prev.filter((r) => r.id !== rec.id));
                }}
                className="p-2 rounded-[6px] hover:bg-dnd/15 text-muted hover:text-dnd cursor-pointer"
                aria-label="Delete recording"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
