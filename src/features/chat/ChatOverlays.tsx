import SharedFilesDrawer, { MediaPreviewModal, type PreviewTarget } from '../vault/SharedFilesDrawer';
import type { Channel, DMConversation, Message, PollData, Server, User } from '../../types';
import AiCatchUpModal from './AiCatchUpModal';
import {
  CreatePollModal,
  ForwardMessageModal,
  ReportMessageModal,
  ScheduleMessageModal,
} from './ChatModals';

export default function ChatOverlays({
  channelId,
  channel,
  server,
  servers,
  dms,
  users,
  currentUserId,
  headerTitle,
  allMessages,
  draft,
  vaultOpen,
  previewTarget,
  pollOpen,
  pollQuestion,
  pollOptions,
  pollMultiChoice,
  pollAnonymous,
  pollMinutes,
  scheduleOpen,
  scheduleAt,
  forwardMsg,
  reportMsg,
  reportReason,
  aiCatchUpOpen,
  onCloseVault,
  onWatchVaultFile,
  onClosePreview,
  onChangePollQuestion,
  onChangePollOptions,
  onChangePollMultiChoice,
  onChangePollAnonymous,
  onChangePollMinutes,
  onClosePoll,
  onSubmitPoll,
  onChangeScheduleAt,
  onCloseSchedule,
  onSubmitSchedule,
  onCloseForward,
  onForwardTo,
  onChangeReportReason,
  onCloseReport,
  onSubmitReport,
  onCloseAiCatchUp,
  onSuggestMoviePoll,
}: {
  channelId: string;
  channel?: Channel;
  server?: Server;
  servers: Server[];
  dms: DMConversation[];
  users: User[];
  currentUserId?: string;
  headerTitle: string;
  allMessages: Message[];
  draft: string;
  vaultOpen: boolean;
  previewTarget: PreviewTarget | null;
  pollOpen: boolean;
  pollQuestion: string;
  pollOptions: string[];
  pollMultiChoice: boolean;
  pollAnonymous: boolean;
  pollMinutes: number;
  scheduleOpen: boolean;
  scheduleAt: string;
  forwardMsg: Message | null;
  reportMsg: Message | null;
  reportReason: string;
  aiCatchUpOpen: boolean;
  onCloseVault: () => void;
  onWatchVaultFile?: (file: { id: string; name: string; mimeType: string; url?: string }) => void;
  onClosePreview: () => void;
  onChangePollQuestion: (v: string) => void;
  onChangePollOptions: React.Dispatch<React.SetStateAction<string[]>>;
  onChangePollMultiChoice: (v: boolean) => void;
  onChangePollAnonymous: (v: boolean) => void;
  onChangePollMinutes: (v: number) => void;
  onClosePoll: () => void;
  onSubmitPoll: (poll: PollData) => void;
  onChangeScheduleAt: (v: string) => void;
  onCloseSchedule: () => void;
  onSubmitSchedule: (e: React.FormEvent) => void;
  onCloseForward: () => void;
  onForwardTo: (targetChannelId: string, label: string) => void;
  onChangeReportReason: (v: string) => void;
  onCloseReport: () => void;
  onSubmitReport: (e: React.FormEvent) => void;
  onCloseAiCatchUp: () => void;
  onSuggestMoviePoll: (titles: string[]) => void;
}) {
  void channel;
  return (
    <>
      <SharedFilesDrawer
        open={vaultOpen}
        channelId={channelId}
        serverId={server?.id}
        onClose={onCloseVault}
        onWatchFile={(f) =>
          onWatchVaultFile?.({ id: f.id, name: f.name, mimeType: f.mimeType, url: f.fallbackUrl })
        }
      />
      <MediaPreviewModal
        target={previewTarget}
        onClose={onClosePreview}
        onWatchTogether={
          onWatchVaultFile
            ? (t) =>
                onWatchVaultFile({
                  id: t.vaultFileId || `prev-${Date.now()}`,
                  name: t.name,
                  mimeType: t.mimeType,
                  url: t.url,
                })
            : undefined
        }
      />
      <CreatePollModal
        open={pollOpen}
        pollQuestion={pollQuestion}
        pollOptions={pollOptions}
        pollMultiChoice={pollMultiChoice}
        pollAnonymous={pollAnonymous}
        pollMinutes={pollMinutes}
        onChangeQuestion={onChangePollQuestion}
        onChangeOptions={onChangePollOptions}
        onChangeMultiChoice={onChangePollMultiChoice}
        onChangeAnonymous={onChangePollAnonymous}
        onChangeMinutes={onChangePollMinutes}
        onClose={onClosePoll}
        onSubmit={(e) => {
          e.preventDefault();
          const q = pollQuestion.trim();
          const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
          if (!q || opts.length < 2) return;
          onSubmitPoll({
            id: `poll-${Date.now()}`,
            question: q,
            allowMultiple: pollMultiChoice,
            anonymous: pollAnonymous,
            closesAt: pollMinutes > 0 ? new Date(Date.now() + pollMinutes * 60_000).toISOString() : undefined,
            options: opts.map((label, idx) => ({ id: `opt-${idx + 1}`, label, voterIds: [] })),
          });
        }}
      />
      <ScheduleMessageModal
        open={scheduleOpen}
        draft={draft}
        scheduleAt={scheduleAt}
        onChangeScheduleAt={onChangeScheduleAt}
        onClose={onCloseSchedule}
        onSubmit={onSubmitSchedule}
      />
      <ForwardMessageModal
        forwardMsg={forwardMsg}
        channelId={channelId}
        servers={servers}
        dms={dms}
        users={users}
        currentUserId={currentUserId}
        onClose={onCloseForward}
        onForwardTo={onForwardTo}
      />
      <ReportMessageModal
        reportMsg={reportMsg}
        reportReason={reportReason}
        onChangeReason={onChangeReportReason}
        onClose={onCloseReport}
        onSubmit={onSubmitReport}
      />
      <AiCatchUpModal
        open={aiCatchUpOpen}
        channelName={headerTitle}
        messages={allMessages}
        users={users}
        onClose={onCloseAiCatchUp}
        onSuggestMoviePoll={onSuggestMoviePoll}
      />
    </>
  );
}
