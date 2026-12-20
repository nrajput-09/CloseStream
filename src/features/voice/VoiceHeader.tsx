import { Film, FolderOpen, Hand, Menu, Radio, Signal, Volume2 } from 'lucide-react';
import type { Channel, Server, VoiceParticipant, WatchPartySession } from '../../types';

export default function VoiceHeader({
  server,
  channel,
  participantCount,
  isStageChannel,
  qualityLabel,
  pushToTalk,
  pushToTalkKey,
  pttActive,
  myParticipant,
  watchParty,
  onOpenMobileDrawer,
  onToggleRaiseHand,
  onOpenVault,
  onOpenWatchParty,
}: {
  server: Server;
  channel: Channel;
  participantCount: number;
  isStageChannel: boolean;
  qualityLabel: { text: string; color: string };
  pushToTalk: boolean;
  pushToTalkKey: string;
  pttActive: boolean;
  myParticipant?: VoiceParticipant;
  watchParty?: WatchPartySession;
  onOpenMobileDrawer: () => void;
  onToggleRaiseHand: () => void;
  onOpenVault: () => void;
  onOpenWatchParty: () => void;
}) {
  return (
    <header className="px-4 sm:px-6 py-3 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileDrawer}
          aria-label="Open navigation drawer"
          className="lg:hidden w-9 h-9 rounded-[6px] bg-raised text-cream flex items-center justify-center cursor-pointer"
        >
          <Menu className="w-4 h-4" />
        </button>
        {isStageChannel ? (
          <Radio className="w-4 h-4 text-coral shrink-0" />
        ) : (
          <Volume2 className="w-4 h-4 text-amber shrink-0" />
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-[15px] font-semibold text-cream truncate">{channel.name}</h1>
            <span className="text-xs text-muted">·</span>
            <span className="text-xs text-secondary">{participantCount} in room</span>
            <span className={`inline-flex items-center gap-1 text-xs ${qualityLabel.color}`}>
              <Signal className="w-3 h-3" />
              {qualityLabel.text}
            </span>
            {pushToTalk && (
              <span className={`text-xs font-medium ${pttActive ? 'text-online' : 'text-muted'}`}>
                {pttActive ? 'PTT live' : `Hold ${pushToTalkKey}`}
              </span>
            )}
          </div>
          <p className="text-[13px] text-secondary truncate">
            {server.name}
            {channel.topic ? ` · ${channel.topic}` : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        {isStageChannel && myParticipant && !myParticipant.isStageSpeaker && (
          <button
            type="button"
            onClick={onToggleRaiseHand}
            className={`px-3 py-1.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              myParticipant.raisedHand
                ? 'bg-amber text-base'
                : 'bg-raised hover:bg-high text-cream border border-white/[0.08]'
            }`}
          >
            <Hand className="w-3.5 h-3.5" />
            {myParticipant.raisedHand ? 'Lower hand' : 'Raise hand'}
          </button>
        )}
        <button
          type="button"
          onClick={onOpenVault}
          className="px-3 py-1.5 rounded-[6px] bg-raised hover:bg-high text-xs font-medium text-cream inline-flex items-center gap-1.5 cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5 text-secondary" />
          <span className="hidden sm:inline">Files</span>
        </button>
        <button
          type="button"
          onClick={onOpenWatchParty}
          className="px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Film className="w-3.5 h-3.5" />
          {watchParty ? `Join "${watchParty.title}"` : 'Start watch party'}
        </button>
      </div>
    </header>
  );
}
