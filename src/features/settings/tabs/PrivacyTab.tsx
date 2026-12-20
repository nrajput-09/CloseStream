import { useQueryClient } from '@tanstack/react-query';
import { queryKeys, useFriends, useKnownUsers } from '../../../hooks/useQueries';
import { api } from '../../../lib/api';
import { useAppStore } from '../../../store/useAppStore';

export function PrivacyTab() {
  const preferences = useAppStore((s) => s.preferences);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();
  const { data: friendsSnapshot } = useFriends();
  const { data: users = [] } = useKnownUsers();

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-cream">Friend requests</p>
          <p className="text-xs text-secondary">Who can send you friend requests</p>
        </div>
        <select
          value={preferences.allowFriendRequestsFrom}
          onChange={(e) =>
            updatePreferences({ allowFriendRequestsFrom: e.target.value as 'everyone' | 'mutuals' })
          }
          className="rounded-[6px] bg-base border border-white/[0.08] px-3 py-1.5 text-xs text-cream"
        >
          <option value="everyone">Everyone</option>
          <option value="mutuals">Mutual servers only</option>
        </select>
      </div>

      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-cream">Direct messages</p>
          <p className="text-xs text-secondary">Who can start a DM with you</p>
        </div>
        <select
          value={preferences.allowDmsFrom}
          onChange={(e) =>
            updatePreferences({ allowDmsFrom: e.target.value as 'everyone' | 'friends' })
          }
          className="rounded-[6px] bg-base border border-white/[0.08] px-3 py-1.5 text-xs text-cream"
        >
          <option value="everyone">Shared server members</option>
          <option value="friends">Friends only</option>
        </select>
      </div>

      <label className="flex items-center justify-between rounded-[12px] bg-raised border border-white/[0.07] p-4 cursor-pointer">
        <div>
          <p className="text-sm font-medium text-cream">Read receipts</p>
          <p className="text-xs text-secondary">Show when you have seen a DM</p>
        </div>
        <input
          type="checkbox"
          checked={preferences.dmReadReceipts}
          onChange={(e) => updatePreferences({ dmReadReceipts: e.target.checked })}
          className="accent-amber"
        />
      </label>

      <label className="flex items-center justify-between rounded-[12px] bg-raised border border-white/[0.07] p-4 cursor-pointer">
        <div>
          <p className="text-sm font-medium text-cream">Share activity</p>
          <p className="text-xs text-secondary">Show what you are watching or listening to</p>
        </div>
        <input
          type="checkbox"
          checked={preferences.showActivity}
          onChange={(e) => updatePreferences({ showActivity: e.target.checked })}
          className="accent-amber"
        />
      </label>

      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4">
        <p className="text-sm font-medium text-cream mb-2">
          Blocked users ({friendsSnapshot?.blockedIds.length || 0})
        </p>
        {(friendsSnapshot?.blockedIds.length || 0) === 0 ? (
          <p className="text-xs text-muted">No blocked accounts.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {friendsSnapshot?.blockedIds.map((bid) => {
              const bu = users.find((u) => u.id === bid);
              return (
                <div
                  key={bid}
                  className="flex items-center justify-between rounded-[6px] bg-base px-3 py-2 text-xs"
                >
                  <span className="text-cream">{bu?.displayName || bid}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.toggleBlockUser(bid, true);
                      await qc.invalidateQueries({ queryKey: queryKeys.friends });
                      pushToast({ title: 'User unblocked', tone: 'info' });
                    }}
                    className="text-amber hover:underline cursor-pointer"
                  >
                    Unblock
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
