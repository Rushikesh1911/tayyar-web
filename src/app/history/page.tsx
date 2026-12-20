'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, ExternalLink, X } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { CONDITIONS } from '@/constants/conditions';
import { buildIncidentsCsv, downloadCsvWeb } from '@/lib/csv';
import { formatDateTime, formatEta, getStatusMeta } from '@/lib/format';
import { subscribeIncidentEvents } from '@/services/firestoreService';
import { useAppStore } from '@/store/useAppStore';
import { Condition, Incident, IncidentStatus } from '@/types';

export default function HistoryPage() {
  const incidents = useAppStore((s) => s.incidents);
  const eventsByIncident = useAppStore((s) => s.eventsByIncident);
  const addToast = useAppStore((s) => s.addToast);

  const [cond, setCond] = useState<Condition | 'all'>('all');
  const [status, setStatus] = useState<IncidentStatus | 'all'>('all');
  const [selected, setSelected] = useState<Incident | null>(null);

  useEffect(() => {
    if (!selected) return;
    return subscribeIncidentEvents(selected.id);
  }, [selected?.id]);

  const filtered = useMemo(
    () =>
      incidents.filter((i) => {
        if (cond !== 'all' && i.condition !== cond) return false;
        if (status !== 'all' && i.status !== status) return false;
        return true;
      }),
    [incidents, cond, status]
  );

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
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-[#090D12] font-bold text-xs cursor-pointer"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={cond}
            onChange={(e) => setCond(e.target.value as Condition | 'all')}
            className="bg-[#141C27] border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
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
            className="bg-[#141C27] border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100"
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
        </div>

        <div className="bg-[#10161F] border border-slate-800 rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[780px]">
            <thead className="bg-[#141C27] text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Condition</th>
                <th className="px-4 py-3">Pickup</th>
                <th className="px-4 py-3">Hospital</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">ETA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filtered.map((inc) => {
                const meta = getStatusMeta(inc.status);
                return (
                  <tr
                    key={inc.id}
                    onClick={() => setSelected(inc)}
                    className="hover:bg-[#1A2433] cursor-pointer transition"
                  >
                    <td className="px-4 py-3 font-mono text-slate-400">{inc.id}</td>
                    <td className="px-4 py-3 text-slate-300">{formatDateTime(inc.createdAt)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-100">
                      {CONDITIONS[inc.condition].shortLabel} (S{inc.severity})
                    </td>
                    <td className="px-4 py-3 text-slate-400 truncate max-w-[180px]">{inc.pickup.label}</td>
                    <td className="px-4 py-3 text-slate-200 truncate max-w-[200px]">
                      {inc.assignedHospitalName || 'Pending'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.className}`}>
                        {meta.label.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-teal-300">{formatEta(inc.etaSeconds)}</td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No incidents match filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Audit Timeline Modal */}
        {selected && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
            <div className="w-full max-w-lg bg-[#10161F] border border-slate-700 rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between border-b border-slate-800 pb-3">
                <div>
                  <h2 className="font-bold text-slate-100">Audit Timeline • {selected.id}</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {CONDITIONS[selected.condition].label} → {selected.assignedHospitalName || 'Unassigned'}
                  </p>
                </div>
                <button onClick={() => setSelected(null)} className="p-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto space-y-3">
                {(eventsByIncident[selected.id] || []).map((ev) => (
                  <div key={ev.id} className="border-l-2 border-teal-500/60 pl-3">
                    <div className="flex justify-between text-[10px] font-bold text-teal-300 uppercase">
                      <span>{ev.type.replace('_', ' ')}</span>
                      <span className="text-slate-500">{formatDateTime(ev.ts)}</span>
                    </div>
                    <p className="text-xs text-slate-100 mt-0.5">{ev.detail}</p>
                    <p className="text-[10.5px] text-slate-500">Actor: {ev.actor}</p>
                  </div>
                ))}
              </div>
              <div className="flex justify-end pt-2 border-t border-slate-800">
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
