import { useState } from 'react';
import { api } from '../../../lib/api';
import { useAppStore } from '../../../store/useAppStore';
import type { Server, SoundboardClip } from '../../../types';

export function EmojisSoundboardTab({
  server,
  soundClips,
  canManageServer,
  syncAfterMutation,
}: {
  server: Server;
  soundClips: SoundboardClip[];
  canManageServer: boolean;
  syncAfterMutation: () => Promise<void>;
}) {
  const pushToast = useAppStore((s) => s.pushToast);
  const [emojiName, setEmojiName] = useState('');
  const [emojiImageUrl, setEmojiImageUrl] = useState('');
  const [clipName, setClipName] = useState('');
  const [clipEmoji, setClipEmoji] = useState('🎬');
  const [clipDataUrl, setClipDataUrl] = useState('');

  const handleAddEmoji = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emojiName.trim() || !emojiImageUrl) return;
    try {
      await api.addCustomEmoji(server.id, { name: emojiName.trim(), imageUrl: emojiImageUrl });
      setEmojiName('');
      setEmojiImageUrl('');
      await syncAfterMutation();
      pushToast({ title: 'Custom emoji added', tone: 'success' });
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : 'Failed to upload emoji', tone: 'error' });
    }
  };

  const handleAddClip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clipName.trim()) return;
    try {
      await api.addSoundboardClip(server.id, {
        name: clipName.trim(),
        emoji: clipEmoji || '🎵',
        audioDataUrl: clipDataUrl || undefined,
      });
      setClipName('');
      setClipDataUrl('');
      await syncAfterMutation();
      pushToast({ title: 'Sound clip added', tone: 'success' });
    } catch (err) {
      pushToast({ title: err instanceof Error ? err.message : 'Failed to add clip', tone: 'error' });
    }
  };

  return (
    <div className="flex flex-col gap-5 max-h-[58vh] overflow-y-auto pr-1">
      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex flex-col gap-3">
        <h4 className="text-sm font-medium text-cream">Custom emojis</h4>
        {canManageServer && (
          <form onSubmit={handleAddEmoji} className="flex flex-wrap gap-2 items-center">
            <input
              type="text"
              value={emojiName}
              onChange={(e) => setEmojiName(e.target.value)}
              placeholder="popcorn_hype"
              className="flex-1 min-w-[140px] rounded-[6px] bg-base border border-white/[0.08] px-3 py-1.5 text-xs text-cream"
            />
            <label className="px-3 py-1.5 rounded-[6px] bg-panel border border-white/[0.08] text-xs text-cream cursor-pointer">
              {emojiImageUrl ? 'Image ready' : 'Upload image'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') setEmojiImageUrl(reader.result);
                  };
                  reader.readAsDataURL(f);
                }}
              />
            </label>
            <button
              type="submit"
              disabled={!emojiName.trim() || !emojiImageUrl}
              className="px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              Add emoji
            </button>
          </form>
        )}
        <div className="flex flex-wrap gap-2">
          {(server.customEmojis || []).length === 0 ? (
            <p className="text-xs text-muted">No custom emojis yet.</p>
          ) : (
            (server.customEmojis || []).map((em) => (
              <div
                key={em.id}
                className="inline-flex items-center gap-2 rounded-[6px] bg-base border border-white/[0.08] px-2.5 py-1 text-xs text-cream"
              >
                <img src={em.imageUrl} alt={em.name} className="w-5 h-5 rounded object-cover" />
                <span className="font-mono">:{em.name}:</span>
                {canManageServer && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteCustomEmoji(server.id, em.id);
                      await syncAfterMutation();
                    }}
                    className="text-muted hover:text-dnd cursor-pointer"
                    aria-label={`Delete emoji ${em.name}`}
                  >
                    ×
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex flex-col gap-3">
        <h4 className="text-sm font-medium text-cream">Soundboard clips</h4>
        {canManageServer && (
          <form onSubmit={handleAddClip} className="flex flex-wrap gap-2 items-center">
            <input
              type="text"
              value={clipEmoji}
              onChange={(e) => setClipEmoji(e.target.value)}
              className="w-12 rounded-[6px] bg-base border border-white/[0.08] px-2 py-1.5 text-center text-xs"
              aria-label="Clip emoji"
            />
            <input
              type="text"
              value={clipName}
              onChange={(e) => setClipName(e.target.value)}
              placeholder="Clip name"
              className="flex-1 min-w-[140px] rounded-[6px] bg-base border border-white/[0.08] px-3 py-1.5 text-xs text-cream"
            />
            <label className="px-3 py-1.5 rounded-[6px] bg-panel border border-white/[0.08] text-xs text-cream cursor-pointer">
              {clipDataUrl ? 'Audio ready' : 'Upload audio'}
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') setClipDataUrl(reader.result);
                  };
                  reader.readAsDataURL(f);
                }}
              />
            </label>
            <button
              type="submit"
              disabled={!clipName.trim()}
              className="px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              Save clip
            </button>
          </form>
        )}
        <div className="flex flex-wrap gap-2">
          {soundClips.map((clip) => (
            <div
              key={clip.id}
              className="inline-flex items-center gap-2 rounded-[6px] bg-base border border-white/[0.08] px-3 py-1 text-xs text-cream"
            >
              <span>{clip.emoji}</span>
              <span>{clip.name}</span>
              {canManageServer && (
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteSoundboardClip(server.id, clip.id);
                    await syncAfterMutation();
                  }}
                  className="text-muted hover:text-dnd cursor-pointer"
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
