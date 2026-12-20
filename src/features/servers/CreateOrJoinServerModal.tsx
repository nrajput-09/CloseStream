import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Clapperboard, Ticket } from 'lucide-react';
import BuiltinAvatarPicker from '../../components/BuiltinAvatarPicker';
import { Modal } from '../../components/ui/Primitives';
import { queryKeys } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { ApiError } from '../../lib/mock/backend';
import { useAppStore } from '../../store/useAppStore';

const createSchema = z.object({
  name: z.string().trim().min(2, 'Crew name must be at least 2 characters').max(40),
  iconUrl: z.string().trim().optional(),
});

const joinSchema = z.object({
  code: z.string().trim().min(4, 'Enter an invite ticket code (e.g. wknd-8492)'),
});

export default function CreateOrJoinServerModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [serverError, setServerError] = useState<string | null>(null);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const pushToast = useAppStore((s) => s.pushToast);

  const createForm = useForm<z.infer<typeof createSchema>>({
    resolver: zodResolver(createSchema),
    defaultValues: { name: '', iconUrl: '' },
  });

  const joinForm = useForm<z.infer<typeof joinSchema>>({
    resolver: zodResolver(joinSchema),
    defaultValues: { code: '' },
  });

  const handleCreate = async (values: z.infer<typeof createSchema>) => {
    setServerError(null);
    try {
      const srv = await api.createServer({
        name: values.name,
        iconUrl: values.iconUrl || undefined,
      });
      await qc.invalidateQueries({ queryKey: queryKeys.servers });
      pushToast({ title: `${srv.name} is ready`, tone: 'success' });
      onClose();
      const first = srv.channels[0];
      if (first) navigate(`/app/server/${srv.id}/channel/${first.id}`);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Could not create crew');
    }
  };

  const handleJoin = async (values: z.infer<typeof joinSchema>) => {
    setServerError(null);
    try {
      const cleaned = values.code.replace(/^.*\/invite\//, '').trim();
      const srv = await api.joinServer(cleaned);
      await qc.invalidateQueries({ queryKey: queryKeys.servers });
      pushToast({ title: `Joined ${srv.name}`, tone: 'success' });
      onClose();
      const first = srv.channels[0];
      if (first) navigate(`/app/server/${srv.id}/channel/${first.id}`);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Invalid or expired ticket');
    }
  };

  return (
    <Modal open={open} title="Private Crew Lounge" onClose={onClose}>
      <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-raised border border-white/[0.07] mb-5">
        <button
          type="button"
          onClick={() => {
            setTab('create');
            setServerError(null);
          }}
          className={`py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            tab === 'create' ? 'bg-amber text-base' : 'text-secondary hover:text-cream'
          }`}
        >
          <Clapperboard className="w-3.5 h-3.5" /> Create Crew
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('join');
            setServerError(null);
          }}
          className={`py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            tab === 'join' ? 'bg-amber text-base' : 'text-secondary hover:text-cream'
          }`}
        >
          <Ticket className="w-3.5 h-3.5" /> Join via Ticket
        </button>
      </div>

      {serverError && (
        <div role="alert" className="mb-4 rounded-[6px] bg-dnd/15 border border-dnd/40 p-3 text-xs text-cream">
          {serverError}
        </div>
      )}

      {tab === 'create' ? (
        <form onSubmit={createForm.handleSubmit(handleCreate)} className="flex flex-col gap-4">
          <p className="text-xs text-secondary">
            Starts with <span className="text-amber font-medium">#general</span> and a{' '}
            <span className="text-amber font-medium">Voice Lounge</span> ready for watch parties.
          </p>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1.5" htmlFor="crew-name">
              Crew Name
            </label>
            <input
              id="crew-name"
              type="text"
              {...createForm.register('name')}
              placeholder="Sunday Film Club"
              className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3.5 py-2.5 text-sm text-cream focus:border-amber focus:outline-none"
            />
            {createForm.formState.errors.name && (
              <p className="text-xs text-dnd mt-1">{createForm.formState.errors.name.message}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1.5" htmlFor="crew-icon">
              Crew Icon (choose built-in or paste URL)
            </label>
            <input
              id="crew-icon"
              type="text"
              {...createForm.register('iconUrl')}
              placeholder="Pick below or paste https://..."
              className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3.5 py-2.5 text-sm text-cream focus:border-amber focus:outline-none mb-2.5"
            />
            <BuiltinAvatarPicker
              compact
              selectedUrl={createForm.watch('iconUrl') || ''}
              onSelect={(av) => createForm.setValue('iconUrl', av.url)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full bg-raised text-secondary hover:text-cream text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createForm.formState.isSubmitting}
              className="px-5 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
            >
              {createForm.formState.isSubmitting ? 'Creating...' : 'Create Crew'}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={joinForm.handleSubmit(handleJoin)} className="flex flex-col gap-4">
          <p className="text-xs text-secondary">
            Paste a friend’s ticket stub code (try <span className="font-mono text-amber">mdnt-2041</span>{' '}
            or <span className="font-mono text-amber">wknd-8492</span>).
          </p>
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1.5" htmlFor="ticket-code">
              Invite Ticket Code
            </label>
            <input
              id="ticket-code"
              type="text"
              {...joinForm.register('code')}
              placeholder="wknd-8492"
              className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3.5 py-2.5 text-sm font-mono text-cream focus:border-amber focus:outline-none"
            />
            {joinForm.formState.errors.code && (
              <p className="text-xs text-dnd mt-1">{joinForm.formState.errors.code.message}</p>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full bg-raised text-secondary hover:text-cream text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={joinForm.formState.isSubmitting}
              className="px-5 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
            >
              {joinForm.formState.isSubmitting ? 'Joining...' : 'Join Crew'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
