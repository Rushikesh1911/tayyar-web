'use client';

import React, { useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { CONDITIONS } from '@/constants/conditions';
import { subscribeAuth } from '@/services/authService';
import { startRealtimeSubscriptions } from '@/services/firestoreService';
import { useAppStore } from '@/store/useAppStore';

function playWebAlertChime(urgent = false) {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = urgent ? [784, 1046.5, 784, 1046.5] : [587.33, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.22);
    });
  } catch {
    // Browser autoplay policies may mute until first interaction
  }
}

export function Providers({ children }: { children: React.ReactNode }) {
  const user = useAppStore((s) => s.user);
  const incidents = useAppStore((s) => s.incidents);
  const incidentsLoaded = useAppStore((s) => s.incidentsLoaded);
  const alerts = useAppStore((s) => s.alerts);
  const setOnline = useAppStore((s) => s.setOnline);
  const toasts = useAppStore((s) => s.toasts);
  const addToast = useAppStore((s) => s.addToast);
  const dismissToast = useAppStore((s) => s.dismissToast);

  const knownReqsRef = useRef<Set<string>>(new Set());
  const reqInitRef = useRef(false);
  const knownAlertsRef = useRef<Set<string>>(new Set());
  const alertInitRef = useRef(false);

  useEffect(() => {
    const unsub = subscribeAuth();
    return () => unsub();
  }, []);

  useEffect(() => {
    reqInitRef.current = false;
    alertInitRef.current = false;
    if (!user) return;
    return startRealtimeSubscriptions(user);
  }, [user]);

  // Audible chime + toast for Dispatcher/Admin when a new Patient Mobile request arrives
  useEffect(() => {
    if (!user || !['dispatcher', 'admin'].includes(user.role) || !incidentsLoaded) return;
    const reqs = incidents.filter((i) => i.status === 'requested');
    if (!reqInitRef.current) {
      knownReqsRef.current = new Set(reqs.map((r) => r.id));
      reqInitRef.current = true;
      return;
    }
    for (const req of reqs) {
      if (!knownReqsRef.current.has(req.id)) {
        knownReqsRef.current.add(req.id);
        playWebAlertChime(true);
        addToast({
          type: 'warning',
          title: `New request: ${CONDITIONS[req.condition].shortLabel} S${req.severity}`,
          detail: req.pickup.label,
        });
      }
    }
  }, [incidents, incidentsLoaded, user, addToast]);

  // Audible chime + toast for Hospital Desk when a new pre-alert arrives
  useEffect(() => {
    if (!user || user.role !== 'hospital' || !incidentsLoaded) return;
    const incoming = alerts.filter(
      (a) => a.status === 'sent' && (!user.hospitalId || a.hospitalId === user.hospitalId)
    );
    if (!alertInitRef.current) {
      knownAlertsRef.current = new Set(incoming.map((a) => a.id));
      alertInitRef.current = true;
      return;
    }
    for (const a of incoming) {
      if (!knownAlertsRef.current.has(a.id)) {
        knownAlertsRef.current.add(a.id);
        playWebAlertChime(true);
        addToast({
          type: 'warning',
          title: `Incoming ER Pre-Alert: ${CONDITIONS[a.condition].shortLabel} S${a.severity}`,
          detail: `Age ${a.ageBand} — respond immediately`,
        });
      }
    }
  }, [alerts, incidentsLoaded, user, addToast]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    setOnline(navigator.onLine !== false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [setOnline]);

  return (
    <>
      {children}
      <div className="fixed top-4 right-4 z-[9999] flex flex-col gap-2 w-full max-w-sm pointer-events-none">
        {toasts.map((t) => {
          const border =
            t.type === 'success'
              ? 'border-l-emerald-500'
              : t.type === 'error'
              ? 'border-l-red-500'
              : t.type === 'warning'
              ? 'border-l-amber-500'
              : 'border-l-teal-500';
          const Icon =
            t.type === 'success'
              ? CheckCircle2
              : t.type === 'error'
              ? XCircle
              : t.type === 'warning'
              ? AlertTriangle
              : Info;
          const color =
            t.type === 'success'
              ? 'text-emerald-400'
              : t.type === 'error'
              ? 'text-red-400'
              : t.type === 'warning'
              ? 'text-amber-400'
              : 'text-teal-400';

          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start gap-2.5 bg-[#12161C] border border-slate-700 border-l-4 ${border} rounded-xl px-3.5 py-3 shadow-2xl`}
            >
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${color}`} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-100">{t.title}</p>
                {t.detail && <p className="text-[11px] text-slate-400 mt-0.5">{t.detail}</p>}
              </div>
              <button
                onClick={() => dismissToast(t.id)}
                className="text-slate-500 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
