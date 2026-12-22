'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { Activity, Clock, RefreshCw, ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { CONDITION_LIST } from '@/constants/conditions';
import { getReadinessColor } from '@/constants/theme';
import { formatEta } from '@/lib/format';
import { computeGeneralReadiness } from '@/lib/match';
import { useAppStore } from '@/store/useAppStore';

export default function AnalyticsPage() {
  const incidents = useAppStore((s) => s.incidents);
  const hospitals = useAppStore((s) => s.hospitals);
  const capacities = useAppStore((s) => s.capacities);

  const stats = useMemo(() => {
    const total = incidents.length;
    const avgEta = total ? Math.round(incidents.reduce((a, i) => a + (i.etaSeconds || 0), 0) / total) : 0;
    const avoided = incidents.filter((i) => i.redirectionAvoided).length;
    const reroutes = incidents.reduce((a, i) => a + (i.rerouteCount || 0), 0);
    return { total, avgEta, avoided, reroutes };
  }, [incidents]);

  const heatmap = useMemo(
    () =>
      hospitals
        .filter((h) => Boolean(capacities[h.id]))
        .map((h) => {
          const cap = capacities[h.id];
          return { h, cap, r: computeGeneralReadiness({ hospital: h, capacity: cap }) };
        })
        .sort((a, b) => b.r - a.r),
    [hospitals, capacities]
  );

  const feedSummary = useMemo(() => {
    return hospitals.reduce(
      (acc, h) => {
        acc[h.feedStatus] += 1;
        return acc;
      },
      { live: 0, simulated: 0, none: 0 }
    );
  }, [hospitals]);

  const hasSimulatedBeds = hospitals.some(
    (h) => h.feedStatus === 'simulated' || capacities[h.id]?.source === 'simulated'
  );

  return (
    <AppShell allowedRoles={['dispatcher', 'admin']}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-slate-100">Operational Analytics</h1>
            <p className="text-xs text-slate-400">Dombivli / Kalyan / Mumbai readiness heatmap & KPIs</p>
          </div>
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35">
            {stats.total > 0
              ? hasSimulatedBeds
                ? 'LIVE INCIDENTS • SIMULATED BEDS'
                : 'LIVE OPERATIONAL DATA'
              : 'NO INCIDENTS YET • SIMULATED BEDS'}
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi icon={<Activity className="w-4 h-4 text-teal-400" />} label="Incidents" value={String(stats.total)} />
          <Kpi icon={<Clock className="w-4 h-4 text-sky-400" />} label="Avg ETA" value={stats.total ? formatEta(stats.avgEta) : '—'} />
          <Kpi icon={<ShieldCheck className="w-4 h-4 text-emerald-400" />} label="Redirections Avoided" value={stats.total ? String(stats.avoided) : '—'} />
          <Kpi icon={<RefreshCw className="w-4 h-4 text-amber-400" />} label="Auto-Reroutes" value={stats.total ? String(stats.reroutes) : '—'} />
        </div>

        <div className="bg-[#12161C] border border-[#232B36] rounded-2xl p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-100">Incidents by Condition</h2>
          {stats.total === 0 ? (
            <div className="rounded-xl bg-[#171C24] border border-[#232B36] p-6 text-center space-y-2">
              <p className="text-xs font-medium text-slate-300">No incident metrics recorded yet</p>
              <p className="text-[11px] text-slate-500">
                Create a dispatch or trigger a booking from the mobile app to populate live response analytics.
              </p>
              <Link
                href="/dispatch"
                className="inline-flex items-center px-3 py-1.5 rounded-lg bg-teal-500/15 border border-teal-500/35 text-teal-300 text-xs font-semibold mt-1"
              >
                Open Dispatcher Console
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {CONDITION_LIST.map((c) => {
                const count = incidents.filter((i) => i.condition === c.id).length;
                const pct = stats.total ? Math.round((count / stats.total) * 100) : 0;
                return (
                  <div key={c.id} className="flex items-center gap-3 text-xs">
                    <span className="w-36 text-slate-300">{c.label}</span>
                    <div className="flex-1 h-2.5 bg-white/5 rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${Math.max(pct, count ? 6 : 0)}%`, background: c.color }} />
                    </div>
                    <span className="w-16 text-right text-slate-400 tabular-nums">{count} ({pct}%)</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-[#12161C] border border-[#232B36] rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-100">Hospital Readiness Heatmap ({heatmap.length})</h2>
            <div className="flex items-center gap-2 text-[10px] font-semibold">
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 tabular-nums">
                {feedSummary.live} Live
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 tabular-nums">
                {feedSummary.simulated} Simulated
              </span>
              <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/30 tabular-nums">
                {feedSummary.none} Unlinked
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {heatmap.map(({ h, cap, r }) => {
              const tone = getReadinessColor(r, h.feedStatus);
              return (
                <div
                  key={h.id}
                  className="rounded-xl border p-3"
                  style={{ background: `${tone}18`, borderColor: `${tone}55` }}
                >
                  <div className="flex justify-between items-center gap-2">
                    <p className="text-xs font-bold text-slate-100 truncate">{h.shortName}</p>
                    <span className="text-sm font-bold tabular-nums" style={{ color: tone }}>
                      {h.feedStatus === 'none' ? 'N/A' : r}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-slate-300 truncate">{h.area} • {h.type}</p>
                  <p className="text-[10px] text-slate-400 mt-1 tabular-nums">
                    {h.feedStatus === 'none' ? 'Call to confirm' : `ICU ${cap.icuFree} • Vent ${cap.ventFree} • ER ${cap.erLoad}%`}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function Kpi({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="bg-[#12161C] border border-[#232B36] rounded-2xl p-4 space-y-1.5">
      <div className="flex items-center gap-2 text-xs text-slate-400 font-medium">{icon}{label}</div>
      <p className="text-3xl font-bold text-slate-100 tabular-nums">{value}</p>
    </div>
  );
}
