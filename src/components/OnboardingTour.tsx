import { useState } from 'react';
import { Calendar, Clapperboard, Compass, Film, Sparkles, Terminal, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

const TOUR_STEPS = [
  {
    icon: Clapperboard,
    title: 'Welcome to CloseStream',
    body: 'A private space to chat, call, and watch videos in sync with friends. Open two tabs to try real-time sync.',
  },
  {
    icon: Compass,
    title: 'Crews & Public Discovery',
    body: 'Switch crews on the left rail, boost lounges for sparkle perks, or tap the Compass to explore public film clubs and indie communities.',
  },
  {
    icon: Terminal,
    title: 'Power Chat, Threads & Slash Commands',
    body: 'Type "/" for /poll, /roll, /watch, /remind, or /me. Start threads from any message, send voice notes, pin bookmarks, or share channel Notes & To-Dos.',
  },
  {
    icon: Film,
    title: 'Synced Watch Party & Listen-Together',
    body: 'Vote on the shared queue, drop floating reaction bursts, upload .srt/.vtt subtitles, or flip into Listen-Together music visualizer mode.',
  },
  {
    icon: Calendar,
    title: 'Schedule Nights & Customize Your Lounge',
    body: 'Plan upcoming Movie Nights with RSVPs & 10-minute countdowns, press Ctrl/Cmd+K for the fuzzy Quick Switcher, and pick your favorite theme preset in Settings.',
  },
];

export default function OnboardingTour() {
  const tourOpen = useAppStore((s) => s.tourOpen);
  const preferences = useAppStore((s) => s.preferences);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const setTourOpen = useAppStore((s) => s.setTourOpen);
  const [step, setStep] = useState(0);

  const visible = tourOpen || !preferences.tourCompleted;
  if (!visible) return null;

  const current = TOUR_STEPS[step] || TOUR_STEPS[0];
  const Icon = current.icon;

  const finish = () => {
    updatePreferences({ tourCompleted: true });
    setTourOpen(false);
    setStep(0);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="CloseStream Guided Tour"
      className="fixed inset-0 z-[85] bg-black/65 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-[12px] bg-panel border border-white/[0.1] p-6 shadow-2xl shadow-black/70 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-raised text-amber text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            Step {step + 1} of {TOUR_STEPS.length}
          </span>
          <button
            type="button"
            onClick={finish}
            aria-label="Skip tour"
            className="w-8 h-8 rounded-[6px] bg-raised hover:bg-high text-secondary hover:text-cream flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-[12px] bg-raised border border-white/[0.08] text-amber flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-cream">{current.title}</h2>
            <p className="text-xs text-secondary leading-relaxed mt-1.5">{current.body}</p>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-white/[0.07]">
          <div className="flex items-center gap-1.5">
            {TOUR_STEPS.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setStep(idx)}
                aria-label={`Go to step ${idx + 1}`}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === step ? 'w-6 bg-amber' : 'w-2 bg-raised hover:bg-high'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="px-3.5 py-1.5 rounded-full bg-raised text-xs text-secondary hover:text-cream cursor-pointer"
              >
                Back
              </button>
            )}
            {step < TOUR_STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="px-4 py-1.5 rounded-full bg-amber hover:bg-amber/90 text-base text-xs font-semibold cursor-pointer"
              >
                Next
              </button>
            ) : (
              <button
                type="button"
                onClick={finish}
                className="px-5 py-1.5 rounded-full bg-amber hover:bg-amber/90 text-base text-xs font-semibold cursor-pointer"
              >
                Get started
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
