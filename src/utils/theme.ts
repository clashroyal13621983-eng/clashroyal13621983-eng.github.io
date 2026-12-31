function normalizeSixDigitHex(hex: string): string | null {
  const raw = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return (
      raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2]
    ).toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    return raw.toLowerCase();
  }
  if (/^[0-9a-fA-F]{8}$/.test(raw)) {
    return raw.slice(0, 6).toLowerCase();
  }
  return null;
}

export function getContrastTextColor(hex: string): string {
  const clean = normalizeSixDigitHex(hex);
  if (!clean) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#080d14' : '#ffffff';
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = normalizeSixDigitHex(hex);
  if (!clean) return `rgba(16, 185, 129, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

