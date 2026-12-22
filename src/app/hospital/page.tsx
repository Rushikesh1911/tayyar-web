'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, Building2, Check, Clock, Minus, Plus, Save, ShieldCheck, X } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { CONDITIONS } from '@/constants/conditions';
import { formatAge, formatCountdown, getStatusMeta } from '@/lib/format';
import {
  acceptPreAlert,
  confirmHospitalHandover,
  declinePreAlertAndReroute,
} from '@/services/dispatchService';
import { updateHospitalCapacity } from '@/services/firestoreService';
import { useAppStore } from '@/store/useAppStore';
import { BloodGroup, HospitalCapacity, PreAlert } from '@/types';

const DECLINE_REASONS = [
  'No ICU bed available',
  'Specialist unavailable',
  'Cathlab / CT busy or down',
  'ER overloaded / diversion',
];

const BLOOD_EDIT_KEYS: BloodGroup[] = ['O+', 'O-', 'A+', 'B+'];

export default function HospitalPage() {
  const user = useAppStore((s) => s.user);
  const hospitals = useAppStore((s) => s.hospitals);
  const capacities = useAppStore((s) => s.capacities);
  const alerts = useAppStore((s) => s.alerts);
  const incidents = useAppStore((s) => s.incidents);
  const addToast = useAppStore((s) => s.addToast);

  const [activeHospitalId, setActiveHospitalId] = useState(user?.hospitalId || 'aims-dombivli');
  const [busyAlert, setBusyAlert] = useState<string | null>(null);
  const [declineTarget, setDeclineTarget] = useState<PreAlert | null>(null);
  const [declineReason, setDeclineReason] = useState(DECLINE_REASONS[0]);
  const [saving, setSaving] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (user?.role === 'hospital' && user.hospitalId) setActiveHospitalId(user.hospitalId);
  }, [user]);

  const hospital = hospitals.find((h) => h.id === activeHospitalId) || hospitals[0] || null;
  const currentCap = hospital ? capacities[hospital.id] : null;
  const [draft, setDraft] = useState<HospitalCapacity | null>(null);

  useEffect(() => {
    if (currentCap) setDraft(currentCap);
  }, [hospital?.id, currentCap?.updatedAt]);

  const hasUnsavedChanges = useMemo(() => {
    if (!draft || !currentCap) return false;
    return JSON.stringify({ ...draft, updatedAt: 0 }) !== JSON.stringify({ ...currentCap, updatedAt: 0 });
  }, [draft, currentCap]);

  const groupedHospitals = useMemo(() => {
    const groups: Record<string, typeof hospitals> = {
      Dombivli: [],
      'Kalyan / Ulhasnagar': [],
      Thane: [],
      Mumbai: [],
      'Navi Mumbai': [],
    };
    hospitals.forEach((h) => {
      const a = h.area.toLowerCase();
      if (a.includes('dombivli') || a.includes('palava')) {
        groups.Dombivli.push(h);
      } else if (a.includes('kalyan') || a.includes('ulhasnagar')) {
        groups['Kalyan / Ulhasnagar'].push(h);
      } else if (a.includes('thane')) {
        groups.Thane.push(h);
      } else if (a.includes('vashi') || a.includes('belapur') || a.includes('navi')) {
        groups['Navi Mumbai'].push(h);
      } else {
        groups.Mumbai.push(h);
      }
    });
    return groups;
  }, [hospitals]);

  const myAlerts = useMemo(
    () =>
      alerts.filter((a) => {
        if (hospital && a.hospitalId !== hospital.id) return false;
        const inc = incidents.find((i) => i.id === a.incidentId);
        if (a.status === 'sent' && inc) {
          if (inc.status === 'closed') return false;
          if (inc.assignedHospitalId && inc.assignedHospitalId !== a.hospitalId) return false;
        }
        return true;
      }),
    [alerts, hospital, incidents]
  );
  const pendingAlerts = myAlerts.filter((a) => a.status === 'sent');
  const handledAlerts = myAlerts.filter((a) => a.status !== 'sent');

  const arrivingIncidents = useMemo(
    () =>
      incidents.filter(
        (i) =>
          i.assignedHospitalId === hospital?.id &&
          ['onboard', 'enroute_hospital', 'arrived'].includes(i.status)
      ),
    [incidents, hospital?.id]
  );

  const handleAccept = async (a: PreAlert) => {
    setBusyAlert(a.id);
    try {
      await acceptPreAlert(a);
    } catch (err) {
      addToast({ type: 'error', title: 'Accept failed', detail: err instanceof Error ? err.message : '' });
    } finally {
      setBusyAlert(null);
    }
  };

  const handleConfirmDecline = async () => {
    if (!declineTarget) return;
    const target = declineTarget;
    setDeclineTarget(null);
    setBusyAlert(target.id);
    try {
      await declinePreAlertAndReroute(target, `${hospital?.shortName || 'Hospital'}: ${declineReason}`);
    } finally {
      setBusyAlert(null);
    }
  };

  const handleSaveCap = async () => {
    if (!hospital || !draft) return;
    setSaving(true);
    try {
      await updateHospitalCapacity(hospital.id, { ...draft, updatedAt: Date.now(), source: 'manual' });
      addToast({
        type: 'success',
        title: 'Live capacity saved (manual)',
        detail: `${hospital.shortName} beds updated across Mobile & Web.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const bump = (field: 'icuFree' | 'ventFree' | 'erLoad', d: number, min: number, max: number) => {
    if (!draft) return;
    setDraft({ ...draft, [field]: Math.max(min, Math.min(max, draft[field] + d)) });
  };

  const bumpSpec = (k: 'cardiologist' | 'neurosurgeon' | 'trauma' | 'obstetric', d: number) => {
    if (!draft) return;
    setDraft({
      ...draft,
      specialists: { ...draft.specialists, [k]: Math.max(0, Math.min(10, draft.specialists[k] + d)) },
    });
  };

  const bumpBlood = (bg: BloodGroup, d: number) => {
    if (!draft) return;
    setDraft({
      ...draft,
      bloodByGroup: {
        ...draft.bloodByGroup,
        [bg]: Math.max(0, Math.min(40, (draft.bloodByGroup?.[bg] || 0) + d)),
      },
    });
  };

  return (
    <AppShell allowedRoles={['hospital', 'dispatcher', 'admin']}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-100">Hospital Pre-Alert Desk</h1>
            <p className="text-xs text-slate-400">
              {hospital?.name || 'Select hospital'} • Zero-PII pre-alerts & live capacity
            </p>
          </div>
          {user?.role !== 'hospital' && (
            <select
              value={activeHospitalId}
              onChange={(e) => setActiveHospitalId(e.target.value)}
              className="bg-[#171C24] border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none"
            >
              {Object.entries(groupedHospitals).map(([group, list]) =>
                list.length > 0 ? (
                  <optgroup key={group} label={group}>
                    {list.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.shortName} ({h.area})
                      </option>
                    ))}
                  </optgroup>
                ) : null
              )}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-[#12161C] border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-red-400" /> Incoming Pre-Alerts ({pendingAlerts.length})
                </h2>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                  <ShieldCheck className="w-3 h-3" /> NO PATIENT PII
                </span>
              </div>

              {pendingAlerts.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center bg-[#171C24] rounded-xl border border-slate-800">
                  No pending pre-alerts for {hospital?.shortName}.
                </p>
              ) : (
                <div className="space-y-3">
                  {pendingAlerts.map((a) => {
                    const cond = CONDITIONS[a.condition];
                    const remaining = Math.max(0, a.etaSeconds - Math.floor((now - a.ts) / 1000));
                    return (
                      <div
                        key={a.id}
                        className="bg-[#171C24] border border-slate-700 border-l-4 rounded-xl p-4 space-y-3"
                        style={{ borderLeftColor: cond.color }}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-base font-bold text-slate-100">{cond.label}</span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/35">
                                S{a.severity}
                              </span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-700 text-slate-200">
                                AGE {a.ageBand}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                              {a.incidentId} • Sent {formatAge(a.ts, now)}
                            </p>
                          </div>
                          <div className="bg-[#12161C] border border-teal-500/40 rounded-xl px-3 py-1.5 text-center shrink-0">
                            <p className="text-lg font-bold text-teal-300 font-mono tabular-nums flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" /> {formatCountdown(remaining)}
                            </p>
                            <p className="text-[9px] text-slate-500 font-bold tracking-wider">ETA</p>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {a.requiredTeam.map((t) => (
                            <span key={t} className="text-[11px] bg-[#12161C] border border-slate-700 px-2.5 py-1 rounded-lg text-slate-200">
                              {t}
                            </span>
                          ))}
                        </div>

                        <div className="flex gap-2.5">
                          <button
                            onClick={() => handleAccept(a)}
                            disabled={busyAlert === a.id}
                            className="flex-1 h-10 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0B0E11] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <Check className="w-4 h-4" /> Accept & Ready Team
                          </button>
                          <button
                            onClick={() => setDeclineTarget(a)}
                            disabled={busyAlert === a.id}
                            className="flex-1 h-10 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <X className="w-4 h-4" /> Decline & Reroute
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {handledAlerts.length > 0 && (
                <div className="pt-2 space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Recent Responses</p>
                  {handledAlerts.slice(0, 5).map((a) => (
                    <div key={a.id} className="flex items-center justify-between bg-[#171C24] border border-slate-800 rounded-lg px-3 py-2 text-xs">
                      <span className="text-slate-200 truncate">
                        {CONDITIONS[a.condition].label} (S{a.severity}, {a.ageBand}) • {formatAge(a.ts, now)}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ml-2 ${
                          a.status === 'accepted'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                            : 'bg-red-500/15 text-red-300 border-red-500/35'
                        }`}
                      >
                        {a.status.toUpperCase()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {arrivingIncidents.length > 0 && (
              <div className="bg-[#12161C] border border-emerald-500/35 rounded-2xl p-4 space-y-2.5">
                <h3 className="text-sm font-bold text-emerald-300">Inbound Patients</h3>
                {arrivingIncidents.map((inc) => {
                  const meta = getStatusMeta(inc.status);
                  return (
                    <div key={inc.id} className="flex flex-wrap items-center justify-between gap-2 bg-[#171C24] border border-slate-800 rounded-xl p-3">
                      <div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.className}`}>
                          {meta.label.toUpperCase()}
                        </span>
                        <p className="text-xs font-semibold text-slate-100 mt-1">
                          {CONDITIONS[inc.condition].label} • {inc.crewId} • {inc.id}
                        </p>
                      </div>
                      {inc.status === 'arrived' ? (
                        <button
                          onClick={async () => {
                            try {
                              await confirmHospitalHandover(inc);
                            } catch (err) {
                              addToast({ type: 'error', title: 'Handover failed', detail: err instanceof Error ? err.message : '' });
                            }
                          }}
                          className="px-3 py-2 rounded-lg bg-emerald-500 text-[#0B0E11] font-bold text-xs cursor-pointer"
                        >
                          Confirm Handover
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-slate-400">Prepare ER Bay</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-[#12161C] border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-teal-400" /> Live Bed & Blood Control
              </h2>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  currentCap?.source === 'manual'
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                }`}
              >
                {currentCap?.source === 'manual' ? 'MANUAL' : 'SIMULATED'}
              </span>
            </div>

            {currentCap && (
              <p className="text-[11px] text-slate-500 tabular-nums">
                Last updated {formatAge(currentCap.updatedAt, now)}
              </p>
            )}

            {hasUnsavedChanges && (
              <div className="flex items-center justify-between bg-amber-500/10 border border-amber-500/35 rounded-lg px-3 py-1.5 text-[11px] text-amber-300">
                <span>Unsaved changes</span>
                <button
                  onClick={() => currentCap && setDraft(currentCap)}
                  className="font-semibold underline cursor-pointer"
                >
                  Reset
                </button>
              </div>
            )}

            {draft && (
              <div className="space-y-2">
                <Stepper label="ICU Beds Free" value={draft.icuFree} onMinus={() => bump('icuFree', -1, 0, 30)} onPlus={() => bump('icuFree', 1, 0, 30)} />
                <Stepper label="Ventilators Free" value={draft.ventFree} onMinus={() => bump('ventFree', -1, 0, 30)} onPlus={() => bump('ventFree', 1, 0, 30)} />
                <Stepper label="ER Load" value={draft.erLoad} suffix="%" onMinus={() => bump('erLoad', -5, 0, 100)} onPlus={() => bump('erLoad', 5, 0, 100)} />
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 pt-2">Specialists On Duty</p>
                <Stepper label="Cardiologist" value={draft.specialists.cardiologist} onMinus={() => bumpSpec('cardiologist', -1)} onPlus={() => bumpSpec('cardiologist', 1)} />
                <Stepper label="Neurosurgeon" value={draft.specialists.neurosurgeon} onMinus={() => bumpSpec('neurosurgeon', -1)} onPlus={() => bumpSpec('neurosurgeon', 1)} />
                <Stepper label="Trauma Surgeon" value={draft.specialists.trauma} onMinus={() => bumpSpec('trauma', -1)} onPlus={() => bumpSpec('trauma', 1)} />
                <Stepper label="Obstetrician" value={draft.specialists.obstetric} onMinus={() => bumpSpec('obstetric', -1)} onPlus={() => bumpSpec('obstetric', 1)} />
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 pt-2">Blood Bank Units</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {BLOOD_EDIT_KEYS.map((bg) => (
                    <Stepper
                      key={bg}
                      label={bg}
                      value={draft.bloodByGroup?.[bg] || 0}
                      onMinus={() => bumpBlood(bg, -1)}
                      onPlus={() => bumpBlood(bg, 1)}
                      compact
                    />
                  ))}
                </div>

                <button
                  onClick={handleSaveCap}
                  disabled={saving}
                  className="w-full h-11 mt-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-[#0B0E11] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving…' : 'Save Live Capacity'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Decline Reason Modal */}
      {declineTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#12161C] border border-slate-700 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-100">Decline Pre-Alert & Auto-Reroute</h3>
              <button onClick={() => setDeclineTarget(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Select reason so the Dispatcher audit log records accurately and Tayyar reroutes immediately.
            </p>
            <div className="space-y-1.5">
              {DECLINE_REASONS.map((r) => (
                <button
                  key={r}
                  onClick={() => setDeclineReason(r)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                    declineReason === r
                      ? 'bg-red-500/15 border-red-500 text-red-200'
                      : 'bg-[#171C24] border-slate-800 text-slate-300'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <button
              onClick={handleConfirmDecline}
              className="w-full h-10 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs cursor-pointer"
            >
              Confirm Decline & Reroute
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}

function Stepper({
  label,
  value,
  suffix = '',
  compact = false,
  onMinus,
  onPlus,
}: {
  label: string;
  value: number;
  suffix?: string;
  compact?: boolean;
  onMinus: () => void;
  onPlus: () => void;
}) {
  return (
    <div className={`flex items-center justify-between bg-[#171C24] border border-slate-800 rounded-xl ${compact ? 'px-2.5 py-2' : 'px-3.5 py-2'}`}>
      <span className="text-xs font-medium text-slate-200">{label}</span>
      <div className="flex items-center gap-2">
        <button onClick={onMinus} className="w-6 h-6 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center cursor-pointer">
          <Minus className="w-3 h-3 text-slate-100" />
        </button>
        <span className={`text-xs font-bold text-teal-300 text-center tabular-nums ${compact ? 'w-6' : 'w-9'}`}>
          {value}
          {suffix}
        </span>
        <button onClick={onPlus} className="w-6 h-6 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center cursor-pointer">
          <Plus className="w-3 h-3 text-slate-100" />
        </button>
      </div>
    </div>
  );
}
