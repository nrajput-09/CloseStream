import type { SoundboardCueId } from '../../types';

export function playCinemaChime(kind: 'message' | 'join' | 'leave' = 'message'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';

    if (kind === 'message') {
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
    } else if (kind === 'join') {
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12);
    } else {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(349.23, now + 0.12);
    }

    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 260);
  } catch {
    // Ignore audio policy restrictions
  }
}

export function playSoundboardCue(cue: SoundboardCueId): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (
      freq: number,
      endFreq: number,
      startOffset: number,
      duration: number,
      type: OscillatorType = 'triangle',
      peak = 0.08
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + startOffset + duration);
      gain.gain.setValueAtTime(peak, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    switch (cue) {
      case 'popcorn':
        playTone(220, 720, 0, 0.07, 'sine', 0.1);
        playTone(280, 940, 0.09, 0.06, 'sine', 0.09);
        playTone(340, 880, 0.19, 0.07, 'sine', 0.08);
        break;
      case 'applause':
        playTone(523.25, 523.25, 0, 0.18, 'triangle', 0.07);
        playTone(659.25, 659.25, 0.06, 0.22, 'triangle', 0.07);
        playTone(783.99, 1046.5, 0.12, 0.28, 'sine', 0.08);
        break;
      case 'rimshot':
        playTone(320, 120, 0, 0.08, 'square', 0.07);
        playTone(320, 120, 0.12, 0.08, 'square', 0.07);
        playTone(900, 320, 0.26, 0.22, 'sawtooth', 0.06);
        break;
      case 'airhorn':
        playTone(440, 432, 0, 0.35, 'sawtooth', 0.07);
        playTone(554.37, 545, 0, 0.35, 'sawtooth', 0.06);
        break;
      case 'suspense':
        playTone(196, 185, 0, 0.55, 'sawtooth', 0.06);
        playTone(233.08, 220, 0.05, 0.55, 'triangle', 0.06);
        break;
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 750);
  } catch {
    // Ignore audio policy restrictions
  }
}

export async function requestDesktopNotificationPermission(): Promise<boolean> {
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    const res = await Notification.requestPermission();
    return res === 'granted';
  } catch {
    return false;
  }
}

export function showDesktopNotification(title: string, body: string): void {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible') return;
  try {
    new Notification(title, { body });
  } catch {
    // Ignore browser notification failure
  }
}
