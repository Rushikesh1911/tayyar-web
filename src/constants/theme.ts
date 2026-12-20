export const colors = {
  bg: '#090D12',
  bgElevated: '#10161F',
  surface: '#141C27',
  surfaceHover: '#1A2433',
  surfaceBorder: '#222F42',
  surfaceBorderStrong: '#2E3F57',
  text: '#F1F5F9',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  teal: '#14B8A6',
  tealLight: '#2DD4BF',
  red: '#EF4444',
  redLight: '#F87171',
  amber: '#F59E0B',
  amberLight: '#FBBF24',
  blue: '#38BDF8',
  emerald: '#10B981',
  purple: '#A78BFA',
};

export function getReadinessColor(score: number, feedStatus?: 'live' | 'simulated' | 'none'): string {
  if (feedStatus === 'none') return '#94A3B8';
  if (score >= 70) return '#10B981';
  if (score >= 45) return '#F59E0B';
  return '#EF4444';
}
