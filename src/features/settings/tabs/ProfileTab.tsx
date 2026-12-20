import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import BuiltinAvatarPicker from '../../../components/BuiltinAvatarPicker';
import { Avatar } from '../../../components/ui/Primitives';
import { queryKeys } from '../../../hooks/useQueries';
import { api } from '../../../lib/api';
import { realtime } from '../../../lib/realtime';
import { BADGE_CATALOG } from '../../../lib/xp';
import { useAppStore } from '../../../store/useAppStore';
import type { PresenceStatus } from '../../../types';

const inputCls =
  'w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-sm text-cream focus:border-amber focus:outline-none';

export function ProfileTab() {
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [pronouns, setPronouns] = useState(user?.pronouns || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [customStatus, setCustomStatus] = useState(user?.customStatus || '');
  const [presence, setPresence] = useState<PresenceStatus>(user?.presence || 'online');
  const [avatarPreview, setAvatarPreview] = useState(user?.avatarUrl || '');
  const [bannerPreview, setBannerPreview] = useState(user?.bannerUrl || '');
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [cropZoom, setCropZoom] = useState(1);
  const cropImgRef = useRef<HTMLImageElement | null>(null);

  if (!user) return null;

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
      pushToast({ title: 'Avatar must be an image under 5 MB', tone: 'warning' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropSource(reader.result);
        setCropZoom(1);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApplyCrop = () => {
    if (!cropSource || !cropImgRef.current) return;
    const img = cropImgRef.current;
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const minDim = Math.min(img.naturalWidth || size, img.naturalHeight || size);
      const cropSpan = minDim / cropZoom;
      const sx = ((img.naturalWidth || size) - cropSpan) / 2;
      const sy = ((img.naturalHeight || size) - cropSpan) / 2;
      ctx.drawImage(img, sx, sy, cropSpan, cropSpan, 0, 0, size, size);
      setAvatarPreview(canvas.toDataURL('image/png'));
    }
    setCropSource(null);
  };

  const handleBannerUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setBannerPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await api.updateMe({
        displayName: displayName.trim() || user.displayName,
        pronouns: pronouns.trim(),
        bio: bio.trim(),
        customStatus: customStatus.trim(),
        presence,
        avatarUrl: avatarPreview,
        bannerUrl: bannerPreview,
      });
      setUser(updated);
      realtime.send('presence.update', {
        userId: updated.id,
        presence: updated.presence,
        customStatus: updated.customStatus,
        richPresence: updated.richPresence,
      });
      await qc.invalidateQueries({ queryKey: queryKeys.users });
      pushToast({ title: 'Profile saved', tone: 'success' });
    } catch {
      pushToast({ title: 'Could not update profile', tone: 'error' });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {cropSource && (
        <div className="rounded-[12px] bg-raised border border-white/[0.1] p-4 flex flex-col gap-3">
          <p className="text-sm font-medium text-cream">Crop avatar</p>
          <div className="w-36 h-36 mx-auto rounded-full overflow-hidden border border-white/15 bg-black flex items-center justify-center">
            <img
              ref={cropImgRef}
              src={cropSource}
              alt="Avatar crop preview"
              className="w-full h-full object-cover"
              style={{ transform: `scale(${cropZoom})` }}
            />
          </div>
          <div className="flex items-center gap-3 text-xs text-secondary">
            <span>Zoom</span>
            <input
              type="range"
              min={1}
              max={2.5}
              step={0.05}
              value={cropZoom}
              onChange={(e) => setCropZoom(Number(e.target.value))}
              className="flex-1 accent-amber"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCropSource(null)}
              className="px-3 py-1.5 rounded-[6px] bg-base text-xs text-secondary cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApplyCrop}
              className="px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
            >
              Apply crop
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSaveProfile} className="flex flex-col gap-4">
        <div className="rounded-[12px] overflow-hidden border border-white/[0.08] bg-base">
          {bannerPreview ? (
            <img src={bannerPreview} alt="" className="w-full h-24 object-cover" />
          ) : (
            <div className="w-full h-24 bg-raised" />
          )}
          <div className="p-4 -mt-8 flex items-end justify-between gap-3">
            <Avatar
              src={avatarPreview}
              alt={displayName}
              presence={presence}
              sizeClass="w-16 h-16"
            />
            <div className="flex flex-wrap gap-2 pt-8">
              <label className="px-3 py-1.5 rounded-[6px] bg-raised hover:bg-high border border-white/[0.08] text-xs font-medium text-cream cursor-pointer">
                Upload photo
                <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
              </label>
              <label className="px-3 py-1.5 rounded-[6px] bg-raised hover:bg-high border border-white/[0.08] text-xs font-medium text-cream cursor-pointer">
                Upload banner
                <input type="file" accept="image/*" onChange={handleBannerUpload} className="hidden" />
              </label>
            </div>
          </div>
        </div>

        <BuiltinAvatarPicker
          selectedUrl={avatarPreview}
          onSelect={(av) => setAvatarPreview(av.url)}
        />

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-secondary mb-1.5">Display name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-secondary mb-1.5">Pronouns</label>
            <input
              type="text"
              value={pronouns}
              onChange={(e) => setPronouns(e.target.value)}
              placeholder="they/them, she/her, he/him"
              className={inputCls}
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-secondary mb-1.5">Status</label>
            <select
              value={presence}
              onChange={(e) => setPresence(e.target.value as PresenceStatus)}
              className={inputCls}
            >
              <option value="online">Online</option>
              <option value="idle">Idle</option>
              <option value="dnd">Do not disturb</option>
              <option value="offline">Invisible</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-secondary mb-1.5">Custom status</label>
            <input
              type="text"
              value={customStatus}
              onChange={(e) => setCustomStatus(e.target.value)}
              placeholder="Available tonight"
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-secondary mb-1.5">Bio</label>
          <textarea
            rows={2}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="A short note about yourself"
            className={inputCls}
          />
        </div>

        <button
          type="submit"
          className="self-end px-5 py-2 rounded-full bg-amber text-base text-sm font-semibold cursor-pointer"
        >
          Save profile
        </button>
      </form>

      <div className="pt-4 border-t border-white/[0.07]">
        <p className="text-sm font-medium text-cream mb-3">Badges</p>
        <div className="grid sm:grid-cols-2 gap-2">
          {Object.values(BADGE_CATALOG).map((b) => {
            const unlocked = (user.badges || []).includes(b.id);
            return (
              <div
                key={b.id}
                className={`rounded-[6px] p-3 border flex items-center gap-3 ${
                  unlocked
                    ? 'bg-raised border-amber/30 text-cream'
                    : 'bg-base/50 border-white/[0.06] text-muted opacity-60'
                }`}
              >
                <span className="text-base">{b.icon}</span>
                <div className="min-w-0">
                  <p className="text-xs font-medium truncate">{b.label}</p>
                  <p className="text-xs text-muted line-clamp-1">{b.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
