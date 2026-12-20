export const THEATER_REACTIONS = ['👏', '😂', '❤️', '🔥', '😱', '😭'];

export const SUBTITLE_COLORS = [
  { label: 'Cream', value: '#F5EBDD' },
  { label: 'Amber', value: '#FFB347' },
  { label: 'Coral', value: '#FF6B6B' },
  { label: 'Mint', value: '#4ADE80' },
];

export interface FloatingEmoji {
  id: string;
  emoji: string;
  leftPct: number;
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}
