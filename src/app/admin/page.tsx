'use client';

import React, { useMemo, useState } from 'react';
import { deleteDoc, doc } from 'firebase/firestore';
import { Building2, Clock, CloudRain, Play, RefreshCw, Square, Trash2, Users } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { formatAge, formatTimeHHMM } from '@/lib/format';
import { db } from '@/lib/firebase';
import { updateGlobalSettings } from '@/services/firestoreService';
import { runSimulationTick, startSimulator, stopSimulator } from '@/services/simulatorService';
import { useAppStore } from '@/store/useAppStore';

export default function AdminPage() {
  const settings = useAppStore((s) => s.settings);
  const simLocal = useAppStore((s) => s.simulatorLocalRunning);
  const hospitals = useAppStore((s) => s.hospitals);
  const capacities = useAppStore((s) => s.capacities);
  const incidents = useAppStore((s) => s.incidents);
  const alerts = useAppStore((s) => s.alerts);
  const usersList = useAppStore((s) => s.usersList);
  const addToast = useAppStore((s) => s.addToast);
  const [ticking, setTicking] = useState(false);
  const [clearing, setClearing] = useState(false);

  const running = simLocal || settings.simulatorRunning;

  const closedIncidents = useMemo(
    () => incidents.filter((i) => i.status === 'closed'),
    [incidents]
  );

  const feedSummary = useMemo(
    () =>
      hospitals.reduce(
        (acc, h) => {
          acc[h.feedStatus] += 1;
          return acc;
        },
        { live: 0, simulated: 0, none: 0 }
      ),
    [hospitals]
  );

  const handleClearClosed = async () => {
    if (!db || closedIncidents.length === 0) return;
    const ok = window.confirm(
      `Delete ${closedIncidents.length} closed incident record(s) and their alerts/tracking links? Active incidents will not be touched.`
    );
    if (!ok) return;
    setClearing(true);
    try {
      const closedIds = new Set(closedIncidents.map((i) => i.id));
      for (const inc of closedIncidents) {
        await deleteDoc(doc(db, 'incidents', inc.id));
        if (inc.trackToken) {
          await deleteDoc(doc(db, 'publicTracking', inc.trackToken)).catch(() => undefined);
        }
      }
      for (const al of alerts) {
        if (closedIds.has(al.incidentId)) {
          await deleteDoc(doc(db, 'alerts', al.id)).catch(() => undefined);
        }
      }
      addToast({
        type: 'success',
        title: 'Closed incidents cleared',
        detail: `Removed ${closedIncidents.length} closed record(s).`,
      });
    } catch (e) {
      addToast({
        type: 'error',
        title: 'Cleanup failed',
        detail: e instanceof Error ? e.message : 'Unable to delete closed incidents.',
      });
    } finally {
      setClearing(false);
    }
  };

  return (
    <AppShell allowedRoles={['admin']}>
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h1 className="text-xl font-bold text-slate-100">Admin & Simulation Control</h1>
            <p className="text-xs text-slate-400">
              15s live capacity drift, Monsoon/Peak toggles, feed coverage & staff directory
            </p>
          </div>
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35">
            SIMULATED
          </span>
        </div>

        {/* Simulator */}
        <div className="bg-[#12161C] border border-[#232B36] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-100">Hospital Capacity Simulator (15s Drift)</h2>
            <span
              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                running
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                  : 'bg-slate-700/40 text-slate-400 border-slate-700'
              }`}
            >
              {running ? 'RUNNING' : 'STOPPED'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Drifts ICU, vents, ER load, blood & specialists every 15s in Firestore so both <strong>Patient Mobile</strong> and <strong>Dispatcher Web</strong> update live. Skips hospitals with <code>feedStatus: none</code>.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={() => {
                if (running) {
                  stopSimulator();
                  addToast({ type: 'info', title: 'Simulation stopped' });
                } else {
                  startSimulator();
                  addToast({ type: 'success', title: 'Simulation started', detail: 'Updating Firestore every 15s.' });
                }
              }}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs cursor-pointer ${
                running ? 'bg-red-600 text-white' : 'bg-teal-500 text-[#0B0E11]'
              }`}
            >
              {running ? <><Square className="w-4 h-4" /> Stop Simulation</> : <><Play className="w-4 h-4" /> Start Simulation</>}
            </button>
            <button
              onClick={async () => {
                setTicking(true);
                try {
                  await runSimulationTick();
                  addToast({ type: 'success', title: '1 drift tick applied live' });
                } finally {
                  setTicking(false);
                }
              }}
              disabled={ticking}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#171C24] border border-teal-500/40 text-teal-300 font-semibold text-xs cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${ticking ? 'animate-spin' : ''}`} /> Run 1 Tick Now
            </button>
            <button
              onClick={handleClearClosed}
              disabled={clearing || closedIncidents.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#171C24] border border-[#232B36] hover:border-red-500/40 text-slate-300 hover:text-red-300 disabled:opacity-40 font-semibold text-xs cursor-pointer ml-auto"
            >
              <Trash2 className="w-4 h-4" /> Clear Closed Incidents ({closedIncidents.length})
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Last simulated: {settings.lastSimulatedAt ? formatTimeHHMM(settings.lastSimulatedAt) : '—'} • {hospitals.length} hospitals
          </p>
        </div>

        {/* Toggles */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <ToggleCard
            icon={<CloudRain className="w-5 h-5 text-sky-400" />}
            title="Monsoon Mode"
            desc="Penalizes Dombivli Subway, Kalyan-Shil, Kurla, Hindmata, Sion & Andheri (×1.4–1.5 ETA)."
            active={settings.monsoonMode}
            onToggle={async () => {
              await updateGlobalSettings({ monsoonMode: !settings.monsoonMode });
              addToast({ type: 'info', title: !settings.monsoonMode ? 'Monsoon Mode ON' : 'Monsoon Mode OFF' });
            }}
          />
          <ToggleCard
            icon={<Clock className="w-5 h-5 text-amber-400" />}
            title="Peak-Hour Traffic (×1.6)"
            desc="Applies 1.6× Mumbai/KDMC peak-hour multiplier across all ETAs on Mobile & Web."
            active={settings.peakHourMode}
            onToggle={async () => {
              await updateGlobalSettings({ peakHourMode: !settings.peakHourMode });
              addToast({ type: 'info', title: !settings.peakHourMode ? 'Peak-Hour ON' : 'Peak-Hour OFF' });
            }}
          />
        </div>

        {/* Hospital Feed Coverage */}
        <div className="bg-[#12161C] border border-[#232B36] rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-teal-400" /> Hospital Feed Coverage ({hospitals.length})
            </h2>
            <div className="flex items-center gap-2 text-[10px] font-semibold">
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 tabular-nums">
                {feedSummary.live} Live
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 tabular-nums">
                {feedSummary.simulated} Simulated
              </span>
              <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/30 tabular-nums">
                {feedSummary.none} None (Fallback)
              </span>
            </div>
          </div>
          <div className="overflow-x-auto border border-[#232B36] rounded-xl">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead className="bg-[#171C24] text-slate-400 uppercase text-[10px] tracking-wider border-b border-[#232B36]">
                <tr>
                  <th className="px-3 py-2.5">Hospital</th>
                  <th className="px-3 py-2.5">Area</th>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Feed</th>
                  <th className="px-3 py-2.5">Last Update</th>
                  <th className="px-3 py-2.5">Phone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232B36]/80">
                {hospitals.map((h) => {
                  const cap = capacities[h.id];
                  const feedBadge =
                    h.feedStatus === 'live'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : h.feedStatus === 'simulated'
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                      : 'bg-red-500/15 text-red-300 border-red-500/35';
                  return (
                    <tr key={h.id} className="hover:bg-[#171C24]/70">
                      <td className="px-3 py-2 font-medium text-slate-100">{h.shortName}</td>
                      <td className="px-3 py-2 text-slate-400">{h.area}</td>
                      <td className="px-3 py-2 text-slate-300">{h.type}</td>
                      <td className="px-3 py-2">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase ${feedBadge}`}>
                          {h.feedStatus}
                        </span>
                        {cap?.source === 'manual' && h.feedStatus !== 'none' && (
                          <span className="ml-1.5 text-[9.5px] text-teal-300">manual</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-slate-400 tabular-nums">
                        {h.feedStatus === 'none'
                          ? 'Call to confirm'
                          : cap?.updatedAt
                          ? formatAge(cap.updatedAt)
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-slate-400 tabular-nums">{h.phone || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Users list */}
        <div className="bg-[#12161C] border border-[#232B36] rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Users className="w-4 h-4 text-teal-400" /> Registered Users ({usersList.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {usersList.map((u) => (
              <div key={u.uid} className="flex items-center justify-between bg-[#171C24] border border-[#232B36] rounded-xl px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-100 truncate">{u.name}</p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {u.email || u.phone || u.uid}
                  </p>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/35 uppercase">
                  {u.role}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function ToggleCard({
  icon,
  title,
  desc,
  active,
  onToggle,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="bg-[#12161C] border border-[#232B36] rounded-2xl p-4 flex items-center gap-3">
      <div className="w-10 h-10 rounded-xl bg-[#171C24] border border-[#232B36] flex items-center justify-center shrink-0">{icon}</div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-100">{title}</p>
        <p className="text-[11px] text-slate-400">{desc}</p>
      </div>
      <button
        onClick={onToggle}
        className={`w-12 h-7 rounded-full transition relative cursor-pointer ${active ? 'bg-teal-500' : 'bg-slate-700'}`}
      >
        <span
          className={`absolute top-1 w-5 h-5 rounded-full bg-white transition ${active ? 'left-6' : 'left-1'}`}
        />
      </button>
    </div>
  );
}
