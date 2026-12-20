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
import { HospitalCapacity, PreAlert } from '@/types';

export default function HospitalPage() {
  const user = useAppStore((s) => s.user);
  const hospitals = useAppStore((s) => s.hospitals);
  const capacities = useAppStore((s) => s.capacities);
  const alerts = useAppStore((s) => s.alerts);
  const incidents = useAppStore((s) => s.incidents);
  const addToast = useAppStore((s) => s.addToast);

  const [activeHospitalId, setActiveHospitalId] = useState(user?.hospitalId || 'aims-dombivli');
  const [busyAlert, setBusyAlert] = useState<string | null>(null);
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

  const myAlerts = useMemo(
    () =>
      alerts.filter((a) => {
        if (hospital && a.hospitalId !== hospital.id) return false;
        const inc = incidents.find((i) => i.id === a.incidentId);
        // Hide stale pending pre-alerts if the linked incident is closed or rerouted to another hospital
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
    } finally {
      setBusyAlert(null);
    }
  };

  const handleDecline = async (a: PreAlert) => {
    setBusyAlert(a.id);
    try {
      await declinePreAlertAndReroute(a, `${hospital?.shortName || 'Hospital'} declined — ICU/specialist full`);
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
        detail: `${hospital.shortName} beds updated across Mobile & Web immediately.`,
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

  return (
    <AppShell allowedRoles={['hospital', 'dispatcher', 'admin']}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-100">Hospital Pre-Alert Desk</h1>
            <p className="text-xs text-slate-400">
              {hospital?.name || 'Select hospital'} • Zero-PII pre-alerts & live bed updates
            </p>
          </div>
          {user?.role !== 'hospital' && (
            <select
              value={activeHospitalId}
              onChange={(e) => setActiveHospitalId(e.target.value)}
              className="bg-[#141C27] border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 outline-none"
            >
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.shortName} ({h.area})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Incoming Pre-Alerts */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-[#10161F] border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-red-400" /> Incoming Pre-Alerts ({pendingAlerts.length})
                </h2>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                  <ShieldCheck className="w-3 h-3" /> NO PATIENT PII
                </span>
              </div>

              {pendingAlerts.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center bg-[#141C27] rounded-xl border border-slate-800">
                  No pending pre-alerts right now. Dispatches to {hospital?.shortName} appear here instantly.
                </p>
              ) : (
                <div className="space-y-3">
                  {pendingAlerts.map((a) => {
                    const cond = CONDITIONS[a.condition];
                    const remaining = Math.max(0, a.etaSeconds - Math.floor((now - a.ts) / 1000));
                    return (
                      <div
                        key={a.id}
                        className="bg-[#141C27] border border-slate-700 border-l-4 rounded-xl p-4 space-y-3"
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
                            <p className="text-[11px] text-slate-400 mt-1">
                              {a.incidentId} • Sent {formatAge(a.ts, now)}
                            </p>
                          </div>
                          <div className="bg-[#10161F] border border-teal-500/40 rounded-xl px-3 py-1.5 text-center shrink-0">
                            <p className="text-lg font-bold text-teal-300 font-mono flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" /> {formatCountdown(remaining)}
                            </p>
                            <p className="text-[9px] text-slate-500 font-bold tracking-wider">ETA</p>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {a.requiredTeam.map((t) => (
                            <span key={t} className="text-[11px] bg-[#10161F] border border-slate-700 px-2.5 py-1 rounded-lg text-slate-200">
                              {t}
                            </span>
                          ))}
                        </div>

                        <div className="flex gap-2.5">
                          <button
                            onClick={() => handleAccept(a)}
                            disabled={busyAlert === a.id}
                            className="flex-1 h-10 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#090D12] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <Check className="w-4 h-4" /> Accept & Ready Team
                          </button>
                          <button
                            onClick={() => handleDecline(a)}
                            disabled={busyAlert === a.id}
                            className="flex-1 h-10 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <X className="w-4 h-4" /> Decline & Auto-Reroute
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
                    <div key={a.id} className="flex items-center justify-between bg-[#141C27] border border-slate-800 rounded-lg px-3 py-2 text-xs">
                      <span className="text-slate-200">
                        {CONDITIONS[a.condition].label} (S{a.severity}, {a.ageBand}) • {formatAge(a.ts, now)}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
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

            {/* Incoming Ambulance Handover Confirmation */}
            {arrivingIncidents.length > 0 && (
              <div className="bg-[#10161F] border border-emerald-500/35 rounded-2xl p-4 space-y-2.5">
                <h3 className="text-sm font-bold text-emerald-300">Inbound Patients — Confirm Handover</h3>
                {arrivingIncidents.map((inc) => {
                  const meta = getStatusMeta(inc.status);
                  return (
                    <div key={inc.id} className="flex flex-wrap items-center justify-between gap-2 bg-[#141C27] border border-slate-800 rounded-xl p-3">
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
                          onClick={() => confirmHospitalHandover(inc)}
                          className="px-3 py-2 rounded-lg bg-emerald-500 text-[#090D12] font-bold text-xs cursor-pointer"
                        >
                          Confirm Handover
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-slate-400">
                          Prepare ER Bay
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Manual Live Capacity Panel */}
          <div className="lg:col-span-5 bg-[#10161F] border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <Building2 className="w-4 h-4 text-teal-400" /> Live Bed & Specialist Control
              </h2>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  currentCap?.source === 'manual'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                }`}
              >
                {currentCap?.source === 'manual' ? 'MANUAL' : 'SIMULATED'}
              </span>
            </div>

            {draft && (
              <div className="space-y-2.5">
                <Stepper label="ICU Beds Free" value={draft.icuFree} onMinus={() => bump('icuFree', -1, 0, 30)} onPlus={() => bump('icuFree', 1, 0, 30)} />
                <Stepper label="Ventilators Free" value={draft.ventFree} onMinus={() => bump('ventFree', -1, 0, 30)} onPlus={() => bump('ventFree', 1, 0, 30)} />
                <Stepper label="ER Load" value={draft.erLoad} suffix="%" onMinus={() => bump('erLoad', -5, 0, 100)} onPlus={() => bump('erLoad', 5, 0, 100)} />
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 pt-2">Specialists On Duty</p>
                <Stepper label="Cardiologist" value={draft.specialists.cardiologist} onMinus={() => bumpSpec('cardiologist', -1)} onPlus={() => bumpSpec('cardiologist', 1)} />
                <Stepper label="Neurosurgeon / Neuro" value={draft.specialists.neurosurgeon} onMinus={() => bumpSpec('neurosurgeon', -1)} onPlus={() => bumpSpec('neurosurgeon', 1)} />
                <Stepper label="Trauma Surgeon" value={draft.specialists.trauma} onMinus={() => bumpSpec('trauma', -1)} onPlus={() => bumpSpec('trauma', 1)} />
                <Stepper label="Obstetrician" value={draft.specialists.obstetric} onMinus={() => bumpSpec('obstetric', -1)} onPlus={() => bumpSpec('obstetric', 1)} />

                <button
                  onClick={handleSaveCap}
                  disabled={saving}
                  className="w-full h-11 mt-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-[#090D12] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving…' : 'Save Live Capacity (Updates Mobile)'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function Stepper({
  label,
  value,
  suffix = '',
  onMinus,
  onPlus,
}: {
  label: string;
  value: number;
  suffix?: string;
  onMinus: () => void;
  onPlus: () => void;
}) {
  return (
    <div className="flex items-center justify-between bg-[#141C27] border border-slate-800 rounded-xl px-3.5 py-2.5">
      <span className="text-xs font-medium text-slate-200">{label}</span>
      <div className="flex items-center gap-3">
        <button onClick={onMinus} className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center cursor-pointer">
          <Minus className="w-3.5 h-3.5 text-slate-100" />
        </button>
        <span className="text-sm font-bold text-teal-300 w-10 text-center">
          {value}
          {suffix}
        </span>
        <button onClick={onPlus} className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 flex items-center justify-center cursor-pointer">
          <Plus className="w-3.5 h-3.5 text-slate-100" />
        </button>
      </div>
    </div>
  );
}
