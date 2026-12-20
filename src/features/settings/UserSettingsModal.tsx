import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Modal } from '../../components/ui/Primitives';
import { api } from '../../lib/api';
import { realtime } from '../../lib/realtime';
import { rtcAdapter } from '../../lib/rtc/adapter';
import { useAppStore } from '../../store/useAppStore';
import { AppearanceTab } from './tabs/AppearanceTab';
import { NotificationsTab } from './tabs/NotificationsTab';
import { PrivacyTab } from './tabs/PrivacyTab';
import { ProfileTab } from './tabs/ProfileTab';
import { RecordingsTab } from './tabs/RecordingsTab';
import { SecurityTab } from './tabs/SecurityTab';
import { ShortcutsTab } from './tabs/ShortcutsTab';
import { VoiceTab } from './tabs/VoiceTab';

type SettingsTab =
  | 'profile'
  | 'security'
  | 'privacy'
  | 'appearance'
  | 'notifications'
  | 'voice'
  | 'recordings'
  | 'shortcuts';

const TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: 'profile', label: 'Profile' },
  { id: 'security', label: 'Security & 2FA' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'voice', label: 'Voice & video' },
  { id: 'recordings', label: 'Recordings' },
  { id: 'shortcuts', label: 'Shortcuts' },
];

export default function UserSettingsModal({
  open,
  initialTab = 'profile',
  onClose,
}: {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
}) {
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  if (!user) return null;

  const handleLogout = async () => {
    await api.logout();
    rtcAdapter.leave();
    realtime.disconnect();
    setUser(null);
    onClose();
    navigate('/login', { replace: true });
  };

  const handleResetDemo = async () => {
    api.resetDemoData();
    const refreshed = await api.refresh();
    setUser(refreshed.user);
    await qc.invalidateQueries();
    pushToast({ title: 'Demo data reset', tone: 'success' });
    onClose();
    navigate('/app', { replace: true });
  };

  return (
    <Modal open={open} title="Settings" onClose={onClose} maxWidthClass="max-w-3xl">
      <div className="grid md:grid-cols-12 gap-6">
        <nav className="md:col-span-4 flex flex-col gap-1 border-b md:border-b-0 md:border-r border-white/[0.07] pb-4 md:pb-0 md:pr-4">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`w-full px-3 py-2 rounded-[6px] text-[13px] font-medium text-left cursor-pointer transition-colors ${
                tab === item.id
                  ? 'bg-amber/12 text-amber'
                  : 'text-secondary hover:text-cream hover:bg-raised'
              }`}
            >
              {item.label}
            </button>
          ))}

          <div className="mt-auto pt-4 border-t border-white/[0.07] flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => void handleResetDemo()}
              className="w-full px-3 py-2 rounded-[6px] bg-raised hover:bg-high text-xs font-medium text-amber text-left cursor-pointer"
            >
              Reset demo data
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full px-3 py-2 rounded-[6px] hover:bg-dnd/15 text-xs font-medium text-dnd text-left cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </nav>

        <div className="md:col-span-8 max-h-[68vh] overflow-y-auto pr-1">
          {tab === 'profile' && <ProfileTab />}
          {tab === 'security' && <SecurityTab onClose={onClose} />}
          {tab === 'privacy' && <PrivacyTab />}
          {tab === 'appearance' && <AppearanceTab onClose={onClose} />}
          {tab === 'notifications' && <NotificationsTab />}
          {tab === 'voice' && <VoiceTab />}
          {tab === 'recordings' && <RecordingsTab />}
          {tab === 'shortcuts' && <ShortcutsTab />}
        </div>
      </div>
    </Modal>
  );
}
