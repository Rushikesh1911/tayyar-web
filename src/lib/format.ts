import { IncidentStatus } from '@/types';

export function formatEta(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const mins = Math.round(s / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function formatTimeHHMM(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatAge(ts: number, now: number = Date.now()): string {
  const diffSec = Math.max(0, Math.round((now - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  return diffHr < 24 ? `${diffHr}h ago` : `${Math.round(diffHr / 24)}d ago`;
}

export function getStatusMeta(status: IncidentStatus): {
  label: string;
  className: string;
  dot: string;
} {
  switch (status) {
    case 'requested':
      return { label: 'Requested', className: 'bg-amber-500/15 text-amber-300 border-amber-500/40', dot: '#F59E0B' };
    case 'matching':
      return { label: 'Matching ER', className: 'bg-violet-500/15 text-violet-300 border-violet-500/40', dot: '#A78BFA' };
    case 'pre_alerted':
      return { label: 'Pre-Alerted', className: 'bg-sky-500/15 text-sky-300 border-sky-500/40', dot: '#38BDF8' };
    case 'assigned':
    case 'matched':
      return { label: 'Assigned', className: 'bg-teal-500/15 text-teal-300 border-teal-500/40', dot: '#14B8A6' };
    case 'acknowledged':
      return { label: 'Crew Accepted', className: 'bg-teal-500/15 text-teal-300 border-teal-500/40', dot: '#2DD4BF' };
    case 'at_pickup':
      return { label: 'At Pickup', className: 'bg-amber-500/15 text-amber-300 border-amber-500/40', dot: '#FBBF24' };
    case 'onboard':
      return { label: 'Patient Onboard', className: 'bg-sky-500/15 text-sky-300 border-sky-500/40', dot: '#38BDF8' };
    case 'enroute':
    case 'enroute_hospital':
      return { label: 'En Route ER', className: 'bg-sky-500/15 text-sky-300 border-sky-500/40', dot: '#38BDF8' };
    case 'arrived':
      return { label: 'At Hospital', className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40', dot: '#10B981' };
    case 'handover':
      return { label: 'Handover Done', className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40', dot: '#10B981' };
    case 'declined':
      return { label: 'Declined', className: 'bg-red-500/15 text-red-300 border-red-500/40', dot: '#EF4444' };
    case 'rerouted':
      return { label: 'Rerouted', className: 'bg-amber-500/15 text-amber-300 border-amber-500/40', dot: '#F59E0B' };
    case 'closed':
      return { label: 'Closed', className: 'bg-slate-500/15 text-slate-400 border-slate-500/30', dot: '#64748B' };
    default:
      return { label: status, className: 'bg-slate-500/15 text-slate-300 border-slate-500/30', dot: '#94A3B8' };
  }
}

export function generateId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36).slice(-5)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function generateTrackToken(): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 16; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}
