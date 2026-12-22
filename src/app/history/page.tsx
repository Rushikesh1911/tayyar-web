'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, ExternalLink, Search, X } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { CONDITIONS } from '@/constants/conditions';
import { buildIncidentsCsv, downloadCsvWeb } from '@/lib/csv';
import { formatDateTime, formatEta, getStatusMeta } from '@/lib/format';
import { subscribeIncidentEvents } from '@/services/firestoreService';
import { useAppStore } from '@/store/useAppStore';
import { Condition, Incident, IncidentStatus } from '@/types';

type DateRangeFilter = 'all' | 'today' | '24h' | '7d';

function formatDurationMs(ms?: number | null): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

export default function HistoryPage() {
  const incidents = useAppStore((s) => s.incidents);
  const eventsByIncident = useAppStore((s) => s.eventsByIncident);
  const addToast = useAppStore((s) => s.addToast);

  const [cond, setCond] = useState<Condition | 'all'>('all');
  const [status, setStatus] = useState<IncidentStatus | 'all'>('all');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Incident | null>(null);

  useEffect(() => {
    if (!selected) return;
    return subscribeIncidentEvents(selected.id);
  }, [selected?.id]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();

    return incidents.filter((i) => {
      if (cond !== 'all' && i.condition !== cond) return false;
      if (status !== 'all' && i.status !== status) return false;
      if (dateRange === 'today' && i.createdAt < todayMs) return false;
      if (dateRange === '24h' && i.createdAt < now - 24 * 60 * 60 * 1000) return false;
      if (dateRange === '7d' && i.createdAt < now - 7 * 24 * 60 * 60 * 1000) return false;
      if (q) {
        const hay = [
          i.id,
          i.pickup.label,
          i.assignedHospitalName || '',
          i.assignedHospitalId || '',
          i.crewId || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [incidents, cond, status, dateRange, search]);

  return (
    <AppShell allowedRoles={['dispatcher', 'hospital', 'admin']}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-100">Incident History</h1>
            <p className="text-xs text-slate-400">
              Click any row for full audit timeline • {filtered.length} records
            </p>
          </div>
          <button
            onClick={() => {
              downloadCsvWeb(`tayyar-incidents-${Date.now()}.csv`, buildIncidentsCsv(filtered));
              addToast({ type: 'success', title: 'CSV exported', detail: `${filtered.length} incidents` });
            }}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-40 text-[#0B0E11] font-bold text-xs cursor-pointer"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, pickup, hospital, or unit..."
              className="w-full bg-[#171C24] border border-[#232B36] focus:border-teal-500/60 outline-none rounded-xl pl-8 pr-8 py-2 text-xs text-slate-100 placeholder:text-slate-500"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <select
            value={cond}
            onChange={(e) => setCond(e.target.value as Condition | 'all')}
            className="bg-[#171C24] border border-[#232B36] rounded-xl px-3 py-2 text-xs text-slate-100"
          >
            <option value="all">All Conditions</option>
            <option value="cardiac">Cardiac</option>
            <option value="stroke">Stroke</option>
            <option value="trauma">Trauma</option>
            <option value="obstetric">Obstetric</option>
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as IncidentStatus | 'all')}
            className="bg-[#171C24] border border-[#232B36] rounded-xl px-3 py-2 text-xs text-slate-100"
          >
            <option value="all">All Statuses</option>
            <option value="requested">Requested</option>
            <option value="assigned">Assigned</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="at_pickup">At Pickup</option>
            <option value="onboard">Patient Onboard</option>
            <option value="enroute_hospital">En Route ER</option>
            <option value="arrived">Arrived</option>
            <option value="handover">Handover</option>
            <option value="closed">Closed</option>
          </select>
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as DateRangeFilter)}
            className="bg-[#171C24] border border-[#232B36] rounded-xl px-3 py-2 text-xs text-slate-100"
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="24h">Last 24h</option>
            <option value="7d">Last 7 days</option>
          </select>
        </div>

        <div className="bg-[#12161C] border border-[#232B36] rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[960px]">
            <thead className="bg-[#171C24] text-slate-400 uppercase text-[10px] tracking-wider border-b border-[#232B36]">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Condition</th>
                <th className="px-4 py-3">Pickup</th>
                <th className="px-4 py-3">Hospital</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Dispatch</th>
                <th className="px-4 py-3">Pickup Time</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">ETA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232B36]/80">
              {filtered.map((inc) => {
                const meta = getStatusMeta(inc.status);
                const dispatchMs = inc.acknowledgedAt ? inc.acknowledgedAt - inc.createdAt : null;
                const pickupMs = inc.atPickupAt ? inc.atPickupAt - inc.createdAt : null;
                const endTs = inc.closedAt || inc.handoverAt || null;
                const totalMs = endTs ? endTs - inc.createdAt : null;
                return (
                  <tr
                    key={inc.id}
                    onClick={() => setSelected(inc)}
                    className="hover:bg-[#171C24] cursor-pointer transition"
                  >
                    <td className="px-4 py-3 font-mono text-slate-400">
                      {inc.id}
                      {(inc.rerouteCount || 0) > 0 && (
                        <span className="ml-1.5 text-[9px] font-sans font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          {inc.rerouteCount}× reroute
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-300 tabular-nums">{formatDateTime(inc.createdAt)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-100">
                      {CONDITIONS[inc.condition].shortLabel} (S{inc.severity})
                    </td>
                    <td className="px-4 py-3 text-slate-400 truncate max-w-[160px]">{inc.pickup.label}</td>
                    <td className="px-4 py-3 text-slate-200 truncate max-w-[180px]">
                      {inc.assignedHospitalName || 'Pending'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.className}`}>
                        {meta.label.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-300 tabular-nums">{formatDurationMs(dispatchMs)}</td>
                    <td className="px-4 py-3 text-slate-300 tabular-nums">{formatDurationMs(pickupMs)}</td>
                    <td className="px-4 py-3 text-slate-200 font-medium tabular-nums">{formatDurationMs(totalMs)}</td>
                    <td className="px-4 py-3 font-semibold text-teal-300 tabular-nums">{formatEta(inc.etaSeconds)}</td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-slate-500">
                    {incidents.length === 0
                      ? 'No incidents recorded yet.'
                      : 'No incidents match your search or filters.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Audit Timeline Modal */}
        {selected && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
            <div className="w-full max-w-lg bg-[#12161C] border border-[#232B36] rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between border-b border-[#232B36] pb-3">
                <div>
                  <h2 className="font-bold text-slate-100">Audit Timeline • {selected.id}</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {CONDITIONS[selected.condition].label} → {selected.assignedHospitalName || 'Unassigned'}
                  </p>
                </div>
                <button onClick={() => setSelected(null)} className="p-1.5 rounded-lg bg-[#171C24] border border-[#232B36] text-slate-300 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-[#171C24] border border-[#232B36] rounded-xl py-2 px-2">
                  <p className="text-[10px] uppercase text-slate-500">Dispatch</p>
                  <p className="text-xs font-semibold text-slate-100 tabular-nums mt-0.5">
                    {formatDurationMs(selected.acknowledgedAt ? selected.acknowledgedAt - selected.createdAt : null)}
                  </p>
                </div>
                <div className="bg-[#171C24] border border-[#232B36] rounded-xl py-2 px-2">
                  <p className="text-[10px] uppercase text-slate-500">Pickup</p>
                  <p className="text-xs font-semibold text-slate-100 tabular-nums mt-0.5">
                    {formatDurationMs(selected.atPickupAt ? selected.atPickupAt - selected.createdAt : null)}
                  </p>
                </div>
                <div className="bg-[#171C24] border border-[#232B36] rounded-xl py-2 px-2">
                  <p className="text-[10px] uppercase text-slate-500">Total</p>
                  <p className="text-xs font-semibold text-slate-100 tabular-nums mt-0.5">
                    {formatDurationMs(
                      selected.closedAt || selected.handoverAt
                        ? (selected.closedAt || selected.handoverAt || 0) - selected.createdAt
                        : null
                    )}
                  </p>
                </div>
              </div>
              <div className="max-h-80 overflow-y-auto space-y-3">
                {(eventsByIncident[selected.id] || []).map((ev) => (
                  <div key={ev.id} className="border-l-2 border-teal-500/60 pl-3">
                    <div className="flex justify-between text-[10px] font-bold text-teal-300 uppercase">
                      <span>{ev.type.replace('_', ' ')}</span>
                      <span className="text-slate-500 tabular-nums">{formatDateTime(ev.ts)}</span>
                    </div>
                    <p className="text-xs text-slate-100 mt-0.5">{ev.detail}</p>
                    <p className="text-[10.5px] text-slate-500">Actor: {ev.actor}</p>
                  </div>
                ))}
                {(eventsByIncident[selected.id] || []).length === 0 && (
                  <p className="text-xs text-slate-500 text-center py-4">Loading timeline events…</p>
                )}
              </div>
              <div className="flex justify-end pt-2 border-t border-[#232B36]">
                <Link
                  href={`/track?id=${selected.id}&t=${selected.trackToken}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg bg-teal-500/15 border border-teal-500/35 text-teal-300"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Family Tracker
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
