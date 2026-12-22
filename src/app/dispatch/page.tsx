'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Ambulance,
  ArrowLeft,
  BellRing,
  Building2,
  CheckCircle2,
  Clock,
  CloudRain,
  ExternalLink,
  MapPin,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { HospitalMap } from '@/components/HospitalMap';
import { RideProgressBar } from '@/components/RideProgressBar';
import { AGE_BANDS, CONDITION_LIST, CONDITIONS } from '@/constants/conditions';
import { MUMBAI_PICKUP_PRESETS } from '@/constants/mumbai';
import { formatAge, formatDateTime, formatEta, getStatusMeta } from '@/lib/format';
import { haversineDistanceKm } from '@/lib/routing';
import { assignAndDispatch, closeIncident, computeTopCandidates, swapAmbulanceUnit } from '@/services/dispatchService';
import { subscribeIncidentEvents } from '@/services/firestoreService';
import { useAppStore } from '@/store/useAppStore';
import { AgeBand, Condition, Incident, MatchCandidate, PickupLocation, Severity } from '@/types';

type ConsoleMode = 'auto' | 'matching' | 'tracking' | 'manual';

export default function DispatchPage() {
  const hospitals = useAppStore((s) => s.hospitals);
  const capacities = useAppStore((s) => s.capacities);
  const ambulances = useAppStore((s) => s.ambulances);
  const incidents = useAppStore((s) => s.incidents);
  const alerts = useAppStore((s) => s.alerts);
  const eventsByIncident = useAppStore((s) => s.eventsByIncident);
  const settings = useAppStore((s) => s.settings);
  const addToast = useAppStore((s) => s.addToast);

  const hospitalsWithCap = useMemo(
    () =>
      hospitals
        .filter((h) => Boolean(capacities[h.id]))
        .map((h) => ({ hospital: h, capacity: capacities[h.id] })),
    [hospitals, capacities]
  );

  const incomingRequests = useMemo(
    () => incidents.filter((i) => i.status === 'requested'),
    [incidents]
  );
  const activeIncidents = useMemo(
    () => incidents.filter((i) => i.status !== 'closed' && i.status !== 'requested'),
    [incidents]
  );

  const [mode, setMode] = useState<ConsoleMode>('auto');
  const [focusedIncidentId, setFocusedIncidentId] = useState<string | null>(null);

  // Form state (used ONLY in 'matching' for incoming request OR explicit 'manual' mode)
  const [condition, setCondition] = useState<Condition>('cardiac');
  const [severity, setSeverity] = useState<Severity>(3);
  const [ageBand, setAgeBand] = useState<AgeBand>('40-59');
  const [pickup, setPickup] = useState<PickupLocation>(MUMBAI_PICKUP_PRESETS[0]);
  const [areaSearch, setAreaSearch] = useState('');
  const [crewId, setCrewId] = useState<string>('amb-108-a1');
  const [swapUnitId, setSwapUnitId] = useState<string>('');

  const [candidates, setCandidates] = useState<MatchCandidate[]>([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [matching, setMatching] = useState(false);
  const [dispatching, setDispatching] = useState(false);

  // Determine the effective mode so the console ALWAYS reflects real live state (never stuck on default form!)
  const focusedIncident: Incident | null = useMemo(() => {
    if (focusedIncidentId) {
      const found = incidents.find((i) => i.id === focusedIncidentId);
      if (found) return found;
    }
    return null;
  }, [focusedIncidentId, incidents]);

  const effectiveMode: 'matching' | 'tracking' | 'manual' | 'standby' = useMemo(() => {
    if (mode === 'manual') return 'manual';
    if (mode === 'matching' && focusedIncident?.status === 'requested') return 'matching';
    if (mode === 'tracking' && focusedIncident && focusedIncident.status !== 'closed') return 'tracking';
    // Smart auto-selection: prioritize live incoming mobile requests, then active dispatched missions, else calm standby!
    if (incomingRequests.length > 0) return 'matching';
    if (activeIncidents.length > 0) return 'tracking';
    return 'standby';
  }, [mode, focusedIncident, incomingRequests.length, activeIncidents.length]);

  const activeRequest: Incident | null =
    effectiveMode === 'matching'
      ? focusedIncident?.status === 'requested'
        ? focusedIncident
        : incomingRequests[0] || null
      : null;

  const activeMission: Incident | null =
    effectiveMode === 'tracking'
      ? focusedIncident && focusedIncident.status !== 'closed' && focusedIncident.status !== 'requested'
        ? focusedIncident
        : activeIncidents[0] || null
      : null;

  // Keep form fields synced strictly to the live incoming patient's real GPS location
  useEffect(() => {
    if (effectiveMode === 'matching' && activeRequest) {
      setCondition(activeRequest.condition);
      setSeverity(activeRequest.severity);
      setAgeBand(activeRequest.ageBand);
      setPickup(activeRequest.pickup);
      if (activeRequest.candidates?.length) {
        setCandidates(activeRequest.candidates);
        setSelectedCandidateId(activeRequest.candidates[0].hospitalId);
      }
    }
  }, [effectiveMode, activeRequest?.id]);

  // Default to an actually available ambulance (never silently pick a busy one!)
  useEffect(() => {
    const busyIds = new Set(
      activeIncidents.map((i) => i.crewId).filter(Boolean) as string[]
    );
    if (ambulances.length > 0 && busyIds.has(crewId)) {
      const free = ambulances.find((a) => !busyIds.has(a.id));
      if (free) setCrewId(free.id);
    }
  }, [activeIncidents, ambulances, crewId]);

  // Subscribe to audit timeline for tracked active mission
  useEffect(() => {
    if (!activeMission) return;
    return subscribeIncidentEvents(activeMission.id);
  }, [activeMission?.id]);

  const selectedCandidate = useMemo(
    () => candidates.find((c) => c.hospitalId === selectedCandidateId) || candidates[0] || null,
    [candidates, selectedCandidateId]
  );

  const excludedKey = (activeRequest?.excludedHospitalIds || []).join(',');

  const runMatch = useCallback(async () => {
    if (hospitalsWithCap.length === 0) return;
    if (effectiveMode !== 'matching' && effectiveMode !== 'manual') return;
    setMatching(true);
    try {
      const top3 = await computeTopCandidates({
        condition,
        pickup,
        excludedHospitalIds: excludedKey ? excludedKey.split(',') : [],
      });
      setCandidates(top3);
      if (top3.length > 0) setSelectedCandidateId(top3[0].hospitalId);
    } catch (err) {
      addToast({ type: 'error', title: 'Match failed', detail: err instanceof Error ? err.message : 'Try again.' });
    } finally {
      setMatching(false);
    }
  }, [condition, pickup.lat, pickup.lng, hospitalsWithCap.length, effectiveMode, excludedKey, settings.monsoonMode, settings.timeOfDayMode, addToast]);

  useEffect(() => {
    runMatch();
  }, [runMatch]);

  const handleDispatch = async () => {
    if (!selectedCandidate) return;
    setDispatching(true);
    try {
      const created = await assignAndDispatch({
        existingIncident: activeRequest,
        condition,
        severity,
        ageBand,
        pickup,
        selectedCandidate,
        allCandidates: candidates,
        crewId,
      });
      // Immediately transition UI straight into LIVE TRACKING for the dispatched incident!
      setFocusedIncidentId(created.id);
      setMode('tracking');
    } catch (err) {
      addToast({ type: 'error', title: 'Dispatch failed', detail: err instanceof Error ? err.message : 'Try again.' });
    } finally {
      setDispatching(false);
    }
  };

  const busyAmbIds = useMemo(
    () => {
      const ids = new Set(activeIncidents.map((i) => i.crewId).filter(Boolean) as string[]);
      ambulances.forEach((a) => {
        if (a.status !== 'available') ids.add(a.id);
      });
      return ids;
    },
    [activeIncidents, ambulances]
  );

  const filteredPresets = useMemo(() => {
    const q = areaSearch.trim().toLowerCase();
    if (!q) return MUMBAI_PICKUP_PRESETS.slice(0, 4);
    return MUMBAI_PICKUP_PRESETS.filter((p) => p.label.toLowerCase().includes(q));
  }, [areaSearch]);

  const missionAmb = activeMission?.crewId
    ? ambulances.find((a) => a.id === activeMission.crewId) || null
    : null;
  const missionAlert = activeMission
    ? alerts.find((a) => a.incidentId === activeMission.id && a.hospitalId === activeMission.assignedHospitalId) || null
    : null;
  const missionKm =
    activeMission && missionAmb
      ? haversineDistanceKm({ lat: missionAmb.lat, lng: missionAmb.lng }, activeMission.pickup)
      : null;

  const mapPickup =
    effectiveMode === 'tracking'
      ? activeMission?.pickup || null
      : effectiveMode === 'matching' || effectiveMode === 'manual'
      ? pickup
      : null;

  const mapSelectedHosp =
    effectiveMode === 'tracking'
      ? activeMission?.assignedHospitalId || null
      : effectiveMode === 'matching' || effectiveMode === 'manual'
      ? selectedCandidate?.hospitalId || null
      : null;

  const mapRoute =
    effectiveMode === 'tracking'
      ? activeMission?.routeGeoJson || null
      : effectiveMode === 'matching' || effectiveMode === 'manual'
      ? selectedCandidate?.routeGeoJson || null
      : null;

  const mapPickupRoute =
    effectiveMode === 'tracking' &&
    activeMission &&
    !['onboard', 'enroute_hospital', 'arrived', 'handover', 'closed'].includes(activeMission.status)
      ? activeMission.pickupRouteGeoJson || null
      : null;

  const assignedAmb = ambulances.find((a) => a.id === crewId);

  return (
    <AppShell allowedRoles={['dispatcher', 'admin']}>
      <div className="space-y-4">
        {/* Clean Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-100">Dispatcher Console</h1>
            <p className="text-xs text-slate-400">
              {effectiveMode === 'matching' && activeRequest
                ? `Reviewing live request from ${activeRequest.pickup.label}`
                : effectiveMode === 'tracking' && activeMission
                ? `Live tracking ${activeMission.id} • ${activeMission.pickup.label}`
                : effectiveMode === 'manual'
                ? 'Manual 108 phone-in intake'
                : `Standby • ${hospitalsWithCap.length} hospitals & ${ambulances.length} units monitored`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {settings.monsoonMode && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-sky-500/10 text-sky-300 border border-sky-500/30">
                <CloudRain className="w-3.5 h-3.5" /> Monsoon
              </span>
            )}
            {settings.peakHourMode && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30">
                <Clock className="w-3.5 h-3.5" /> Peak ×1.6
              </span>
            )}
            {effectiveMode === 'manual' ? (
              <button
                onClick={() => {
                  setMode('auto');
                  setFocusedIncidentId(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#141C27] border border-slate-700 text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Live
              </button>
            ) : (
              <button
                onClick={() => {
                  setFocusedIncidentId(null);
                  setMode('manual');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#141C27] border border-slate-700 text-slate-200 hover:border-teal-500/50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Manual Call
              </button>
            )}
          </div>
        </div>

        {/* Live Incident Switcher Strip (Incoming Requests + Active Missions) */}
        {(incomingRequests.length > 0 || activeIncidents.length > 0) && (
          <div className="flex flex-wrap gap-2">
            {incomingRequests.map((req) => {
              const selected = effectiveMode === 'matching' && activeRequest?.id === req.id;
              return (
                <button
                  key={req.id}
                  onClick={() => {
                    setFocusedIncidentId(req.id);
                    setMode('matching');
                  }}
                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                    selected
                      ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                      : 'bg-[#12161C] border-amber-500/35 text-amber-300 hover:bg-amber-500/10'
                  }`}
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>{CONDITIONS[req.condition].shortLabel} S{req.severity}</span>
                  <span className="text-[10px] opacity-80">• Needs Dispatch</span>
                </button>
              );
            })}

            {activeIncidents.map((inc) => {
              const selected = effectiveMode === 'tracking' && activeMission?.id === inc.id;
              const meta = getStatusMeta(inc.status);
              return (
                <button
                  key={inc.id}
                  onClick={() => {
                    setFocusedIncidentId(inc.id);
                    setMode('tracking');
                  }}
                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                    selected
                      ? 'bg-teal-500/15 border-teal-400 text-teal-200'
                      : 'bg-[#12161C] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full" style={{ background: meta.dot }} />
                  <span>{inc.assignedHospitalName?.split(' ')[0] || CONDITIONS[inc.condition].shortLabel}</span>
                  <span className="text-[10px] text-slate-400">{meta.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* MAIN 3-COLUMN WORKSPACE — strictly driven by effectiveMode */}
        {effectiveMode === 'tracking' && activeMission ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* Left: Live Mission Summary */}
            <div className="xl:col-span-3 bg-[#12161C] border border-slate-800 rounded-2xl p-4 space-y-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-slate-500">{activeMission.id}</span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getStatusMeta(activeMission.status).className}`}>
                    {getStatusMeta(activeMission.status).label.toUpperCase()}
                  </span>
                </div>
                <h2 className="text-lg font-bold text-slate-100">
                  {CONDITIONS[activeMission.condition].label}
                </h2>
                <p className="text-xs text-slate-400">
                  Severity S{activeMission.severity} • Age {activeMission.ageBand}
                </p>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-slate-800 text-xs">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Pickup</p>
                    <p className="text-slate-100 font-medium">{activeMission.pickup.label}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Ambulance className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Assigned Unit</p>
                    <p className="text-slate-100 font-medium tabular-nums">
                      {missionAmb?.callsign || activeMission.crewId || '—'}
                      {missionKm !== null ? ` • ${missionKm.toFixed(1)} km away` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Building2 className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Hospital & Pre-Alert</p>
                    <p className="text-slate-100 font-medium">{activeMission.assignedHospitalName || 'Pending'}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Pre-alert:{' '}
                      <span
                        className={
                          missionAlert?.status === 'accepted'
                            ? 'text-emerald-400 font-semibold'
                            : missionAlert?.status === 'declined'
                            ? 'text-red-400 font-semibold'
                            : 'text-amber-300 font-semibold'
                        }
                      >
                        {missionAlert ? missionAlert.status.toUpperCase() : 'SENT'}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-800">
                {activeMission.excludedHospitalIds?.length > 0 && (
                  <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                    Excluded: {activeMission.excludedHospitalIds.join(', ')}
                  </p>
                )}
                {ambulances.some((a) => !busyAmbIds.has(a.id)) && (
                  <div className="flex gap-1.5">
                    <select
                      value={swapUnitId}
                      onChange={(e) => setSwapUnitId(e.target.value)}
                      className="flex-1 h-9 bg-[#171C24] border border-slate-700 rounded-lg px-2 text-[11px] text-slate-200"
                    >
                      <option value="">Swap unit…</option>
                      {ambulances
                        .filter((a) => !busyAmbIds.has(a.id))
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.callsign}
                          </option>
                        ))}
                    </select>
                    <button
                      disabled={!swapUnitId}
                      onClick={async () => {
                        if (!swapUnitId) return;
                        try {
                          await swapAmbulanceUnit(activeMission, swapUnitId);
                          setSwapUnitId('');
                        } catch (err) {
                          addToast({ type: 'error', title: 'Swap failed', detail: err instanceof Error ? err.message : '' });
                        }
                      }}
                      className="px-2.5 h-9 rounded-lg bg-[#171C24] border border-slate-600 text-[11px] font-semibold text-teal-300 disabled:opacity-40 cursor-pointer"
                    >
                      Swap
                    </button>
                  </div>
                )}
                <Link
                  href={`/track?id=${activeMission.id}&t=${activeMission.trackToken}`}
                  className="w-full h-10 rounded-xl bg-teal-500/15 border border-teal-500/35 text-teal-300 font-semibold text-xs flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Family Link
                </Link>
                <button
                  onClick={async () => {
                    if (!window.confirm(`Close incident ${activeMission.id}? This archives it and frees the ambulance.`)) return;
                    await closeIncident(activeMission);
                    setFocusedIncidentId(null);
                    setMode('auto');
                  }}
                  className="w-full h-10 rounded-xl bg-[#171C24] border border-slate-700 hover:border-slate-500 text-slate-200 font-semibold text-xs cursor-pointer"
                >
                  Close Incident
                </button>
              </div>
            </div>

            {/* Center: Map locked to THIS active mission */}
            <div className="xl:col-span-5 space-y-2">
              <HospitalMap
                hospitals={hospitalsWithCap}
                ambulances={ambulances}
                pickup={mapPickup}
                selectedHospitalId={mapSelectedHosp}
                routeGeoJson={mapRoute}
                pickupRouteGeoJson={mapPickupRoute}
                monsoonMode={settings.monsoonMode}
                heightClass="h-[520px]"
              />
              <div className="text-xs text-slate-400 bg-[#12161C] border border-slate-800 rounded-xl px-3.5 py-2 flex items-center justify-between tabular-nums">
                <span className="truncate">
                  Live route: <strong className="text-slate-100">{activeMission.pickup.label}</strong> →{' '}
                  <strong className="text-slate-100">{activeMission.assignedHospitalName}</strong>
                </span>
                <span className="text-teal-300 font-bold shrink-0 ml-2">
                  {formatEta(activeMission.etaSeconds)}
                </span>
              </div>
            </div>

            {/* Right: Live Progress Bar & Audit Timeline */}
            <div className="xl:col-span-4 bg-[#12161C] border border-slate-800 rounded-2xl p-4 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-slate-100">Live Mission Progress</h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Synchronized with Crew Mobile & Hospital Web
                </p>
              </div>

              <RideProgressBar status={activeMission.status} />

              <div className="pt-2 border-t border-slate-800 space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Audit Timeline
                </p>
                {(eventsByIncident[activeMission.id] || []).length === 0 ? (
                  <p className="text-xs text-slate-500">Listening for live events…</p>
                ) : (
                  (eventsByIncident[activeMission.id] || []).map((ev) => (
                    <div key={ev.id} className="border-l-2 border-slate-700 pl-3 py-0.5">
                      <div className="flex items-center justify-between text-[10px] uppercase tracking-wider">
                        <span className="font-bold text-teal-400">{ev.type.replace('_', ' ')}</span>
                        <span className="text-slate-500 tabular-nums">{formatDateTime(ev.ts)}</span>
                      </div>
                      <p className="text-xs text-slate-200 mt-0.5">{ev.detail}</p>
                      <p className="text-[10px] text-slate-500">{ev.actor}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : effectiveMode === 'standby' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-8">
              <HospitalMap
                hospitals={hospitalsWithCap}
                ambulances={ambulances}
                monsoonMode={settings.monsoonMode}
                heightClass="h-[500px]"
              />
            </div>
            <div className="lg:col-span-4 bg-[#12161C] border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <h2 className="text-base font-bold text-slate-100">Control Room Ready</h2>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                No active emergencies right now. When a patient books an ambulance from the Mobile app, it appears here automatically with their live GPS location and top ready hospitals.
              </p>
              <div className="grid grid-cols-2 gap-2.5 text-center">
                <div className="bg-[#171C24] border border-slate-800 rounded-xl p-3">
                  <p className="text-2xl font-bold text-teal-300 tabular-nums">{ambulances.length - busyAmbIds.size}</p>
                  <p className="text-[10px] text-slate-400 uppercase tracking-wider">Units Free</p>
                </div>
                <div className="bg-[#171C24] border border-slate-800 rounded-xl p-3">
                  <p className="text-2xl font-bold text-slate-100 tabular-nums">{hospitalsWithCap.length}</p>
                  <p className="text-[10px] text-slate-400 uppercase tracking-wider">Hospitals</p>
                </div>
              </div>
              <button
                onClick={() => setMode('manual')}
                className="w-full h-11 rounded-xl bg-teal-500 hover:bg-teal-400 text-[#0B0E11] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Log Manual 108 Call
              </button>
            </div>
          </div>
        ) : (
          /* MATCHING (live Mobile request) OR explicit MANUAL call */
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* Left: Intake / Request Details */}
            <div className="xl:col-span-3 bg-[#12161C] border border-slate-800 rounded-2xl p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-100">
                  {activeRequest ? 'Mobile Request' : 'Manual 108 Call'}
                </h2>
                {activeRequest && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35">
                    LIVE
                  </span>
                )}
              </div>

              <div>
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Condition</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {CONDITION_LIST.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setCondition(c.id)}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                        condition === c.id
                          ? 'bg-teal-500/15 border-teal-500 text-teal-200'
                          : 'bg-[#171C24] border-slate-800 text-slate-400'
                      }`}
                    >
                      {c.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Severity</p>
                  <div className="grid grid-cols-3 gap-1">
                    {([1, 2, 3] as Severity[]).map((s) => (
                      <button
                        key={s}
                        onClick={() => setSeverity(s)}
                        className={`py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                          severity === s
                            ? s === 3
                              ? 'bg-red-500/15 border-red-500 text-red-300'
                              : 'bg-teal-500/15 border-teal-500 text-teal-200'
                            : 'bg-[#171C24] border-slate-800 text-slate-400'
                        }`}
                      >
                        S{s}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Age Band</p>
                  <select
                    value={ageBand}
                    onChange={(e) => setAgeBand(e.target.value as AgeBand)}
                    className="w-full h-[34px] bg-[#171C24] border border-slate-800 rounded-lg px-2 text-xs text-slate-200"
                  >
                    {AGE_BANDS.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                  Pickup Location
                </p>
                {effectiveMode === 'manual' && (
                  <input
                    value={areaSearch}
                    onChange={(e) => setAreaSearch(e.target.value)}
                    placeholder="Search Dombivli / Kalyan / Thane…"
                    className="w-full h-8 mb-1.5 bg-[#171C24] border border-slate-700 rounded-lg px-2.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-teal-500"
                  />
                )}
                <div className="flex items-center gap-1.5 bg-[#171C24] border border-red-500/40 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-100">
                  <MapPin className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  <span className="truncate">{pickup.label}</span>
                </div>
                {effectiveMode === 'manual' && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {filteredPresets.map((p) => (
                      <button
                        key={p.label}
                        onClick={() => setPickup(p)}
                        className="px-2 py-0.5 rounded bg-[#171C24] border border-slate-800 text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {p.label.split(' (')[0]}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                  Assign Ambulance
                </p>
                <div className="space-y-1.5">
                  {ambulances.map((a) => {
                    const busy = busyAmbIds.has(a.id);
                    const km = haversineDistanceKm(pickup, { lat: a.lat, lng: a.lng });
                    return (
                      <button
                        key={a.id}
                        disabled={busy}
                        onClick={() => setCrewId(a.id)}
                        className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left transition ${
                          busy
                            ? 'bg-[#12161C] border-slate-800/60 opacity-45 cursor-not-allowed'
                            : crewId === a.id
                            ? 'bg-teal-500/15 border-teal-500 cursor-pointer'
                            : 'bg-[#171C24] border-slate-800 hover:border-slate-600 cursor-pointer'
                        }`}
                      >
                        <Ambulance className="w-4 h-4 text-sky-400 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-100">{a.callsign}</p>
                          <p className="text-[10px] text-slate-400 tabular-nums">
                            {busy ? 'On active mission' : `${km.toFixed(1)} km away • Available`}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Center: Map locked to real pickup location */}
            <div className="xl:col-span-5 space-y-2">
              <HospitalMap
                hospitals={hospitalsWithCap}
                ambulances={ambulances}
                pickup={mapPickup}
                selectedHospitalId={mapSelectedHosp}
                candidateIds={candidates.map((c) => c.hospitalId)}
                routeGeoJson={mapRoute}
                monsoonMode={settings.monsoonMode}
                onMapClick={(lat, lng) =>
                  setPickup({ lat, lng, label: `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})` })
                }
                onSelectHospital={(id) => {
                  if (candidates.some((c) => c.hospitalId === id)) setSelectedCandidateId(id);
                }}
                heightClass="h-[520px]"
              />
              {selectedCandidate && (
                <div className="text-xs text-slate-400 bg-[#12161C] border border-slate-800 rounded-xl px-3.5 py-2 flex items-center justify-between tabular-nums">
                  <span className="truncate">
                    {pickup.label} → <strong className="text-slate-100">{selectedCandidate.hospitalName}</strong> ({selectedCandidate.distanceKm} km)
                  </span>
                  <span className="text-teal-300 font-bold shrink-0 ml-2">
                    {formatEta(selectedCandidate.etaSeconds)}
                  </span>
                </div>
              )}
            </div>

            {/* Right: Top 3 Ready Hospitals (NO star icon, calm neutral score bars) */}
            <div className="xl:col-span-4 bg-[#12161C] border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-100">Top 3 Ready Hospitals</h2>
                  <p className="text-[11px] text-slate-400">Decision support only — dispatcher confirms.</p>
                </div>
                <button
                  onClick={runMatch}
                  className="p-1.5 rounded-lg bg-[#171C24] border border-slate-800 text-slate-400 hover:text-teal-300 cursor-pointer"
                  title="Re-match"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${matching ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {matching ? (
                <div className="space-y-2.5">
                  {[1, 2, 3].map((k) => (
                    <div key={k} className="h-28 rounded-xl bg-slate-800/40 animate-pulse" />
                  ))}
                </div>
              ) : candidates.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">No matching ready hospitals found.</p>
              ) : (
                <div className="space-y-2.5">
                  {candidates.map((c, idx) => {
                    const sel = selectedCandidate?.hospitalId === c.hospitalId;
                    return (
                      <button
                        key={c.hospitalId}
                        onClick={() => setSelectedCandidateId(c.hospitalId)}
                        className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                          sel
                            ? 'bg-[#171F26] border-teal-500'
                            : 'bg-[#171C24] border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  idx === 0 ? 'bg-teal-500 text-[#0B0E11]' : 'bg-slate-700 text-slate-200'
                                }`}
                              >
                                #{idx + 1}
                              </span>
                              <p className="text-sm font-semibold text-slate-100 truncate">{c.hospitalName}</p>
                            </div>
                            <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                              {c.area} • {c.hospitalType} • {formatEta(c.etaSeconds)}
                            </p>
                          </div>
                          <span className="text-lg font-bold text-teal-300 tabular-nums shrink-0">
                            {Math.round(c.scores.total)}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5 mt-2">
                          <span
                            className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${
                              c.feedStatus === 'live'
                                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                : c.feedStatus === 'none'
                                ? 'bg-red-500/10 text-red-300 border-red-500/30'
                                : 'bg-slate-700/40 text-slate-300 border-slate-600/50'
                            }`}
                          >
                            {c.feedStatus === 'none' ? 'CALL TO CONFIRM' : c.feedStatus.toUpperCase()}
                          </span>
                          {c.monsoonPenaltyApplied && (
                            <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded border bg-sky-500/10 text-sky-300 border-sky-500/30">
                              FLOOD PENALTY
                            </span>
                          )}
                          <span className="text-[11px] text-slate-300">{c.reason}</span>
                        </div>

                        {/* Calm monochrome + teal score bars */}
                        <div className="mt-2.5 space-y-1 text-[10px] text-slate-500 tabular-nums">
                          {[
                            { label: 'Readiness', val: c.scores.readiness },
                            { label: 'ETA', val: c.scores.etaScore },
                            { label: 'Confidence', val: c.scores.dataConfidence },
                            { label: 'ER Load', val: c.scores.loadScore },
                          ].map((b) => (
                            <div key={b.label} className="flex items-center gap-2">
                              <span className="w-16">{b.label}</span>
                              <div className="flex-1 h-1 bg-white/5 rounded-full overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.round(b.val)}%`,
                                    background: sel ? '#14B8A6' : '#64748B',
                                  }}
                                />
                              </div>
                              <span className="w-6 text-right text-slate-300">{Math.round(b.val)}</span>
                            </div>
                          ))}
                        </div>
                      </button>
                    );
                  })}

                  <button
                    onClick={handleDispatch}
                    disabled={!selectedCandidate || dispatching || busyAmbIds.has(crewId)}
                    className="w-full h-11 rounded-xl bg-teal-500 hover:bg-teal-400 text-[#0B0E11] font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {dispatching
                      ? 'Dispatching live…'
                      : `Confirm Dispatch ${assignedAmb?.callsign || ''}`}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
