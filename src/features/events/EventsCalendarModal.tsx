import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  Check,
  Clock,
  Film,
  HelpCircle,
  List,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Modal } from '../../components/ui/Primitives';
import { queryKeys, useKnownUsers, useServerEvents } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { can, Permission } from '../../lib/permissions';
import { realtime } from '../../lib/realtime';
import { extractYouTubeId } from '../../lib/sanitize';
import { useAppStore } from '../../store/useAppStore';
import type { RSVPStatus, Server, ServerEvent } from '../../types';

export function formatCountdown(isoDate: string): string {
  const diffMs = new Date(isoDate).getTime() - Date.now();
  if (diffMs <= 0) return 'Starting now';
  const mins = Math.floor(diffMs / 60_000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `In ${days}d ${hours % 24}h`;
  if (hours > 0) return `In ${hours}h ${mins % 60}m`;
  return `In ${mins}m`;
}

export default function EventsCalendarModal({
  open,
  server,
  onClose,
  onLaunchScreening,
}: {
  open: boolean;
  server: Server;
  onClose: () => void;
  onLaunchScreening?: (ev: ServerEvent) => void;
}) {
  const user = useAppStore((s) => s.user);
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();
  const { data: events = [], isLoading } = useServerEvents(server.id);
  const { data: users = [] } = useKnownUsers();

  const [viewMode, setViewMode] = useState<'list' | 'month'>('list');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [startAt, setStartAt] = useState(() => {
    const d = new Date(Date.now() + 2 * 3600_000);
    d.setMinutes(0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });

  const canManageEvents = can(user, server, null, Permission.MANAGE_EVENTS);

  const monthGrid = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; events: ServerEvent[] }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, events: [] });
    for (let d = 1; d <= daysInMonth; d++) {
      const dayEvents = events.filter((ev) => {
        const dt = new Date(ev.startAt);
        return dt.getFullYear() === year && dt.getMonth() === month && dt.getDate() === d;
      });
      cells.push({ day: d, events: dayEvents });
    }
    return {
      monthLabel: now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      cells,
    };
  }, [events]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      pushToast({ title: 'Enter an event title', tone: 'warning' });
      return;
    }
    const cleanUrl = videoUrl.trim();
    const ytId = cleanUrl ? extractYouTubeId(cleanUrl) : null;
    const sourceType: ServerEvent['sourceType'] = ytId
      ? 'youtube'
      : cleanUrl
        ? 'direct'
        : 'featured';

    try {
      await api.createEvent({
        serverId: server.id,
        title: title.trim(),
        description: description.trim() || 'Grab popcorn and join Voice Lounge!',
        videoUrl: ytId ? `https://www.youtube.com/embed/${ytId}?autoplay=1&enablejsapi=1` : cleanUrl,
        sourceType,
        startAt: new Date(startAt).toISOString(),
      });
      await qc.invalidateQueries({ queryKey: queryKeys.events(server.id) });
      realtime.send('event.sync', { serverId: server.id });
      setTitle('');
      setDescription('');
      setVideoUrl('');
      setCreating(false);
      pushToast({ title: 'Movie Night scheduled!', tone: 'success' });
    } catch {
      pushToast({ title: 'Could not schedule event', tone: 'error' });
    }
  };

  const handleRsvp = async (eventId: string, status: RSVPStatus) => {
    try {
      await api.rsvpEvent(eventId, status);
      await qc.invalidateQueries({ queryKey: queryKeys.events(server.id) });
      realtime.send('event.sync', { serverId: server.id });
    } catch {
      pushToast({ title: 'Could not update RSVP', tone: 'error' });
    }
  };

  const handleDelete = async (eventId: string) => {
    try {
      await api.deleteEvent(eventId);
      await qc.invalidateQueries({ queryKey: queryKeys.events(server.id) });
      realtime.send('event.sync', { serverId: server.id });
      pushToast({ title: 'Event canceled', tone: 'info' });
    } catch {
      pushToast({ title: 'Permission denied', tone: 'error' });
    }
  };

  return (
    <Modal open={open} title={`${server.name} · Movie Night Calendar`} onClose={onClose} maxWidthClass="max-w-3xl">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 rounded-full bg-raised p-1 border border-white/[0.07]">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'list' ? 'bg-amber text-base' : 'text-secondary hover:text-cream'
              }`}
            >
              <List className="w-3.5 h-3.5" /> Upcoming
            </button>
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'month' ? 'bg-amber text-base' : 'text-secondary hover:text-cream'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" /> Month Grid
            </button>
          </div>

          {canManageEvents && (
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              className="px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> {creating ? 'Close Form' : 'Schedule Movie Night'}
            </button>
          )}
        </div>

        {creating && (
          <form
            onSubmit={handleCreate}
            className="rounded-[12px] bg-raised/85 border border-amber/30 p-4 flex flex-col gap-3"
          >
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">
                  Screening Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Spirited Away — Cozy Marathon"
                  className="w-full rounded-[6px] bg-base border border-white/[0.08] px-3 py-2 text-xs text-cream focus:border-amber focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-secondary mb-1">
                  Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={startAt}
                  onChange={(e) => setStartAt(e.target.value)}
                  className="w-full rounded-[6px] bg-base border border-white/[0.08] px-3 py-2 text-xs text-cream focus:border-amber focus:outline-none"
                />
              </div>
            </div>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Notes for the crew (snacks, double feature, etc.)"
              className="w-full rounded-[6px] bg-base border border-white/[0.08] px-3 py-2 text-xs text-cream focus:border-amber focus:outline-none"
            />
            <input
              type="url"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="Optional YouTube or .mp4 stream URL"
              className="w-full rounded-[6px] bg-base border border-white/[0.08] px-3 py-2 text-xs text-cream focus:border-amber focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-4 py-1.5 rounded-full bg-panel text-xs text-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-1.5 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
              >
                Create Event
              </button>
            </div>
          </form>
        )}

        {isLoading ? (
          <p className="text-xs text-secondary py-8 text-center">Loading calendar...</p>
        ) : viewMode === 'month' ? (
          <div className="rounded-[12px] bg-raised/60 border border-white/[0.07] p-3">
            <p className="text-[14px] font-semibold text-cream mb-3">{monthGrid.monthLabel}</p>
            <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-mono text-muted mb-1.5">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {monthGrid.cells.map((cell, idx) => (
                <div
                  key={idx}
                  className={`min-h-[64px] rounded-[6px] p-1.5 border text-left ${
                    cell.day
                      ? 'bg-panel/80 border-white/[0.06]'
                      : 'bg-transparent border-transparent'
                  }`}
                >
                  {cell.day && (
                    <>
                      <span className="text-xs font-mono text-secondary">{cell.day}</span>
                      <div className="mt-1 flex flex-col gap-0.5">
                        {cell.events.map((ev) => (
                          <span
                            key={ev.id}
                            title={ev.title}
                            className="block truncate rounded px-1 py-0.5 text-xs font-semibold bg-amber/20 text-amber"
                          >
                            {ev.title}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-[12px] bg-raised/50 border border-white/[0.07] py-10 px-4 text-center">
            <Calendar className="w-8 h-8 text-amber mx-auto mb-2" />
            <p className="text-sm font-semibold text-cream">No Movie Nights scheduled yet</p>
            <p className="text-xs text-secondary mt-1">
              Schedule a screening so friends can RSVP and get a 10-minute heads-up.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3 max-h-[52vh] overflow-y-auto pr-1">
            {events.map((ev) => {
              const myRsvp = user ? ev.rsvps[user.id] : undefined;
              const goingCount = Object.values(ev.rsvps).filter((v) => v === 'going').length;
              const maybeCount = Object.values(ev.rsvps).filter((v) => v === 'maybe').length;
              const host = users.find((u) => u.id === ev.createdBy);
              return (
                <div
                  key={ev.id}
                  className="rounded-[12px] bg-raised/75 border border-white/[0.08] p-4 flex flex-col gap-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-full bg-amber/15 text-amber text-xs font-mono font-semibold inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {formatCountdown(ev.startAt)}
                        </span>
                        <span className="text-xs text-muted">
                          {new Date(ev.startAt).toLocaleString([], {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-cream mt-1">
                        {ev.title}
                      </h3>
                      <p className="text-xs text-secondary">{ev.description}</p>
                      <p className="text-xs text-muted mt-1">
                        Hosted by {host?.displayName || ev.createdBy} · {goingCount} going ·{' '}
                        {maybeCount} maybe
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {onLaunchScreening && (
                        <button
                          type="button"
                          onClick={() => {
                            onLaunchScreening(ev);
                            onClose();
                          }}
                          className="px-3 py-1.5 rounded-full bg-amber text-base text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Film className="w-3.5 h-3.5" /> Start Screening
                        </button>
                      )}
                      {(ev.createdBy === user?.id || canManageEvents) && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(ev.id)}
                          aria-label={`Cancel ${ev.title}`}
                          className="w-8 h-8 rounded-full bg-panel hover:bg-dnd/20 text-muted hover:text-dnd flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/[0.06]">
                    {(
                      [
                        ['going', 'Going', Check],
                        ['maybe', 'Maybe', HelpCircle],
                        ['cant', "Can't make it", XCircle],
                      ] as const
                    ).map(([status, label, Icon]) => {
                      const active = myRsvp === status;
                      return (
                        <button
                          key={status}
                          type="button"
                          onClick={() => void handleRsvp(ev.id, status)}
                          className={`px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 border cursor-pointer transition-colors ${
                            active
                              ? 'bg-amber/20 border-amber/60 text-cream'
                              : 'bg-panel border-white/[0.07] text-secondary hover:text-cream'
                          }`}
                        >
                          <Icon className="w-3 h-3" /> {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
