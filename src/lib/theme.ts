import type { ThemePreset } from '../types';

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const n = parseInt(clean, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function relativeLuminance(rgb: { r: number; g: number; b: number }): number {
  const norm = [rgb.r, rgb.g, rgb.b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * norm[0] + 0.7152 * norm[1] + 0.0722 * norm[2];
}

export function contrastRatio(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return 1;
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const bright = Math.max(la, lb);
  const dark = Math.min(la, lb);
  return (bright + 0.05) / (dark + 0.05);
}

export function validateAccentContrast(accentHex: string, theme: ThemePreset): {
  valid: boolean;
  ratio: number;
  label: string;
} {
  const bg = theme === 'light' ? '#F8FAFC' : theme === 'aurora' ? '#0C1618' : '#0E131F';
  const ratio = contrastRatio(accentHex, bg);
  const valid = ratio >= 3.0; // Large UI & badge AA threshold against base
  return {
    valid,
    ratio: Number(ratio.toFixed(2)),
    label: ratio >= 4.5 ? 'AAA/AA Text' : ratio >= 3.0 ? 'AA UI Pass' : 'Low Contrast',
  };
}

export function applyThemeTokens(
  theme: ThemePreset,
  customAccentHex: string,
  fontScale: 'sm' | 'md' | 'lg'
): void {
  const root = document.documentElement;
  root.dataset.theme = theme;

  if (theme === 'aurora') {
    root.style.setProperty('--color-base', '#0C1618');
    root.style.setProperty('--color-panel', '#122124');
    root.style.setProperty('--color-raised', '#192E33');
    root.style.setProperty('--color-high', '#223D44');
    root.style.setProperty('--color-cream', '#ECFDF5');
    root.style.setProperty('--color-secondary', '#99F6E4');
    root.style.setProperty('--color-muted', '#64B6AC');
  } else if (theme === 'light') {
    root.style.setProperty('--color-base', '#F8FAFC');
    root.style.setProperty('--color-panel', '#FFFFFF');
    root.style.setProperty('--color-raised', '#EEF2FF');
    root.style.setProperty('--color-high', '#E0E7FF');
    root.style.setProperty('--color-cream', '#0F172A');
    root.style.setProperty('--color-secondary', '#334155');
    root.style.setProperty('--color-muted', '#64748B');
  } else {
    root.style.setProperty('--color-base', '#0E131F');
    root.style.setProperty('--color-panel', '#151C2C');
    root.style.setProperty('--color-raised', '#1E273B');
    root.style.setProperty('--color-high', '#27324A');
    root.style.setProperty('--color-cream', '#F8FAFC');
    root.style.setProperty('--color-secondary', '#B6C2D6');
    root.style.setProperty('--color-muted', '#8C9BB5');
  }

  if (/^#[0-9a-fA-F]{6}$/.test(customAccentHex)) {
    root.style.setProperty('--color-amber', customAccentHex);
  }

  const px = fontScale === 'sm' ? '14px' : fontScale === 'lg' ? '17px' : '15.5px';
  root.style.fontSize = px;
}
