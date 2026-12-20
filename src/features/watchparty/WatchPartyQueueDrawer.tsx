import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Music, Play, Plus, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react';
import { getQueueScore } from '../../lib/watchSync';
import type { User, WatchQueueItem } from '../../types';

function SortableQueueRow({
  item,
  index,
  isHost,
  canControl,
  currentUserId,
  addedByName,
  onPlayNow,
  onVote,
  onRemove,
}: {
  item: WatchQueueItem;
  index: number;
  isHost: boolean;
  canControl: boolean;
  currentUserId?: string;
  addedByName: string;
  onPlayNow: () => void;
  onVote: (dir: 'up' | 'down') => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: !isHost,
  });

  const score = getQueueScore(item);
  const upvoted = Boolean(currentUserId && item.upvotes?.includes(currentUserId));
  const downvoted = Boolean(currentUserId && item.downvotes?.includes(currentUserId));

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`rounded-[6px] bg-raised/70 border border-white/[0.07] p-2.5 flex items-center justify-between gap-2 text-xs ${
        isDragging ? 'opacity-60 border-amber' : ''
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {isHost && (
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Drag to reorder ${item.title}`}
            className="text-muted hover:text-cream cursor-grab active:cursor-grabbing shrink-0"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
        )}
        <div className="min-w-0">
          <p className="font-medium text-cream truncate flex items-center gap-1.5">
            {item.mediaMode === 'music' && <Music className="w-3 h-3 text-amber shrink-0" />}
            {index + 1}. {item.title}
          </p>
          <p className="text-xs text-muted truncate">Added by {addedByName}</p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => onVote('up')}
          aria-label={`Upvote ${item.title}`}
          className={`w-6 h-6 rounded-[6px] flex items-center justify-center cursor-pointer ${
            upvoted ? 'bg-online/20 text-online' : 'bg-panel text-muted hover:text-cream'
          }`}
        >
          <ThumbsUp className="w-3 h-3" />
        </button>
        <span className="font-mono text-xs tabular-nums min-w-[18px] text-center text-cream">
          {score}
        </span>
        <button
          type="button"
          onClick={() => onVote('down')}
          aria-label={`Downvote ${item.title}`}
          className={`w-6 h-6 rounded-[6px] flex items-center justify-center cursor-pointer ${
            downvoted ? 'bg-coral/20 text-coral' : 'bg-panel text-muted hover:text-cream'
          }`}
        >
          <ThumbsDown className="w-3 h-3" />
        </button>

        {canControl && (
          <button
            type="button"
            onClick={onPlayNow}
            title="Play now"
            aria-label={`Play ${item.title} now`}
            className="w-6 h-6 rounded-[6px] bg-amber/15 text-amber flex items-center justify-center cursor-pointer ml-0.5"
          >
            <Play className="w-3 h-3" />
          </button>
        )}
        <button
          type="button"
          onClick={onRemove}
          title="Remove"
          aria-label={`Remove ${item.title}`}
          className="w-6 h-6 rounded-[6px] hover:bg-dnd/20 text-muted hover:text-dnd flex items-center justify-center cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

export default function WatchPartyQueueDrawer({
  queue,
  users,
  currentUserId,
  isHost,
  canControl,
  queueUrlInput,
  onChangeUrlInput,
  onAddUrl,
  onUploadFile,
  onDragEnd,
  onVote,
  onPlayNow,
  onRemove,
}: {
  queue: WatchQueueItem[];
  users: User[];
  currentUserId?: string;
  isHost: boolean;
  canControl: boolean;
  queueUrlInput: string;
  onChangeUrlInput: (val: string) => void;
  onAddUrl: (e: React.FormEvent) => void;
  onUploadFile: (file: File) => void;
  onDragEnd: (event: DragEndEvent) => void;
  onVote: (itemId: string, dir: 'up' | 'down') => void;
  onPlayNow: (item: WatchQueueItem) => void;
  onRemove: (itemId: string) => void;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  return (
    <aside
      aria-label="Up Next Playlist Queue"
      className="w-full lg:w-[340px] h-72 lg:h-auto shrink-0 bg-panel border-t lg:border-t-0 lg:border-l border-white/[0.07] flex flex-col overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
        <span className="text-[13px] font-semibold text-cream">Queue ({queue.length})</span>
        <label className="text-xs font-medium text-amber hover:underline cursor-pointer">
          Upload file
          <input
            type="file"
            accept="video/*,audio/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) onUploadFile(file);
            }}
            className="hidden"
          />
        </label>
      </div>

      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
        {queue.length === 0 ? (
          <p className="text-[13px] text-muted text-center py-8">
            Nothing queued yet. Upload a file or paste a link below.
          </p>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={queue.map((q) => q.id)} strategy={verticalListSortingStrategy}>
              {queue.map((q, idx) => {
                const addedBy = users.find((u) => u.id === q.addedByUserId);
                return (
                  <SortableQueueRow
                    key={q.id}
                    item={q}
                    index={idx}
                    isHost={isHost}
                    canControl={canControl}
                    currentUserId={currentUserId}
                    addedByName={addedBy?.displayName || q.addedByUserId}
                    onVote={(dir) => onVote(q.id, dir)}
                    onPlayNow={() => onPlayNow(q)}
                    onRemove={() => onRemove(q.id)}
                  />
                );
              })}
            </SortableContext>
          </DndContext>
        )}
      </div>

      <form onSubmit={onAddUrl} className="p-3 border-t border-white/[0.07] flex items-center gap-2">
        <input
          type="url"
          value={queueUrlInput}
          onChange={(e) => onChangeUrlInput(e.target.value)}
          placeholder="Paste YouTube, .mp4, or .mp3 URL"
          className="flex-1 rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream placeholder:text-muted focus:border-amber focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Add URL to queue"
          className="w-8 h-8 rounded-[6px] bg-amber text-base flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </form>
    </aside>
  );
}
