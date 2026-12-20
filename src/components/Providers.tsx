'use client';

import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { subscribeAuth } from '@/services/authService';
import { startRealtimeSubscriptions } from '@/services/firestoreService';
import { useAppStore } from '@/store/useAppStore';

export function Providers({ children }: { children: React.ReactNode }) {
  const user = useAppStore((s) => s.user);
  const setOnline = useAppStore((s) => s.setOnline);
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  useEffect(() => {
    const unsub = subscribeAuth();
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    return startRealtimeSubscriptions(user);
  }, [user]);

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
      {/* Toasts */}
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
              className={`pointer-events-auto flex items-start gap-2.5 bg-[#131C28] border border-slate-700 border-l-4 ${border} rounded-xl px-3.5 py-3 shadow-2xl`}
            >
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${color}`} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-slate-100">{t.title}</p>
                {t.detail && <p className="text-[11px] text-slate-400 mt-0.5">{t.detail}</p>}
              </div>
              <button
                onClick={() => dismissToast(t.id)}
                className="text-slate-500 hover:text-slate-200"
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
