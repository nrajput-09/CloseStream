import { Link, Navigate } from 'react-router-dom';
import {
  Clapperboard,
  Clock3,
  Headphones,
  Layers,
  Lock,
  MessageSquare,
  ShieldCheck,
  Users,
  Zap,
} from 'lucide-react';
import { CloseStreamLogo } from '../../components/ui/Primitives';
import { useAppStore } from '../../store/useAppStore';
import { ProductPreview } from './ProductPreview';

export default function LandingPage() {
  const user = useAppStore((s) => s.user);
  const authChecked = useAppStore((s) => s.authChecked);

  if (authChecked && user) {
    return <Navigate to="/app" replace />;
  }

  return (
    <div className="min-h-screen bg-base text-cream cinema-vignette overflow-x-clip">
      {/* Sticky Frosted Header */}
      <header className="sticky top-0 z-40 bg-base/75 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <CloseStreamLogo size="sm" />
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-secondary">
            <a href="#features" className="hover:text-cream transition-colors">
              Rooms
            </a>
            <a href="#sync" className="hover:text-cream transition-colors">
              Sync
            </a>
            <a href="#story" className="hover:text-cream transition-colors">
              About
            </a>
          </nav>
          <div className="flex items-center gap-2.5">
            <Link
              to="/login"
              className="px-3.5 py-2 rounded-[9px] text-sm font-medium text-secondary hover:text-cream hover:bg-white/[0.05] transition-colors"
            >
              Sign in
            </Link>
            <Link
              to="/register"
              className="press-scale px-4 py-2 rounded-[9px] bg-cobalt hover:bg-blue-500 text-white font-semibold text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_14px_-4px_rgba(59,130,246,0.5)]"
            >
              Create account
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6">
        {/* Hero */}
        <section className="relative pt-16 sm:pt-20 pb-12">
          <div className="pointer-events-none absolute -top-6 right-0 hidden lg:block w-80 h-64 dot-grid opacity-50 [mask-image:radial-gradient(closest-side,black,transparent)]" />
          <div className="max-w-2xl">
            <h1 className="font-display text-[40px] sm:text-[58px] font-bold tracking-[-0.035em] leading-[1.04] text-balance text-cream">
              Watch movies with friends, loud or quiet.
            </h1>
            <p className="mt-5 text-[16.5px] sm:text-[18px] text-secondary leading-relaxed max-w-xl">
              Private servers with crisp text channels, drop-in voice rooms, and shared playback
              locked to the exact second.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Link
                to="/register"
                className="press-scale px-6 py-3 rounded-[10px] bg-coral text-white font-semibold text-[15px] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_8px_24px_-6px_rgba(244,63,94,0.55)] hover:brightness-105"
              >
                Start a room
              </Link>
              <Link
                to="/login"
                className="press-scale px-5 py-3 rounded-[10px] text-[15px] font-semibold text-cream bg-raised/90 border border-white/[0.12] hover:bg-high hover:border-white/[0.2]"
              >
                Open the demo
              </Link>
            </div>

            {/* Quiet capability strip */}
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[13px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-mint" />
                Private by invite
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber" />
                Runs live in browser tabs
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-cobalt" />
                2FA &amp; moderation built in
              </span>
            </div>
          </div>
        </section>

        {/* Elevated Product Preview with Soft Ambient Glow */}
        <section className="relative pb-24" aria-label="Product preview">
          <div className="pointer-events-none absolute -inset-x-6 -inset-y-4 rounded-[28px] bg-gradient-to-tr from-cobalt/15 via-transparent to-coral/15 blur-3xl opacity-75" />
          <div className="relative">
            <ProductPreview />
          </div>
        </section>

        {/* Modern Bento Feature Grid */}
        <section id="features" className="py-16 border-t border-white/[0.08]">
          <div className="mb-10 max-w-xl">
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-cream leading-tight">
              Everything your crew needs in one window.
            </h2>
            <p className="mt-3 text-[15.5px] text-secondary leading-relaxed">
              No blurry screen shares, no lost links, and no giant public server clutter.
            </p>
          </div>

          <div className="grid md:grid-cols-12 gap-5">
            {/* Wide Bento Card: Shared Watch Party */}
            <div className="md:col-span-7 surface-glass rounded-[18px] border border-amber/25 hover:border-amber/50 transition-colors p-7 flex flex-col justify-between gap-6">
              <div className="flex flex-col gap-3">
                <div className="w-11 h-11 rounded-[12px] bg-amber/15 border border-amber/30 text-amber flex items-center justify-center">
                  <Clapperboard className="w-5 h-5" />
                </div>
                <h3 className="font-display text-2xl font-bold tracking-[-0.02em] text-cream">
                  Shared Up Next queue
                </h3>
                <p className="text-[15px] text-secondary leading-relaxed max-w-lg">
                  Paste a link, drop in a local file, or switch to listen-together mode. Everyone in
                  the room can queue videos and vote on what plays next.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="px-3 py-1 rounded-full bg-amber/12 border border-amber/25 text-xs font-medium text-amber-200">
                  Vote-ranked queue
                </span>
                <span className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] text-xs font-medium text-secondary">
                  Synced .srt / .vtt subtitles
                </span>
                <span className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] text-xs font-medium text-secondary">
                  Listen-together mode
                </span>
              </div>
            </div>

            {/* Narrow Bento Card: Private Servers */}
            <div className="md:col-span-5 surface-glass rounded-[18px] border border-cobalt/25 hover:border-cobalt/50 transition-colors p-7 flex flex-col justify-between gap-6">
              <div className="flex flex-col gap-3">
                <div className="w-11 h-11 rounded-[12px] bg-cobalt/15 border border-cobalt/30 text-cobalt flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
                <h3 className="font-display text-2xl font-bold tracking-[-0.02em] text-cream">
                  Small private servers
                </h3>
                <p className="text-[15px] text-secondary leading-relaxed">
                  Organize text, voice, and stage channels with roles, threads, polls, and invite
                  links built for close groups.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-secondary">
                <Layers className="w-4 h-4 text-cobalt shrink-0" />
                <span>Threads, polls, voice notes &amp; group DMs</span>
              </div>
            </div>

            {/* Narrow Bento Card: Voice & Timestamp Notes */}
            <div className="md:col-span-5 surface-glass rounded-[18px] border border-mint/25 hover:border-mint/50 transition-colors p-7 flex flex-col justify-between gap-6">
              <div className="flex flex-col gap-3">
                <div className="w-11 h-11 rounded-[12px] bg-mint/15 border border-mint/30 text-mint flex items-center justify-center">
                  <Headphones className="w-5 h-5" />
                </div>
                <h3 className="font-display text-2xl font-bold tracking-[-0.02em] text-cream">
                  Voice &amp; pinned moments
                </h3>
                <p className="text-[15px] text-secondary leading-relaxed">
                  Keep friend cameras tucked in the corner and drop reactions right on the seek bar
                  for late arrivals.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-secondary">
                <Clock3 className="w-4 h-4 text-mint shrink-0" />
                <span>Draggable camera bubbles &amp; soundboard</span>
              </div>
            </div>

            {/* Wide Bento Card: Real-time chat */}
            <div className="md:col-span-7 surface-glass rounded-[18px] border border-coral/25 hover:border-coral/50 transition-colors p-7 flex flex-col justify-between gap-6">
              <div className="flex flex-col gap-3">
                <div className="w-11 h-11 rounded-[12px] bg-coral/15 border border-coral/30 text-coral flex items-center justify-center">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <h3 className="font-display text-2xl font-bold tracking-[-0.02em] text-cream">
                  Fast, expressive room chat
                </h3>
                <p className="text-[15px] text-secondary leading-relaxed max-w-lg">
                  Reply in threads, run quick polls, drop reactions, share files in a room vault,
                  and schedule movie nights with reminders.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="px-3 py-1 rounded-full bg-coral/12 border border-coral/25 text-xs font-medium text-rose-200">
                  Slash commands
                </span>
                <span className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] text-xs font-medium text-secondary">
                  Shared notes &amp; to-dos
                </span>
                <span className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.09] text-xs font-medium text-secondary">
                  Ctrl/Cmd + K switcher
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* How Sync Works — Visual Drift Window */}
        <section id="sync" className="py-16 border-t border-white/[0.08]">
          <div className="surface-glass rounded-[20px] border border-white/[0.09] p-8 sm:p-10 grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-5 flex flex-col gap-4">
              <h2 className="font-display text-3xl sm:text-[34px] font-bold tracking-[-0.03em] text-cream leading-[1.12]">
                One clock, without fighting everyone&apos;s player.
              </h2>
              <p className="text-[15px] text-secondary leading-relaxed">
                Every session stores a sequence number, play/pause state, media position, and
                wall-clock timestamp so late arrivals snap straight to the right second.
              </p>
            </div>
            <div className="lg:col-span-7 flex flex-col gap-6">
              {/* Visual Drift Bar */}
              <div className="rounded-[14px] bg-base/80 border border-white/[0.08] p-5">
                <div className="flex items-center justify-between text-xs text-muted mb-3">
                  <span className="font-mono">Drift tolerance</span>
                  <span className="font-mono text-mint">±0.5s smooth zone</span>
                </div>
                <div className="relative h-3 rounded-full bg-raised overflow-hidden flex">
                  <div className="w-1/4 bg-coral/40" />
                  <div className="w-1/2 bg-mint/45 border-x border-mint/80" />
                  <div className="w-1/4 bg-coral/40" />
                </div>
                <div className="mt-2.5 flex justify-between text-[11px] font-mono text-muted">
                  <span>Seek back</span>
                  <span className="text-cream">In sync</span>
                  <span>Seek ahead</span>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-[13.5px] text-secondary leading-relaxed">
                <div className="rounded-[12px] bg-base/50 border border-white/[0.06] p-4">
                  <p className="font-semibold text-cream mb-1">Local preview mode</p>
                  <p>
                    Syncs across open tabs via{' '}
                    <span className="font-mono text-[12px] text-emerald-300">BroadcastChannel</span>{' '}
                    with state persisted in{' '}
                    <span className="font-mono text-[12px] text-amber-300">localStorage</span>.
                  </p>
                </div>
                <div className="rounded-[12px] bg-base/50 border border-white/[0.06] p-4">
                  <p className="font-semibold text-cream mb-1">Real backend ready</p>
                  <p>
                    Point <span className="font-mono text-[12px] text-blue-300">VITE_API_URL</span>{' '}
                    at the FastAPI server to run the same state machine over WebSockets.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Story & Final Callout */}
        <section id="story" className="py-16 border-t border-white/[0.08]">
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-cream mb-4">
                Built for Friday movie nights
              </h2>
              <p className="text-[15.5px] text-secondary leading-relaxed mb-4">
                Every week our group ended up juggling three windows: a chat app for links, a voice
                call to debate what to watch, and a screen share that always looked blurry or lost
                audio halfway through.
              </p>
              <p className="text-[15.5px] text-secondary leading-relaxed">
                CloseStream puts those pieces in one colorful room without the noise of giant public
                servers. Open two tabs side by side with the demo account to see sync work live.
              </p>
            </div>
            <div className="lg:col-span-5 surface-glass rounded-[18px] border border-white/[0.1] p-7 flex flex-col gap-4">
              <p className="font-display text-xl font-bold text-cream">Ready to test it live?</p>
              <p className="text-sm text-secondary leading-relaxed">
                Jump right into the seeded Weekend Crew lounge in your browser — no signup required
                for the demo.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  to="/login"
                  className="press-scale px-5 py-2.5 rounded-[9px] bg-coral text-white font-semibold text-sm hover:brightness-105 shadow-[0_6px_18px_-6px_rgba(244,63,94,0.5)]"
                >
                  Open the demo
                </Link>
                <Link
                  to="/register"
                  className="press-scale px-4 py-2.5 rounded-[9px] bg-raised hover:bg-high border border-white/[0.1] text-cream font-medium text-sm"
                >
                  Create account
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="max-w-6xl mx-auto px-6 py-10 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-4 text-[13px] text-muted">
        <span>CloseStream — private hangouts and synced watch parties</span>
        <div className="flex items-center gap-6">
          <Link to="/login" className="hover:text-cream transition-colors">
            Sign in
          </Link>
          <Link to="/register" className="hover:text-cream transition-colors">
            Create account
          </Link>
        </div>
      </footer>
    </div>
  );
}
